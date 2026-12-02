from __future__ import annotations

import asyncio
import json
import unittest
from typing import Any

from pydantic import ValidationError

from app.schemas.contracts import (
    ActivityEvent,
    CanaryGateEvaluationRequest,
    CanaryGateEvaluationResponse,
    CduControlOutput,
    CFDPhysicsParams,
    CfdProgressPayload,
    CfdSnapshotCreate,
    CfdSnapshotRecord,
    ChangeModerationRequest,
    ClusterTelemetryStreamPayload,
    ConnectorHealthSummary,
    DataCenterThermalIndices,
    IncidentTask,
    IncidentTaskCreate,
    IncidentTaskUpdate,
    LiveActivityEventPayload,
    OtelGenAiSpan,
    RackNodeTelemetry,
    ResidualSample,
    SolverFieldStats,
    SolverTelemetrySnapshot,
    TelemetryConnector,
    TelemetryTimeseriesPoint,
    WarRoomAttachment,
    WarRoomChatPayload,
    WarRoomMessage,
    WarRoomThread,
    WsStreamEnvelope,
)
from app.ws.stream_hub import (
    BACKPRESSURE_CLOSE_CODE,
    CANONICAL_CHANNELS,
    WebSocketStreamHub,
    extract_last_event_seq,
)


class _FakeWebSocket:
    def __init__(
        self,
        *,
        headers: dict[str, str] | None = None,
        query_params: dict[str, str] | None = None,
        send_delay_s: float = 0.0,
        fail_on_send: bool = False,
    ) -> None:
        self._headers = headers or {}
        self._query_params = query_params or {}
        self.send_delay_s = send_delay_s
        self.fail_on_send = fail_on_send
        self.accepted = False
        self.closed = False
        self.close_code: int | None = None
        self.close_reason: str | None = None
        self.sent_frames: list[dict[str, Any]] = []
        self.send_gate: asyncio.Event | None = None

    @property
    def headers(self) -> dict[str, str]:
        return self._headers

    @property
    def query_params(self) -> dict[str, str]:
        return self._query_params

    async def accept(self, subprotocol: str | None = None) -> None:
        self.accepted = True

    async def send_text(self, data: str) -> None:
        if self.send_gate is not None:
            await self.send_gate.wait()
        if self.send_delay_s > 0:
            await asyncio.sleep(self.send_delay_s)
        if self.fail_on_send:
            raise RuntimeError("Simulated socket write failure")
        self.sent_frames.append(json.loads(data))

    async def close(self, code: int = 1000, reason: str | None = None) -> None:
        self.closed = True
        self.close_code = code
        self.close_reason = reason


class ContractsSchemasTests(unittest.TestCase):
    def test_telemetry_schemas_support_snake_and_camel_input(self) -> None:
        rack = RackNodeTelemetry.model_validate(
            {
                "rackId": "B-14",
                "hall": "Hall-B (L-Wing)",
                "gridRow": 15,
                "gridCol": 17,
                "gpuModel": "B200 HGX",
                "gpuCount": 64,
                "utilizationPct": 98.0,
                "powerDrawKw": 64.2,
                "powerCapKw": 65.0,
                "inletTempC": 29.8,
                "exhaustTempC": 49.4,
                "hbmTempC": 94.0,
                "smClockMhz": 1420.0,
                "throttleClass": "CRITICAL_THERMAL_THROTTLE",
                "hourlyCostUsd": 264.5,
                "keplerJoulesPerSec": 64200.0,
            }
        )
        self.assertEqual(rack.rack_id, "B-14")
        self.assertEqual(rack.throttle_class, "CRITICAL_THERMAL_THROTTLE")

        ts_point = TelemetryTimeseriesPoint(
            time_label="19:10:00",
            compute_load_kw=231.0,
            cooling_overhead_kw=42.7,
            peak_temp_c=83.9,
            pue=1.185,
            spend_rate_usd_hr=924.9,
            sci_score_gco2=142.0,
        )
        indices = DataCenterThermalIndices(
            rci_hi_pct=96.5,
            rci_lo_pct=98.2,
            rti_pct=99.1,
            rti_diagnosis="BALANCED",
            shi=0.14,
            rhi=0.86,
            pue=1.185,
            wue_liters_per_kwh=0.32,
            ashrae_class="A1",
            compliance_status="IDEAL",
        )
        cdu = CduControlOutput(
            dew_point_c=13.2,
            safe_min_supply_temp_c=15.7,
            computed_supply_temp_c=24.0,
            computed_return_temp_c=35.4,
            condensation_risk=False,
            primary_valve_opening_pct=62.5,
            pump_power_kw=4.8,
        )
        payload = ClusterTelemetryStreamPayload(
            racks=[rack],
            timeseries_point=ts_point,
            thermal_indices=indices,
            cdu=cdu,
        )
        self.assertEqual(len(payload.racks), 1)
        self.assertFalse(payload.cdu.condensation_risk)

        with self.assertRaises(ValidationError):
            CduControlOutput(
                dew_point_c=13.2,
                safe_min_supply_temp_c=15.7,
                computed_supply_temp_c=30.0,
                computed_return_temp_c=25.0,
                condensation_risk=False,
                primary_valve_opening_pct=50.0,
                pump_power_kw=3.0,
            )

    def test_cfd_snapshot_and_progress_validation(self) -> None:
        physics = CFDPhysicsParams(
            dx=0.1,
            dy=0.1,
            conductivity_or_gamma=10.0,
            density_rho=1.0,
            inlet_velocity_u=1.5,
            scheme="FVM_UPWIND",
        )
        snapshot = SolverTelemetrySnapshot(
            iteration=120,
            residual_l2=1.4e-7,
            residual_l_inf=3.2e-7,
            max_peclet=1.8,
            max_false_diffusion_ratio=0.04,
            converged=True,
            stats=SolverFieldStats(active_count=9, min=20.0, max=80.0, mean=45.0),
            scalar_field=[30.0] * 9,
            residual_history=[ResidualSample(iter=120, l2=1.4e-7, l_inf=3.2e-7)],
        )
        record = CfdSnapshotRecord(
            preset_id="dc-hall-b-live",
            title="Hall-B Baseline",
            author="Dr. Elena Vance",
            mesh_rows=3,
            mesh_cols=3,
            physics=physics,
            peak_scalar=80.0,
            mean_scalar=45.0,
            residual_l2=1.4e-7,
            scalar_field=[30.0] * 9,
            snapshot=snapshot,
        )
        self.assertEqual(len(record.scalar_field), 9)

        progress = CfdProgressPayload(
            job_id="cfd-job-01",
            preset_id="dc-hall-b-live",
            phase="SOLVING",
            iteration=60,
            total_iterations=120,
            progress_pct=50.0,
            residual_l2=0.0021,
        )
        self.assertEqual(progress.progress_pct, 50.0)

        with self.assertRaises(ValidationError):
            CfdSnapshotCreate(
                preset_id="dc-hall-b-live",
                title="Invalid Mesh Size",
                author="Tester",
                mesh_rows=3,
                mesh_cols=3,
                physics=physics,
                peak_scalar=80.0,
                mean_scalar=45.0,
                residual_l2=1e-6,
                scalar_field=[1.0, 2.0],
            )

    def test_change_request_task_warroom_and_connector_contracts(self) -> None:
        cr = ChangeModerationRequest(
            cr_code="CR-4091",
            title="Deploy 256x B200 training pods in Hall-B",
            category="AI_WORKLOAD_DEPLOY",
            author_name="Marcus Chen",
            author_role="ML Infra Lead",
            estimated_monthly_delta_usd=18450.0,
            predicted_max_temp_before_c=76.2,
            predicted_max_temp_after_c=83.6,
            predicted_rci_hi_before=96.4,
            predicted_rci_hi_after=88.1,
            dew_point_margin_c=5.8,
            blast_radius_gpus=256,
            risk_score=87,
            canary_gate_status="BLOCK_ROLLBACK",
        )
        self.assertEqual(cr.status, "PENDING")

        canary_req = CanaryGateEvaluationRequest(
            cr_code="CR-4091",
            delta_temp_c=7.4,
            rci_hi_after=88.1,
            dew_point_margin_c=5.8,
            blast_radius_gpus=256,
            monthly_cost_delta_usd=18450.0,
        )
        canary_resp = CanaryGateEvaluationResponse(
            cr_code=canary_req.cr_code,
            risk_score=87,
            canary_gate_status="BLOCK_ROLLBACK",
            argo_phase="Failed",
            auto_rollback_triggered=True,
            blocking_reasons=["risk_score 87 >= 70 threshold"],
        )
        self.assertTrue(canary_resp.auto_rollback_triggered)

        task_create = IncidentTaskCreate(
            title="Investigate Hall-B Rack B-14 HBM thermal throttle",
            category="THERMAL_ALERT",
            severity="P0",
            assignee="sre-oncall",
            linked_cell={"presetId": "dc-hall-b-live", "row": 15, "col": 17, "tempC": 84.5},
        )
        task = IncidentTask(**task_create.model_dump())
        task_patch = IncidentTaskUpdate(bucket="COMPLETED")
        self.assertEqual(task.linked_cell.row, 15)
        self.assertEqual(task_patch.bucket, "COMPLETED")

        msg = WarRoomMessage(
            thread_id="thr-hall-b",
            sender_id="aetherbot",
            sender_name="AetherBot SRE",
            sender_role="AETHERBOT_AI",
            content="RCI_HI dropped below 96% on Rack B-14; recommend CRAC boost +12%.",
            attachment=WarRoomAttachment(
                type="CFD_SNAPSHOT",
                label="Hall-B Thermal Hotspot",
                preset_id="dc-hall-b-live",
            ),
            otel_spans=[
                OtelGenAiSpan(
                    span_id="abcd1234",
                    name="gen_ai.execute_tool compute_five_dimensional_risk",
                    duration_ms=42.5,
                    status="OK",
                    attributes={"gen_ai.system": "aetherflow-aiops"},
                )
            ],
        )
        chat_payload = WarRoomChatPayload(thread_id="thr-hall-b", message=msg)
        thread = WarRoomThread(
            id="thr-hall-b",
            title="Hall-B Thermal Incident",
            subtitle="B200 Cluster",
            contact_name="AetherBot SRE",
            status="ai-agent",
        )
        self.assertEqual(chat_payload.message.otel_spans[0].status, "OK")
        self.assertEqual(thread.status, "ai-agent")

        with self.assertRaises(ValidationError):
            WarRoomChatPayload(thread_id="thr-hall-b")

        conn = TelemetryConnector(
            id="conn-dcgm",
            name="NVIDIA DCGM Exporter",
            protocol="gRPC / Prometheus",
            endpoint="dcgm-exporter.monitoring.svc:9400",
            status="CONNECTED",
            latency_ms=11.4,
            enabled=True,
            metrics_per_sec=4200.0,
        )
        summary = ConnectorHealthSummary(
            total=1,
            connected=1,
            degraded=0,
            simulated=0,
            disconnected=0,
            total_metrics_per_sec=4200.0,
            connectors=[conn],
        )
        self.assertEqual(summary.connected, 1)

        with self.assertRaises(ValidationError):
            TelemetryConnector(
                name="Bad Connector",
                protocol="Modbus TCP",
                endpoint="invalid endpoint with space",
            )

        live_act = LiveActivityEventPayload(
            event=ActivityEvent(
                kind="CFD_CONVERGED",
                title="Hall-B FVM mesh converged in 120 iterations",
                actor="sparse_solver",
            )
        )
        envelope = WsStreamEnvelope(channel="live.activity", seq=1, payload=live_act)
        self.assertEqual(envelope.channel, "live.activity")


class WebSocketStreamHubTests(unittest.IsolatedAsyncioTestCase):
    async def test_channel_routing_and_isolation(self) -> None:
        hub = WebSocketStreamHub()
        ws_cluster = _FakeWebSocket()
        ws_warroom = _FakeWebSocket()

        c1 = await hub.connect(ws_cluster, channels=["cluster.stream"])
        c2 = await hub.connect(ws_warroom, channels=["warroom.chat"])

        self.assertTrue(ws_cluster.accepted)
        self.assertEqual(hub.get_channel_subscribers("cluster.stream"), (c1,))
        self.assertEqual(hub.get_channel_subscribers("warroom.chat"), (c2,))

        await hub.publish("cluster.stream", {"peak_temp_c": 81.2}, event_type="telemetry")
        await hub.publish("cfd.progress", {"progress_pct": 50.0}, event_type="progress")
        await hub.publish("warroom.chat", {"content": "CRAC boost engaged"}, event_type="message")
        await hub.publish("live.activity", {"title": "CR-4091 blocked"}, event_type="activity")

        await asyncio.sleep(0.05)

        self.assertEqual(len(ws_cluster.sent_frames), 1)
        self.assertEqual(ws_cluster.sent_frames[0]["channel"], "cluster.stream")
        self.assertEqual(ws_cluster.sent_frames[0]["seq"], 1)

        self.assertEqual(len(ws_warroom.sent_frames), 1)
        self.assertEqual(ws_warroom.sent_frames[0]["channel"], "warroom.chat")
        self.assertEqual(ws_warroom.sent_frames[0]["seq"], 3)

        with self.assertRaises(ValueError):
            await hub.publish("unknown.channel", {})

        await hub.shutdown()

    async def test_circular_replay_buffer_and_last_event_seq_dedup(self) -> None:
        hub = WebSocketStreamHub(replay_buffer_size=3)

        # Publica 5 eventos em cluster.stream (buffer retém apenas seq 3, 4, 5)
        for idx in range(1, 6):
            await hub.publish("cluster.stream", {"tick": idx})

        # Publica 1 evento em live.activity (seq 6)
        await hub.publish("live.activity", {"title": "Alert"})

        # Reconexão via header Last-Event-Seq = 3 -> deve receber seq 4, 5, 6 + system.replay
        ws_reconnect = _FakeWebSocket(headers={"Last-Event-Seq": "3"})
        self.assertEqual(extract_last_event_seq(ws_reconnect), 3)

        cid = await hub.connect(ws_reconnect, channels=CANONICAL_CHANNELS)
        await asyncio.sleep(0.05)

        data_frames = [f for f in ws_reconnect.sent_frames if f["channel"] != "system.replay"]
        replay_summaries = [f for f in ws_reconnect.sent_frames if f["channel"] == "system.replay"]

        self.assertEqual([f["seq"] for f in data_frames], [4, 5, 6])
        self.assertEqual(len(replay_summaries), 1)
        self.assertEqual(replay_summaries[0]["payload"]["count"], 3)
        self.assertFalse(replay_summaries[0]["payload"]["gapDetected"])

        # Handshake JSON subsequente com mesmo Last-Event-Seq não deve duplicar frames já enviados
        await hub.handle_client_message(
            cid,
            json.dumps(
                {
                    "type": "replay",
                    "channel": "system.replay",
                    "headers": {"Last-Event-Seq": "3"},
                    "lastEventSeq": 3,
                }
            ),
        )
        await asyncio.sleep(0.05)
        data_frames_after = [f for f in ws_reconnect.sent_frames if f["channel"] != "system.replay"]
        self.assertEqual([f["seq"] for f in data_frames_after], [4, 5, 6])

        # Cliente atrasado pedindo seq=1 quando seq 1 e 2 já foram evictados detecta gap
        ws_stale = _FakeWebSocket(query_params={"last_event_seq": "1"})
        await hub.connect(ws_stale, channels=["cluster.stream"])
        await asyncio.sleep(0.05)

        stale_summaries = [f for f in ws_stale.sent_frames if f["channel"] == "system.replay"]
        self.assertEqual(len(stale_summaries), 1)
        self.assertTrue(stale_summaries[0]["payload"]["gapDetected"])
        self.assertEqual(stale_summaries[0]["payload"]["oldestAvailableSeq"], 3)

        await hub.shutdown()

    async def test_ping_pong_and_dynamic_subscribe_control_frames(self) -> None:
        hub = WebSocketStreamHub()
        ws = _FakeWebSocket()
        cid = await hub.connect(ws, channels=["cluster.stream"])

        await hub.handle_client_message(cid, {"type": "ping", "channel": "system.ping", "ts": 123456})
        await hub.handle_client_message(
            cid,
            {"type": "subscribe", "commandId": "cmd-1", "channels": ["live.activity"]},
        )
        await asyncio.sleep(0.05)

        self.assertEqual(ws.sent_frames[0]["channel"], "system.pong")
        self.assertEqual(ws.sent_frames[0]["ts"], 123456)
        self.assertEqual(ws.sent_frames[1]["channel"], "system.ack")
        self.assertEqual(ws.sent_frames[1]["payload"]["status"], "ok")
        self.assertIn("live.activity", ws.sent_frames[1]["payload"]["channels"])

        await hub.shutdown()

    async def test_backpressure_drop_oldest_isolates_slow_consumer(self) -> None:
        hub = WebSocketStreamHub(
            max_queue_size=2,
            backpressure_policy="drop_oldest",
            max_consecutive_drops=None,
        )
        ws_fast = _FakeWebSocket()
        ws_slow = _FakeWebSocket()
        ws_slow.send_gate = asyncio.Event()

        fast_id = await hub.connect(ws_fast, channels=["cluster.stream"])
        slow_id = await hub.connect(ws_slow, channels=["cluster.stream"])

        # Envia primeiro evento e espera writer do slow travar no send_gate
        await hub.publish("cluster.stream", {"n": 1})
        await asyncio.sleep(0.03)

        # Publica mais 4 eventos cedendo ao event loop para o fast consumer drenar normalmente,
        # enquanto o slow consumer permanece travado no send_gate com fila max_queue_size=2.
        for n in (2, 3, 4, 5):
            await hub.publish("cluster.stream", {"n": n})
            await asyncio.sleep(0.01)

        await asyncio.sleep(0.03)
        # Fast consumer recebeu todos os 5 sem qualquer bloqueio
        self.assertEqual([f["payload"]["n"] for f in ws_fast.sent_frames], [1, 2, 3, 4, 5])

        slow_stats = hub.get_client_stats(slow_id)
        self.assertIsNotNone(slow_stats)
        assert slow_stats is not None
        self.assertEqual(slow_stats.dropped_count, 2)

        # Libera o slow consumer e verifica que recebeu 1 (em voo) + 4 e 5 (mais recentes preservados)
        ws_slow.send_gate.set()
        await asyncio.sleep(0.05)
        self.assertEqual([f["payload"]["n"] for f in ws_slow.sent_frames], [1, 4, 5])
        self.assertEqual(hub.get_client_stats(fast_id).dropped_count, 0)  # type: ignore[union-attr]

        await hub.shutdown()

    async def test_backpressure_disconnect_policy_evicts_slow_consumer(self) -> None:
        hub = WebSocketStreamHub(
            max_queue_size=1,
            backpressure_policy="disconnect",
        )
        ws_slow = _FakeWebSocket()
        ws_slow.send_gate = asyncio.Event()

        slow_id = await hub.connect(ws_slow, channels=["cfd.progress"])
        await hub.publish("cfd.progress", {"iter": 1})
        await asyncio.sleep(0.02)

        # Enche fila (1) e transborda (2) -> dispara desconexão por backpressure
        await hub.publish("cfd.progress", {"iter": 2})
        await hub.publish("cfd.progress", {"iter": 3})

        ws_slow.send_gate.set()
        await asyncio.sleep(0.05)

        self.assertTrue(ws_slow.closed)
        self.assertEqual(ws_slow.close_code, BACKPRESSURE_CLOSE_CODE)
        self.assertIsNone(hub.get_client_stats(slow_id))
        self.assertGreaterEqual(hub.get_metrics().total_backpressure_disconnects, 1)

        await hub.shutdown()

    async def test_backpressure_max_consecutive_drops_and_send_timeout(self) -> None:
        hub = WebSocketStreamHub(
            max_queue_size=1,
            backpressure_policy="drop_oldest",
            max_consecutive_drops=3,
            send_timeout_seconds=0.1,
        )
        ws_stalled = _FakeWebSocket()
        ws_stalled.send_gate = asyncio.Event()
        stalled_id = await hub.connect(ws_stalled, channels=["live.activity"])

        await hub.publish("live.activity", {"n": 1})
        await asyncio.sleep(0.01)
        # 1a publicação pós-trava entra na fila; 2a, 3a e 4a geram 3 drops consecutivos -> desconexão
        for n in (2, 3, 4, 5):
            await hub.publish("live.activity", {"n": n})

        ws_stalled.send_gate.set()
        await asyncio.sleep(0.05)

        self.assertTrue(ws_stalled.closed)
        self.assertEqual(ws_stalled.close_code, BACKPRESSURE_CLOSE_CODE)
        self.assertIsNone(hub.get_client_stats(stalled_id))

        # Agora testa timeout de envio em socket travado
        ws_hung = _FakeWebSocket(send_delay_s=0.5)
        hung_id = await hub.connect(ws_hung, channels=["cluster.stream"])
        await hub.publish("cluster.stream", {"n": 99})
        await asyncio.sleep(0.2)

        self.assertTrue(ws_hung.closed)
        self.assertEqual(ws_hung.close_code, 1011)
        self.assertIsNone(hub.get_client_stats(hung_id))

        await hub.shutdown()


if __name__ == "__main__":
    unittest.main()
