import type {
  ActivityEvent,
  CFDPresetId,
  ChangeModerationRequest,
  IncidentTask,
  RackNodeTelemetry,
  SolverTelemetrySnapshot,
  TelemetryConnector,
  TelemetryTimeseriesPoint,
  WarRoomMessage,
} from '@aether/shared-types';
import {
  EnterpriseWsClient,
  type EnterpriseWsClientOptions,
  type WebSocketLike,
  type WsConnectionState,
  type WsTelemetryEnvelope,
} from './EnterpriseWsClient';
import {
  IndexedDbPersistence,
  type IndexedDbPersistenceOptions,
  type OfflineOutboxEntry,
  type PersistedCfdSnapshot,
} from './IndexedDbPersistence';

export type AetherDataMode = 'demo' | 'enterprise';

export interface DataAdapterStatus {
  mode: AetherDataMode;
  connectionState: WsConnectionState;
  lastEventSeq: number;
  latencyMs: number | null;
  pendingOutboxCount: number;
  usingMemoryPersistence: boolean;
}

export type TelemetryAdapterEvent =
  | {
      kind: 'CLUSTER_STREAM';
      seq?: number;
      racks?: RackNodeTelemetry[];
      timeseriesPoint?: TelemetryTimeseriesPoint;
      activityEvent?: ActivityEvent;
    }
  | {
      kind: 'CFD_SNAPSHOT';
      seq?: number;
      snapshot: SolverTelemetrySnapshot;
    }
  | {
      kind: 'MODERATION_CR';
      seq?: number;
      changeRequest: ChangeModerationRequest;
    }
  | {
      kind: 'SRE_ALERT';
      seq?: number;
      task: IncidentTask;
    }
  | {
      kind: 'WARROOM_MESSAGE';
      seq?: number;
      message: WarRoomMessage;
    }
  | {
      kind: 'CONNECTORS_HEALTH';
      seq?: number;
      connectors: TelemetryConnector[];
    }
  | {
      kind: 'CONNECTION_STATE';
      state: WsConnectionState;
    };

export interface OutboxDispatchResult<T = unknown> {
  delivery: 'DELIVERED_LIVE' | 'DELIVERED_LOCAL' | 'QUEUED_OFFLINE';
  outboxEntry?: OfflineOutboxEntry<T>;
}

export interface IAetherDataAdapter {
  readonly mode: AetherDataMode;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getStatus(): Promise<DataAdapterStatus>;
  subscribeTelemetry(listener: (event: TelemetryAdapterEvent) => void): () => void;

  fetchRacks(): Promise<RackNodeTelemetry[]>;
  fetchTimeseries(): Promise<TelemetryTimeseriesPoint[]>;
  fetchActivityEvents(): Promise<ActivityEvent[]>;
  fetchChangeRequests(): Promise<ChangeModerationRequest[]>;
  fetchTasks(): Promise<IncidentTask[]>;
  fetchConnectors(): Promise<TelemetryConnector[]>;

  saveCfdSnapshot(
    presetId: CFDPresetId,
    snapshot: SolverTelemetrySnapshot,
    label?: string
  ): Promise<PersistedCfdSnapshot>;
  listCfdSnapshots(presetId?: CFDPresetId): Promise<PersistedCfdSnapshot[]>;
  deleteCfdSnapshot(id: string): Promise<void>;

  dispatchMutation<T = unknown>(type: string, payload: T): Promise<OutboxDispatchResult<T>>;
  flushOutbox(): Promise<number>;

  getCachedState<T = unknown>(key: string): Promise<T | null>;
  setCachedState<T = unknown>(key: string, value: T): Promise<void>;
}

export interface DataAdapterFactoryOptions {
  apiBaseUrl?: string;
  wsUrl?: string;
  demoTickIntervalMs?: number;
  persistence?: IndexedDbPersistence;
  persistenceOptions?: IndexedDbPersistenceOptions;
  wsClient?: EnterpriseWsClient;
  wsOptions?: Partial<Omit<EnterpriseWsClientOptions, 'url'>>;
  webSocketFactory?: (url: string) => WebSocketLike;
  fetchImpl?: typeof fetch;
}

const KV_LAST_EVENT_SEQ = 'telemetry:last_event_seq';
const KV_RACKS_CACHE = 'telemetry:racks_cache';
const KV_TIMESERIES_CACHE = 'telemetry:timeseries_cache';
const KV_ACTIVITY_CACHE = 'telemetry:activity_cache';
const KV_CRS_CACHE = 'telemetry:crs_cache';
const KV_TASKS_CACHE = 'telemetry:tasks_cache';
const KV_CONNECTORS_CACHE = 'telemetry:connectors_cache';

const DEFAULT_DEMO_RACKS: RackNodeTelemetry[] = [
  {
    rackId: 'A-04',
    hall: 'Hall-A',
    gridRow: 4,
    gridCol: 6,
    gpuModel: 'H100 SXM5',
    gpuCount: 64,
    utilizationPct: 86,
    powerDrawKw: 38.4,
    powerCapKw: 42,
    inletTempC: 22.1,
    exhaustTempC: 37.8,
    hbmTempC: 71,
    smClockMhz: 1965,
    throttleClass: 'NOMINAL',
    hourlyCostUsd: 168.4,
    keplerJoulesPerSec: 38400,
  },
  {
    rackId: 'B-14',
    hall: 'Hall-B (L-Wing)',
    gridRow: 15,
    gridCol: 17,
    gpuModel: 'B200 HGX',
    gpuCount: 64,
    utilizationPct: 98,
    powerDrawKw: 64.2,
    powerCapKw: 65,
    inletTempC: 29.8,
    exhaustTempC: 49.4,
    hbmTempC: 94,
    smClockMhz: 1420,
    throttleClass: 'CRITICAL_THERMAL_THROTTLE',
    hourlyCostUsd: 264.5,
    keplerJoulesPerSec: 64200,
  },
  {
    rackId: 'L-01',
    hall: 'Liquid-GB200',
    gridRow: 5,
    gridCol: 12,
    gpuModel: 'GB200 NVL72',
    gpuCount: 72,
    utilizationPct: 96,
    powerDrawKw: 128.4,
    powerCapKw: 132,
    inletTempC: 21.8,
    exhaustTempC: 33.4,
    hbmTempC: 64,
    smClockMhz: 2100,
    throttleClass: 'NOMINAL',
    hourlyCostUsd: 492.0,
    keplerJoulesPerSec: 128400,
  },
];

const DEFAULT_DEMO_CONNECTORS: TelemetryConnector[] = [
  {
    id: 'conn-dcgm',
    name: 'NVIDIA DCGM Exporter',
    protocol: 'gRPC / Prometheus',
    endpoint: 'dcgm-exporter.monitoring.svc:9400',
    status: 'SIMULATED',
    latencyMs: 12,
    enabled: true,
    metricsPerSec: 4200,
  },
  {
    id: 'conn-redfish',
    name: 'DMTF Redfish OOB BMC',
    protocol: 'HTTPS / Redfish v1',
    endpoint: 'https://redfish-gateway.dc-west.internal/redfish/v1',
    status: 'SIMULATED',
    latencyMs: 28,
    enabled: true,
    metricsPerSec: 860,
  },
];

abstract class BaseAetherDataAdapter implements IAetherDataAdapter {
  public abstract readonly mode: AetherDataMode;
  protected readonly persistence: IndexedDbPersistence;
  protected readonly listeners = new Set<(event: TelemetryAdapterEvent) => void>();

  constructor(persistence: IndexedDbPersistence) {
    this.persistence = persistence;
  }

  public abstract connect(): Promise<void>;
  public abstract disconnect(): Promise<void>;
  public abstract getStatus(): Promise<DataAdapterStatus>;
  public abstract fetchRacks(): Promise<RackNodeTelemetry[]>;
  public abstract fetchTimeseries(): Promise<TelemetryTimeseriesPoint[]>;
  public abstract fetchActivityEvents(): Promise<ActivityEvent[]>;
  public abstract fetchChangeRequests(): Promise<ChangeModerationRequest[]>;
  public abstract fetchTasks(): Promise<IncidentTask[]>;
  public abstract fetchConnectors(): Promise<TelemetryConnector[]>;
  public abstract dispatchMutation<T = unknown>(
    type: string,
    payload: T
  ): Promise<OutboxDispatchResult<T>>;
  public abstract flushOutbox(): Promise<number>;

  public subscribeTelemetry(listener: (event: TelemetryAdapterEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  protected emitEvent(event: TelemetryAdapterEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  public async saveCfdSnapshot(
    presetId: CFDPresetId,
    snapshot: SolverTelemetrySnapshot,
    label?: string
  ): Promise<PersistedCfdSnapshot> {
    return this.persistence.saveSnapshot(presetId, snapshot, { label });
  }

  public async listCfdSnapshots(presetId?: CFDPresetId): Promise<PersistedCfdSnapshot[]> {
    return this.persistence.listSnapshots(presetId);
  }

  public async deleteCfdSnapshot(id: string): Promise<void> {
    await this.persistence.deleteSnapshot(id);
  }

  public async getCachedState<T = unknown>(key: string): Promise<T | null> {
    return this.persistence.getKv<T>(key);
  }

  public async setCachedState<T = unknown>(key: string, value: T): Promise<void> {
    await this.persistence.setKv(key, value);
  }
}

/**
 * Autonomous simulation + IndexedDB-backed data adapter for Demo mode.
 */
export class DemoDataAdapter extends BaseAetherDataAdapter {
  public readonly mode: AetherDataMode = 'demo';
  private readonly tickIntervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private connectionState: WsConnectionState = 'IDLE';
  private seq = 0;

  constructor(persistence: IndexedDbPersistence, tickIntervalMs = 3800) {
    super(persistence);
    this.tickIntervalMs = tickIntervalMs;
  }

  public async connect(): Promise<void> {
    if (this.connectionState === 'OPEN') return;

    const storedSeq = await this.persistence.getKv<number>(KV_LAST_EVENT_SEQ);
    if (typeof storedSeq === 'number' && Number.isFinite(storedSeq)) {
      this.seq = storedSeq;
    }

    this.connectionState = 'OPEN';
    this.emitEvent({ kind: 'CONNECTION_STATE', state: 'OPEN' });

    if (this.tickIntervalMs > 0) {
      this.timer = setInterval(() => {
        void this.emitSimulatedTick();
      }, this.tickIntervalMs);
    }
  }

  public async disconnect(): Promise<void> {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.connectionState = 'CLOSED';
    this.emitEvent({ kind: 'CONNECTION_STATE', state: 'CLOSED' });
  }

  public async getStatus(): Promise<DataAdapterStatus> {
    const pending = await this.persistence.listOutbox('PENDING');
    return {
      mode: this.mode,
      connectionState: this.connectionState,
      lastEventSeq: this.seq,
      latencyMs: 0,
      pendingOutboxCount: pending.length,
      usingMemoryPersistence: this.persistence.isUsingMemoryFallback(),
    };
  }

  private async emitSimulatedTick(): Promise<void> {
    const racks = await this.fetchRacks();
    const jitter = () => (Math.random() - 0.5) * 1.1;
    const nextRacks: RackNodeTelemetry[] = racks.map((rack) => {
      const nextUtil = Math.max(55, Math.min(99, +(rack.utilizationPct + jitter() * 2).toFixed(1)));
      const nextPower = +(rack.powerCapKw * (nextUtil / 100) * 0.96).toFixed(1);
      const nextInlet = +(rack.inletTempC + jitter() * 0.35).toFixed(1);
      const nextExhaust = +(nextInlet + 11.5 + (nextPower / rack.powerCapKw) * 7.5).toFixed(1);
      return {
        ...rack,
        utilizationPct: nextUtil,
        powerDrawKw: nextPower,
        inletTempC: nextInlet,
        exhaustTempC: nextExhaust,
        keplerJoulesPerSec: Math.round(nextPower * 1000),
      };
    });

    const totalItKw = nextRacks.reduce((sum, r) => sum + r.powerDrawKw, 0);
    const coolKw = +(totalItKw * 0.185).toFixed(1);
    const peakTempC = +Math.max(...nextRacks.map((r) => r.exhaustTempC + 34.5)).toFixed(1);
    const pue = +((totalItKw + coolKw) / Math.max(totalItKw, 1)).toFixed(3);
    const now = new Date();
    const timeLabel = now.toTimeString().slice(0, 8);

    const timeseriesPoint: TelemetryTimeseriesPoint = {
      timeLabel,
      computeLoadKw: +totalItKw.toFixed(1),
      coolingOverheadKw: coolKw,
      peakTempC,
      pue,
      spendRateUsdHr: Math.round(nextRacks.reduce((sum, r) => sum + r.hourlyCostUsd, 0)),
      sciScoreGco2: Math.round(135 + Math.random() * 24),
    };

    this.seq += 1;
    await this.persistence.setKv(KV_RACKS_CACHE, nextRacks);
    await this.persistence.setKv(KV_LAST_EVENT_SEQ, this.seq);

    this.emitEvent({
      kind: 'CLUSTER_STREAM',
      seq: this.seq,
      racks: nextRacks,
      timeseriesPoint,
    });
  }

  public async fetchRacks(): Promise<RackNodeTelemetry[]> {
    const cached = await this.persistence.getKv<RackNodeTelemetry[]>(KV_RACKS_CACHE);
    return cached ?? DEFAULT_DEMO_RACKS;
  }

  public async fetchTimeseries(): Promise<TelemetryTimeseriesPoint[]> {
    return (await this.persistence.getKv<TelemetryTimeseriesPoint[]>(KV_TIMESERIES_CACHE)) ?? [];
  }

  public async fetchActivityEvents(): Promise<ActivityEvent[]> {
    return (await this.persistence.getKv<ActivityEvent[]>(KV_ACTIVITY_CACHE)) ?? [];
  }

  public async fetchChangeRequests(): Promise<ChangeModerationRequest[]> {
    return (await this.persistence.getKv<ChangeModerationRequest[]>(KV_CRS_CACHE)) ?? [];
  }

  public async fetchTasks(): Promise<IncidentTask[]> {
    return (await this.persistence.getKv<IncidentTask[]>(KV_TASKS_CACHE)) ?? [];
  }

  public async fetchConnectors(): Promise<TelemetryConnector[]> {
    return (await this.persistence.getKv<TelemetryConnector[]>(KV_CONNECTORS_CACHE)) ?? DEFAULT_DEMO_CONNECTORS;
  }

  public async dispatchMutation<T = unknown>(
    type: string,
    payload: T
  ): Promise<OutboxDispatchResult<T>> {
    await this.persistence.setKv(`demo:last_mutation:${type}`, {
      payload,
      appliedAtIso: new Date().toISOString(),
    });
    return { delivery: 'DELIVERED_LOCAL' };
  }

  public async flushOutbox(): Promise<number> {
    const pending = await this.persistence.listOutbox('PENDING');
    for (const entry of pending) {
      await this.persistence.updateOutboxStatus(entry.id, 'DISPATCHED');
    }
    return pending.length;
  }
}

/**
 * Enterprise Dual-Mode data adapter uniting:
 * - `EnterpriseWsClient` (backoff + jitter, heartbeat ping/pong, Last-Event-Seq replay)
 * - `IndexedDbPersistence` (kv_state cache, cfd_snapshots, offline_outbox auto-flush)
 */
export class EnterpriseDataAdapter extends BaseAetherDataAdapter {
  public readonly mode: AetherDataMode = 'enterprise';
  private readonly wsClient: EnterpriseWsClient;
  private readonly apiBaseUrl: string;
  private readonly fetchImpl?: typeof fetch;
  private unsubMessage: (() => void) | null = null;
  private unsubState: (() => void) | null = null;
  private flushingOutbox = false;

  constructor(
    persistence: IndexedDbPersistence,
    wsClient: EnterpriseWsClient,
    options?: { apiBaseUrl?: string; fetchImpl?: typeof fetch }
  ) {
    super(persistence);
    this.wsClient = wsClient;
    this.apiBaseUrl = (options?.apiBaseUrl ?? '').replace(/\/$/, '');
    this.fetchImpl =
      options?.fetchImpl ??
      (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
        ? globalThis.fetch.bind(globalThis)
        : undefined);
  }

  public async connect(): Promise<void> {
    const savedSeq = await this.persistence.getKv<number>(KV_LAST_EVENT_SEQ);
    if (typeof savedSeq === 'number' && Number.isFinite(savedSeq) && savedSeq > 0) {
      this.wsClient.setLastEventSeq(savedSeq);
    }

    if (!this.unsubState) {
      this.unsubState = this.wsClient.onStateChange((state) => {
        this.emitEvent({ kind: 'CONNECTION_STATE', state });
        if (state === 'OPEN') {
          void this.flushOutbox();
        }
      });
    }

    if (!this.unsubMessage) {
      this.unsubMessage = this.wsClient.onMessage((envelope) => {
        void this.handleIncomingEnvelope(envelope);
      });
    }

    this.wsClient.connect();
  }

  public async disconnect(): Promise<void> {
    this.unsubMessage?.();
    this.unsubMessage = null;
    this.unsubState?.();
    this.unsubState = null;
    this.wsClient.disconnect();
  }

  public async getStatus(): Promise<DataAdapterStatus> {
    const stats = this.wsClient.getStats();
    const pending = await this.persistence.listOutbox('PENDING');
    return {
      mode: this.mode,
      connectionState: stats.state,
      lastEventSeq: stats.lastEventSeq,
      latencyMs: stats.latencyMs,
      pendingOutboxCount: pending.length,
      usingMemoryPersistence: this.persistence.isUsingMemoryFallback(),
    };
  }

  private async handleIncomingEnvelope(envelope: WsTelemetryEnvelope): Promise<void> {
    if (typeof envelope.seq === 'number' && Number.isFinite(envelope.seq)) {
      await this.persistence.setKv(KV_LAST_EVENT_SEQ, envelope.seq);
    }

    switch (envelope.channel) {
      case 'cluster.stream': {
        const payload = (envelope.payload ?? {}) as {
          racks?: RackNodeTelemetry[];
          timeseriesPoint?: TelemetryTimeseriesPoint;
          activityEvent?: ActivityEvent;
        };
        if (payload.racks) {
          await this.persistence.setKv(KV_RACKS_CACHE, payload.racks);
        }
        this.emitEvent({
          kind: 'CLUSTER_STREAM',
          seq: envelope.seq,
          racks: payload.racks,
          timeseriesPoint: payload.timeseriesPoint,
          activityEvent: payload.activityEvent,
        });
        break;
      }
      case 'cfd.snapshot': {
        if (envelope.payload) {
          this.emitEvent({
            kind: 'CFD_SNAPSHOT',
            seq: envelope.seq,
            snapshot: envelope.payload as SolverTelemetrySnapshot,
          });
        }
        break;
      }
      case 'moderation.cr': {
        if (envelope.payload) {
          this.emitEvent({
            kind: 'MODERATION_CR',
            seq: envelope.seq,
            changeRequest: envelope.payload as ChangeModerationRequest,
          });
        }
        break;
      }
      case 'sre.alert': {
        if (envelope.payload) {
          this.emitEvent({
            kind: 'SRE_ALERT',
            seq: envelope.seq,
            task: envelope.payload as IncidentTask,
          });
        }
        break;
      }
      case 'warroom.message': {
        if (envelope.payload) {
          this.emitEvent({
            kind: 'WARROOM_MESSAGE',
            seq: envelope.seq,
            message: envelope.payload as WarRoomMessage,
          });
        }
        break;
      }
      case 'connectors.health': {
        if (Array.isArray(envelope.payload)) {
          const connectors = envelope.payload as TelemetryConnector[];
          await this.persistence.setKv(KV_CONNECTORS_CACHE, connectors);
          this.emitEvent({
            kind: 'CONNECTORS_HEALTH',
            seq: envelope.seq,
            connectors,
          });
        }
        break;
      }
      default:
        break;
    }
  }

  private async fetchWithCache<T>(path: string, cacheKey: string, fallbackValue: T): Promise<T> {
    if (this.fetchImpl) {
      try {
        const response = await this.fetchImpl(`${this.apiBaseUrl}${path}`);
        if (response.ok) {
          const data = (await response.json()) as T;
          await this.persistence.setKv(cacheKey, data);
          return data;
        }
      } catch {
        // Fall through to IndexedDB cached value when backend is unreachable
      }
    }

    const cached = await this.persistence.getKv<T>(cacheKey);
    return cached ?? fallbackValue;
  }

  public async fetchRacks(): Promise<RackNodeTelemetry[]> {
    return this.fetchWithCache<RackNodeTelemetry[]>('/api/v1/telemetry/racks', KV_RACKS_CACHE, []);
  }

  public async fetchTimeseries(): Promise<TelemetryTimeseriesPoint[]> {
    return this.fetchWithCache<TelemetryTimeseriesPoint[]>(
      '/api/v1/telemetry/timeseries',
      KV_TIMESERIES_CACHE,
      []
    );
  }

  public async fetchActivityEvents(): Promise<ActivityEvent[]> {
    return this.fetchWithCache<ActivityEvent[]>('/api/v1/activity/events', KV_ACTIVITY_CACHE, []);
  }

  public async fetchChangeRequests(): Promise<ChangeModerationRequest[]> {
    return this.fetchWithCache<ChangeModerationRequest[]>(
      '/api/v1/moderation/change-requests',
      KV_CRS_CACHE,
      []
    );
  }

  public async fetchTasks(): Promise<IncidentTask[]> {
    return this.fetchWithCache<IncidentTask[]>('/api/v1/sre/tasks', KV_TASKS_CACHE, []);
  }

  public async fetchConnectors(): Promise<TelemetryConnector[]> {
    return this.fetchWithCache<TelemetryConnector[]>(
      '/api/v1/telemetry/connectors',
      KV_CONNECTORS_CACHE,
      []
    );
  }

  public async dispatchMutation<T = unknown>(
    type: string,
    payload: T
  ): Promise<OutboxDispatchResult<T>> {
    const sent = this.wsClient.send({
      type,
      payload,
      timestampIso: new Date().toISOString(),
    });

    if (sent) {
      return { delivery: 'DELIVERED_LIVE' };
    }

    const outboxEntry = await this.persistence.enqueueOutbox(type, payload);
    return {
      delivery: 'QUEUED_OFFLINE',
      outboxEntry,
    };
  }

  public async flushOutbox(): Promise<number> {
    if (this.flushingOutbox) return 0;
    if (this.wsClient.getStats().state !== 'OPEN') return 0;

    this.flushingOutbox = true;
    let dispatchedCount = 0;

    try {
      const pending = await this.persistence.listOutbox('PENDING');
      for (const entry of pending) {
        const sent = this.wsClient.send({
          type: entry.type,
          payload: entry.payload,
          outboxId: entry.id,
          createdAtIso: entry.createdAtIso,
        });

        if (sent) {
          await this.persistence.updateOutboxStatus(entry.id, 'DISPATCHED');
          dispatchedCount += 1;
        } else {
          await this.persistence.updateOutboxStatus(entry.id, 'PENDING', {
            incrementRetry: true,
            lastError: 'WebSocket not ready during outbox flush',
          });
          break;
        }
      }
    } finally {
      this.flushingOutbox = false;
    }

    return dispatchedCount;
  }
}

function resolveDefaultWsUrl(): string {
  if (typeof globalThis !== 'undefined' && 'location' in globalThis && globalThis.location?.host) {
    const protocol = globalThis.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${globalThis.location.host}/ws/live`;
  }
  return 'ws://localhost:8000/ws/live';
}

/**
 * Dual-mode data adapter factory for AETHERFLOW (`demo` vs `enterprise`).
 */
export function createDataAdapter(
  mode: AetherDataMode,
  options: DataAdapterFactoryOptions = {}
): IAetherDataAdapter {
  const persistence =
    options.persistence ?? new IndexedDbPersistence(options.persistenceOptions);

  if (mode === 'demo') {
    return new DemoDataAdapter(persistence, options.demoTickIntervalMs);
  }

  const wsUrl = options.wsUrl ?? resolveDefaultWsUrl();
  const wsClient =
    options.wsClient ??
    new EnterpriseWsClient({
      url: wsUrl,
      webSocketFactory: options.webSocketFactory,
      onSeqUpdate: (seq) => {
        void persistence.setKv(KV_LAST_EVENT_SEQ, seq);
      },
      ...options.wsOptions,
    });

  return new EnterpriseDataAdapter(persistence, wsClient, {
    apiBaseUrl: options.apiBaseUrl,
    fetchImpl: options.fetchImpl,
  });
}
