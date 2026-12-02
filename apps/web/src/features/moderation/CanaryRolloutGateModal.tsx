import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Flame,
  GitBranch,
  Send,
  ShieldAlert,
  ShieldCheck,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import { ChangeModerationRequest, OtelGenAiSpan } from '@aether/shared-types';

export interface CanaryRolloutGateModalProps {
  cr: ChangeModerationRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onApprove?: (id: string) => void;
  onDecline?: (id: string) => void;
  onOpenInStudio?: (cr: ChangeModerationRequest) => void;
}

type ModalTab = 'risk-5d' | 'argo-webhook' | 'otel-trace';

interface RiskDimension {
  id: string;
  label: string;
  shortLabel: string;
  weightPct: number;
  score: number;
  rawValue: string;
  threshold: string;
  status: 'NOMINAL' | 'ELEVATED' | 'CRITICAL';
  rationale: string;
}

interface OtelTraceNode extends OtelGenAiSpan {
  parentSpanId: string | null;
  depth: number;
  startOffsetMs: number;
  kind: 'CLIENT' | 'INTERNAL' | 'SERVER';
  children: OtelTraceNode[];
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function compute5DRiskDimensions(cr: ChangeModerationRequest): RiskDimension[] {
  const tempDelta = cr.predictedMaxTempAfterC - cr.predictedMaxTempBeforeC;
  const tempScore = clamp(
    Math.round(
      Math.max(0, cr.predictedMaxTempAfterC - 68) * 3.1 +
        (tempDelta > 0 ? tempDelta * 6.5 : tempDelta * 1.5)
    ),
    4,
    98
  );

  const rciScore = clamp(
    Math.round((100 - cr.predictedRciHiAfter) * 7.2 + Math.max(0, cr.predictedRciHiBefore - cr.predictedRciHiAfter) * 3.0),
    3,
    96
  );

  const dewScore = clamp(
    Math.round(Math.max(0, 10 - cr.dewPointMarginC) * 9.5),
    5,
    95
  );

  const blastScore = clamp(
    Math.round((cr.blastRadiusGpus / 280) * 82 + (cr.category === 'AI_WORKLOAD_DEPLOY' ? 12 : 0)),
    8,
    96
  );

  const finopsScore = clamp(
    Math.round(
      cr.estimatedMonthlyDeltaUsd >= 0
        ? 35 + Math.min(60, (cr.estimatedMonthlyDeltaUsd / 20000) * 58)
        : Math.max(6, 26 - (Math.abs(cr.estimatedMonthlyDeltaUsd) / 15000) * 18)
    ),
    5,
    95
  );

  const toStatus = (s: number): RiskDimension['status'] =>
    s >= 70 ? 'CRITICAL' : s >= 38 ? 'ELEVATED' : 'NOMINAL';

  return [
    {
      id: 'd1-cfd-temp',
      label: 'D1 · ΔT Peak CFD',
      shortLabel: 'ΔT CFD',
      weightPct: 30,
      score: tempScore,
      rawValue: `${cr.predictedMaxTempAfterC.toFixed(1)}°C (${tempDelta >= 0 ? '+' : ''}${tempDelta.toFixed(1)}°C)`,
      threshold: '≤ 84.0°C (ASHRAE HBM3e Guard)',
      status: toStatus(tempScore),
      rationale:
        tempDelta > 0
          ? 'Incremento de fluxo térmico eleva risco de thermal throttling HBM3e.'
          : 'Redução térmica prevista alivia margem até o limite de throttling.',
    },
    {
      id: 'd2-rci-hi',
      label: 'D2 · ASHRAE RCI_HI',
      shortLabel: 'RCI_HI',
      weightPct: 25,
      score: rciScore,
      rawValue: `${cr.predictedRciHiAfter.toFixed(1)}% (antes ${cr.predictedRciHiBefore.toFixed(1)}%)`,
      threshold: '≥ 95.0% (ASHRAE TC 9.9 Ideal)',
      status: toStatus(rciScore),
      rationale:
        cr.predictedRciHiAfter < 95
          ? 'Recirculação de ar quente excede envelope recomendado no corredor.'
          : 'Conformidade térmica de insuflamento preservada acima de 95%.',
    },
    {
      id: 'd3-dew-point',
      label: 'D3 · CDU Dew-Point Margin',
      shortLabel: 'Dew-Pt',
      weightPct: 20,
      score: dewScore,
      rawValue: `+${cr.dewPointMarginC.toFixed(1)}°C acima T_dew`,
      threshold: '≥ +2.5°C (Magnus-Tetens PID)',
      status: toStatus(dewScore),
      rationale:
        cr.dewPointMarginC < 4
          ? 'Margem estreita contra condensação em manifold secundário PG25.'
          : 'Folga segura acima do ponto de orvalho calculado para a sala.',
    },
    {
      id: 'd4-blast-radius',
      label: 'D4 · GPU Blast Radius',
      shortLabel: 'Blast',
      weightPct: 15,
      score: blastScore,
      rawValue: `${cr.blastRadiusGpus} GPUs (${cr.category})`,
      threshold: '≤ 128 GPUs / Canary Step',
      status: toStatus(blastScore),
      rationale:
        cr.blastRadiusGpus > 128
          ? 'Domínio de falha abrange múltiplos racks de alta densidade.'
          : 'Raio de impacto contido dentro de janela canary controlada.',
    },
    {
      id: 'd5-focus-finops',
      label: 'D5 · FOCUS 1.1 FinOps',
      shortLabel: 'FOCUS',
      weightPct: 10,
      score: finopsScore,
      rawValue:
        cr.estimatedMonthlyDeltaUsd >= 0
          ? `+$${cr.estimatedMonthlyDeltaUsd.toLocaleString()}/mo`
          : `-$${Math.abs(cr.estimatedMonthlyDeltaUsd).toLocaleString()}/mo`,
      threshold: 'Budget Guardrail ≤ +$10k/mo',
      status: toStatus(finopsScore),
      rationale:
        cr.estimatedMonthlyDeltaUsd > 0
          ? 'Acréscimo de OpEx energético e custo por hora de cluster.'
          : 'Redução líquida de custo operacional e melhoria de PUE/SCI.',
    },
  ];
}

function buildArgoAnalysisRunPayload(cr: ChangeModerationRequest, dimensions: RiskDimension[]) {
  const phase =
    cr.canaryGateStatus === 'PASS'
      ? 'Successful'
      : cr.canaryGateStatus === 'WARN'
        ? 'Inconclusive'
        : 'Failed';
  const slug = cr.code.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const tempAfter = Number(cr.predictedMaxTempAfterC.toFixed(2));
  const rciAfter = Number(cr.predictedRciHiAfter.toFixed(2));
  const dewMargin = Number(cr.dewPointMarginC.toFixed(2));

  return {
    webhookEvent: 'argo.rollouts.analysis_run.evaluated',
    deliveredAt: cr.createdAtIso,
    rolloutRef: {
      name: `aether-${cr.presetTarget}-canary`,
      namespace: 'aetherflow-gpu-prod',
      changeRequestCode: cr.code,
      decision: cr.canaryGateStatus,
      rollbackTriggered: cr.canaryGateStatus === 'BLOCK_ROLLBACK',
    },
    analysisRun: {
      apiVersion: 'argoproj.io/v1alpha1',
      kind: 'AnalysisRun',
      metadata: {
        name: `thermal-gate-${slug}-rev1`,
        namespace: 'aetherflow-gpu-prod',
        labels: {
          'aetherflow.io/cr-code': cr.code,
          'aetherflow.io/preset': cr.presetTarget,
          'aetherflow.io/gate-status': cr.canaryGateStatus,
        },
        annotations: {
          'aetherflow.io/risk-score-5d': String(cr.riskScore),
          'aetherflow.io/author': cr.authorName,
          'aetherflow.io/blast-radius-gpus': String(cr.blastRadiusGpus),
        },
      },
      spec: {
        metrics: [
          {
            name: 'cfd-peak-temp-c',
            interval: '15s',
            count: 3,
            successCondition: 'result[0] <= 84.0',
            failureLimit: 0,
            provider: {
              web: {
                url: 'https://cfd-twin.aetherflow.svc/api/v1/sor/evaluate',
                jsonPath: '$.stats.maxTempC',
              },
            },
          },
          {
            name: 'ashrae-rci-hi-pct',
            interval: '15s',
            successCondition: 'result[0] >= 95.0',
            failureLimit: 0,
            provider: {
              prometheus: {
                address: 'http://prometheus.monitoring.svc:9090',
                query: `aether_ashrae_rci_hi_pct{preset="${cr.presetTarget}"}`,
              },
            },
          },
          {
            name: 'cdu-dewpoint-margin-c',
            interval: '15s',
            successCondition: 'result[0] >= 2.5',
            failureLimit: 0,
            provider: {
              prometheus: {
                address: 'http://prometheus.monitoring.svc:9090',
                query: 'aether_cdu_dewpoint_margin_c{loop="secondary-pg25"}',
              },
            },
          },
          {
            name: 'sre-5d-risk-score',
            interval: '15s',
            successCondition: 'result[0] < 70',
            failureLimit: 0,
            provider: {
              web: {
                url: 'https://canary-gate.aetherflow.svc/api/v1/risk-5d',
                jsonPath: '$.compositeScore',
              },
            },
          },
        ],
      },
      status: {
        phase,
        message:
          cr.canaryGateStatus === 'BLOCK_ROLLBACK'
            ? `Canary aborted: Peak CFD ${tempAfter}°C > 84.0°C and 5D Risk ${cr.riskScore}/100 >= 70`
            : cr.canaryGateStatus === 'WARN'
              ? `Manual CAB review required (5D Risk ${cr.riskScore}/100, Blast Radius ${cr.blastRadiusGpus} GPUs)`
              : `All 5D thermal & FinOps invariants satisfied (5D Risk ${cr.riskScore}/100)`,
        metricResults: [
          {
            name: 'cfd-peak-temp-c',
            phase: tempAfter <= 84.0 ? 'Successful' : 'Failed',
            measurements: [{ value: tempAfter, phase: tempAfter <= 84.0 ? 'Successful' : 'Failed' }],
          },
          {
            name: 'ashrae-rci-hi-pct',
            phase: rciAfter >= 95.0 ? 'Successful' : 'Failed',
            measurements: [{ value: rciAfter, phase: rciAfter >= 95.0 ? 'Successful' : 'Failed' }],
          },
          {
            name: 'cdu-dewpoint-margin-c',
            phase: dewMargin >= 2.5 ? 'Successful' : 'Failed',
            measurements: [{ value: dewMargin, phase: dewMargin >= 2.5 ? 'Successful' : 'Failed' }],
          },
          {
            name: 'sre-5d-risk-score',
            phase: cr.riskScore < 70 ? 'Successful' : 'Failed',
            measurements: [
              {
                value: cr.riskScore,
                breakdown5D: Object.fromEntries(dimensions.map((d) => [d.shortLabel, d.score])),
              },
            ],
          },
        ],
      },
    },
  };
}

function toYamlString(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') {
    if (/[:\n"{}[\]#]/.test(value) || value === '') {
      return JSON.stringify(value);
    }
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value
      .map((item) => {
        if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
          const entries = Object.entries(item as Record<string, unknown>);
          if (entries.length === 0) return `${pad}- {}`;
          const [firstKey, firstVal] = entries[0];
          const firstLine =
            typeof firstVal === 'object' && firstVal !== null
              ? `${pad}- ${firstKey}:\n${toYamlString(firstVal, indent + 2)}`
              : `${pad}- ${firstKey}: ${toYamlString(firstVal, indent + 2)}`;
          const restLines = entries
            .slice(1)
            .map(([k, v]) =>
              typeof v === 'object' && v !== null
                ? `${'  '.repeat(indent + 1)}${k}:\n${toYamlString(v, indent + 2)}`
                : `${'  '.repeat(indent + 1)}${k}: ${toYamlString(v, indent + 2)}`
            );
          return [firstLine, ...restLines].join('\n');
        }
        return `${pad}- ${toYamlString(item, indent + 1)}`;
      })
      .join('\n');
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return '{}';
  return entries
    .map(([k, v]) => {
      if (typeof v === 'object' && v !== null) {
        if (Array.isArray(v) && v.length === 0) return `${pad}${k}: []`;
        return `${pad}${k}:\n${toYamlString(v, indent + 1)}`;
      }
      return `${pad}${k}: ${toYamlString(v, indent + 1)}`;
    })
    .join('\n');
}

function buildOtelTraceTree(
  cr: ChangeModerationRequest,
  dimensions: RiskDimension[]
): { traceId: string; totalDurationMs: number; root: OtelTraceNode; flatNodes: OtelTraceNode[] } {
  const seed = cr.code.replace(/[^0-9]/g, '') || '4091';
  const traceId = `4bf92f3577b34da6a3ce929d0e0e${seed.padStart(4, '0')}`;
  const isRollback = cr.canaryGateStatus === 'BLOCK_ROLLBACK';

  const sorSpan: OtelTraceNode = {
    spanId: `sp-${seed}-sor`,
    parentSpanId: `sp-${seed}-root`,
    depth: 1,
    startOffsetMs: 14,
    durationMs: 68,
    kind: 'INTERNAL',
    name: 'gen_ai.execute_tool cfd_red_black_sor',
    status: 'OK',
    attributes: {
      'gen_ai.operation.name': 'execute_tool',
      'gen_ai.tool.name': 'cfd_red_black_sor',
      'gen_ai.tool.call.id': `call_sor_${seed}`,
      'cfd.preset_id': cr.presetTarget,
      'cfd.delta_heat_kw': cr.deltaHeatKw,
      'cfd.delta_inlet_u_ms': cr.deltaInletU,
      'cfd.peak_temp_before_c': cr.predictedMaxTempBeforeC,
      'cfd.peak_temp_after_c': cr.predictedMaxTempAfterC,
    },
    children: [],
  };

  const ashraeSpan: OtelTraceNode = {
    spanId: `sp-${seed}-ashrae`,
    parentSpanId: `sp-${seed}-root`,
    depth: 1,
    startOffsetMs: 84,
    durationMs: 32,
    kind: 'INTERNAL',
    name: 'gen_ai.execute_tool ashrae_rci_cdu_guard',
    status: cr.predictedRciHiAfter < 90 ? 'ERROR' : 'OK',
    attributes: {
      'gen_ai.operation.name': 'execute_tool',
      'gen_ai.tool.name': 'ashrae_rci_cdu_guard',
      'gen_ai.tool.call.id': `call_ashrae_${seed}`,
      'ashrae.rci_hi_after_pct': cr.predictedRciHiAfter,
      'cdu.dew_point_margin_c': cr.dewPointMarginC,
      'sre.blast_radius_gpus': cr.blastRadiusGpus,
    },
    children: [],
  };

  const riskSpan: OtelTraceNode = {
    spanId: `sp-${seed}-risk`,
    parentSpanId: `sp-${seed}-root`,
    depth: 1,
    startOffsetMs: 118,
    durationMs: 46,
    kind: 'CLIENT',
    name: 'gen_ai.chat gemini-thermal-ops (5D Risk Synthesis)',
    status: 'OK',
    attributes: {
      'gen_ai.operation.name': 'chat',
      'gen_ai.system': 'google_gemini',
      'gen_ai.request.model': 'gemini-thermal-ops-v3',
      'gen_ai.usage.input_tokens': 1140 + cr.blastRadiusGpus,
      'gen_ai.usage.output_tokens': 318,
      'gen_ai.response.finish_reasons': '["stop"]',
      'sre.risk_score_5d': cr.riskScore,
      'sre.d1_cfd_score': dimensions[0].score,
      'sre.d2_rci_score': dimensions[1].score,
    },
    children: [
      {
        spanId: `sp-${seed}-argo`,
        parentSpanId: `sp-${seed}-risk`,
        depth: 2,
        startOffsetMs: 132,
        durationMs: 28,
        kind: 'CLIENT',
        name: 'gen_ai.execute_tool argo_rollouts_analysis_gate',
        status: isRollback ? 'ERROR' : 'OK',
        attributes: {
          'gen_ai.operation.name': 'execute_tool',
          'gen_ai.tool.name': 'argo_rollouts_analysis_gate',
          'argo.kind': 'AnalysisRun',
          'argo.gate_decision': cr.canaryGateStatus,
          'argo.rollback_triggered': isRollback,
        },
        children: [],
      },
    ],
  };

  const root: OtelTraceNode = {
    spanId: `sp-${seed}-root`,
    parentSpanId: null,
    depth: 0,
    startOffsetMs: 0,
    durationMs: 172,
    kind: 'SERVER',
    name: `gen_ai.invoke_agent aetherbot-canary-gate (${cr.code})`,
    status: isRollback ? 'ERROR' : 'OK',
    attributes: {
      'gen_ai.operation.name': 'invoke_agent',
      'gen_ai.system': 'aetherflow-aiops',
      'gen_ai.agent.name': 'AetherBot-CanaryGate',
      'gen_ai.agent.id': 'agent-cab-v3',
      'gen_ai.request.model': 'gemini-thermal-ops-v3',
      'gen_ai.usage.input_tokens': 1420 + cr.blastRadiusGpus,
      'gen_ai.usage.output_tokens': 412,
      'cr.code': cr.code,
      'cr.category': cr.category,
    },
    children: [sorSpan, ashraeSpan, riskSpan],
  };

  const flatNodes: OtelTraceNode[] = [];
  const walk = (n: OtelTraceNode) => {
    flatNodes.push(n);
    n.children.forEach(walk);
  };
  walk(root);

  return { traceId, totalDurationMs: root.durationMs, root, flatNodes };
}

const Radar5DChart: React.FC<{
  dimensions: RiskDimension[];
  gateStatus: ChangeModerationRequest['canaryGateStatus'];
}> = ({ dimensions, gateStatus }) => {
  const size = 228;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 74;
  const count = dimensions.length;

  const pointAt = (index: number, pct: number): [number, number] => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    const r = radius * (pct / 100);
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  };

  const polygonPoints = dimensions
    .map((d, i) => pointAt(i, d.score).join(','))
    .join(' ');

  const strokeColor =
    gateStatus === 'PASS' ? '#10b981' : gateStatus === 'WARN' ? '#f59e0b' : '#f43f5e';
  const fillColor =
    gateStatus === 'PASS'
      ? 'rgba(16, 185, 129, 0.24)'
      : gateStatus === 'WARN'
        ? 'rgba(245, 158, 11, 0.24)'
        : 'rgba(244, 63, 94, 0.24)';

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-56 w-56 select-none"
      role="img"
      aria-label="Gráfico Radar de Risco SRE em 5 Dimensões"
    >
      {[33, 66, 100].map((ring) => {
        const pts = dimensions.map((_, i) => pointAt(i, ring).join(',')).join(' ');
        return (
          <polygon
            key={ring}
            points={pts}
            fill="none"
            stroke="currentColor"
            strokeOpacity={ring === 100 ? 0.22 : 0.12}
            strokeDasharray={ring === 66 ? '3 3' : undefined}
          />
        );
      })}

      {dimensions.map((d, i) => {
        const [x2, y2] = pointAt(i, 100);
        const [lx, ly] = pointAt(i, 124);
        return (
          <g key={d.id}>
            <line
              x1={cx}
              y1={cy}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              strokeOpacity={0.16}
            />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-current font-mono-tabular text-[9px] font-bold opacity-80"
            >
              {d.shortLabel} ({d.score})
            </text>
          </g>
        );
      })}

      <polygon
        points={polygonPoints}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={2}
        strokeLinejoin="round"
      />

      {dimensions.map((d, i) => {
        const [px, py] = pointAt(i, d.score);
        return (
          <circle
            key={d.id}
            cx={px}
            cy={py}
            r={3.5}
            fill={strokeColor}
            stroke="#0f172a"
            strokeWidth={1}
          />
        );
      })}
    </svg>
  );
};

/**
 * Modal do Módulo 05 — Canary Rollout Gate Inspector:
 * 1. Score de Risco SRE em 5 Dimensões + Radar 5D
 * 2. Payload Webhook compatível com Argo Rollouts AnalysisRun (JSON/YAML + Dispatch Test)
 * 3. Visualizador de Trace Tree OpenTelemetry GenAI (gen_ai.*) com Waterfall e atributos
 */
export const CanaryRolloutGateModal: React.FC<CanaryRolloutGateModalProps> = ({
  cr,
  isOpen,
  onClose,
  onApprove,
  onDecline,
  onOpenInStudio,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('risk-5d');
  const [payloadFormat, setPayloadFormat] = useState<'json' | 'yaml'>('json');
  const [copied, setCopied] = useState(false);
  const [webhookDispatchResult, setWebhookDispatchResult] = useState<string | null>(null);
  const [collapsedSpans, setCollapsedSpans] = useState<Record<string, boolean>>({});
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    setWebhookDispatchResult(null);
    setCopied(false);
    setCollapsedSpans({});
    setSelectedSpanId(null);
  }, [cr?.id]);

  const dimensions = useMemo(() => (cr ? compute5DRiskDimensions(cr) : []), [cr]);
  const argoPayload = useMemo(
    () => (cr ? buildArgoAnalysisRunPayload(cr, dimensions) : null),
    [cr, dimensions]
  );
  const otelTrace = useMemo(
    () => (cr ? buildOtelTraceTree(cr, dimensions) : null),
    [cr, dimensions]
  );

  useEffect(() => {
    if (otelTrace && !selectedSpanId) {
      setSelectedSpanId(otelTrace.root.spanId);
    }
  }, [otelTrace, selectedSpanId]);

  if (!isOpen || !cr || !argoPayload || !otelTrace) return null;

  const formattedPayload =
    payloadFormat === 'json'
      ? JSON.stringify(argoPayload, null, 2)
      : toYamlString(argoPayload);

  const selectedSpan =
    otelTrace.flatNodes.find((n) => n.spanId === selectedSpanId) ?? otelTrace.root;

  const visibleTraceNodes = (() => {
    const out: OtelTraceNode[] = [];
    const visit = (node: OtelTraceNode) => {
      out.push(node);
      if (!collapsedSpans[node.spanId]) {
        node.children.forEach(visit);
      }
    };
    visit(otelTrace.root);
    return out;
  })();

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(formattedPayload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleSimulateDispatch = () => {
    if (cr.canaryGateStatus === 'BLOCK_ROLLBACK') {
      setWebhookDispatchResult(
        `HTTP 409 Conflict · AnalysisRun ${argoPayload.analysisRun.metadata.name} -> Rollback triggered on Rollout/${argoPayload.rolloutRef.name}`
      );
    } else if (cr.canaryGateStatus === 'WARN') {
      setWebhookDispatchResult(
        `HTTP 202 Accepted · AnalysisRun ${argoPayload.analysisRun.metadata.name} -> Paused for CAB Thermal Approval`
      );
    } else {
      setWebhookDispatchResult(
        `HTTP 200 OK · AnalysisRun ${argoPayload.analysisRun.metadata.name} -> Canary promotion authorized`
      );
    }
  };

  const gateBadgeClass =
    cr.canaryGateStatus === 'PASS'
      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/35'
      : cr.canaryGateStatus === 'WARN'
        ? 'bg-amber-500/20 text-amber-400 border-amber-500/35'
        : 'bg-rose-500/20 text-rose-400 border-rose-500/35';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-md sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="canary-gate-modal-title"
      onClick={onClose}
    >
      <div
        className="aether-card flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[var(--accent)]">
                {cr.code}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold ${gateBadgeClass}`}
              >
                {cr.canaryGateStatus === 'PASS' ? (
                  <ShieldCheck size={12} />
                ) : (
                  <ShieldAlert size={12} />
                )}
                ARGO GATE: {cr.canaryGateStatus}
              </span>
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                Preset: {cr.presetTarget} · Risk {cr.riskScore}/100
              </span>
            </div>
            <h2 id="canary-gate-modal-title" className="font-display text-lg font-extrabold">
              {cr.title}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {cr.authorName} ({cr.authorRole}) · {cr.blastRadiusGpus} GPUs impacted · Dew-Point Margin +{cr.dewPointMarginC.toFixed(1)}°C
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <X size={16} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('risk-5d')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'risk-5d'
                ? 'bg-[var(--accent)] text-[var(--text-on-accent)] shadow'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-recessed)]'
            }`}
          >
            <Activity size={14} /> Score de Risco 5D
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('argo-webhook')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'argo-webhook'
                ? 'bg-[var(--accent)] text-[var(--text-on-accent)] shadow'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-recessed)]'
            }`}
          >
            <Webhook size={14} /> Argo Rollouts AnalysisRun
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('otel-trace')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'otel-trace'
                ? 'bg-[var(--accent)] text-[var(--text-on-accent)] shadow'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-recessed)]'
            }`}
          >
            <GitBranch size={14} /> Trace Tree OTel <code className="font-mono-tabular">gen_ai.*</code>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'risk-5d' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left: Composite Score + 5D Radar */}
              <div className="aether-recessed flex flex-col items-center justify-between gap-4 p-4 lg:col-span-5">
                <div className="w-full text-center">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Composite SRE 5D Risk Index
                  </div>
                  <div className="mt-1 flex items-baseline justify-center gap-1 font-mono-tabular">
                    <span
                      className={`text-4xl font-extrabold ${
                        cr.riskScore >= 70
                          ? 'text-rose-400'
                          : cr.riskScore >= 35
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {cr.riskScore}
                    </span>
                    <span className="text-sm text-[var(--text-muted)]">/ 100</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Auto-approve threshold &lt; 35 · Rollback trigger ≥ 70
                  </p>
                </div>

                <Radar5DChart dimensions={dimensions} gateStatus={cr.canaryGateStatus} />

                <div className="grid w-full grid-cols-2 gap-2 font-mono-tabular text-[11px]">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                    <div className="text-[9px] text-[var(--text-muted)]">ΔT CFD PEAK</div>
                    <div className="font-bold">
                      {cr.predictedMaxTempBeforeC.toFixed(1)}°C → {cr.predictedMaxTempAfterC.toFixed(1)}°C
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                    <div className="text-[9px] text-[var(--text-muted)]">RCI_HI SHIFT</div>
                    <div className="font-bold">
                      {cr.predictedRciHiBefore.toFixed(1)}% → {cr.predictedRciHiAfter.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: 5 Dimensions Breakdown */}
              <div className="space-y-2.5 lg:col-span-7">
                {dimensions.map((dim) => {
                  const barColor =
                    dim.status === 'CRITICAL'
                      ? 'bg-rose-500'
                      : dim.status === 'ELEVATED'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                  const pillColor =
                    dim.status === 'CRITICAL'
                      ? 'bg-rose-500/20 text-rose-400'
                      : dim.status === 'ELEVATED'
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-emerald-500/20 text-emerald-400';

                  return (
                    <div
                      key={dim.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold">{dim.label}</span>
                          <span className="rounded bg-[var(--bg-surface-recessed)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[var(--text-muted)]">
                            w={dim.weightPct}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono-tabular">
                          <span className="text-xs font-bold">{dim.score}/100</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${pillColor}`}>
                            {dim.status}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-recessed)]">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${dim.score}%` }}
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[11px]">
                        <span className="font-semibold text-[var(--text-primary)]">{dim.rawValue}</span>
                        <span className="text-[10px] text-[var(--text-muted)]">Gate: {dim.threshold}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{dim.rationale}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'argo-webhook' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold">
                    Argo Rollouts Webhook Payload — <code className="font-mono-tabular">argoproj.io/v1alpha1 · AnalysisRun</code>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Payload compatível com Canary AnalysisRun controller e webhook de promoção/rollback automático.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="aether-recessed flex gap-1 p-1 font-mono-tabular text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPayloadFormat('json')}
                      className={`rounded-lg px-2.5 py-1 font-bold ${
                        payloadFormat === 'json'
                          ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayloadFormat('yaml')}
                      className={`rounded-lg px-2.5 py-1 font-bold ${
                        payloadFormat === 'yaml'
                          ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      YAML
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyPayload}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)]"
                  >
                    {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    {copied ? 'Copiado' : 'Copiar'}
                  </button>

                  <button
                    type="button"
                    onClick={handleSimulateDispatch}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--text-on-accent)] hover:brightness-110"
                  >
                    <Send size={13} /> Testar Webhook
                  </button>
                </div>
              </div>

              {webhookDispatchResult && (
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-mono-tabular text-xs ${
                    cr.canaryGateStatus === 'BLOCK_ROLLBACK'
                      ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                      : cr.canaryGateStatus === 'WARN'
                        ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                        : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  <AlertTriangle size={14} />
                  <span>{webhookDispatchResult}</span>
                </div>
              )}

              <pre className="max-h-[420px] overflow-auto rounded-2xl border border-white/10 bg-slate-950 p-4 font-mono-tabular text-[11px] leading-relaxed text-cyan-100">
                <code>{formattedPayload}</code>
              </pre>
            </div>
          )}

          {activeTab === 'otel-trace' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left: Hierarchical Trace Tree + Waterfall */}
              <div className="space-y-2.5 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3.5 py-2.5 font-mono-tabular text-[11px]">
                  <div>
                    <span className="text-[var(--text-muted)]">trace_id: </span>
                    <span className="font-bold text-cyan-400">{otelTrace.traceId}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span>SemConv v1.30</span>
                    <span className="font-bold">{otelTrace.totalDurationMs} ms</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {visibleTraceNodes.map((node) => {
                    const hasChildren = node.children.length > 0;
                    const isCollapsed = Boolean(collapsedSpans[node.spanId]);
                    const isSelected = selectedSpan.spanId === node.spanId;
                    const leftPct = (node.startOffsetMs / otelTrace.totalDurationMs) * 100;
                    const widthPct = Math.max(
                      4,
                      (node.durationMs / otelTrace.totalDurationMs) * 100
                    );

                    return (
                      <div
                        key={node.spanId}
                        onClick={() => setSelectedSpanId(node.spanId)}
                        className={`cursor-pointer rounded-xl border p-2.5 transition ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] hover:border-[var(--accent)]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className="flex min-w-0 items-center gap-1.5"
                            style={{ paddingLeft: `${node.depth * 16}px` }}
                          >
                            {hasChildren ? (
                              <button
                                type="button"
                                aria-label={isCollapsed ? 'Expandir span' : 'Recolher span'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCollapsedSpans((prev) => ({
                                    ...prev,
                                    [node.spanId]: !prev[node.spanId],
                                  }));
                                }}
                                className="rounded p-0.5 hover:bg-black/15"
                              >
                                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                              </button>
                            ) : (
                              <span className="inline-block w-4 text-center font-mono-tabular text-[10px] opacity-40">
                                └
                              </span>
                            )}
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                node.status === 'ERROR' ? 'bg-rose-400' : 'bg-emerald-400'
                              }`}
                            />
                            <span className="truncate font-mono-tabular text-[11px] font-bold">
                              {node.name}
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-2 font-mono-tabular text-[10px]">
                            <span className="rounded bg-black/20 px-1.5 py-0.5 opacity-75">
                              {node.kind}
                            </span>
                            <span className="font-bold">{node.durationMs}ms</span>
                          </div>
                        </div>

                        {/* Waterfall bar */}
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-recessed)]">
                          <div
                            className={`h-full rounded-full ${
                              node.status === 'ERROR' ? 'bg-rose-500' : 'bg-cyan-400'
                            }`}
                            style={{
                              marginLeft: `${leftPct}%`,
                              width: `${Math.min(100 - leftPct, widthPct)}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Selected Span Attributes Inspector */}
              <div className="aether-recessed space-y-3 p-4 lg:col-span-5">
                <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-[10px] uppercase text-[var(--text-muted)]">
                      Selected Span ({selectedSpan.spanId})
                    </div>
                    <h4 className="mt-0.5 truncate font-mono-tabular text-xs font-bold text-cyan-400">
                      {selectedSpan.name}
                    </h4>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${
                      selectedSpan.status === 'ERROR'
                        ? 'bg-rose-500/20 text-rose-400'
                        : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    {selectedSpan.status}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono-tabular text-[10px]">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                    <div className="text-[var(--text-muted)]">OFFSET</div>
                    <div className="font-bold">+{selectedSpan.startOffsetMs}ms</div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                    <div className="text-[var(--text-muted)]">DURATION</div>
                    <div className="font-bold">{selectedSpan.durationMs}ms</div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                    <div className="text-[var(--text-muted)]">SPAN KIND</div>
                    <div className="font-bold">{selectedSpan.kind}</div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-mono-tabular text-[10px] font-bold uppercase text-[var(--text-muted)]">
                    Attributes (gen_ai.* &amp; Domain)
                  </div>
                  <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono-tabular text-[11px]">
                    {Object.entries(selectedSpan.attributes).map(([key, value]) => (
                      <div
                        key={key}
                        className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)]/50 py-1 last:border-b-0"
                      >
                        <span
                          className={
                            key.startsWith('gen_ai.') ? 'font-semibold text-cyan-400' : 'text-[var(--text-secondary)]'
                          }
                        >
                          {key}
                        </span>
                        <span className="break-all text-right font-semibold">{String(value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-5 py-3">
          <div className="flex items-center gap-2">
            {onOpenInStudio && (
              <button
                type="button"
                onClick={() => {
                  onOpenInStudio(cr);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Flame size={13} /> Open in CFD Studio
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cr.status === 'PENDING' && onDecline && (
              <button
                type="button"
                onClick={() => {
                  onDecline(cr.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-3.5 py-1.5 text-xs font-bold text-rose-400 hover:bg-rose-500/30"
              >
                <XCircle size={14} /> Decline CR
              </button>
            )}
            {cr.status === 'PENDING' && onApprove && (
              <button
                type="button"
                onClick={() => {
                  onApprove(cr.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110"
              >
                <CheckCircle2 size={14} /> Approve Gate
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
