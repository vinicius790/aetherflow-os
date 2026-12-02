import type {
  ActivityEvent,
  RackNodeTelemetry,
  TelemetryTimeseriesPoint,
} from '@aether/shared-types';

/**
 * Physical & electrical characteristics per GPU rack architecture.
 */
export interface GpuRackPhysicsProfile {
  readonly gpuModel: RackNodeTelemetry['gpuModel'];
  readonly idlePowerFraction: number;
  readonly dvfsPowerExponent: number;
  readonly thermalResistanceCPerKw: number;
  readonly exhaustDeltaCPerKw: number;
  readonly hbmJunctionOffsetC: number;
  readonly thermalTauSec: number;
  readonly nominalBoostClockMhz: number;
  readonly powerCapClockMhz: number;
  readonly criticalHbmTempC: number;
  readonly meanReversionUtilPct: number;
  readonly baseInletTempC: number;
}

export const GPU_RACK_PHYSICS_PROFILES: Record<
  RackNodeTelemetry['gpuModel'],
  GpuRackPhysicsProfile
> = {
  'H100 SXM5': {
    gpuModel: 'H100 SXM5',
    idlePowerFraction: 0.18,
    dvfsPowerExponent: 1.18,
    thermalResistanceCPerKw: 1.18,
    exhaustDeltaCPerKw: 0.42,
    hbmJunctionOffsetC: 11.5,
    thermalTauSec: 18,
    nominalBoostClockMhz: 1980,
    powerCapClockMhz: 1875,
    criticalHbmTempC: 89,
    meanReversionUtilPct: 84,
    baseInletTempC: 22.5,
  },
  'B200 HGX': {
    gpuModel: 'B200 HGX',
    idlePowerFraction: 0.19,
    dvfsPowerExponent: 1.22,
    thermalResistanceCPerKw: 0.89,
    exhaustDeltaCPerKw: 0.31,
    hbmJunctionOffsetC: 10.5,
    thermalTauSec: 15,
    nominalBoostClockMhz: 1950,
    powerCapClockMhz: 1810,
    criticalHbmTempC: 91,
    meanReversionUtilPct: 93,
    baseInletTempC: 26.8,
  },
  'GB200 NVL72': {
    gpuModel: 'GB200 NVL72',
    idlePowerFraction: 0.21,
    dvfsPowerExponent: 1.14,
    thermalResistanceCPerKw: 0.28,
    exhaustDeltaCPerKw: 0.09,
    hbmJunctionOffsetC: 6.8,
    thermalTauSec: 12,
    nominalBoostClockMhz: 2100,
    powerCapClockMhz: 2010,
    criticalHbmTempC: 85,
    meanReversionUtilPct: 95,
    baseInletTempC: 21.5,
  },
};

export const DEFAULT_DEMO_RACKS: readonly RackNodeTelemetry[] = [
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
    hbmTempC: 71.0,
    smClockMhz: 1965,
    throttleClass: 'NOMINAL',
    hourlyCostUsd: 168.4,
    keplerJoulesPerSec: 38400,
  },
  {
    rackId: 'B-11',
    hall: 'Hall-B (L-Wing)',
    gridRow: 14,
    gridCol: 11,
    gpuModel: 'H100 SXM5',
    gpuCount: 64,
    utilizationPct: 92,
    powerDrawKw: 41.2,
    powerCapKw: 42,
    inletTempC: 25.4,
    exhaustTempC: 42.6,
    hbmTempC: 79.0,
    smClockMhz: 1890,
    throttleClass: 'INTENTIONAL_POWER_CAP',
    hourlyCostUsd: 184.0,
    keplerJoulesPerSec: 41200,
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
    hbmTempC: 94.0,
    smClockMhz: 1420,
    throttleClass: 'CRITICAL_THERMAL_THROTTLE',
    hourlyCostUsd: 264.5,
    keplerJoulesPerSec: 64200,
  },
  {
    rackId: 'B-16',
    hall: 'Hall-B (L-Wing)',
    gridRow: 15,
    gridCol: 20,
    gpuModel: 'H100 SXM5',
    gpuCount: 64,
    utilizationPct: 89,
    powerDrawKw: 39.8,
    powerCapKw: 42,
    inletTempC: 26.8,
    exhaustTempC: 44.1,
    hbmTempC: 82.0,
    smClockMhz: 1860,
    throttleClass: 'INTENTIONAL_POWER_CAP',
    hourlyCostUsd: 176.0,
    keplerJoulesPerSec: 39800,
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
    hbmTempC: 64.0,
    smClockMhz: 2100,
    throttleClass: 'NOMINAL',
    hourlyCostUsd: 492.0,
    keplerJoulesPerSec: 128400,
  },
  {
    rackId: 'C-08',
    hall: 'Hall-C',
    gridRow: 5,
    gridCol: 10,
    gpuModel: 'H100 SXM5',
    gpuCount: 64,
    utilizationPct: 79,
    powerDrawKw: 34.6,
    powerCapKw: 42,
    inletTempC: 20.6,
    exhaustTempC: 35.1,
    hbmTempC: 68.0,
    smClockMhz: 1980,
    throttleClass: 'NOMINAL',
    hourlyCostUsd: 152.2,
    keplerJoulesPerSec: 34600,
  },
];

export interface DemoTelemetryConfig {
  /** Simulation step duration in seconds (affects thermal inertia and Kepler Joules integration). */
  dtSec: number;
  /** Hall ambient baseline temperature (°C). */
  ambientTempC: number;
  /** Cooling effectiveness factor (1.0 = nominal, >1.0 = stronger CRAC/CDU cooling). */
  coolingEfficiencyFactor: number;
  /** Global workload multiplier applied to target CUDA utilization (1.0 = nominal). */
  workloadIntensity: number;
  /** Grid carbon intensity in gCO2eq/kWh for ISO 21031 SCI scoring. */
  gridCarbonIntensityGco2PerKwh: number;
  /** Optional PRNG seed for reproducible deterministic simulations. */
  seed?: number;
}

export interface DemoTelemetrySnapshot {
  tickIndex: number;
  timestampIso: string;
  racks: RackNodeTelemetry[];
  timeseriesPoint: TelemetryTimeseriesPoint;
  totalComputeKw: number;
  totalCoolingKw: number;
  totalPowerWatts: number;
  totalKeplerJoulesPerSec: number;
  cumulativeKeplerJoules: number;
  avgHbmTempC: number;
  maxHbmTempC: number;
  throttledRackIds: string[];
  emittedEvents: ActivityEvent[];
}

export type DemoTelemetryWorkerRequest =
  | {
      type: 'INIT';
      racks?: RackNodeTelemetry[];
      config?: Partial<DemoTelemetryConfig>;
    }
  | { type: 'START'; intervalMs?: number }
  | { type: 'STOP' }
  | { type: 'TICK'; dtSec?: number }
  | { type: 'UPDATE_CONFIG'; config: Partial<DemoTelemetryConfig> }
  | { type: 'INJECT_BURST'; rackId?: string; utilizationDeltaPct: number; durationTicks?: number }
  | { type: 'RESET' };

export type DemoTelemetryWorkerResponse =
  | { type: 'READY'; snapshot: DemoTelemetrySnapshot }
  | { type: 'TELEMETRY_TICK'; snapshot: DemoTelemetrySnapshot }
  | { type: 'STATUS'; running: boolean; intervalMs: number }
  | { type: 'ERROR'; message: string };

const DEFAULT_CONFIG: DemoTelemetryConfig = {
  dtSec: 2.0,
  ambientTempC: 24.5,
  coolingEfficiencyFactor: 1.0,
  workloadIntensity: 1.0,
  gridCarbonIntensityGco2PerKwh: 245,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Mulberry32 deterministic PRNG for reproducible telemetry tests.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Box-Muller standard normal N(0, 1) sample.
 */
function sampleGaussian(rand: () => number): number {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Computes correlated physical telemetry for a single rack:
 * CUDA Utilization (%) -> Power Draw (kW / W) -> HBM3e & Exhaust Temp (°C) -> Kepler Energy (J/s).
 */
export function stepRackTelemetry(
  rack: RackNodeTelemetry,
  config: DemoTelemetryConfig,
  rand: () => number,
  utilizationBurstOffsetPct = 0
): RackNodeTelemetry {
  const profile = GPU_RACK_PHYSICS_PROFILES[rack.gpuModel];
  const dt = Math.max(0.1, config.dtSec);
  const coolingEff = Math.max(0.5, config.coolingEfficiencyFactor);

  // 1. Stochastic CUDA Utilization (Ornstein-Uhlenbeck mean-reverting process)
  const targetUtil = clamp(
    profile.meanReversionUtilPct * config.workloadIntensity + utilizationBurstOffsetPct,
    12,
    99.5
  );
  const theta = 0.22; // reversion rate (1/s)
  const sigma = 2.6; // stochastic volatility (% / sqrt(s))
  const ouStep =
    theta * (targetUtil - rack.utilizationPct) * dt +
    sigma * Math.sqrt(dt) * sampleGaussian(rand);
  const nextUtilPct = roundTo(clamp(rack.utilizationPct + ouStep, 8, 99.8), 1);

  // 2. CUDA Utilization -> Electrical Power Draw (kW & Watts) via DVFS power curve
  const utilNorm = nextUtilPct / 100;
  const activeFraction =
    profile.idlePowerFraction +
    (1 - profile.idlePowerFraction) * Math.pow(utilNorm, profile.dvfsPowerExponent);
  const powerNoiseKw = sampleGaussian(rand) * (rack.powerCapKw * 0.008);
  const rawPowerKw = rack.powerCapKw * activeFraction + powerNoiseKw;
  const minIdleKw = rack.powerCapKw * profile.idlePowerFraction * 0.85;
  const nextPowerKw = roundTo(clamp(rawPowerKw, minIdleKw, rack.powerCapKw), 2);
  const powerWatts = nextPowerKw * 1000;

  // 3. Inlet air/coolant temperature (influenced by hall ambient & L-wing recirculation)
  const hallOffsetC =
    rack.hall === 'Hall-B (L-Wing)'
      ? 3.2
      : rack.hall === 'Liquid-GB200'
        ? -2.8
        : rack.hall === 'Hall-A'
          ? -1.6
          : -2.4;
  const targetInletC =
    (config.ambientTempC + hallOffsetC) / Math.pow(coolingEff, 0.22);
  const inletDrift =
    0.18 * (targetInletC - rack.inletTempC) * dt +
    0.14 * Math.sqrt(dt) * sampleGaussian(rand);
  const nextInletC = roundTo(clamp(rack.inletTempC + inletDrift, 16.0, 36.0), 1);

  // 4. Exhaust & HBM3e temperature coupled to Watts via RC thermal relaxation
  const effectiveThermalRes = profile.thermalResistanceCPerKw / coolingEff;
  const targetExhaustC =
    nextInletC + (nextPowerKw * profile.exhaustDeltaCPerKw) / coolingEff;
  const exhaustAlpha = 1 - Math.exp(-dt / (profile.thermalTauSec * 0.65));
  const nextExhaustC = roundTo(
    rack.exhaustTempC +
      exhaustAlpha * (targetExhaustC - rack.exhaustTempC) +
      sampleGaussian(rand) * 0.18,
    1
  );

  const targetHbmC =
    nextInletC +
    nextPowerKw * effectiveThermalRes +
    profile.hbmJunctionOffsetC;
  const hbmAlpha = 1 - Math.exp(-dt / profile.thermalTauSec);
  const nextHbmC = roundTo(
    clamp(
      rack.hbmTempC + hbmAlpha * (targetHbmC - rack.hbmTempC) + sampleGaussian(rand) * 0.25,
      32.0,
      104.0
    ),
    1
  );

  // 5. Thermal Throttling & SM Clock correlation
  let throttleClass: RackNodeTelemetry['throttleClass'] = 'NOMINAL';
  let smClockMhz: number;

  if (nextHbmC >= profile.criticalHbmTempC) {
    throttleClass = 'CRITICAL_THERMAL_THROTTLE';
    const thermalExcessC = nextHbmC - profile.criticalHbmTempC;
    const clockDrop = Math.min(680, 140 + thermalExcessC * 85);
    smClockMhz = Math.round(profile.nominalBoostClockMhz - clockDrop);
  } else if (nextPowerKw >= rack.powerCapKw * 0.955) {
    throttleClass = 'INTENTIONAL_POWER_CAP';
    smClockMhz = Math.round(
      profile.powerCapClockMhz - (nextHbmC > profile.criticalHbmTempC - 6 ? 25 : 0)
    );
  } else {
    throttleClass = 'NOMINAL';
    const boostHeadroom = (1 - utilNorm * 0.08) * profile.nominalBoostClockMhz;
    smClockMhz = Math.round(
      clamp(boostHeadroom + sampleGaussian(rand) * 8, profile.powerCapClockMhz, profile.nominalBoostClockMhz)
    );
  }

  // 6. CNCF Kepler eBPF energy rate (Joules/sec == Watts + small eBPF uncore/RAPL delta)
  const uncoreTelemetryOverheadW = 12 + nextUtilPct * 0.65;
  const keplerJoulesPerSec = Math.round(powerWatts + uncoreTelemetryOverheadW);

  // 7. Dynamic hourly cost (compute base + energy draw)
  const baseGpuHourly =
    rack.gpuModel === 'GB200 NVL72'
      ? 420
      : rack.gpuModel === 'B200 HGX'
        ? 228
        : 145;
  const hourlyCostUsd = roundTo(baseGpuHourly + nextPowerKw * 0.56, 2);

  return {
    ...rack,
    utilizationPct: nextUtilPct,
    powerDrawKw: nextPowerKw,
    inletTempC: nextInletC,
    exhaustTempC: nextExhaustC,
    hbmTempC: nextHbmC,
    smClockMhz,
    throttleClass,
    hourlyCostUsd,
    keplerJoulesPerSec,
  };
}

/**
 * Stateful stochastic telemetry generator for H100/B200/GB200 GPU racks.
 * Safe to instantiate on the main thread, inside Vitest, or inside a Web Worker.
 */
export class DemoTelemetryGenerator {
  private racks: RackNodeTelemetry[];
  private readonly initialRacks: RackNodeTelemetry[];
  private config: DemoTelemetryConfig;
  private rand: () => number;
  private tickIndex = 0;
  private cumulativeKeplerJoules = 0;
  private burstOffsets = new Map<string, { deltaPct: number; remainingTicks: number }>();

  constructor(
    initialRacks: readonly RackNodeTelemetry[] = DEFAULT_DEMO_RACKS,
    config: Partial<DemoTelemetryConfig> = {}
  ) {
    this.initialRacks = initialRacks.map((r) => ({ ...r }));
    this.racks = initialRacks.map((r) => ({ ...r }));
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.rand =
      typeof this.config.seed === 'number'
        ? createSeededRng(this.config.seed)
        : Math.random;
  }

  public updateConfig(patch: Partial<DemoTelemetryConfig>): void {
    this.config = { ...this.config, ...patch };
    if (typeof patch.seed === 'number') {
      this.rand = createSeededRng(patch.seed);
    }
  }

  public injectBurst(
    utilizationDeltaPct: number,
    rackId?: string,
    durationTicks = 5
  ): void {
    const targets = rackId
      ? this.racks.filter((r) => r.rackId === rackId).map((r) => r.rackId)
      : this.racks.map((r) => r.rackId);
    for (const id of targets) {
      this.burstOffsets.set(id, {
        deltaPct: utilizationDeltaPct,
        remainingTicks: Math.max(1, durationTicks),
      });
    }
  }

  public reset(): DemoTelemetrySnapshot {
    this.racks = this.initialRacks.map((r) => ({ ...r }));
    this.tickIndex = 0;
    this.cumulativeKeplerJoules = 0;
    this.burstOffsets.clear();
    if (typeof this.config.seed === 'number') {
      this.rand = createSeededRng(this.config.seed);
    }
    return this.buildSnapshot([]);
  }

  public step(dtOverrideSec?: number): DemoTelemetrySnapshot {
    const stepConfig: DemoTelemetryConfig =
      typeof dtOverrideSec === 'number'
        ? { ...this.config, dtSec: dtOverrideSec }
        : this.config;

    const prevThrottleMap = new Map<string, RackNodeTelemetry['throttleClass']>();
    for (const r of this.racks) {
      prevThrottleMap.set(r.rackId, r.throttleClass);
    }

    const nextRacks: RackNodeTelemetry[] = [];
    const emittedEvents: ActivityEvent[] = [];
    const now = new Date();
    const timeShort = now.toTimeString().slice(0, 8);

    for (const rack of this.racks) {
      const burst = this.burstOffsets.get(rack.rackId);
      const burstDelta = burst ? burst.deltaPct : 0;
      if (burst) {
        if (burst.remainingTicks <= 1) {
          this.burstOffsets.delete(rack.rackId);
        } else {
          this.burstOffsets.set(rack.rackId, {
            deltaPct: burst.deltaPct,
            remainingTicks: burst.remainingTicks - 1,
          });
        }
      }

      const updated = stepRackTelemetry(rack, stepConfig, this.rand, burstDelta);
      nextRacks.push(updated);

      const prevThrottle = prevThrottleMap.get(rack.rackId);
      if (
        prevThrottle !== 'CRITICAL_THERMAL_THROTTLE' &&
        updated.throttleClass === 'CRITICAL_THERMAL_THROTTLE'
      ) {
        emittedEvents.push({
          id: `act-thr-${this.tickIndex}-${updated.rackId}`,
          timestampIso: timeShort,
          kind: 'GPU_THROTTLED',
          title: `DCGM HW_THERMAL_SLOWDOWN on Rack ${updated.rackId} (HBM3e ${updated.hbmTempC.toFixed(1)}°C, ${updated.smClockMhz}MHz)`,
          actor: 'DemoTelemetryWorker',
          status: 'In Progress',
          severity: 'critical',
          deltaUsd: -Math.round(updated.hourlyCostUsd * 0.45),
          linkedModule: 'analytics',
        });
      }
    }

    this.racks = nextRacks;
    this.tickIndex += 1;

    const totalKeplerJps = nextRacks.reduce((s, r) => s + r.keplerJoulesPerSec, 0);
    this.cumulativeKeplerJoules += Math.round(totalKeplerJps * Math.max(0.1, stepConfig.dtSec));

    return this.buildSnapshot(emittedEvents);
  }

  public getSnapshot(): DemoTelemetrySnapshot {
    return this.buildSnapshot([]);
  }

  private buildSnapshot(emittedEvents: ActivityEvent[]): DemoTelemetrySnapshot {
    const now = new Date();
    const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    const totalComputeKw = roundTo(
      this.racks.reduce((sum, r) => sum + r.powerDrawKw, 0),
      2
    );

    const airComputeKw = this.racks
      .filter((r) => r.gpuModel !== 'GB200 NVL72')
      .reduce((sum, r) => sum + r.powerDrawKw, 0);
    const liquidComputeKw = this.racks
      .filter((r) => r.gpuModel === 'GB200 NVL72')
      .reduce((sum, r) => sum + r.powerDrawKw, 0);

    // Liquid DLC cools at ~0.09 PUE overhead; air-cooled halls at ~0.22 overhead
    const coolingOverheadKw = roundTo(
      (airComputeKw * 0.22 + liquidComputeKw * 0.09) /
        Math.max(0.6, this.config.coolingEfficiencyFactor),
      2
    );
    const pue =
      totalComputeKw > 0
        ? roundTo((totalComputeKw + coolingOverheadKw) / totalComputeKw, 3)
        : 1.0;

    const maxHbmTempC = roundTo(
      Math.max(...this.racks.map((r) => r.hbmTempC)),
      1
    );
    const avgHbmTempC = roundTo(
      this.racks.reduce((sum, r) => sum + r.hbmTempC, 0) / Math.max(1, this.racks.length),
      1
    );
    const totalKeplerJoulesPerSec = this.racks.reduce(
      (sum, r) => sum + r.keplerJoulesPerSec,
      0
    );
    const spendRateUsdHr = Math.round(
      this.racks.reduce((sum, r) => sum + r.hourlyCostUsd, 0)
    );

    // ISO 21031 SCI proxy (gCO2eq per normalized TFLOP-hr / unit workload)
    const totalPowerKw = totalComputeKw + coolingOverheadKw;
    const avgUtil =
      this.racks.reduce((sum, r) => sum + r.utilizationPct, 0) /
      Math.max(1, this.racks.length);
    const sciScoreGco2 = Math.round(
      ((totalPowerKw * this.config.gridCarbonIntensityGco2PerKwh) /
        Math.max(20, avgUtil * 6.4))
    );

    const throttledRackIds = this.racks
      .filter((r) => r.throttleClass !== 'NOMINAL')
      .map((r) => r.rackId);

    return {
      tickIndex: this.tickIndex,
      timestampIso: now.toISOString(),
      racks: this.racks.map((r) => ({ ...r })),
      timeseriesPoint: {
        timeLabel,
        computeLoadKw: totalComputeKw,
        coolingOverheadKw,
        peakTempC: maxHbmTempC,
        pue,
        spendRateUsdHr,
        sciScoreGco2,
      },
      totalComputeKw,
      totalCoolingKw: coolingOverheadKw,
      totalPowerWatts: Math.round(totalComputeKw * 1000),
      totalKeplerJoulesPerSec,
      cumulativeKeplerJoules: this.cumulativeKeplerJoules,
      avgHbmTempC,
      maxHbmTempC,
      throttledRackIds,
      emittedEvents,
    };
  }
}

interface WorkerLikeScope {
  onmessage: ((event: MessageEvent<DemoTelemetryWorkerRequest>) => void) | null;
  postMessage: (message: DemoTelemetryWorkerResponse) => void;
}

/**
 * Attaches the Web Worker message loop when executing in a DedicatedWorkerGlobalScope.
 */
export function attachDemoTelemetryWorker(scope: WorkerLikeScope): () => void {
  let generator = new DemoTelemetryGenerator();
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let currentIntervalMs = 2000;

  const stopLoop = () => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };

  const startLoop = (intervalMs: number) => {
    stopLoop();
    currentIntervalMs = Math.max(250, intervalMs);
    intervalId = setInterval(() => {
      const snapshot = generator.step(currentIntervalMs / 1000);
      scope.postMessage({ type: 'TELEMETRY_TICK', snapshot });
    }, currentIntervalMs);
    scope.postMessage({ type: 'STATUS', running: true, intervalMs: currentIntervalMs });
  };

  scope.onmessage = (event: MessageEvent<DemoTelemetryWorkerRequest>) => {
    const msg = event.data;
    try {
      switch (msg.type) {
        case 'INIT': {
          stopLoop();
          generator = new DemoTelemetryGenerator(
            msg.racks ?? DEFAULT_DEMO_RACKS,
            msg.config ?? {}
          );
          scope.postMessage({ type: 'READY', snapshot: generator.getSnapshot() });
          break;
        }
        case 'START': {
          startLoop(msg.intervalMs ?? currentIntervalMs);
          break;
        }
        case 'STOP': {
          stopLoop();
          scope.postMessage({ type: 'STATUS', running: false, intervalMs: currentIntervalMs });
          break;
        }
        case 'TICK': {
          const snapshot = generator.step(msg.dtSec);
          scope.postMessage({ type: 'TELEMETRY_TICK', snapshot });
          break;
        }
        case 'UPDATE_CONFIG': {
          generator.updateConfig(msg.config);
          break;
        }
        case 'INJECT_BURST': {
          generator.injectBurst(
            msg.utilizationDeltaPct,
            msg.rackId,
            msg.durationTicks
          );
          break;
        }
        case 'RESET': {
          const snapshot = generator.reset();
          scope.postMessage({ type: 'TELEMETRY_TICK', snapshot });
          break;
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown DemoTelemetryWorker error';
      scope.postMessage({ type: 'ERROR', message });
    }
  };

  return () => {
    stopLoop();
    scope.onmessage = null;
  };
}

// Auto-bind only when running inside a Web Worker context (not Node/Vitest or Window).
const isDedicatedWorkerContext =
  typeof self !== 'undefined' &&
  typeof window === 'undefined' &&
  typeof (self as unknown as { importScripts?: unknown }).importScripts === 'function';

if (isDedicatedWorkerContext) {
  attachDemoTelemetryWorker(self as unknown as WorkerLikeScope);
}
