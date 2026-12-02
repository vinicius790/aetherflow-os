from __future__ import annotations

import asyncio
import json
import time
import uuid
from collections import deque
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Literal, Protocol, runtime_checkable

from pydantic import BaseModel

from app.schemas.contracts import WsReplaySummary

CANONICAL_CHANNELS: tuple[str, ...] = (
    "cluster.stream",
    "cfd.progress",
    "warroom.chat",
    "live.activity",
)

BackpressurePolicy = Literal["drop_oldest", "drop_newest", "disconnect"]

BACKPRESSURE_CLOSE_CODE = 4008
BACKPRESSURE_CLOSE_REASON = "Slow consumer backpressure limit exceeded"


@runtime_checkable
class WebSocketProtocol(Protocol):
    """Protocolo mínimo compatível com FastAPI/Starlette WebSocket e mocks de teste."""

    @property
    def headers(self) -> Mapping[str, str]: ...

    @property
    def query_params(self) -> Mapping[str, str]: ...

    async def accept(self, subprotocol: str | None = None) -> None: ...

    async def send_text(self, data: str) -> None: ...

    async def close(self, code: int = 1000, reason: str | None = None) -> None: ...


@dataclass(slots=True, frozen=True)
class StreamEvent:
    """Evento imutável atribuído com sequência monotônica e armazenado no buffer circular."""

    seq: int
    channel: str
    event_type: str
    timestamp_iso: str
    payload: Any
    serialized_json: str

    def to_envelope_dict(self) -> dict[str, Any]:
        return {
            "seq": self.seq,
            "channel": self.channel,
            "type": self.event_type,
            "timestampIso": self.timestamp_iso,
            "payload": self.payload,
        }


@dataclass(slots=True, frozen=True)
class ReplayResult:
    """Resultado de uma operação de replay por `Last-Event-Seq`."""

    replayed_from_seq: int
    count: int
    oldest_available_seq: int | None
    latest_seq: int
    gap_detected: bool
    channels: tuple[str, ...]


@dataclass(slots=True, frozen=True)
class ClientConnectionStats:
    """Snapshot de saúde e backpressure de um cliente conectado."""

    client_id: str
    channels: tuple[str, ...]
    queue_depth: int
    max_queue_size: int
    last_sent_seq: int
    highest_enqueued_seq: int
    enqueued_count: int
    delivered_count: int
    dropped_count: int
    consecutive_drops: int
    connected_at_iso: str
    closed: bool


@dataclass(slots=True, frozen=True)
class HubMetrics:
    """Métricas agregadas do `WebSocketStreamHub`."""

    connected_clients: int
    clients_by_channel: dict[str, int]
    current_seq: int
    buffered_events_by_channel: dict[str, int]
    total_published: int
    total_delivered: int
    total_replayed: int
    total_dropped: int
    total_backpressure_disconnects: int


@dataclass(slots=True)
class _ClientSession:
    client_id: str
    websocket: WebSocketProtocol
    channels: set[str]
    queue: asyncio.Queue[tuple[int | None, str] | None]
    backpressure_policy: BackpressurePolicy
    connected_at_iso: str
    writer_task: asyncio.Task[None] | None = None
    last_sent_seq: int = 0
    highest_enqueued_seq: int = 0
    enqueued_count: int = 0
    delivered_count: int = 0
    dropped_count: int = 0
    consecutive_drops: int = 0
    closed: bool = False
    disconnect_scheduled: bool = False
    _cleanup_tasks: set[asyncio.Task[None]] = field(default_factory=set)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_payload(payload: Any, *, serialize_by_alias: bool = False) -> Any:
    if isinstance(payload, BaseModel):
        return payload.model_dump(mode="json", by_alias=serialize_by_alias)
    if isinstance(payload, list):
        return [
            _normalize_payload(item, serialize_by_alias=serialize_by_alias)
            for item in payload
        ]
    if isinstance(payload, dict):
        return {
            key: _normalize_payload(val, serialize_by_alias=serialize_by_alias)
            for key, val in payload.items()
        }
    return payload


def _dumps_frame(envelope: dict[str, Any]) -> str:
    return json.dumps(envelope, separators=(",", ":"), ensure_ascii=False, default=str)


def _parse_non_negative_seq(raw: Any) -> int | None:
    if raw is None or isinstance(raw, bool):
        return None
    try:
        parsed = int(str(raw).strip())
    except (TypeError, ValueError):
        return None
    return max(0, parsed)


def extract_last_event_seq(websocket: WebSocketProtocol) -> int | None:
    """
    Extrai `Last-Event-Seq` do handshake WebSocket via headers HTTP ou query string.

    Suporta:
    - Header `Last-Event-Seq` (case-insensitive)
    - Query params `last_event_seq` / `lastEventSeq` / `Last-Event-Seq`
    """
    headers = getattr(websocket, "headers", None)
    if headers is not None:
        for key in ("last-event-seq", "Last-Event-Seq"):
            if key in headers:
                parsed = _parse_non_negative_seq(headers.get(key))
                if parsed is not None:
                    return parsed
        for k, v in headers.items():
            if str(k).lower() == "last-event-seq":
                parsed = _parse_non_negative_seq(v)
                if parsed is not None:
                    return parsed

    query_params = getattr(websocket, "query_params", None)
    if query_params is not None:
        for key in ("last_event_seq", "lastEventSeq", "Last-Event-Seq"):
            if key in query_params:
                parsed = _parse_non_negative_seq(query_params.get(key))
                if parsed is not None:
                    return parsed

    return None


class WebSocketStreamHub:
    """
    Hub assíncrono de streaming WebSocket por canal com:
    - Roteamento por canais (`cluster.stream`, `cfd.progress`, `warroom.chat`, `live.activity`)
    - Sequência monotônica global + buffer circular por canal para replay via `Last-Event-Seq`
    - Proteção contra backpressure com fila limitada por cliente, writer dedicado,
      timeout de envio e políticas configuráveis (`drop_oldest`, `drop_newest`, `disconnect`).
    """

    def __init__(
        self,
        *,
        channels: Iterable[str] = CANONICAL_CHANNELS,
        replay_buffer_size: int = 1024,
        max_queue_size: int = 256,
        backpressure_policy: BackpressurePolicy = "drop_oldest",
        send_timeout_seconds: float = 5.0,
        max_consecutive_drops: int | None = 64,
        strict_channels: bool = True,
        serialize_by_alias: bool = False,
    ) -> None:
        if replay_buffer_size < 1:
            raise ValueError("replay_buffer_size deve ser >= 1.")
        if max_queue_size < 1:
            raise ValueError("max_queue_size deve ser >= 1.")
        if send_timeout_seconds <= 0:
            raise ValueError("send_timeout_seconds deve ser > 0.")
        if max_consecutive_drops is not None and max_consecutive_drops < 1:
            raise ValueError("max_consecutive_drops deve ser >= 1 ou None.")

        channel_tuple = tuple(dict.fromkeys(ch.strip() for ch in channels if ch.strip()))
        if not channel_tuple:
            raise ValueError("Ao menos um canal deve ser configurado no WebSocketStreamHub.")

        self.channels: tuple[str, ...] = channel_tuple
        self.replay_buffer_size = replay_buffer_size
        self.max_queue_size = max_queue_size
        self.default_backpressure_policy: BackpressurePolicy = backpressure_policy
        self.send_timeout_seconds = send_timeout_seconds
        self.max_consecutive_drops = max_consecutive_drops
        self.strict_channels = strict_channels
        self.serialize_by_alias = serialize_by_alias

        self._lock = asyncio.Lock()
        self._seq: int = 0
        self._buffers: dict[str, deque[StreamEvent]] = {
            ch: deque(maxlen=replay_buffer_size) for ch in channel_tuple
        }
        self._highest_evicted_seq: dict[str, int] = {ch: 0 for ch in channel_tuple}
        self._sessions: dict[str, _ClientSession] = {}
        self._channel_subscribers: dict[str, set[str]] = {ch: set() for ch in channel_tuple}

        self._total_published: int = 0
        self._total_delivered: int = 0
        self._total_replayed: int = 0
        self._total_dropped: int = 0
        self._total_backpressure_disconnects: int = 0

    def _ensure_channel(self, channel: str) -> str:
        clean = channel.strip()
        if not clean:
            raise ValueError("Nome do canal não pode ser vazio.")
        if clean not in self._buffers:
            if self.strict_channels:
                allowed = ", ".join(self.channels)
                raise ValueError(f"Canal desconhecido {clean!r}. Canais permitidos: {allowed}.")
            self._buffers[clean] = deque(maxlen=self.replay_buffer_size)
            self._highest_evicted_seq[clean] = 0
            self._channel_subscribers[clean] = set()
        return clean

    def _resolve_channels(self, channels: Iterable[str] | None) -> set[str]:
        if channels is None:
            return set(self.channels)
        resolved = {self._ensure_channel(ch) for ch in channels}
        if not resolved:
            raise ValueError("A lista de canais inscritos não pode ser vazia.")
        return resolved

    async def connect(
        self,
        websocket: WebSocketProtocol,
        *,
        channels: Iterable[str] | None = None,
        last_event_seq: int | None = None,
        client_id: str | None = None,
        accept: bool = True,
        backpressure_policy: BackpressurePolicy | None = None,
        max_queue_size: int | None = None,
    ) -> str:
        """
        Aceita (opcionalmente) a conexão WebSocket, registra inscrições por canal,
        inicia a task dedicada de escrita com backpressure e realiza replay automático
        caso `Last-Event-Seq` esteja presente no handshake ou nos parâmetros.
        """
        resolved_channels = self._resolve_channels(channels)
        resolved_client_id = client_id or f"ws-{uuid.uuid4().hex[:12]}"
        resolved_queue_size = max_queue_size if max_queue_size is not None else self.max_queue_size
        if resolved_queue_size < 1:
            raise ValueError("max_queue_size deve ser >= 1.")

        if accept:
            await websocket.accept()

        resolved_last_seq = (
            max(0, last_event_seq)
            if last_event_seq is not None
            else extract_last_event_seq(websocket)
        )

        session = _ClientSession(
            client_id=resolved_client_id,
            websocket=websocket,
            channels=resolved_channels,
            queue=asyncio.Queue(maxsize=resolved_queue_size),
            backpressure_policy=backpressure_policy or self.default_backpressure_policy,
            connected_at_iso=_utc_now_iso(),
        )

        async with self._lock:
            if resolved_client_id in self._sessions:
                raise ValueError(f"client_id {resolved_client_id!r} já está conectado.")
            self._sessions[resolved_client_id] = session
            for ch in resolved_channels:
                self._channel_subscribers[ch].add(resolved_client_id)
            session.writer_task = asyncio.create_task(
                self._writer_loop(session),
                name=f"aetherflow-ws-writer-{resolved_client_id}",
            )

        if resolved_last_seq is not None:
            await self.replay(resolved_client_id, last_event_seq=resolved_last_seq)

        return resolved_client_id

    async def disconnect(
        self,
        client_id: str,
        *,
        code: int = 1000,
        reason: str = "Client disconnected",
        close_socket: bool = False,
    ) -> None:
        """Remove o cliente de todos os canais e encerra sua task de escrita."""
        async with self._lock:
            session = self._sessions.pop(client_id, None)
            if session is None:
                return
            session.closed = True
            for ch in session.channels:
                subscribers = self._channel_subscribers.get(ch)
                if subscribers is not None:
                    subscribers.discard(client_id)

        self._signal_writer_stop(session)

        if session.writer_task is not None and session.writer_task is not asyncio.current_task():
            try:
                await session.writer_task
            except asyncio.CancelledError:
                pass
            except Exception:
                pass

        if close_socket:
            try:
                await session.websocket.close(code=code, reason=reason)
            except Exception:
                pass

    async def subscribe(self, client_id: str, channels: Iterable[str]) -> tuple[str, ...]:
        """Inscreve um cliente conectado em canais adicionais."""
        resolved = self._resolve_channels(channels)
        async with self._lock:
            session = self._sessions.get(client_id)
            if session is None or session.closed:
                raise KeyError(f"Cliente WebSocket não encontrado: {client_id!r}")
            for ch in resolved:
                session.channels.add(ch)
                self._channel_subscribers[ch].add(client_id)
            return tuple(sorted(session.channels))

    async def unsubscribe(self, client_id: str, channels: Iterable[str]) -> tuple[str, ...]:
        """Remove a inscrição de um cliente em um ou mais canais."""
        resolved = {self._ensure_channel(ch) for ch in channels}
        async with self._lock:
            session = self._sessions.get(client_id)
            if session is None or session.closed:
                raise KeyError(f"Cliente WebSocket não encontrado: {client_id!r}")
            for ch in resolved:
                session.channels.discard(ch)
                subscribers = self._channel_subscribers.get(ch)
                if subscribers is not None:
                    subscribers.discard(client_id)
            return tuple(sorted(session.channels))

    async def publish(
        self,
        channel: str,
        payload: Any,
        *,
        event_type: str = "event",
        timestamp_iso: str | None = None,
    ) -> StreamEvent:
        """
        Publica um evento no canal especificado, atribui sequência monotônica global,
        persiste no buffer circular do canal e faz fan-out não-bloqueante para os assinantes.
        """
        normalized_channel = self._ensure_channel(channel)
        ts_iso = timestamp_iso or _utc_now_iso()
        normalized_payload = _normalize_payload(
            payload,
            serialize_by_alias=self.serialize_by_alias,
        )

        async with self._lock:
            self._seq += 1
            seq = self._seq
            envelope = {
                "seq": seq,
                "channel": normalized_channel,
                "type": event_type,
                "timestampIso": ts_iso,
                "payload": normalized_payload,
            }
            serialized = _dumps_frame(envelope)
            event = StreamEvent(
                seq=seq,
                channel=normalized_channel,
                event_type=event_type,
                timestamp_iso=ts_iso,
                payload=normalized_payload,
                serialized_json=serialized,
            )

            buf = self._buffers[normalized_channel]
            if buf.maxlen is not None and len(buf) == buf.maxlen:
                evicted = buf[0]
                if evicted.seq > self._highest_evicted_seq[normalized_channel]:
                    self._highest_evicted_seq[normalized_channel] = evicted.seq
            buf.append(event)
            self._total_published += 1

            subscriber_ids = list(self._channel_subscribers.get(normalized_channel, ()))
            for cid in subscriber_ids:
                session = self._sessions.get(cid)
                if session is not None:
                    self._enqueue_frame(session, serialized, seq=seq)

        return event

    async def replay(
        self,
        client_id: str,
        *,
        last_event_seq: int,
        channels: Iterable[str] | None = None,
        emit_summary: bool = True,
    ) -> ReplayResult:
        """
        Reenvia em ordem crescente todos os eventos ainda retidos no buffer circular
        com `seq > last_event_seq` para os canais inscritos do cliente.
        """
        safe_requested_seq = max(0, int(last_event_seq))

        async with self._lock:
            session = self._sessions.get(client_id)
            if session is None or session.closed:
                raise KeyError(f"Cliente WebSocket não encontrado: {client_id!r}")

            if channels is not None:
                target_channels = sorted(
                    session.channels.intersection(self._resolve_channels(channels))
                )
            else:
                target_channels = sorted(session.channels)

            effective_cursor = max(safe_requested_seq, session.highest_enqueued_seq)
            events_to_replay: list[StreamEvent] = []
            oldest_seqs: list[int] = []
            gap_detected = False

            for ch in target_channels:
                buf = self._buffers[ch]
                if buf:
                    oldest_seqs.append(buf[0].seq)
                evicted_seq = self._highest_evicted_seq.get(ch, 0)
                if safe_requested_seq < evicted_seq:
                    gap_detected = True
                for ev in buf:
                    if ev.seq > effective_cursor:
                        events_to_replay.append(ev)

            events_to_replay.sort(key=lambda ev: ev.seq)

            replayed_count = 0
            for ev in events_to_replay:
                if self._enqueue_frame(session, ev.serialized_json, seq=ev.seq):
                    replayed_count += 1
                    self._total_replayed += 1

            oldest_available = min(oldest_seqs) if oldest_seqs else None
            latest_seq = self._seq

            if emit_summary and not session.closed:
                summary = WsReplaySummary(
                    replayed_from_seq=safe_requested_seq,
                    count=replayed_count,
                    oldest_available_seq=oldest_available,
                    latest_seq=latest_seq,
                    gap_detected=gap_detected,
                    channels=target_channels,
                )
                summary_envelope = {
                    "channel": "system.replay",
                    "type": "replay",
                    "timestampIso": _utc_now_iso(),
                    "payload": {
                        "replayedFromSeq": summary.replayed_from_seq,
                        "count": summary.count,
                        "oldestAvailableSeq": summary.oldest_available_seq,
                        "latestSeq": summary.latest_seq,
                        "gapDetected": summary.gap_detected,
                        "channels": summary.channels,
                    },
                }
                self._enqueue_frame(session, _dumps_frame(summary_envelope), seq=None)

        return ReplayResult(
            replayed_from_seq=safe_requested_seq,
            count=replayed_count,
            oldest_available_seq=oldest_available,
            latest_seq=latest_seq,
            gap_detected=gap_detected,
            channels=tuple(target_channels),
        )

    async def handle_client_message(
        self,
        client_id: str,
        raw_message: str | dict[str, Any],
    ) -> dict[str, Any] | None:
        """
        Processa frames de controle recebidos do cliente (`ping`, `replay`,
        `subscribe`, `unsubscribe`) compatíveis com `EnterpriseWsClient.ts`.
        Retorna o JSON parseado caso seja uma mensagem de aplicação para o caller tratar.
        """
        if isinstance(raw_message, str):
            try:
                data = json.loads(raw_message)
            except json.JSONDecodeError:
                await self._send_control_frame(
                    client_id,
                    {
                        "channel": "system.ack",
                        "type": "ack",
                        "timestampIso": _utc_now_iso(),
                        "payload": {"status": "error", "message": "Invalid JSON frame"},
                    },
                )
                return None
        else:
            data = dict(raw_message)

        if not isinstance(data, dict):
            return None

        msg_type = str(data.get("type") or "").strip().lower()
        msg_channel = str(data.get("channel") or "").strip().lower()

        if msg_type == "ping" or msg_channel == "system.ping":
            now_ms = int(time.time() * 1000)
            client_ts = data.get("ts")
            await self._send_control_frame(
                client_id,
                {
                    "channel": "system.pong",
                    "type": "pong",
                    "ts": client_ts if isinstance(client_ts, (int, float)) else now_ms,
                    "timestampIso": _utc_now_iso(),
                    "payload": {
                        "ts": client_ts if isinstance(client_ts, (int, float)) else now_ms,
                        "serverTs": now_ms,
                    },
                },
            )
            return None

        if msg_type == "replay" or msg_channel == "system.replay":
            headers = data.get("headers") if isinstance(data.get("headers"), dict) else {}
            seq_candidate = (
                data.get("lastEventSeq")
                if data.get("lastEventSeq") is not None
                else data.get("last_event_seq")
            )
            if seq_candidate is None:
                for k, v in headers.items():
                    if str(k).lower() == "last-event-seq":
                        seq_candidate = v
                        break
            parsed_seq = _parse_non_negative_seq(seq_candidate)
            await self.replay(client_id, last_event_seq=parsed_seq or 0)
            return None

        if msg_type == "subscribe":
            channels_arg = data.get("channels")
            if isinstance(channels_arg, list):
                try:
                    updated = await self.subscribe(client_id, [str(c) for c in channels_arg])
                    await self._send_control_frame(
                        client_id,
                        {
                            "channel": "system.ack",
                            "type": "ack",
                            "timestampIso": _utc_now_iso(),
                            "payload": {
                                "commandId": data.get("commandId"),
                                "status": "ok",
                                "channels": list(updated),
                            },
                        },
                    )
                except ValueError as exc:
                    await self._send_control_frame(
                        client_id,
                        {
                            "channel": "system.ack",
                            "type": "ack",
                            "timestampIso": _utc_now_iso(),
                            "payload": {
                                "commandId": data.get("commandId"),
                                "status": "error",
                                "message": str(exc),
                            },
                        },
                    )
            return None

        if msg_type == "unsubscribe":
            channels_arg = data.get("channels")
            if isinstance(channels_arg, list):
                try:
                    updated = await self.unsubscribe(client_id, [str(c) for c in channels_arg])
                    await self._send_control_frame(
                        client_id,
                        {
                            "channel": "system.ack",
                            "type": "ack",
                            "timestampIso": _utc_now_iso(),
                            "payload": {
                                "commandId": data.get("commandId"),
                                "status": "ok",
                                "channels": list(updated),
                            },
                        },
                    )
                except ValueError as exc:
                    await self._send_control_frame(
                        client_id,
                        {
                            "channel": "system.ack",
                            "type": "ack",
                            "timestampIso": _utc_now_iso(),
                            "payload": {
                                "commandId": data.get("commandId"),
                                "status": "error",
                                "message": str(exc),
                            },
                        },
                    )
            return None

        return data

    def get_replay_events(
        self,
        *,
        last_event_seq: int = 0,
        channels: Iterable[str] | None = None,
    ) -> list[StreamEvent]:
        """Consulta síncrona dos eventos disponíveis no buffer circular após `last_event_seq`."""
        target_channels = (
            [self._ensure_channel(ch) for ch in channels]
            if channels is not None
            else list(self._buffers.keys())
        )
        safe_seq = max(0, int(last_event_seq))
        collected: list[StreamEvent] = []
        for ch in target_channels:
            for ev in self._buffers[ch]:
                if ev.seq > safe_seq:
                    collected.append(ev)
        collected.sort(key=lambda ev: ev.seq)
        return collected

    def get_channel_subscribers(self, channel: str) -> tuple[str, ...]:
        """Retorna os IDs dos clientes atualmente inscritos no canal."""
        normalized = self._ensure_channel(channel)
        return tuple(sorted(self._channel_subscribers.get(normalized, ())))

    def get_client_stats(self, client_id: str) -> ClientConnectionStats | None:
        """Retorna estatísticas de fila e backpressure de um cliente específico."""
        session = self._sessions.get(client_id)
        if session is None:
            return None
        return ClientConnectionStats(
            client_id=session.client_id,
            channels=tuple(sorted(session.channels)),
            queue_depth=session.queue.qsize(),
            max_queue_size=session.queue.maxsize,
            last_sent_seq=session.last_sent_seq,
            highest_enqueued_seq=session.highest_enqueued_seq,
            enqueued_count=session.enqueued_count,
            delivered_count=session.delivered_count,
            dropped_count=session.dropped_count,
            consecutive_drops=session.consecutive_drops,
            connected_at_iso=session.connected_at_iso,
            closed=session.closed,
        )

    def get_metrics(self) -> HubMetrics:
        """Retorna métricas agregadas de conexões, sequência e backpressure do hub."""
        return HubMetrics(
            connected_clients=len(self._sessions),
            clients_by_channel={
                ch: len(subs) for ch, subs in self._channel_subscribers.items()
            },
            current_seq=self._seq,
            buffered_events_by_channel={
                ch: len(buf) for ch, buf in self._buffers.items()
            },
            total_published=self._total_published,
            total_delivered=self._total_delivered,
            total_replayed=self._total_replayed,
            total_dropped=self._total_dropped,
            total_backpressure_disconnects=self._total_backpressure_disconnects,
        )

    async def shutdown(self, *, code: int = 1001, reason: str = "Server shutting down") -> None:
        """Encerra ordenadamente todos os clientes conectados e suas tasks de escrita."""
        async with self._lock:
            client_ids = list(self._sessions.keys())
        for cid in client_ids:
            await self.disconnect(cid, code=code, reason=reason, close_socket=True)

    async def _send_control_frame(self, client_id: str, envelope: dict[str, Any]) -> bool:
        async with self._lock:
            session = self._sessions.get(client_id)
            if session is None or session.closed:
                return False
            return self._enqueue_frame(session, _dumps_frame(envelope), seq=None)

    def _enqueue_frame(
        self,
        session: _ClientSession,
        serialized_json: str,
        *,
        seq: int | None,
    ) -> bool:
        if session.closed:
            return False

        item = (seq, serialized_json)
        try:
            session.queue.put_nowait(item)
            session.enqueued_count += 1
            if seq is not None and seq > session.highest_enqueued_seq:
                session.highest_enqueued_seq = seq
            return True
        except asyncio.QueueFull:
            policy = session.backpressure_policy
            session.dropped_count += 1
            session.consecutive_drops += 1
            self._total_dropped += 1

            if policy == "disconnect":
                self._schedule_backpressure_disconnect(
                    session,
                    reason=BACKPRESSURE_CLOSE_REASON,
                )
                return False

            if (
                self.max_consecutive_drops is not None
                and session.consecutive_drops >= self.max_consecutive_drops
            ):
                self._schedule_backpressure_disconnect(
                    session,
                    reason=(
                        f"{BACKPRESSURE_CLOSE_REASON} "
                        f"({session.consecutive_drops} consecutive drops)"
                    ),
                )
                return False

            if policy == "drop_newest":
                return False

            # Política "drop_oldest": descarta o frame mais antigo para preservar dados recentes
            try:
                dropped_item = session.queue.get_nowait()
                session.queue.task_done()
                if dropped_item is None:
                    # Preserva o sinal de encerramento caso já estivesse na fila
                    session.queue.put_nowait(None)
                    return False
                session.queue.put_nowait(item)
                session.enqueued_count += 1
                if seq is not None and seq > session.highest_enqueued_seq:
                    session.highest_enqueued_seq = seq
                return True
            except (asyncio.QueueEmpty, asyncio.QueueFull):
                return False

    def _signal_writer_stop(self, session: _ClientSession) -> None:
        try:
            session.queue.put_nowait(None)
            return
        except asyncio.QueueFull:
            pass
        while not session.queue.empty():
            try:
                session.queue.get_nowait()
                session.queue.task_done()
            except asyncio.QueueEmpty:
                break
        try:
            session.queue.put_nowait(None)
        except asyncio.QueueFull:
            pass

    def _schedule_backpressure_disconnect(self, session: _ClientSession, *, reason: str) -> None:
        if session.disconnect_scheduled or session.closed:
            return
        session.disconnect_scheduled = True
        self._total_backpressure_disconnects += 1
        task = asyncio.create_task(
            self.disconnect(
                session.client_id,
                code=BACKPRESSURE_CLOSE_CODE,
                reason=reason,
                close_socket=True,
            ),
            name=f"aetherflow-ws-bp-close-{session.client_id}",
        )
        session._cleanup_tasks.add(task)
        task.add_done_callback(session._cleanup_tasks.discard)

    async def _writer_loop(self, session: _ClientSession) -> None:
        while True:
            item = await session.queue.get()
            if item is None:
                session.queue.task_done()
                break
            seq, serialized = item
            try:
                await asyncio.wait_for(
                    session.websocket.send_text(serialized),
                    timeout=self.send_timeout_seconds,
                )
                session.delivered_count += 1
                session.consecutive_drops = 0
                self._total_delivered += 1
                if seq is not None and seq > session.last_sent_seq:
                    session.last_sent_seq = seq
            except (asyncio.TimeoutError, Exception):
                session.queue.task_done()
                if not session.closed:
                    await self.disconnect(
                        session.client_id,
                        code=1011,
                        reason="WebSocket send failed or timed out",
                        close_socket=True,
                    )
                break
            else:
                session.queue.task_done()
