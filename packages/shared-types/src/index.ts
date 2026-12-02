// ============================================================================
// AETHERFLOW CANONICAL SHARED TYPES (@aether/shared-types)
// ============================================================================

export type ThemeMode =
  | 'skeuo-atelier'
  | 'v29-pearl'
  | 'oceanic-glass'
  | 'smoked-glass-v43'
  | 'forest-canopy-os'
  | 'rosewood-v60'
  | 'spatial-vision-v57'
  | 'crew-cobalt-hr'
  | 'aurora-carbon-v10'
  | 'switchboard-violet-ai'
  | 'kanbo-cream-lavender';

export type WorkspaceModuleId =
  | 'overview'
  | 'cfd-studio'
  | 'analytics'
  | 'finops'
  | 'moderation'
  | 'tasks'
  | 'messages'
  | 'saved'
  | 'activity'
  | 'announcements'
  | 'silvae-eco-twin'
  | 'support-sla'
  | 'v60-files-calls'
  | 'crew-workforce-os'
  | 'aurora-carbon-hub'
  | 'switchboard-agents'
  | 'kanbo-sprint-os';

export type CFDPresetId =
  | 'l-shape-conduction'
  | 'cavity-double-slip'
  | 'bluff-square-body'
  | 'dc-hall-b-live';

export type SolverScheme =
  | 'LAPLACE_DIFFUSION'
  | 'FVM_UPWIND'
  | 'FVM_HYBRID'
  | 'FVM_POWER_LAW'
  | 'TVD_QUICK'
  | 'TVD_SUPERBEE'
  | 'TVD_VAN_LEER';

export type WallDistanceMode = 'half-cell-2d' | 'boundary-node-1d';

export type ColormapId = 'thermal' | 'diverging-rdwhbu' | 'viridis' | 'inferno';

export enum CellKind {
  FLUID_INTERIOR = 0,
  VOID_MASK = 1,
  SOLID_DIRICHLET = 2,
  BOUNDARY_DIRICHLET = 3,
  BOUNDARY_NEUMANN_SYMMETRY = 4,
  BOUNDARY_OUTLET = 5,
}

export interface CFDPhysicsParams {
  dx: number;
  dy: number;
  conductivityOrGamma: number;
  densityRho: number;
  inletVelocityU: number;
  scheme: SolverScheme;
  wallDistanceMode: WallDistanceMode;
  relaxationOmega: number;
  convergenceTol: number;
}

export interface CFDMeshConfig {
  presetId: CFDPresetId;
  rows: number;
  cols: number;
  kindGrid: Uint8Array;
  fixedValues: Float64Array;
  heatSourceQ: Float64Array;
  uVelocity: Float64Array;
  vVelocity: Float64Array;
  physics: CFDPhysicsParams;
}

export interface ResidualSample {
  iter: number;
  l2: number;
  lInf: number;
}

export interface SolverTelemetrySnapshot {
  iteration: number;
  residualL2: number;
  residualLInf: number;
  maxPeclet: number;
  maxFalseDiffusionRatio: number;
  converged: boolean;
  stats: {
    activeCount: number;
    min: number;
    max: number;
    mean: number;
    sum: number;
    globalFluxImbalancePct: number;
  };
  scalarField: Float64Array;
  residualHistory: ResidualSample[];
}

export interface NeighborContribution {
  direction: 'W' | 'E' | 'N' | 'S';
  row: number;
  col: number;
  boundaryType: 'INTERIOR' | 'DIRICHLET_2D' | 'DIRICHLET_1D' | 'NEUMANN_ZERO' | 'OUTLET_ZERO';
  neighborValue: number;
  diffusiveCoeffD: number;
  convectiveFluxF: number;
  totalCoeffA: number;
  pecletLocal: number;
  weightedContribution: number;
}

export interface CellInspectionPayload {
  row: number;
  col: number;
  cellKind: CellKind;
  currentValue: number;
  centralCoeffAP: number;
  sourceTermSu: number;
  neighbors: NeighborContribution[];
  excelFormulaColored: string;
  latexEquation: string;
  isConcaveCornerAdjacent: boolean;
}

export type AshraeAirClass = 'A1' | 'A2' | 'A3' | 'A4';

export interface DataCenterThermalIndices {
  rciHiPct: number;
  rciLoPct: number;
  rtiPct: number;
  rtiDiagnosis: 'BALANCED' | 'NET_RECIRCULATION' | 'NET_BYPASS';
  shi: number;
  rhi: number;
  pue: number;
  wueLitersPerKwh: number;
  complianceStatus: 'IDEAL' | 'GOOD' | 'ACCEPTABLE' | 'POOR_HOTSPOT';
}

export interface CduControlOutput {
  dewPointC: number;
  safeMinSupplyTempC: number;
  computedSupplyTempC: number;
  computedReturnTempC: number;
  condensationRisk: boolean;
  primaryValveOpeningPct: number;
  pumpPowerKw: number;
}

export interface RackNodeTelemetry {
  rackId: string;
  hall: 'Hall-A' | 'Hall-B (L-Wing)' | 'Hall-C' | 'Liquid-GB200';
  gridRow: number;
  gridCol: number;
  gpuModel: 'H100 SXM5' | 'GB200 NVL72' | 'B200 HGX';
  gpuCount: number;
  utilizationPct: number;
  powerDrawKw: number;
  powerCapKw: number;
  inletTempC: number;
  exhaustTempC: number;
  hbmTempC: number;
  smClockMhz: number;
  throttleClass: 'NOMINAL' | 'INTENTIONAL_POWER_CAP' | 'CRITICAL_THERMAL_THROTTLE';
  hourlyCostUsd: number;
  keplerJoulesPerSec: number;
}

export interface TelemetryTimeseriesPoint {
  timeLabel: string;
  computeLoadKw: number;
  coolingOverheadKw: number;
  peakTempC: number;
  pue: number;
  spendRateUsdHr: number;
  sciScoreGco2: number;
}

export interface ActivityEvent {
  id: string;
  timestampIso: string;
  kind:
    | 'CFD_CONVERGED'
    | 'GPU_THROTTLED'
    | 'CR_APPROVED'
    | 'CR_DECLINED'
    | 'CRAC_TUNED'
    | 'BUDGET_REBALANCED'
    | 'CDU_DEWPOINT_GUARD';
  title: string;
  actor: string;
  status: 'Completed' | 'Pending' | 'In Progress';
  severity: 'nominal' | 'warning' | 'critical';
  deltaUsd: number;
  linkedModule?: WorkspaceModuleId;
}

export interface ChangeModerationRequest {
  id: string;
  code: string;
  title: string;
  category: 'AI_WORKLOAD_DEPLOY' | 'CRAC_SETPOINT' | 'RACK_EXPANSION' | 'AIRFLOW_BAFFLE';
  authorName: string;
  authorRole: string;
  estimatedMonthlyDeltaUsd: number;
  predictedMaxTempBeforeC: number;
  predictedMaxTempAfterC: number;
  predictedRciHiBefore: number;
  predictedRciHiAfter: number;
  dewPointMarginC: number;
  blastRadiusGpus: number;
  riskScore: number;
  canaryGateStatus: 'PASS' | 'WARN' | 'BLOCK_ROLLBACK';
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
  presetTarget: CFDPresetId;
  deltaHeatKw: number;
  deltaInletU: number;
  createdAtIso: string;
}

export interface IncidentTask {
  id: string;
  title: string;
  description: string;
  bucket: 'OVERDUE' | 'TODAY' | 'UPCOMING' | 'COMPLETED';
  category: 'THERMAL_ALERT' | 'SRE' | 'CAPACITY' | 'FINOPS';
  severity: 'P0' | 'P1' | 'P2' | 'P3';
  assignee: string;
  linkedCell?: { presetId: CFDPresetId; row: number; col: number; tempC: number };
  dueLabel: string;
}

export interface OtelGenAiSpan {
  spanId: string;
  name: string;
  durationMs: number;
  status: 'OK' | 'ERROR';
  attributes: Record<string, string | number | boolean>;
}

export interface WarRoomMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderRole: 'OPERATOR' | 'AETHERBOT_AI' | 'SYSTEM';
  content: string;
  attachment?: {
    type: 'CFD_SNAPSHOT' | 'RUNBOOK_PDF' | 'PROMQL_QUERY' | 'AUDIO_BRIEF';
    label: string;
    meta?: string;
    presetId?: CFDPresetId;
  };
  otelSpans?: OtelGenAiSpan[];
  timestampLabel: string;
}

export interface WarRoomThread {
  id: string;
  title: string;
  subtitle: string;
  contactName: string;
  contactTitle: string;
  status: 'online' | 'on-call' | 'ai-agent';
  slaImpactLabel: string;
  mttrLabel: string;
  unreadCount: number;
}

export interface SavedArtifactItem {
  id: string;
  title: string;
  kind: 'CFD_SNAPSHOT' | 'ARCHITECTURE_DOC' | 'WAR_ROOM_AUDIO' | 'RUNBOOK_NOTE';
  collection: string;
  highlightValue?: string;
  highlightAccent?: boolean;
  summary: string;
  createdAtLabel: string;
  audioDurationSec?: number;
  snapshotPreset?: CFDPresetId;
  snapshotPeakVal?: number;
  snapshotField?: number[];
  snapshotRows?: number;
  snapshotCols?: number;
}

export interface FinOpsAutomationRule {
  id: 'auto-throttle-idle' | 'dynamic-crac-cfd' | 'spot-gpu-failover';
  label: string;
  description: string;
  enabled: boolean;
  monthlySavingsUsd: number;
  tempReductionC: number;
  inletVelocityBoost: number;
  heatScaleFactor: number;
}

export interface FinOpsSavingsGoal {
  id: string;
  title: string;
  subtitle: string;
  progressPct: number;
  currentUsd: number;
  targetUsd: number;
  color: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  category: 'WEATHER_WETBULB' | 'MAINTENANCE_UPS' | 'CFD_KERNEL' | 'FINOPS_POLICY';
  severity: 'info' | 'warning' | 'critical';
  author: string;
  timestampLabel: string;
  acknowledged: boolean;
}

export interface TelemetryConnector {
  id: string;
  name: string;
  protocol: string;
  endpoint: string;
  status: 'CONNECTED' | 'DEGRADED' | 'SIMULATED';
  latencyMs: number;
  enabled: boolean;
  metricsPerSec: number;
}
