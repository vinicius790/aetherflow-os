import type {
  ActivityEvent,
  ChangeModerationRequest,
  IncidentTask,
  RackNodeTelemetry,
  SolverTelemetrySnapshot,
  TelemetryConnector,
  TelemetryTimeseriesPoint,
  WarRoomMessage,
} from '@aether/shared-types';

export type WsConnectionState =
  | 'IDLE'
  | 'CONNECTING'
  | 'OPEN'
  | 'RECONNECTING'
  | 'CLOSED';

export type WsTelemetryChannel =
  | 'cluster.stream'
  | 'cfd.snapshot'
  | 'sre.alert'
  | 'finops.delta'
  | 'moderation.cr'
  | 'warroom.message'
  | 'connectors.health'
  | 'system.pong'
  | 'system.replay'
  | 'system.ack';

export interface ClusterStreamPayload {
  racks?: RackNodeTelemetry[];
  timeseriesPoint?: TelemetryTimeseriesPoint;
  activityEvent?: ActivityEvent;
}

export type WsChannelPayloadMap = {
  'cluster.stream': ClusterStreamPayload;
  'cfd.snapshot': SolverTelemetrySnapshot;
  'sre.alert': IncidentTask;
  'finops.delta': { spendRateUsdHr: number; sciScoreGco2: number; pue: number };
  'moderation.cr': ChangeModerationRequest;
  'warroom.message': WarRoomMessage;
  'connectors.health': TelemetryConnector[];
  'system.pong': { ts?: number; serverTs?: number };
  'system.replay': { replayedFromSeq: number; count: number };
  'system.ack': { commandId?: string; status: 'ok' | 'error'; message?: string };
};

export interface WsTelemetryEnvelope<
  C extends WsTelemetryChannel = WsTelemetryChannel,
  T = C extends keyof WsChannelPayloadMap ? WsChannelPayloadMap[C] : unknown,
> {
  seq?: number;
  channel: C | string;
  type?: string;
  timestampIso?: string;
  payload?: T;
  ts?: number;
  status?: string;
}

export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent<string>) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface EnterpriseWsClientOptions {
  url: string;
  initialLastEventSeq?: number;
  initialReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  backoffMultiplier?: number;
  jitterRatio?: number;
  maxReconnectAttempts?: number;
  heartbeatIntervalMs?: number;
  heartbeatTimeoutMs?: number;
  deduplicateSeq?: boolean;
  onSeqUpdate?: (seq: number) => void;
  webSocketFactory?: (url: string) => WebSocketLike;
  randomFn?: () => number;
}

export interface EnterpriseWsStats {
  state: WsConnectionState;
  reconnectAttempt: number;
  lastEventSeq: number;
  latencyMs: number | null;
  messagesReceived: number;
  messagesSent: number;
}

const WS_READY_STATE_OPEN = 1;

/**
 * Computes exponential backoff delay with symmetric jitter:
 * base = min(maxDelay, initialDelay * multiplier^attempt)
 * jittered = base * (1 + (rand*2 - 1) * jitterRatio)
 */
export function computeExponentialBackoffWithJitter(
  attempt: number,
  options: {
    initialDelayMs: number;
    maxDelayMs: number;
    multiplier: number;
    jitterRatio: number;
    randomFn?: () => number;
  }
): number {
  const safeAttempt = Math.max(0, attempt);
  const exponential = options.initialDelayMs * Math.pow(options.multiplier, safeAttempt);
  const capped = Math.min(options.maxDelayMs, exponential);
  const rand = (options.randomFn ?? Math.random)();
  const clampedJitter = Math.max(0, Math.min(1, options.jitterRatio));
  const jitterOffset = (rand * 2 - 1) * capped * clampedJitter;
  return Math.max(50, Math.round(capped + jitterOffset));
}

/**
 * Enterprise WebSocket client supporting:
 * - Exponential backoff + jitter reconnection
 * - Heartbeat ping/pong with RTT measurement and stale-socket watchdog
 * - `Last-Event-Seq` replay handshake & monotonic sequence deduplication
 */
export class EnterpriseWsClient {
  private readonly url: string;
  private readonly initialReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly backoffMultiplier: number;
  private readonly jitterRatio: number;
  private readonly maxReconnectAttempts: number;
  private readonly heartbeatIntervalMs: number;
  private readonly heartbeatTimeoutMs: number;
  private readonly deduplicateSeq: boolean;
  private readonly onSeqUpdate?: (seq: number) => void;
  private readonly webSocketFactory: (url: string) => WebSocketLike;
  private readonly randomFn: () => number;

  private socket: WebSocketLike | null = null;
  private state: WsConnectionState = 'IDLE';
  private manualClose = false;
  private reconnectAttempt = 0;
  private lastEventSeq: number;
  private latencyMs: number | null = null;
  private messagesReceived = 0;
  private messagesSent = 0;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingPingSentAt: number | null = null;

  private readonly messageListeners = new Set<(envelope: WsTelemetryEnvelope) => void>();
  private readonly stateListeners = new Set<(state: WsConnectionState) => void>();
  private readonly errorListeners = new Set<(error: Error) => void>();

  constructor(options: EnterpriseWsClientOptions) {
    this.url = options.url;
    this.lastEventSeq = options.initialLastEventSeq ?? 0;
    this.initialReconnectDelayMs = options.initialReconnectDelayMs ?? 500;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 30_000;
    this.backoffMultiplier = options.backoffMultiplier ?? 2;
    this.jitterRatio = options.jitterRatio ?? 0.3;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? Number.POSITIVE_INFINITY;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 15_000;
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 5_000;
    this.deduplicateSeq = options.deduplicateSeq ?? true;
    this.onSeqUpdate = options.onSeqUpdate;
    this.randomFn = options.randomFn ?? Math.random;
    this.webSocketFactory =
      options.webSocketFactory ??
      ((targetUrl: string) => {
        if (typeof globalThis === 'undefined' || typeof globalThis.WebSocket !== 'function') {
          throw new Error('Global WebSocket is unavailable in the current runtime.');
        }
        return new globalThis.WebSocket(targetUrl) as unknown as WebSocketLike;
      });
  }

  public getStats(): EnterpriseWsStats {
    return {
      state: this.state,
      reconnectAttempt: this.reconnectAttempt,
      lastEventSeq: this.lastEventSeq,
      latencyMs: this.latencyMs,
      messagesReceived: this.messagesReceived,
      messagesSent: this.messagesSent,
    };
  }

  public getLastEventSeq(): number {
    return this.lastEventSeq;
  }

  public setLastEventSeq(seq: number): void {
    if (Number.isFinite(seq) && seq > this.lastEventSeq) {
      this.lastEventSeq = seq;
      this.onSeqUpdate?.(seq);
    }
  }

  public onMessage(listener: (envelope: WsTelemetryEnvelope) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  public onStateChange(listener: (state: WsConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public onError(listener: (error: Error) => void): () => void {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  public connect(): void {
    if (this.state === 'OPEN' || this.state === 'CONNECTING') {
      return;
    }

    this.manualClose = false;
    this.clearReconnectTimer();
    this.openSocket(this.reconnectAttempt > 0 ? 'RECONNECTING' : 'CONNECTING');
  }

  public disconnect(code = 1000, reason = 'Client disconnect'): void {
    this.manualClose = true;
    this.clearAllTimers();
    if (this.socket) {
      try {
        this.socket.onopen = null;
        this.socket.onclose = null;
        this.socket.onerror = null;
        this.socket.onmessage = null;
        this.socket.close(code, reason);
      } catch {
        // Ignore close errors during teardown
      }
      this.socket = null;
    }
    this.reconnectAttempt = 0;
    this.setState('CLOSED');
  }

  public send(payload: unknown): boolean {
    if (!this.socket || this.socket.readyState !== WS_READY_STATE_OPEN) {
      return false;
    }

    try {
      const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
      this.socket.send(serialized);
      this.messagesSent += 1;
      return true;
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)));
      return false;
    }
  }

  private buildConnectionUrl(): string {
    if (this.lastEventSeq <= 0) {
      return this.url;
    }
    const separator = this.url.includes('?') ? '&' : '?';
    return `${this.url}${separator}last_event_seq=${encodeURIComponent(String(this.lastEventSeq))}`;
  }

  private openSocket(initialState: WsConnectionState): void {
    this.setState(initialState);
    let ws: WebSocketLike;

    try {
      ws = this.webSocketFactory(this.buildConnectionUrl());
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)));
      this.scheduleReconnect();
      return;
    }

    this.socket = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.setState('OPEN');
      this.sendReplayHandshake();
      this.startHeartbeat();
    };

    ws.onmessage = (event) => {
      this.handleRawMessage(event.data);
    };

    ws.onerror = () => {
      this.emitError(new Error(`EnterpriseWsClient socket error on ${this.url}`));
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      this.socket = null;
      if (!this.manualClose) {
        this.scheduleReconnect();
      } else {
        this.setState('CLOSED');
      }
    };
  }

  private sendReplayHandshake(): void {
    this.send({
      type: 'replay',
      channel: 'system.replay',
      headers: {
        'Last-Event-Seq': String(this.lastEventSeq),
      },
      lastEventSeq: this.lastEventSeq,
      timestampIso: new Date().toISOString(),
    });
  }

  private handleRawMessage(raw: string): void {
    let parsed: WsTelemetryEnvelope;
    try {
      parsed = JSON.parse(raw) as WsTelemetryEnvelope;
    } catch {
      this.emitError(new Error('Failed to parse incoming WebSocket JSON frame.'));
      return;
    }

    const isPong =
      parsed.type === 'pong' ||
      parsed.channel === 'system.pong' ||
      parsed.type === 'system.pong';

    if (isPong) {
      this.handlePong(parsed);
      return;
    }

    if (typeof parsed.seq === 'number' && Number.isFinite(parsed.seq)) {
      if (this.deduplicateSeq && parsed.seq <= this.lastEventSeq) {
        return;
      }
      if (parsed.seq > this.lastEventSeq) {
        this.lastEventSeq = parsed.seq;
        this.onSeqUpdate?.(parsed.seq);
      }
    }

    this.messagesReceived += 1;
    for (const listener of this.messageListeners) {
      listener(parsed);
    }
  }

  private handlePong(envelope: WsTelemetryEnvelope): void {
    this.clearPongTimeout();
    const sentAt = this.pendingPingSentAt ?? envelope.ts ?? null;
    if (sentAt !== null) {
      this.latencyMs = Math.max(0, Date.now() - sentAt);
      this.pendingPingSentAt = null;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    if (this.heartbeatIntervalMs <= 0) return;

    this.heartbeatTimer = setInterval(() => {
      if (!this.socket || this.socket.readyState !== WS_READY_STATE_OPEN) {
        return;
      }

      const now = Date.now();
      this.pendingPingSentAt = now;
      const sent = this.send({
        type: 'ping',
        channel: 'system.ping',
        ts: now,
        lastEventSeq: this.lastEventSeq,
      });

      if (!sent) return;

      this.clearPongTimeout();
      this.pongTimeoutTimer = setTimeout(() => {
        this.emitError(new Error('WebSocket heartbeat pong timeout; forcing reconnect.'));
        if (this.socket) {
          try {
            this.socket.close(4000, 'Heartbeat pong timeout');
          } catch {
            // Force close handler path if close throws
            this.stopHeartbeat();
            this.socket = null;
            if (!this.manualClose) {
              this.scheduleReconnect();
            }
          }
        }
      }, this.heartbeatTimeoutMs);
    }, this.heartbeatIntervalMs);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.clearPongTimeout();
    this.pendingPingSentAt = null;
  }

  private clearPongTimeout(): void {
    if (this.pongTimeoutTimer !== null) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.manualClose) return;
    if (this.reconnectAttempt >= this.maxReconnectAttempts) {
      this.setState('CLOSED');
      this.emitError(
        new Error(`EnterpriseWsClient exhausted maxReconnectAttempts (${this.maxReconnectAttempts}).`)
      );
      return;
    }

    this.clearReconnectTimer();
    const delayMs = computeExponentialBackoffWithJitter(this.reconnectAttempt, {
      initialDelayMs: this.initialReconnectDelayMs,
      maxDelayMs: this.maxReconnectDelayMs,
      multiplier: this.backoffMultiplier,
      jitterRatio: this.jitterRatio,
      randomFn: this.randomFn,
    });
    this.reconnectAttempt += 1;
    this.setState('RECONNECTING');

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClose) {
        this.openSocket('RECONNECTING');
      }
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearReconnectTimer();
    this.stopHeartbeat();
  }

  private setState(nextState: WsConnectionState): void {
    if (this.state === nextState) return;
    this.state = nextState;
    for (const listener of this.stateListeners) {
      listener(nextState);
    }
  }

  private emitError(error: Error): void {
    for (const listener of this.errorListeners) {
      listener(error);
    }
  }
}
