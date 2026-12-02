// ============================================================================
// AETHERFLOW v5.0 — SWITCHBOARD AGENT OS (WORKFLOWS, TRACES, USAGE & EVALS)
// Direct Traceability: Video 6EE7C708 (@BUILDINDEX.DEV)
// "Dashboard Switchboard — Agent workflows, traces, usage and evaluation UI"
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  Database,
  DollarSign,
  GitBranch,
  Layers,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  KIND_COLOR,
  computeSwitchboardTokenFinOps,
  generateJackDotFloor,
  sampleCubicBezierEdge,
  type AgentEdgeKind,
} from '@/engines/ai/switchboardAgentGraphEngine';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

type SwitchboardTab = 'Agents' | 'Runs' | 'Usage' | 'Evals';

interface SwitchboardGraphNode {
  id: string;
  label: string;
  role: string;
  model: string;
  kind: AgentEdgeKind;
  x: number;
  y: number;
  p50: string;
  successRate: string;
  avgCost: string;
  tokensAvg: number;
  systemPrompt: string;
  guardrails: Array<{ id: string; rule: string; mode: 'ENFORCE' | 'AUDIT' }>;
}

interface SwitchboardGraphEdge {
  id: string;
  from: string;
  to: string;
  kind: AgentEdgeKind;
  speed: number;
  phaseOffset: number;
}

interface TraceSpanItem {
  id: string;
  name: string;
  kind: AgentEdgeKind;
  startMs: number;
  durationMs: number;
  tokens: number;
  cost: string;
  modelOrTool: string;
  inputJson: Record<string, unknown>;
  outputJson: Record<string, unknown>;
}

interface SwitchboardRunRecord {
  id: string;
  title: string;
  tier: string;
  status: 'COMPLETED' | 'FALLBACK_RECOVERED';
  durationLabel: string;
  totalMs: number;
  tokensLabel: string;
  costLabel: string;
  timestamp: string;
  spans: TraceSpanItem[];
}

interface DailyTokenBar {
  day: string;
  inputM: number;
  cachedM: number;
  outputM: number;
  reasoningM: number;
}

const GRAPH_W = 880;
const GRAPH_H = 420;
const NODE_W = 142;
const NODE_H = 56;

const GRAPH_NODES: SwitchboardGraphNode[] = [
  {
    id: 'router',
    label: 'Router',
    role: 'Ingress intent & tier dispatcher',
    model: 'gpt-4.1-nano',
    kind: 'route',
    x: 88,
    y: 210,
    p50: '92ms',
    successRate: '99.9%',
    avgCost: '$0.0008',
    tokensAvg: 410,
    systemPrompt:
      'Route incoming enterprise support & NOC tickets into parallel research, thermal/billing classification, and compliance policy gates. Never mutate state directly.',
    guardrails: [
      { id: 'g-r1', rule: 'Strict JSON schema v2output envelope', mode: 'ENFORCE' },
      { id: 'g-r2', rule: 'PII / API bearer token redaction pre-flight', mode: 'ENFORCE' },
    ],
  },
  {
    id: 'researcher',
    label: 'Researcher',
    role: 'DCGM & Postgres context gatherer',
    model: 'claude-3-7-sonnet',
    kind: 'tool',
    x: 310,
    y: 92,
    p50: '610ms',
    successRate: '98.8%',
    avgCost: '$0.0064',
    tokensAvg: 1620,
    systemPrompt:
      'Query read-only DCGM GPU telemetry, CFD rack inlet history, and Postgres invoice line-items matching tenant_id and window_utc.',
    guardrails: [
      { id: 'g-res1', rule: 'Read-only SQL statement AST verifier', mode: 'ENFORCE' },
      { id: 'g-res2', rule: 'Max 3 parallel tool invocations per turn', mode: 'ENFORCE' },
    ],
  },
  {
    id: 'classifier',
    label: 'Classifier',
    role: 'Multi-label dispute & thermal taxonomy',
    model: 'gpt-4.1-mini',
    kind: 'route',
    x: 310,
    y: 210,
    p50: '380ms',
    successRate: '99.4%',
    avgCost: '$0.0042',
    tokensAvg: 980,
    systemPrompt:
      'Classify enterprise incident root-cause across Chargeback Billing, ASHRAE W4 Thermal Excursion, Redfish Power Cap, or SLA Credit. Emit calibrated confidence [0..1] and route low-certainty (<0.82) cases to Fallback.',
    guardrails: [
      { id: 'g-c1', rule: 'Confidence >= 0.82 required for direct synthesis', mode: 'ENFORCE' },
      { id: 'g-c2', rule: 'ClarifyGate ambiguity detector on missing rack_id', mode: 'ENFORCE' },
      { id: 'g-c3', rule: 'Zero hallucinated SKU / invoice IDs check', mode: 'AUDIT' },
    ],
  },
  {
    id: 'policy_check',
    label: 'Policy check',
    role: 'SOC2 & SLA credit ceiling verifier',
    model: 'o4-mini-guard',
    kind: 'eval',
    x: 310,
    y: 328,
    p50: '245ms',
    successRate: '99.7%',
    avgCost: '$0.0029',
    tokensAvg: 640,
    systemPrompt:
      'Validate enterprise MSA contract caps, thermal SLA thresholds, and RBAC authorization before allowing credit issuance or BMC power adjustments.',
    guardrails: [
      { id: 'g-p1', rule: 'Block autonomous credits > $2,500 without human sign-off', mode: 'ENFORCE' },
      { id: 'g-p2', rule: 'Enforce Redfish power cap floor >= 65% TDP', mode: 'ENFORCE' },
    ],
  },
  {
    id: 'synthesizer',
    label: 'Synthesizer',
    role: 'Evidence-backed resolution composer',
    model: 'claude-3-7-sonnet',
    kind: 'route',
    x: 555,
    y: 152,
    p50: '520ms',
    successRate: '99.2%',
    avgCost: '$0.0071',
    tokensAvg: 1450,
    systemPrompt:
      'Synthesize telemetry spans, CFD probe deltas, and contract citations into an auditable customer resolution payload and deterministic action plan.',
    guardrails: [
      { id: 'g-s1', rule: 'Every numeric claim must cite span tool output', mode: 'ENFORCE' },
      { id: 'g-s2', rule: 'Tone & enterprise SLA compliance rubric >= 0.90', mode: 'AUDIT' },
    ],
  },
  {
    id: 'fallback',
    label: 'Fallback',
    role: 'ClarifyGate & human escalation bridge',
    model: 'gpt-4.1',
    kind: 'fallback',
    x: 555,
    y: 288,
    p50: '740ms',
    successRate: '97.9%',
    avgCost: '$0.0095',
    tokensAvg: 1890,
    systemPrompt:
      'Handle low-confidence classifications, conflicting sensor telemetry, or policy blocks by generating targeted clarifying questions or paging on-call SRE.',
    guardrails: [
      { id: 'g-f1', rule: 'Attach full trace snapshot to Slack escalation', mode: 'ENFORCE' },
      { id: 'g-f2', rule: 'Never execute destructive tool calls in fallback', mode: 'ENFORCE' },
    ],
  },
  {
    id: 'action_runner',
    label: 'Action runner',
    role: 'Idempotent Slack / Postgres / Redfish executor',
    model: 'switchboard-exec-v2',
    kind: 'tool',
    x: 782,
    y: 210,
    p50: '185ms',
    successRate: '99.6%',
    avgCost: '$0.0018',
    tokensAvg: 320,
    systemPrompt:
      'Execute verified idempotency-keyed tool actions across Postgres billing ledger, Redfish telemetry tags, and Slack enterprise war-room.',
    guardrails: [
      { id: 'g-a1', rule: 'SHA-256 idempotency key mandatory per mutation', mode: 'ENFORCE' },
      { id: 'g-a2', rule: 'Emit OpenTelemetry GenAI span audit receipt', mode: 'ENFORCE' },
    ],
  },
];

const GRAPH_EDGES: SwitchboardGraphEdge[] = [
  { id: 'e1', from: 'router', to: 'researcher', kind: 'route', speed: 0.42, phaseOffset: 0.05 },
  { id: 'e2', from: 'router', to: 'classifier', kind: 'route', speed: 0.52, phaseOffset: 0.35 },
  { id: 'e3', from: 'router', to: 'policy_check', kind: 'eval', speed: 0.46, phaseOffset: 0.68 },
  { id: 'e4', from: 'researcher', to: 'synthesizer', kind: 'tool', speed: 0.38, phaseOffset: 0.18 },
  { id: 'e5', from: 'classifier', to: 'synthesizer', kind: 'route', speed: 0.49, phaseOffset: 0.52 },
  { id: 'e6', from: 'classifier', to: 'fallback', kind: 'fallback', speed: 0.31, phaseOffset: 0.77 },
  { id: 'e7', from: 'policy_check', to: 'synthesizer', kind: 'eval', speed: 0.44, phaseOffset: 0.29 },
  { id: 'e8', from: 'policy_check', to: 'fallback', kind: 'fallback', speed: 0.28, phaseOffset: 0.61 },
  { id: 'e9', from: 'synthesizer', to: 'action_runner', kind: 'tool', speed: 0.55, phaseOffset: 0.12 },
  { id: 'e10', from: 'fallback', to: 'action_runner', kind: 'fallback', speed: 0.34, phaseOffset: 0.48 },
];

const RECENT_RUNS: SwitchboardRunRecord[] = [
  {
    id: '#8421',
    title: 'Chargeback / Thermal dispute on enterprise tier',
    tier: 'Enterprise • Rack B14',
    status: 'COMPLETED',
    durationLabel: '984ms',
    totalMs: 984,
    tokensLabel: '4,210 tok',
    costLabel: '$0.0142',
    timestamp: '14s ago',
    spans: [
      {
        id: 'sp-8421-1',
        name: 'router',
        kind: 'route',
        startMs: 0,
        durationMs: 88,
        tokens: 390,
        cost: '$0.0008',
        modelOrTool: 'gpt-4.1-nano',
        inputJson: {
          ticket_id: 'TKT-8421',
          tenant: 'hyperion-ai-corp',
          tier: 'enterprise',
          subject: 'Chargeback / Thermal dispute on enterprise tier ( Pod-3 Rack B14 )',
        },
        outputJson: {
          workflow: 'support_triage_graph',
          branches: ['classifier', 'cfd_stencil_probe', 'redfish_cap_check'],
          priority: 'P1_BILLING_THERMAL',
        },
      },
      {
        id: 'sp-8421-2',
        name: 'classifier',
        kind: 'route',
        startMs: 88,
        durationMs: 262,
        tokens: 1040,
        cost: '$0.0042',
        modelOrTool: 'gpt-4.1-mini',
        inputJson: {
          claim_type: 'GPU_THERMAL_THROTTLE_SURCHARGE_DISPUTE',
          invoice_ref: 'INV-2026-1194',
          claimed_delta_usd: 1840.0,
        },
        outputJson: {
          taxonomy: ['CHARGEBACK_DISPUTE', 'ASHRAE_W4_INLET_SPIKE'],
          confidence: 0.964,
          clarify_gate_passed: true,
          route_target: 'synthesizer',
        },
      },
      {
        id: 'sp-8421-3',
        name: 'cfd_stencil_probe',
        kind: 'tool',
        startMs: 290,
        durationMs: 245,
        tokens: 780,
        cost: '$0.0019',
        modelOrTool: 'dcgm + cfd_fvm_probe',
        inputJson: {
          rack_id: 'B14',
          window_utc: '2026-11-30T18:00Z/2026-11-30T20:00Z',
          metrics: ['inlet_temp_c', 'cdu_supply_c', 'throttle_reasons'],
        },
        outputJson: {
          peak_inlet_c: 31.8,
          cdu_valve_transient_sec: 142,
          facility_induced_throttle: true,
          gpu_clock_drop_pct: 6.4,
        },
      },
      {
        id: 'sp-8421-4',
        name: 'redfish_cap_check',
        kind: 'eval',
        startMs: 495,
        durationMs: 195,
        tokens: 610,
        cost: '$0.0021',
        modelOrTool: 'redfish_bmc + o4-mini-guard',
        inputJson: {
          chassis: 'HGX-B200-B14-U12',
          check_policy: 'MSA_SLA_THERMAL_EXEMPTION',
        },
        outputJson: {
          bmc_power_brake_events: 0,
          cdu_loop_excursion_verified: true,
          approved_sla_credit_usd: 1840.0,
          guardrail_status: 'PASS_AUTO_APPROVE_UNDER_2500',
        },
      },
      {
        id: 'sp-8421-5',
        name: 'synthesizer',
        kind: 'route',
        startMs: 690,
        durationMs: 294,
        tokens: 1390,
        cost: '$0.0052',
        modelOrTool: 'claude-3-7-sonnet',
        inputJson: {
          verified_credit_usd: 1840.0,
          evidence_spans: ['cfd_stencil_probe', 'redfish_cap_check'],
          notify_channel: '#ent-hyperion-sla',
        },
        outputJson: {
          resolution: 'CREDIT_APPROVED_FACILITY_CDU_TRANSIENT',
          postgres_ledger_tx: 'tx_994821a',
          customer_summary_ready: true,
          faithfulness_score: 0.98,
        },
      },
    ],
  },
  {
    id: '#8420',
    title: 'NVLink CRC spike & liquid loop delta inquiry',
    tier: 'Enterprise • Rack A07',
    status: 'COMPLETED',
    durationLabel: '1,142ms',
    totalMs: 1142,
    tokensLabel: '5,080 tok',
    costLabel: '$0.0178',
    timestamp: '2m ago',
    spans: [
      {
        id: 'sp-8420-1',
        name: 'router',
        kind: 'route',
        startMs: 0,
        durationMs: 95,
        tokens: 420,
        cost: '$0.0009',
        modelOrTool: 'gpt-4.1-nano',
        inputJson: { ticket_id: 'TKT-8420', tenant: 'orbital-labs', rack_id: 'A07' },
        outputJson: { workflow: 'support_triage_graph', priority: 'P2_TELEMETRY' },
      },
      {
        id: 'sp-8420-2',
        name: 'classifier',
        kind: 'route',
        startMs: 95,
        durationMs: 310,
        tokens: 1180,
        cost: '$0.0046',
        modelOrTool: 'gpt-4.1-mini',
        inputJson: { symptom: 'NVLink lane 4 CRC replay warning during all-reduce' },
        outputJson: { taxonomy: ['NVLINK_SIGNAL_INTEGRITY'], confidence: 0.931 },
      },
      {
        id: 'sp-8420-3',
        name: 'cfd_stencil_probe',
        kind: 'tool',
        startMs: 405,
        durationMs: 280,
        tokens: 940,
        cost: '$0.0028',
        modelOrTool: 'dcgm + cfd_fvm_probe',
        inputJson: { rack_id: 'A07', sensor_group: 'coldplate_secondary' },
        outputJson: { coldplate_c: 44.2, optical_transceiver_c: 58.1, status: 'NOMINAL' },
      },
      {
        id: 'sp-8420-4',
        name: 'redfish_cap_check',
        kind: 'eval',
        startMs: 685,
        durationMs: 182,
        tokens: 720,
        cost: '$0.0026',
        modelOrTool: 'redfish_bmc',
        inputJson: { chassis: 'A07-U04', link_reseat_advisory: true },
        outputJson: { scheduled_maintenance_window: 'Sun 02:00 UTC', guardrail_status: 'PASS' },
      },
      {
        id: 'sp-8420-5',
        name: 'synthesizer',
        kind: 'route',
        startMs: 867,
        durationMs: 275,
        tokens: 1820,
        cost: '$0.0069',
        modelOrTool: 'claude-3-7-sonnet',
        inputJson: { action: 'PROACTIVE_DRAIN_SCHEDULED', sla_impact: 'NONE' },
        outputJson: { resolution: 'MAINTENANCE_TICKET_OPENED', slack_notified: true },
      },
    ],
  },
  {
    id: '#8419',
    title: 'Ambiguous multi-region reservation invoice variance',
    tier: 'Growth • Multi-Cluster',
    status: 'FALLBACK_RECOVERED',
    durationLabel: '760ms',
    totalMs: 760,
    tokensLabel: '3,190 tok',
    costLabel: '$0.0104',
    timestamp: '6m ago',
    spans: [
      {
        id: 'sp-8419-1',
        name: 'router',
        kind: 'route',
        startMs: 0,
        durationMs: 82,
        tokens: 340,
        cost: '$0.0007',
        modelOrTool: 'gpt-4.1-nano',
        inputJson: { ticket_id: 'TKT-8419', tenant: 'kestrel-ml', note: 'Missing invoice ID' },
        outputJson: { workflow: 'support_triage_graph', priority: 'P3_BILLING' },
      },
      {
        id: 'sp-8419-2',
        name: 'classifier',
        kind: 'fallback',
        startMs: 82,
        durationMs: 240,
        tokens: 890,
        cost: '$0.0034',
        modelOrTool: 'gpt-4.1-mini',
        inputJson: { raw_query: 'Why did our US-East reservation spike last Tuesday?' },
        outputJson: { confidence: 0.68, clarify_gate_triggered: true, missing: ['invoice_id', 'cluster_slug'] },
      },
      {
        id: 'sp-8419-3',
        name: 'cfd_stencil_probe',
        kind: 'tool',
        startMs: 322,
        durationMs: 118,
        tokens: 410,
        cost: '$0.0011',
        modelOrTool: 'postgres_billing_lookup',
        inputJson: { tenant: 'kestrel-ml', candidate_clusters: 3 },
        outputJson: { active_clusters: ['use1-h100-a', 'use1-b200-c', 'usw2-inf'] },
      },
      {
        id: 'sp-8419-4',
        name: 'redfish_cap_check',
        kind: 'eval',
        startMs: 440,
        durationMs: 110,
        tokens: 460,
        cost: '$0.0015',
        modelOrTool: 'o4-mini-guard',
        inputJson: { policy: 'CLARIFY_BEFORE_LEDGER_EXPORT' },
        outputJson: { guardrail_status: 'REQUIRE_CLUSTER_CONFIRMATION' },
      },
      {
        id: 'sp-8419-5',
        name: 'synthesizer',
        kind: 'fallback',
        startMs: 550,
        durationMs: 210,
        tokens: 1090,
        cost: '$0.0037',
        modelOrTool: 'gpt-4.1 (ClarifyGate)',
        inputJson: { prompt_mode: 'clarify_question', options: ['use1-h100-a', 'use1-b200-c'] },
        outputJson: { clarification_sent: true,turn_saved_cost_usd: 0.042 },
      },
    ],
  },
];

const DAILY_TOKENS_14D: DailyTokenBar[] = [
  { day: 'Nov 18', inputM: 31.2, cachedM: 19.4, outputM: 7.8, reasoningM: 3.6 },
  { day: 'Nov 19', inputM: 33.5, cachedM: 21.1, outputM: 8.2, reasoningM: 4.0 },
  { day: 'Nov 20', inputM: 35.8, cachedM: 23.0, outputM: 8.9, reasoningM: 4.3 },
  { day: 'Nov 21', inputM: 30.4, cachedM: 20.8, outputM: 7.4, reasoningM: 3.5 },
  { day: 'Nov 22', inputM: 26.1, cachedM: 18.2, outputM: 6.1, reasoningM: 2.9 },
  { day: 'Nov 23', inputM: 24.8, cachedM: 17.5, outputM: 5.9, reasoningM: 2.7 },
  { day: 'Nov 24', inputM: 36.4, cachedM: 24.6, outputM: 9.1, reasoningM: 4.5 },
  { day: 'Nov 25', inputM: 38.9, cachedM: 26.2, outputM: 9.6, reasoningM: 4.8 },
  { day: 'Nov 26', inputM: 41.2, cachedM: 28.4, outputM: 10.2, reasoningM: 5.1 },
  { day: 'Nov 27', inputM: 37.6, cachedM: 25.9, outputM: 9.4, reasoningM: 4.6 },
  { day: 'Nov 28', inputM: 34.0, cachedM: 24.1, outputM: 8.5, reasoningM: 4.1 },
  { day: 'Nov 29', inputM: 31.5, cachedM: 22.8, outputM: 7.9, reasoningM: 3.8 },
  { day: 'Nov 30', inputM: 39.8, cachedM: 27.9, outputM: 9.8, reasoningM: 4.9 },
  { day: 'Dec 01', inputM: 43.1, cachedM: 30.8, outputM: 10.7, reasoningM: 5.4 },
];

const TOP_WORKFLOWS = [
  {
    name: 'Support triage graph',
    version: 'v2.4-rc2',
    runs: '84,420',
    tokens: '355.4M',
    cacheHit: '41.8%',
    avgCost: '$0.078',
    spend: '$6,584',
  },
  {
    name: 'Thermal CFD anomaly RCA',
    version: 'v3.1-prod',
    runs: '42,190',
    tokens: '248.2M',
    cacheHit: '39.2%',
    avgCost: '$0.112',
    spend: '$4,725',
  },
  {
    name: 'Redfish power-cap guardian',
    version: 'v1.9-prod',
    runs: '51,800',
    tokens: '164.0M',
    cacheHit: '44.5%',
    avgCost: '$0.064',
    spend: '$3,315',
  },
  {
    name: 'Chargeback SQL auditor',
    version: 'v2.0-prod',
    runs: '24,610',
    tokens: '112.6M',
    cacheHit: '31.4%',
    avgCost: '$0.098',
    spend: '$2,412',
  },
  {
    name: 'ClarifyGate policy router',
    version: 'v2.4-rc2',
    runs: '16,310',
    tokens: '58.3M',
    cacheHit: '34.9%',
    avgCost: '$0.085',
    spend: '$1,390',
  },
];

const EVAL_SUITES = [
  'ClarifyGate',
  'ToolSchema',
  'ThermalRCA',
  'RedfishSafe',
  'PolicyGuard',
  'ChargebackSQL',
  'LatencySLA',
] as const;

const EVAL_MATRIX_ROWS: Array<{
  model: string;
  tag: string;
  scores: number[];
}> = [
  { model: 'sb-triage v2.4-rc2', tag: 'CANDIDATE', scores: [94, 97, 91, 95, 92, 88, 93] },
  { model: 'sb-triage v2.3-prod', tag: 'BASELINE', scores: [88, 94, 87, 91, 89, 84, 90] },
  { model: 'claude-3-7-sonnet', tag: 'FRONTIER', scores: [91, 96, 94, 92, 93, 89, 85] },
  { model: 'gpt-4.1', tag: 'FRONTIER', scores: [89, 95, 90, 91, 94, 91, 88] },
  { model: 'gpt-4.1-mini', tag: 'FAST-TIER', scores: [86, 92, 84, 88, 87, 83, 97] },
  { model: 'o4-mini-guard', tag: 'VERIFIER', scores: [76, 91, 88, 97, 96, 85, 82] },
];

function polylineToSvgPath(pts: Float64Array): string {
  if (pts.length < 4) return '';
  const parts: string[] = [`M ${pts[0].toFixed(1)} ${pts[1].toFixed(1)}`];
  for (let i = 2; i < pts.length; i += 2) {
    parts.push(`L ${pts[i].toFixed(1)} ${pts[i + 1].toFixed(1)}`);
  }
  return parts.join(' ');
}

function samplePointAlongPolyline(pts: Float64Array, tNorm: number): { x: number; y: number } {
  const numPts = Math.floor(pts.length / 2);
  if (numPts === 0) return { x: 0, y: 0 };
  if (numPts === 1) return { x: pts[0], y: pts[1] };

  const clamped = ((tNorm % 1) + 1) % 1;
  const exactIdx = clamped * (numPts - 1);
  const i0 = Math.floor(exactIdx);
  const i1 = Math.min(numPts - 1, i0 + 1);
  const frac = exactIdx - i0;

  const x0 = pts[i0 * 2];
  const y0 = pts[i0 * 2 + 1];
  const x1 = pts[i1 * 2];
  const y1 = pts[i1 * 2 + 1];

  return {
    x: x0 + (x1 - x0) * frac,
    y: y0 + (y1 - y0) * frac,
  };
}

export const SwitchboardAgentOsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SwitchboardTab>('Agents');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('classifier');
  const [selectedRunId, setSelectedRunId] = useState<string>('#8421');
  const [selectedSpanId, setSelectedSpanId] = useState<string>('sp-8421-2');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number>(13);
  const [selectedEvalCell, setSelectedEvalCell] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const [pulseClock, setPulseClock] = useState<number>(0);

  // Animate signal pulses along sampled cubic Bézier patch cables when Agents tab is active
  useEffect(() => {
    if (activeTab !== 'Agents') return;
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      setPulseClock((now - start) * 0.001);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeTab]);

  // Modular jack-dot floor matrix via switchboardAgentGraphEngine
  const jackDots = useMemo(() => generateJackDotFloor(GRAPH_W, GRAPH_H, 24), []);

  // Pre-sampled cubic Bézier cables via sampleCubicBezierEdge
  const sampledEdges = useMemo(() => {
    const nodeMap = new Map(GRAPH_NODES.map((n) => [n.id, n]));
    return GRAPH_EDGES.map((edge) => {
      const src = nodeMap.get(edge.from)!;
      const dst = nodeMap.get(edge.to)!;
      const ax = src.x + NODE_W * 0.5;
      const ay = src.y;
      const bx = dst.x - NODE_W * 0.5;
      const by = dst.y;
      const dx = Math.max(48, (bx - ax) * 0.52);
      const pts = sampleCubicBezierEdge(ax, ay, ax + dx, ay, bx - dx, by, bx, by, 36);
      return {
        ...edge,
        ax,
        ay,
        bx,
        by,
        pts,
        svgPath: polylineToSvgPath(pts),
        color: KIND_COLOR[edge.kind],
      };
    });
  }, []);

  // FinOps verification snapshot from engine
  const finOpsSnapshot = useMemo(
    () =>
      computeSwitchboardTokenFinOps({
        inputTokensM: 484.3,
        cachedTokensM: 330.7,
        outputTokensM: 88.5,
        reasoningTokensM: 35.0,
      }),
    []
  );

  const selectedNode = useMemo(
    () => GRAPH_NODES.find((n) => n.id === selectedNodeId) ?? GRAPH_NODES[2],
    [selectedNodeId]
  );

  const selectedRun = useMemo(
    () => RECENT_RUNS.find((r) => r.id === selectedRunId) ?? RECENT_RUNS[0],
    [selectedRunId]
  );

  const selectedSpan = useMemo(
    () => selectedRun.spans.find((s) => s.id === selectedSpanId) ?? selectedRun.spans[0],
    [selectedRun, selectedSpanId]
  );

  const handleTabSwitch = (tab: SwitchboardTab) => {
    aetherAudio.playTactileClick(680);
    setActiveTab(tab);
  };

  const handleJumpToRun = (runId: string) => {
    aetherAudio.playTactileClick(740);
    const target = RECENT_RUNS.find((r) => r.id === runId) ?? RECENT_RUNS[0];
    setSelectedRunId(target.id);
    setSelectedSpanId(target.spans[1]?.id ?? target.spans[0].id);
    setActiveTab('Runs');
  };

  const activeDay = DAILY_TOKENS_14D[hoveredDayIdx] ?? DAILY_TOKENS_14D[13];

  return (
    <section
      aria-label="Switchboard Agent OS — Workflows, Traces, Usage & Evaluation UI (Ref 6EE7C708)"
      className="space-y-4"
    >
      {/* Top Switchboard Header & 4 Interactive Tabs */}
      <header className="aether-card flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#7c3aed] font-display text-sm font-extrabold text-white shadow-lg shadow-violet-600/30">
            SB
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-base font-extrabold">
                Switchboard • Agent Workflows, Traces &amp; Eval OS
              </h1>
              <span className="rounded-md bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-400">
                Ref 6EE7C708 (@BUILDINDEX.DEV)
              </span>
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                OTel GenAI v1.30
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Modular patch-cable agent orchestration, waterfall span telemetry, token FinOps &amp;
              ClarifyGate evaluation matrix
            </p>
          </div>
        </div>

        <nav
          aria-label="Switchboard primary views"
          className="flex flex-wrap gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-1.5"
        >
          {(['Agents', 'Runs', 'Usage', 'Evals'] as SwitchboardTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabSwitch(tab)}
              className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                activeTab === tab
                  ? 'bg-[#7c3aed] text-white shadow-md shadow-violet-600/25'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>
      </header>

      {/* =====================================================================
          TAB 1: AGENTS — Support Triage Graph + Violet Hero + Node Inspector
         ===================================================================== */}
      {activeTab === 'Agents' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left 8 Cols: Patch-Cable Graph Canvas + Bottom Summary Strip */}
          <div className="space-y-4 xl:col-span-8">
            <div className="aether-card overflow-hidden p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-violet-400" />
                  <span className="font-display text-sm font-bold">Support triage graph</span>
                  <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-violet-300">
                    v2.4-rc2 • 7 nodes • 10 patch cables
                  </span>
                </div>

                {/* Edge Kind Color Legend */}
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  {(['route', 'tool', 'eval', 'fallback'] as AgentEdgeKind[]).map((kind) => (
                    <span key={kind} className="flex items-center gap-1.5 font-mono capitalize">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: KIND_COLOR[kind] }}
                      />
                      <span className="text-[var(--text-secondary)]">{kind}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Interactive SVG Graph with generateJackDotFloor & sampleCubicBezierEdge */}
              <div className="relative overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[#090910]">
                <svg
                  viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
                  className="h-[390px] w-full min-w-[740px] select-none"
                  role="img"
                  aria-label="Support triage graph with cubic Bezier patch cables and live signal pulses"
                >
                  <defs>
                    <radialGradient id="sb-violet-glow" cx="50%" cy="50%" r="55%">
                      <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.16" />
                      <stop offset="100%" stopColor="#090910" stopOpacity="0" />
                    </radialGradient>
                  </defs>

                  <rect width={GRAPH_W} height={GRAPH_H} fill="url(#sb-violet-glow)" />

                  {/* Jack-dot modular floor */}
                  <g aria-hidden="true">
                    {jackDots.map((dot, idx) => (
                      <circle
                        key={idx}
                        cx={dot.x}
                        cy={dot.y}
                        r={1.35}
                        fill="#a78bfa"
                        fillOpacity={dot.alpha}
                      />
                    ))}
                  </g>

                  {/* Sampled Cubic Bézier Patch Cables & Animated Signal Pulses */}
                  {sampledEdges.map((edge) => {
                    const isHighlighted =
                      edge.from === selectedNode.id || edge.to === selectedNode.id;
                    const pulsePos = samplePointAlongPolyline(
                      edge.pts,
                      pulseClock * edge.speed + edge.phaseOffset
                    );

                    return (
                      <g key={edge.id}>
                        <path
                          d={edge.svgPath}
                          fill="none"
                          stroke={edge.color}
                          strokeOpacity={isHighlighted ? 0.28 : 0.08}
                          strokeWidth={isHighlighted ? 5.5 : 3.5}
                          strokeLinecap="round"
                        />
                        <path
                          d={edge.svgPath}
                          fill="none"
                          stroke={edge.color}
                          strokeOpacity={isHighlighted ? 0.95 : 0.48}
                          strokeWidth={isHighlighted ? 2.2 : 1.5}
                          strokeDasharray={edge.kind === 'fallback' ? '5 4' : undefined}
                          strokeLinecap="round"
                        />
                        {/* Patch jack endpoints */}
                        <circle cx={edge.ax} cy={edge.ay} r={3} fill={edge.color} />
                        <circle cx={edge.bx} cy={edge.by} r={3} fill={edge.color} />
                        {/* Live signal pulse riding the sampled Float64Array */}
                        <circle
                          cx={pulsePos.x}
                          cy={pulsePos.y}
                          r={isHighlighted ? 4.4 : 3.2}
                          fill="#ffffff"
                          stroke={edge.color}
                          strokeWidth={2}
                        />
                      </g>
                    );
                  })}

                  {/* Interactive Graph Nodes */}
                  {GRAPH_NODES.map((node) => {
                    const selected = node.id === selectedNode.id;
                    const accent = KIND_COLOR[node.kind];
                    const left = node.x - NODE_W * 0.5;
                    const top = node.y - NODE_H * 0.5;

                    return (
                      <g
                        key={node.id}
                        transform={`translate(${left}, ${top})`}
                        onClick={() => {
                          aetherAudio.playTactileClick(720);
                          setSelectedNodeId(node.id);
                        }}
                        className="cursor-pointer"
                      >
                        {selected && (
                          <rect
                            x={-4}
                            y={-4}
                            width={NODE_W + 8}
                            height={NODE_H + 8}
                            rx={16}
                            fill="none"
                            stroke="#8b5cf6"
                            strokeOpacity={0.75}
                            strokeWidth={2}
                          />
                        )}
                        <rect
                          width={NODE_W}
                          height={NODE_H}
                          rx={13}
                          fill={selected ? '#19142b' : '#12121c'}
                          stroke={selected ? '#a78bfa' : '#2a2a3c'}
                          strokeWidth={selected ? 1.8 : 1.2}
                        />
                        <circle cx={15} cy={19} r={4.5} fill={accent} />
                        <text
                          x={26}
                          y={23}
                          fill="#f8fafc"
                          fontSize={12}
                          fontWeight={700}
                          fontFamily="Inter, system-ui, sans-serif"
                        >
                          {node.label}
                        </text>
                        <text
                          x={14}
                          y={41}
                          fill="#94a3b8"
                          fontSize={10}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {node.p50} • {node.successRate}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Bottom Cards Row: Electric Violet Hero + Toolkits + Just Completed */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* Violet Hero Card */}
              <div className="rounded-2xl bg-gradient-to-br from-[#7c3aed] via-[#6d28d9] to-[#4c1d95] p-4 text-white shadow-lg shadow-violet-900/30">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-violet-100">Runs today</span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-white/20 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                    +18.4%
                    <ArrowUpRight className="h-3 w-3" />
                  </span>
                </div>
                <div className="mt-2 font-display text-3xl font-extrabold tracking-tight">
                  1,285
                </div>
                <p className="mt-1.5 text-[11px] text-violet-100/85">
                  Runs today: 1,285 • 99.1% SLA adherence across 7 agent stages
                </p>
              </div>

              {/* Toolkits Card */}
              <div className="aether-card p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Toolkits
                  </span>
                  <Cpu className="h-4 w-4 text-cyan-400" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { name: 'DCGM', meta: '14ms • GPU' },
                    { name: 'Redfish', meta: '28ms • BMC' },
                    { name: 'Postgres', meta: '6ms • SQL' },
                    { name: 'Slack', meta: '42ms • Hook' },
                  ].map((tk) => (
                    <div
                      key={tk.name}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold">{tk.name}</span>
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                        {tk.meta}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Just Completed Card */}
              <div className="aether-card p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Just completed
                  </span>
                  <Activity className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="space-y-2">
                  {[
                    { id: '#8421', label: 'Chargeback / Thermal', stat: '984ms • $0.0142' },
                    { id: '#8420', label: 'NVLink CRC & CDU loop', stat: '1,142ms • $0.0178' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleJumpToRun(item.id)}
                      className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-2 text-left transition hover:border-violet-500/50"
                    >
                      <div>
                        <span className="font-mono text-xs font-extrabold text-violet-400">
                          {item.id}
                        </span>
                        <span className="ml-2 text-xs font-semibold">{item.label}</span>
                      </div>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                        {item.stat}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right 4 Cols: Selected Node Inspector (Default: Classifier) */}
          <aside className="aether-card flex flex-col justify-between space-y-4 p-4 xl:col-span-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 text-violet-400" />
                    <h2 className="font-display text-base font-extrabold">{selectedNode.label}</h2>
                    <span
                      className="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
                      style={{ backgroundColor: KIND_COLOR[selectedNode.kind] }}
                    >
                      {selectedNode.kind}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{selectedNode.role}</p>
                </div>
                <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-1 font-mono text-[11px] font-semibold">
                  {selectedNode.model}
                </span>
              </div>

              {/* 3 Key Telemetry Pills (Classifier: p50 380ms, 99.4%, $0.0042) */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-2.5">
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">Latency</div>
                  <div className="mt-1 font-mono text-sm font-extrabold text-violet-400">
                    p50 {selectedNode.p50}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-2.5">
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">
                    Reliability
                  </div>
                  <div className="mt-1 font-mono text-sm font-extrabold text-emerald-400">
                    {selectedNode.successRate}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-2.5">
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">Avg cost</div>
                  <div className="mt-1 font-mono text-sm font-extrabold">
                    {selectedNode.avgCost}
                  </div>
                </div>
              </div>

              {/* System Prompt Block */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <Terminal className="h-3.5 w-3.5 text-violet-400" />
                    System prompt
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    ~{selectedNode.tokensAvg} tok/call
                  </span>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[#090910] p-3 font-mono text-xs leading-relaxed text-slate-200">
                  {selectedNode.systemPrompt}
                </div>
              </div>

              {/* Guardrail Rules */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Guardrail rules
                  </span>
                  <span className="font-mono text-[10px] text-emerald-400">
                    {selectedNode.guardrails.length} active
                  </span>
                </div>
                <div className="space-y-2">
                  {selectedNode.guardrails.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-2"
                    >
                      <span className="text-xs">{g.rule}</span>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                          g.mode === 'ENFORCE'
                            ? 'bg-violet-500/20 text-violet-300'
                            : 'bg-cyan-500/20 text-cyan-300'
                        }`}
                      >
                        {g.mode}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2.5 text-xs">
              <span className="font-semibold text-violet-200">
                Inspect latest trace through {selectedNode.label}
              </span>
              <button
                type="button"
                onClick={() => handleJumpToRun('#8421')}
                className="rounded-lg bg-[#7c3aed] px-3 py-1 font-mono text-[11px] font-bold text-white hover:bg-violet-500"
              >
                Open #8421 →
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* =====================================================================
          TAB 2: RUNS — Split-Pane Recent Runs + Gantt Waterfall + JSON Inspector
         ===================================================================== */}
      {activeTab === 'Runs' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left 4 Cols: Recent Runs List */}
          <div className="aether-card space-y-3 p-4 xl:col-span-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-violet-400" />
                <h2 className="font-display text-sm font-bold">Recent runs</h2>
              </div>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Live stream • 1,285 today
              </span>
            </div>

            <div className="space-y-2.5">
              {RECENT_RUNS.map((run) => {
                const active = run.id === selectedRun.id;
                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => {
                      aetherAudio.playTactileClick(660);
                      setSelectedRunId(run.id);
                      setSelectedSpanId(run.spans[0].id);
                    }}
                    className={`w-full rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'border-violet-500 bg-violet-500/10 shadow-sm'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] hover:border-violet-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-extrabold text-violet-400">
                        {run.id}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          run.status === 'COMPLETED'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {run.status}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs font-bold leading-snug">{run.title}</div>
                    <div className="mt-1 text-[11px] text-[var(--text-secondary)]">{run.tier}</div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px]">
                      <span className="text-slate-300">{run.durationLabel}</span>
                      <span className="text-[var(--text-secondary)]">{run.tokensLabel}</span>
                      <span className="font-bold text-violet-300">{run.costLabel}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 8 Cols: Gantt Waterfall Span Timeline + JSON Input/Output Inspector */}
          <div className="space-y-4 xl:col-span-8">
            <div className="aether-card p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-violet-400">
                      {selectedRun.id}
                    </span>
                    <h2 className="font-display text-sm font-extrabold">{selectedRun.title}</h2>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Gantt Waterfall Span Timeline • Click any span bar to inspect structured JSON
                    I/O
                  </p>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                  <span className="rounded-lg bg-[var(--bg-surface-recessed)] px-2.5 py-1">
                    <Clock className="mr-1 inline h-3.5 w-3.5 text-violet-400" />
                    {selectedRun.durationLabel}
                  </span>
                  <span className="rounded-lg bg-[var(--bg-surface-recessed)] px-2.5 py-1">
                    {selectedRun.tokensLabel}
                  </span>
                  <span className="rounded-lg bg-violet-500/15 px-2.5 py-1 font-bold text-violet-300">
                    {selectedRun.costLabel}
                  </span>
                </div>
              </div>

              {/* Waterfall Rows: router -> classifier -> cfd_stencil_probe -> redfish_cap_check -> synthesizer */}
              <div className="space-y-2.5">
                {selectedRun.spans.map((span) => {
                  const leftPct = (span.startMs / selectedRun.totalMs) * 100;
                  const widthPct = Math.max(5, (span.durationMs / selectedRun.totalMs) * 100);
                  const isSelected = span.id === selectedSpan.id;
                  const barColor = KIND_COLOR[span.kind];

                  return (
                    <button
                      key={span.id}
                      type="button"
                      onClick={() => {
                        aetherAudio.playTactileClick(760);
                        setSelectedSpanId(span.id);
                      }}
                      className={`grid w-full grid-cols-12 items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                        isSelected
                          ? 'border-violet-500 bg-violet-500/10'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] hover:border-violet-500/40'
                      }`}
                    >
                      <div className="col-span-4 flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: barColor }}
                        />
                        <div className="truncate">
                          <div className="font-mono text-xs font-bold">{span.name}</div>
                          <div className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                            {span.modelOrTool}
                          </div>
                        </div>
                      </div>

                      <div className="col-span-6">
                        <div className="relative h-6 w-full overflow-hidden rounded-lg bg-[#090910]">
                          <div
                            className="absolute top-1 bottom-1 rounded-md transition-all"
                            style={{
                              left: `${leftPct}%`,
                              width: `${Math.min(100 - leftPct, widthPct)}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                      </div>

                      <div className="col-span-2 text-right font-mono text-[11px]">
                        <div className="font-bold">{span.durationMs}ms</div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          +{span.startMs}ms • {span.tokens}t
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* JSON Input / Output Inspector */}
            <div className="aether-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-cyan-400" />
                  <h3 className="font-display text-sm font-bold">
                    Span JSON Inspector •{' '}
                    <span className="font-mono text-violet-400">{selectedSpan.name}</span>
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                  {selectedSpan.tokens} tok • {selectedSpan.cost} • {selectedSpan.durationMs}ms
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[#090910] p-3">
                  <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-violet-400">
                    Input payload
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-200">
                    {JSON.stringify(selectedSpan.inputJson, null, 2)}
                  </pre>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[#090910] p-3">
                  <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Output payload
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-200">
                    {JSON.stringify(selectedSpan.outputJson, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: USAGE — 4 KPIs + 14-Bar Stacked Chart + Budget Donut + Workflows
         ===================================================================== */}
      {activeTab === 'Usage' && (
        <div className="space-y-4">
          {/* 4 FinOps KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* Electric Violet Spend MTD Card */}
            <div className="rounded-2xl bg-gradient-to-br from-[#7c3aed] via-[#6d28d9] to-[#4c1d95] p-4 text-white shadow-lg shadow-violet-900/30">
              <div className="flex items-center justify-between text-xs font-semibold text-violet-100">
                <span>Spend MTD</span>
                <DollarSign className="h-4 w-4" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold">$18,426</div>
              <div className="mt-1 font-mono text-[11px] text-violet-100/90">
                Engine model: ${finOpsSnapshot.spendMtdUsd.toLocaleString()} • 73.7% of cap
              </div>
            </div>

            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Tokens</span>
                <Zap className="h-4 w-4 text-violet-400" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold">938.5M</div>
              <div className="mt-1 font-mono text-[11px] text-emerald-400">
                484.3M in • 330.7M cached • 123.5M out+reason
              </div>
            </div>

            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Avg cost / run</span>
                <Activity className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold">$0.084</div>
              <div className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                Across 219,330 orchestrated traces MTD
              </div>
            </div>

            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Cache hit rate</span>
                <Database className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold">38.6%</div>
              <div className="mt-1 font-mono text-[11px] text-emerald-400">
                $7,440 saved via 90%-off prefix caching
              </div>
            </div>
          </div>

          {/* Middle Row: 14-Bar Stacked Chart + Monthly Budget Donut */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            {/* 14-Bar Stacked Tokens Per Day Chart */}
            <div className="aether-card p-4 xl:col-span-8">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-extrabold">Tokens per day</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    14-day stacked volume (M tokens) • Hover bar to inspect{' '}
                    <span className="font-mono font-semibold text-violet-400">{activeDay.day}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#8b5cf6]" /> Input (
                    {activeDay.inputM}M)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#22d3ee]" /> Cached (
                    {activeDay.cachedM}M)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#10b981]" /> Output (
                    {activeDay.outputM}M)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#f59e0b]" /> Reasoning (
                    {activeDay.reasoningM}M)
                  </span>
                </div>
              </div>

              <div className="grid h-56 grid-cols-14 items-end gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[#090910] px-3 pt-6 pb-3">
                {DAILY_TOKENS_14D.map((d, idx) => {
                  const maxTotal = 95;
                  const inPct = (d.inputM / maxTotal) * 100;
                  const cachePct = (d.cachedM / maxTotal) * 100;
                  const outPct = (d.outputM / maxTotal) * 100;
                  const reasPct = (d.reasoningM / maxTotal) * 100;
                  const isFocused = idx === hoveredDayIdx;

                  return (
                    <button
                      key={d.day}
                      type="button"
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onClick={() => setHoveredDayIdx(idx)}
                      className="group flex h-full flex-col items-center justify-end focus:outline-none"
                      aria-label={`${d.day} token breakdown`}
                    >
                      <div
                        className={`flex w-full max-w-[26px] flex-col-reverse overflow-hidden rounded-t-md transition ${
                          isFocused ? 'ring-2 ring-violet-400' : 'opacity-85 group-hover:opacity-100'
                        }`}
                        style={{ height: '100%' }}
                      >
                        <div style={{ height: `${inPct}%` }} className="w-full bg-[#8b5cf6]" />
                        <div style={{ height: `${cachePct}%` }} className="w-full bg-[#22d3ee]" />
                        <div style={{ height: `${outPct}%` }} className="w-full bg-[#10b981]" />
                        <div style={{ height: `${reasPct}%` }} className="w-full bg-[#f59e0b]" />
                      </div>
                      <span className="mt-1.5 truncate font-mono text-[9px] text-[var(--text-secondary)]">
                        {d.day.split(' ')[1]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Monthly Budget Donut ($18,426 / $25,000) */}
            <div className="aether-card flex flex-col items-center justify-between p-4 xl:col-span-4">
              <div className="w-full">
                <h2 className="font-display text-sm font-extrabold">Monthly budget</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Enterprise AI token guardrail allocation
                </p>
              </div>

              <div className="relative my-3 flex items-center justify-center">
                <svg width="184" height="184" viewBox="0 0 184 184">
                  <circle
                    cx="92"
                    cy="92"
                    r="70"
                    fill="none"
                    stroke="rgba(148,163,184,0.16)"
                    strokeWidth="16"
                  />
                  <circle
                    cx="92"
                    cy="92"
                    r="70"
                    fill="none"
                    stroke="#7c3aed"
                    strokeWidth="16"
                    strokeLinecap="round"
                    strokeDasharray={`${2 * Math.PI * 70 * 0.737} ${2 * Math.PI * 70}`}
                    transform="rotate(-90 92 92)"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-display text-xl font-extrabold">$18,426</span>
                  <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                    / $25,000
                  </span>
                  <span className="mt-1 rounded-full bg-violet-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-300">
                    73.7% used
                  </span>
                </div>
              </div>

              <div className="w-full space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Remaining headroom</span>
                  <span className="font-bold text-emerald-400">$6,574</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Projected EOM</span>
                  <span className="font-bold">$22,890 (On track)</span>
                </div>
              </div>
            </div>
          </div>

          {/* Top Workflows Table */}
          <div className="aether-card overflow-x-auto p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-extrabold">Top workflows</h2>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Sorted by MTD token spend
              </span>
            </div>

            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                  <th className="py-2 pr-4">Workflow</th>
                  <th className="py-2 pr-4">Version</th>
                  <th className="py-2 pr-4">Runs</th>
                  <th className="py-2 pr-4">Tokens</th>
                  <th className="py-2 pr-4">Cache hit</th>
                  <th className="py-2 pr-4">Avg cost</th>
                  <th className="py-2 text-right">Spend MTD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {TOP_WORKFLOWS.map((wf) => (
                  <tr key={wf.name} className="hover:bg-[var(--accent-soft)]/30">
                    <td className="py-2.5 pr-4 font-semibold">{wf.name}</td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-violet-400">
                      {wf.version}
                    </td>
                    <td className="py-2.5 pr-4 font-mono">{wf.runs}</td>
                    <td className="py-2.5 pr-4 font-mono">{wf.tokens}</td>
                    <td className="py-2.5 pr-4 font-mono text-emerald-400">{wf.cacheHit}</td>
                    <td className="py-2.5 pr-4 font-mono">{wf.avgCost}</td>
                    <td className="py-2.5 text-right font-mono font-bold">{wf.spend}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: EVALS — 4 KPIs + 6x7 Violet Evaluation Matrix + ClarifyGate Diff
         ===================================================================== */}
      {activeTab === 'Evals' && (
        <div className="space-y-4">
          {/* 4 Eval KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Overall pass rate</span>
                <CheckCircle2 className="h-4 w-4 text-violet-400" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold text-violet-400">88.3%</div>
              <div className="mt-1 font-mono text-[11px] text-emerald-400">
                +3.3 pts vs v2.3-prod baseline
              </div>
            </div>

            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Faithfulness</span>
                <Sparkles className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold">91.0%</div>
              <div className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                Zero ungrounded numeric citations
              </div>
            </div>

            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Tool accuracy</span>
                <Cpu className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold">0.92</div>
              <div className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                AST-verified DCGM, Redfish &amp; SQL args
              </div>
            </div>

            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Dataset cases</span>
                <Layers className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 font-display text-3xl font-extrabold">240</div>
              <div className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                Golden production traces across 7 suites
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            {/* Left 8 Cols: 6x7 2D Violet Heatmap Evaluation Matrix */}
            <div className="aether-card overflow-x-auto p-4 xl:col-span-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-extrabold">Evaluation matrix</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    6 models/versions × 7 golden evaluation suites • Click any cell to inspect
                  </p>
                </div>
                <span className="font-mono text-[11px] text-violet-300">
                  Selected: {EVAL_MATRIX_ROWS[selectedEvalCell.row].model} ×{' '}
                  {EVAL_SUITES[selectedEvalCell.col]} (
                  {EVAL_MATRIX_ROWS[selectedEvalCell.row].scores[selectedEvalCell.col]})
                </span>
              </div>

              <table className="w-full min-w-[640px] border-separate border-spacing-1.5 text-xs">
                <thead>
                  <tr>
                    <th className="px-2 py-1.5 text-left font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                      Model / Version
                    </th>
                    {EVAL_SUITES.map((suite) => (
                      <th
                        key={suite}
                        className="px-2 py-1.5 text-center font-mono text-[10px] font-bold text-[var(--text-secondary)]"
                      >
                        {suite}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {EVAL_MATRIX_ROWS.map((row, rIdx) => (
                    <tr key={row.model}>
                      <td className="rounded-lg bg-[var(--bg-surface-recessed)] px-2.5 py-2">
                        <div className="font-mono text-xs font-bold">{row.model}</div>
                        <div className="font-mono text-[9px] text-violet-400">{row.tag}</div>
                      </td>
                      {row.scores.map((score, cIdx) => {
                        const norm = Math.max(0.16, Math.min(0.95, (score - 70) / 30));
                        const isCellSelected =
                          selectedEvalCell.row === rIdx && selectedEvalCell.col === cIdx;

                        return (
                          <td key={EVAL_SUITES[cIdx]} className="p-0">
                            <button
                              type="button"
                              onClick={() => {
                                aetherAudio.playTactileClick(700 + score * 2);
                                setSelectedEvalCell({ row: rIdx, col: cIdx });
                              }}
                              style={{
                                backgroundColor: `rgba(124, 58, 237, ${norm.toFixed(2)})`,
                              }}
                              className={`flex h-11 w-full items-center justify-center rounded-lg font-mono text-xs font-extrabold text-white transition ${
                                isCellSelected
                                  ? 'ring-2 ring-white'
                                  : 'hover:ring-1 hover:ring-violet-300'
                              }`}
                            >
                              {score}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Right 4 Cols: ClarifyGate Suite + Compare Diff (89.2 vs 85.9, +3.3) */}
            <div className="space-y-4 xl:col-span-4">
              {/* ClarifyGate Suite Card */}
              <div className="aether-card space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-violet-400" />
                    <h3 className="font-display text-sm font-extrabold">ClarifyGate</h3>
                  </div>
                  <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-violet-300">
                    42 cases • 94% pass
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Evaluates whether the classifier halts premature tool execution and asks a concise
                  disambiguating question when tenant rack_id or invoice_id is underspecified.
                </p>

                <div className="space-y-2 font-mono text-[11px]">
                  {[
                    { label: 'Ambiguity recall', val: '96.2%' },
                    { label: 'Zero false-clarify on complete tickets', val: '93.8%' },
                    { label: 'Single-turn resolution lift', val: '+14.6%' },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-2"
                    >
                      <span className="text-[var(--text-secondary)]">{m.label}</span>
                      <span className="font-bold text-violet-300">{m.val}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Compare Diff Card: 89.2 vs 85.9 (+3.3) */}
              <div className="aether-card space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-extrabold">Compare</h3>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-xs font-extrabold text-emerald-400">
                    +3.3
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-violet-500/40 bg-violet-500/10 p-3">
                    <div className="font-mono text-[10px] font-bold text-violet-300">
                      v2.4-rc2 (Candidate)
                    </div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-white">89.2</div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
                    <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                      v2.3-prod (Baseline)
                    </div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-[var(--text-secondary)]">
                      85.9
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5 font-mono text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">ClarifyGate delta</span>
                    <span className="font-bold text-emerald-400">94 vs 88 (+6.0)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">ChargebackSQL delta</span>
                    <span className="font-bold text-emerald-400">88 vs 84 (+4.0)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Regression gates</span>
                    <span className="font-bold text-violet-300">0 regressions</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default SwitchboardAgentOsPage;
