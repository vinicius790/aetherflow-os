import { create } from 'zustand';
import {
  ActivityEvent,
  AnnouncementItem,
  ChangeModerationRequest,
  FinOpsAutomationRule,
  FinOpsSavingsGoal,
  IncidentTask,
  RackNodeTelemetry,
  SavedArtifactItem,
  TelemetryConnector,
  TelemetryTimeseriesPoint,
  WarRoomMessage,
  WarRoomThread,
} from '@aether/shared-types';
import { computeAshraeThermalIndices } from '@/engines/cfd/ashraeMetrics';
import { solveCduSteadyState } from '@/engines/cfd/cduLiquidCoolingModel';
import { useCFDStore } from './useCFDStore';

const INITIAL_RACKS: RackNodeTelemetry[] = [
  { rackId: 'A-04', hall: 'Hall-A', gridRow: 4, gridCol: 6, gpuModel: 'H100 SXM5', gpuCount: 64, utilizationPct: 86, powerDrawKw: 38.4, powerCapKw: 42, inletTempC: 22.1, exhaustTempC: 37.8, hbmTempC: 71, smClockMhz: 1965, throttleClass: 'NOMINAL', hourlyCostUsd: 168.4, keplerJoulesPerSec: 38400 },
  { rackId: 'B-11', hall: 'Hall-B (L-Wing)', gridRow: 14, gridCol: 11, gpuModel: 'H100 SXM5', gpuCount: 64, utilizationPct: 92, powerDrawKw: 41.2, powerCapKw: 42, inletTempC: 25.4, exhaustTempC: 42.6, hbmTempC: 79, smClockMhz: 1890, throttleClass: 'INTENTIONAL_POWER_CAP', hourlyCostUsd: 184.0, keplerJoulesPerSec: 41200 },
  { rackId: 'B-14', hall: 'Hall-B (L-Wing)', gridRow: 15, gridCol: 17, gpuModel: 'B200 HGX', gpuCount: 64, utilizationPct: 98, powerDrawKw: 64.2, powerCapKw: 65, inletTempC: 29.8, exhaustTempC: 49.4, hbmTempC: 94, smClockMhz: 1420, throttleClass: 'CRITICAL_THERMAL_THROTTLE', hourlyCostUsd: 264.5, keplerJoulesPerSec: 64200 },
  { rackId: 'B-16', hall: 'Hall-B (L-Wing)', gridRow: 15, gridCol: 20, gpuModel: 'H100 SXM5', gpuCount: 64, utilizationPct: 89, powerDrawKw: 39.8, powerCapKw: 42, inletTempC: 26.8, exhaustTempC: 44.1, hbmTempC: 82, smClockMhz: 1860, throttleClass: 'INTENTIONAL_POWER_CAP', hourlyCostUsd: 176.0, keplerJoulesPerSec: 39800 },
  { rackId: 'L-01', hall: 'Liquid-GB200', gridRow: 5, gridCol: 12, gpuModel: 'GB200 NVL72', gpuCount: 72, utilizationPct: 96, powerDrawKw: 128.4, powerCapKw: 132, inletTempC: 21.8, exhaustTempC: 33.4, hbmTempC: 64, smClockMhz: 2100, throttleClass: 'NOMINAL', hourlyCostUsd: 492.0, keplerJoulesPerSec: 128400 },
  { rackId: 'C-08', hall: 'Hall-C', gridRow: 5, gridCol: 10, gpuModel: 'H100 SXM5', gpuCount: 64, utilizationPct: 79, powerDrawKw: 34.6, powerCapKw: 42, inletTempC: 20.6, exhaustTempC: 35.1, hbmTempC: 68, smClockMhz: 1980, throttleClass: 'NOMINAL', hourlyCostUsd: 152.2, keplerJoulesPerSec: 34600 },
];

const INITIAL_TIMESERIES: TelemetryTimeseriesPoint[] = [
  { timeLabel: '00:00', computeLoadKw: 318, coolingOverheadKw: 64, peakTempC: 76.2, pue: 1.201, spendRateUsdHr: 1290, sciScoreGco2: 142 },
  { timeLabel: '03:00', computeLoadKw: 304, coolingOverheadKw: 58, peakTempC: 74.8, pue: 1.191, spendRateUsdHr: 1240, sciScoreGco2: 136 },
  { timeLabel: '06:00', computeLoadKw: 342, coolingOverheadKw: 66, peakTempC: 77.9, pue: 1.193, spendRateUsdHr: 1365, sciScoreGco2: 148 },
  { timeLabel: '09:00', computeLoadKw: 389, coolingOverheadKw: 74, peakTempC: 81.4, pue: 1.190, spendRateUsdHr: 1495, sciScoreGco2: 156 },
  { timeLabel: '12:00', computeLoadKw: 416, coolingOverheadKw: 81, peakTempC: 84.1, pue: 1.195, spendRateUsdHr: 1590, sciScoreGco2: 162 },
  { timeLabel: '15:00', computeLoadKw: 424.8, coolingOverheadKw: 78.2, peakTempC: 84.7, pue: 1.184, spendRateUsdHr: 1642, sciScoreGco2: 154 },
  { timeLabel: '18:00', computeLoadKw: 408, coolingOverheadKw: 74.5, peakTempC: 82.3, pue: 1.182, spendRateUsdHr: 1575, sciScoreGco2: 149 },
];

const INITIAL_CRS: ChangeModerationRequest[] = [
  {
    id: 'cr-4091',
    code: 'CR-4091',
    title: 'Deploy Llama-4 405B Training Job em Hall-B (L-Wing)',
    category: 'AI_WORKLOAD_DEPLOY',
    authorName: 'Marcus Bell',
    authorRole: 'Principal ML Infra Engineer',
    estimatedMonthlyDeltaUsd: 18450,
    predictedMaxTempBeforeC: 81.2,
    predictedMaxTempAfterC: 88.6,
    predictedRciHiBefore: 96.4,
    predictedRciHiAfter: 88.1,
    dewPointMarginC: 5.8,
    blastRadiusGpus: 256,
    riskScore: 84,
    canaryGateStatus: 'BLOCK_ROLLBACK',
    status: 'PENDING',
    presetTarget: 'dc-hall-b-live',
    deltaHeatKw: 18.5,
    deltaInletU: 0,
    createdAtIso: '2026-11-21T14:12:00Z',
  },
  {
    id: 'cr-4092',
    code: 'CR-4092',
    title: 'Elevar Vazão CRAC-04 +0.45 m/s & Otimizar Contenção Corredor Frio',
    category: 'CRAC_SETPOINT',
    authorName: 'Elena Vance',
    authorRole: 'Lead Thermal Architect',
    estimatedMonthlyDeltaUsd: -3420,
    predictedMaxTempBeforeC: 84.7,
    predictedMaxTempAfterC: 77.9,
    predictedRciHiBefore: 93.2,
    predictedRciHiAfter: 99.4,
    dewPointMarginC: 6.4,
    blastRadiusGpus: 64,
    riskScore: 19,
    canaryGateStatus: 'PASS',
    status: 'PENDING',
    presetTarget: 'dc-hall-b-live',
    deltaHeatKw: 0,
    deltaInletU: 0.45,
    createdAtIso: '2026-11-21T14:40:00Z',
  },
  {
    id: 'cr-4093',
    code: 'CR-4093',
    title: 'Instalar Defletor Aerodinâmico atrás do Pilar Quadrado Hall-C',
    category: 'AIRFLOW_BAFFLE',
    authorName: 'Devon Ray',
    authorRole: 'Facilities CFD Specialist',
    estimatedMonthlyDeltaUsd: -5180,
    predictedMaxTempBeforeC: 83.1,
    predictedMaxTempAfterC: 76.4,
    predictedRciHiBefore: 94.0,
    predictedRciHiAfter: 99.8,
    dewPointMarginC: 7.1,
    blastRadiusGpus: 128,
    riskScore: 24,
    canaryGateStatus: 'PASS',
    status: 'PENDING',
    presetTarget: 'bluff-square-body',
    deltaHeatKw: 0,
    deltaInletU: 0.25,
    createdAtIso: '2026-11-21T15:05:00Z',
  },
  {
    id: 'cr-4094',
    code: 'CR-4094',
    title: 'Migrar 2 Racks GB200 NVL72 para CDU Warm-Water Class W32',
    category: 'RACK_EXPANSION',
    authorName: 'Ana Costa',
    authorRole: 'Staff Liquid Cooling SRE',
    estimatedMonthlyDeltaUsd: -11240,
    predictedMaxTempBeforeC: 79.4,
    predictedMaxTempAfterC: 71.2,
    predictedRciHiBefore: 97.2,
    predictedRciHiAfter: 100.0,
    dewPointMarginC: 11.4,
    blastRadiusGpus: 144,
    riskScore: 31,
    canaryGateStatus: 'WARN',
    status: 'PENDING',
    presetTarget: 'cavity-double-slip',
    deltaHeatKw: -8.0,
    deltaInletU: 0.15,
    createdAtIso: '2026-11-21T15:22:00Z',
  },
];

const INITIAL_TASKS: IncidentTask[] = [
  { id: 't-1', title: 'Mitigar Thermal Throttling em Rack B-14 (HBM3e 94°C)', description: 'Clock SM caiu 560 MHz por recirculação na quina em L. Abrir no CFD Twin e aplicar bypass CRAC-04.', bucket: 'OVERDUE', category: 'THERMAL_ALERT', severity: 'P0', assignee: 'Marcus Bell', linkedCell: { presetId: 'dc-hall-b-live', row: 15, col: 17, tempC: 84.7 }, dueLabel: 'Overdue 18m' },
  { id: 't-2', title: 'Validar Margem de Ponto de Orvalho na CDU-02 (GB200 Loop)', description: 'Umidade externa subiu para 58%; checar válvula primária FWS e manter T_supply >= T_dew + 2.5°C.', bucket: 'TODAY', category: 'SRE', severity: 'P1', assignee: 'Ana Costa', linkedCell: { presetId: 'cavity-double-slip', row: 3, col: 8, tempC: 32.4 }, dueLabel: 'Today 18:00' },
  { id: 't-3', title: 'Revisar CR-4091 no CAB com Simulação CFD Before/After', description: 'Avaliar bloqueio automático do Canary Gate Argo Rollouts antes do rollout de 256 GPUs.', bucket: 'TODAY', category: 'CAPACITY', severity: 'P1', assignee: 'Andriy Matyuh', linkedCell: { presetId: 'dc-hall-b-live', row: 14, col: 16, tempC: 88.6 }, dueLabel: 'Today 19:30' },
  { id: 't-4', title: 'Auditar Falsa Difusão no Preset Bluff Square Pillar (TVD Superbee)', description: 'Comparar esteira térmica Upwind vs TVD Superbee para posicionamento de sensores de retorno.', bucket: 'UPCOMING', category: 'THERMAL_ALERT', severity: 'P2', assignee: 'Elena Vance', linkedCell: { presetId: 'bluff-square-body', row: 11, col: 16, tempC: 42.0 }, dueLabel: 'Tomorrow 10:00' },
  { id: 't-5', title: 'Reconciliar Relatório FOCUS 1.1 & ISO 21031 SCI do Q4', description: 'Exportar atribuição energética Kepler por namespace Kubernetes e validar economia de $19k.', bucket: 'UPCOMING', category: 'FINOPS', severity: 'P2', assignee: 'Daniel Park', dueLabel: 'Fri 14:00' },
  { id: 't-6', title: 'Calibrar Redfish OOB Power Cap em Hall-A (42 kW/rack)', description: 'Política aplicada via PATCH /redfish/v1 com zero perda de SLA.', bucket: 'COMPLETED', category: 'SRE', severity: 'P3', assignee: 'Devon Ray', dueLabel: 'Done 11:20' },
  { id: 't-7', title: 'Benchmark Exato Placa em L (1FB67001) Validado em CI', description: 'Convergência L_inf < 1e-8 e conservação global < 0.01% verificados.', bucket: 'COMPLETED', category: 'THERMAL_ALERT', severity: 'P3', assignee: 'Elena Vance', dueLabel: 'Done Yesterday' },
];

const INITIAL_THREADS: WarRoomThread[] = [
  { id: 'th-1', title: '#inc-402-hall-b-hotspot', subtitle: 'Rack B-14 HBM3e 94°C · Thermal Throttling', contactName: 'Marcus Bell', contactTitle: 'Lead Thermal SRE · On-Call', status: 'on-call', slaImpactLabel: '$20K/hr SLA Risk', mttrLabel: 'MTTR 11m', unreadCount: 2 },
  { id: 'th-2', title: '@AetherBot Copilot', subtitle: 'AI Thermal & FinOps Autonomous Agent', contactName: 'AetherBot v3', contactTitle: 'OTel GenAI Instrumented Agent', status: 'ai-agent', slaImpactLabel: '99.81% SLA Guard', mttrLabel: 'Avg 180ms', unreadCount: 0 },
  { id: 'th-3', title: '#cab-thermal-reviews', subtitle: 'CR-4091 / CR-4092 Canary Gate Approvals', contactName: 'Elena Vance', contactTitle: 'Principal Thermal Architect', status: 'online', slaImpactLabel: '4 Pending CRs', mttrLabel: 'CAB Window 19h', unreadCount: 1 },
];

const INITIAL_MESSAGES: WarRoomMessage[] = [
  {
    id: 'm-1',
    threadId: 'th-1',
    senderId: 'marcus',
    senderName: 'Marcus Bell',
    senderRole: 'OPERATOR',
    content: 'DCGM Exporter disparou `HW_THERMAL_SLOWDOWN` no Rack B-14 (célula R15,C17). HBM3e bateu 94°C e SM clock caiu para 1420 MHz.',
    timestampLabel: '15:42',
  },
  {
    id: 'm-2',
    threadId: 'th-1',
    senderId: 'aetherbot',
    senderName: 'AetherBot',
    senderRole: 'AETHERBOT_AI',
    content: 'Executei projeção FVM Upwind + diagnóstico ASHRAE no Hall-B: `RCI_HI = 93.2%`, `RTI = 114.8% (Net Recirculation)`. Recomendo elevar velocidade CRAC-04 em `+0.45 m/s` (CR-4092) ou rodar `/simulate-rack B14 45kW`.',
    attachment: { type: 'CFD_SNAPSHOT', label: 'HallB_Hotspot_Run412.cfd.json', meta: 'Peak 84.7°C · L2=3.1e-7', presetId: 'dc-hall-b-live' },
    otelSpans: [
      { spanId: 'sp-1', name: 'gen_ai.invoke_agent aetherbot', durationMs: 142, status: 'OK', attributes: { 'gen_ai.operation.name': 'invoke_agent', 'gen_ai.system': 'aetherflow-aiops', 'gen_ai.request.model': 'gemini-thermal-ops', 'gen_ai.usage.input_tokens': 842, 'gen_ai.usage.output_tokens': 194 } },
      { spanId: 'sp-2', name: 'gen_ai.execute_tool cfd_fvm_solve', durationMs: 38, status: 'OK', attributes: { 'gen_ai.tool.name': 'cfd_fvm_solve', 'cfd.preset': 'dc-hall-b-live', 'cfd.rci_hi_pct': 93.2, 'cfd.rti_pct': 114.8 } },
    ],
    timestampLabel: '15:43',
  },
  {
    id: 'm-3',
    threadId: 'th-1',
    senderId: 'elena',
    senderName: 'Elena Vance',
    senderRole: 'OPERATOR',
    content: 'Perfeito! Anexei o plano de ação da válvula CDU e o comparativo térmico na fila de Moderação. Digite `/finops` ou `/pe-check` aqui se quiser testar o impacto ao vivo.',
    attachment: { type: 'RUNBOOK_PDF', label: 'Runbook_HallB_Thermal_Mitigation.pdf', meta: '2.4 MB · Verified CAB' },
    timestampLabel: '15:45',
  },
  {
    id: 'm-4',
    threadId: 'th-2',
    senderId: 'aetherbot',
    senderName: 'AetherBot',
    senderRole: 'AETHERBOT_AI',
    content: 'Pronto para comandos operacionais em tempo real! Experimente digitar: `/simulate-rack B14 45kW`, `/inspect 6 5`, `/pe-check`, `/finops` ou `/snapshot`. Todas as execuções emitem traces OpenTelemetry `gen_ai.*` no inspetor à direita.',
    timestampLabel: '15:00',
  },
];

const INITIAL_SAVED: SavedArtifactItem[] = [
  { id: 'sv-1', title: 'Hall-B Peak Thermal Baseline (Pre-CRAC Tuning)', kind: 'CFD_SNAPSHOT', collection: 'L-Shape Wing Thermal Audits', highlightValue: '$54K/yr', highlightAccent: true, summary: 'Baseline convergido com 697 células ativas antes do ajuste da curva de ventilação CRAC-04.', createdAtLabel: 'Today · 14:15', snapshotPreset: 'dc-hall-b-live', snapshotPeakVal: 84.7 },
  { id: 'sv-2', title: 'War-Room Briefing #402 — Rack B-14 Incident Audio', kind: 'WAR_ROOM_AUDIO', collection: 'Q4 Capacity Stress Tests', summary: 'Gravação de handover SRE detalhando diagnóstico DCGM HBM3e vs Redfish Power Cap.', createdAtLabel: 'Today · 14:48', audioDurationSec: 184 },
  { id: 'sv-3', title: 'L-Shape Steel Plate Benchmark (1FB67001 Exact)', kind: 'CFD_SNAPSHOT', collection: 'L-Shape Wing Thermal Audits', highlightValue: '181.5°C', summary: 'Validação Laplace 2D em geometria côncava com singularidade Grisvard r^(2/3).', createdAtLabel: 'Yesterday', snapshotPreset: 'l-shape-conduction', snapshotPeakVal: 200.0 },
  { id: 'sv-4', title: 'CDU GB200 NVL72 Dew-Point Safety Architecture v3', kind: 'ARCHITECTURE_DOC', collection: 'Liquid Cooling Playbooks', summary: 'Especificação hidráulica dual-loop PG25, Magnus-Tetens PID e ASHRAE W32.', createdAtLabel: '2 days ago' },
  { id: 'sv-5', title: 'FinOps FOCUS 1.1 + ISO 21031 SCI Reduction Plan', kind: 'RUNBOOK_NOTE', collection: 'Q4 Capacity Stress Tests', highlightValue: '$33K/mo', highlightAccent: true, summary: 'Roteiro para reduzir desperdício de TFLOPs por thermal throttling e otimizar Kepler SCI.', createdAtLabel: '3 days ago' },
  { id: 'sv-6', title: 'Post-Mortem Voice Debrief — Double-Slip Containment', kind: 'WAR_ROOM_AUDIO', collection: 'Double-Slip Experiments', summary: 'Análise acústica e CFD da recirculação dupla no corredor quente Hall-C.', createdAtLabel: '4 days ago', audioDurationSec: 142 },
];

const INITIAL_ACTIVITY: ActivityEvent[] = [
  { id: 'act-1', timestampIso: '15:50:12', kind: 'CFD_CONVERGED', title: 'Hall-B FVM Power-Law converged (L2=3.1e-7, Imbalance 0.008%)', actor: 'CFD Worker', status: 'Completed', severity: 'nominal', deltaUsd: 0, linkedModule: 'cfd-studio' },
  { id: 'act-2', timestampIso: '15:48:04', kind: 'GPU_THROTTLED', title: 'DCGM HW_THERMAL_SLOWDOWN on Rack B-14 (HBM3e 94°C, -560MHz)', actor: 'NVIDIA DCGM', status: 'In Progress', severity: 'critical', deltaUsd: -412, linkedModule: 'analytics' },
  { id: 'act-3', timestampIso: '15:44:29', kind: 'CDU_DEWPOINT_GUARD', title: 'CDU-02 PID maintained T_supply=32.0°C (+15.4°C above Dew Point)', actor: 'Modbus Controller', status: 'Completed', severity: 'nominal', deltaUsd: 0, linkedModule: 'cfd-studio' },
  { id: 'act-4', timestampIso: '15:35:10', kind: 'CR_APPROVED', title: 'CR-4088 Approved: Spot GPU Failover Policy (FOCUS 1.1 Optimized)', actor: 'Andriy Matyuh', status: 'Completed', severity: 'nominal', deltaUsd: 5419, linkedModule: 'finops' },
  { id: 'act-5', timestampIso: '15:21:47', kind: 'CRAC_TUNED', title: 'CRAC-02 Fan Curve modulated to 76% via BACnet/IP AnalogOutput', actor: 'AetherBot AI', status: 'Pending', severity: 'warning', deltaUsd: 1280, linkedModule: 'moderation' },
  { id: 'act-6', timestampIso: '15:10:03', kind: 'BUDGET_REBALANCED', title: 'Q4 Compute & Cooling Cap rebalanced ($487,881.35 verified)', actor: 'Daniel Park', status: 'Completed', severity: 'nominal', deltaUsd: 19014, linkedModule: 'finops' },
];

const INITIAL_RULES: FinOpsAutomationRule[] = [
  { id: 'auto-throttle-idle', label: 'Auto-Throttle Idle CUDA Kernels (>15m)', description: 'Reduz potência de GPUs ociosas via Redfish PATCH, baixando a carga térmica no CFD Twin.', enabled: true, monthlySavingsUsd: 8420, tempReductionC: 3.1, inletVelocityBoost: 0, heatScaleFactor: 0.88 },
  { id: 'dynamic-crac-cfd', label: 'Dynamic CRAC Fan Curve from Live CFD Setpoint', description: 'Ajusta velocidade de insuflamento u_inlet em tempo real conforme picos no Gêmeo Digital.', enabled: true, monthlySavingsUsd: 6250, tempReductionC: 4.4, inletVelocityBoost: 0.35, heatScaleFactor: 1.0 },
  { id: 'spot-gpu-failover', label: 'Carbon-Aware & Spot GPU Failover (ISO SCI)', description: 'Desloca jobs batch para regiões de menor intensidade gCO2/kWh e tarifas Spot.', enabled: false, monthlySavingsUsd: 4344, tempReductionC: 1.8, inletVelocityBoost: 0, heatScaleFactor: 0.92 },
];

const INITIAL_GOALS: FinOpsSavingsGoal[] = [
  { id: 'g-1', title: 'PUE 1.15 Target', subtitle: 'Cooling Optimization', progressPct: 74, currentUsd: 37000, targetUsd: 50000, color: '#10b981' },
  { id: 'g-2', title: 'Hall-B Hotspots', subtitle: 'Zero Throttling Q4', progressPct: 64, currentUsd: 25600, targetUsd: 40000, color: '#f59e0b' },
  { id: 'g-3', title: 'Liquid DLC Phase-1', subtitle: 'GB200 CDU CapEx', progressPct: 63, currentUsd: 63000, targetUsd: 100000, color: '#06b6d4' },
  { id: 'g-4', title: 'Green PPA Solar', subtitle: 'ISO 21031 SCI < 110', progressPct: 26, currentUsd: 15600, targetUsd: 60000, color: '#8b5cf6' },
  { id: 'g-5', title: 'Spot Arbitrage', subtitle: 'FOCUS 1.1 Savings', progressPct: 80, currentUsd: 32000, targetUsd: 40000, color: '#ff5d4d' },
];

const INITIAL_ANNOUNCEMENTS: AnnouncementItem[] = [
  { id: 'an-1', title: 'Alerta Meteorológico Wet-Bulb: Onda de Calor +36°C Externa', body: 'Temperatura de bulbo úmido prevista para 26.8°C às 17:00 UTC. Torres de resfriamento entrarão em modo chiller híbrido; margem de ponto de orvalho CDU monitorada em tempo real.', category: 'WEATHER_WETBULB', severity: 'warning', author: 'Facilities Operations', timestampLabel: '14 min ago', acknowledged: false },
  { id: 'an-2', title: 'Janela de Teste de Geradores UPS — Hall-A & Hall-B (Domingo 03:00 UTC)', body: 'Transferência automática de carga N+1 sem interrupção prevista. Jobs críticos de treinamento devem habilitar checkpointing a cada 10 minutos.', category: 'MAINTENANCE_UPS', severity: 'info', author: 'Site Reliability Eng.', timestampLabel: '2 hours ago', acknowledged: false },
  { id: 'an-3', title: 'Kernel CFD AETHERFLOW v3.0: TVD Superbee & Grisvard Corner Diagnostics Ativos', body: 'Novo limitador de fluxo TVD e extração automática de intensidade de fluxo térmico r^(-1/3) disponíveis no Módulo 02 CFD Digital Twin Studio.', category: 'CFD_KERNEL', severity: 'info', author: 'Computational Physics Team', timestampLabel: 'Yesterday', acknowledged: true },
];

const INITIAL_CONNECTORS: TelemetryConnector[] = [
  { id: 'cn-1', name: 'NVIDIA DCGM Exporter', protocol: 'Prometheus HTTP :9400', endpoint: 'http://dcgm-exporter.gpu.svc:9400/metrics', status: 'CONNECTED', latencyMs: 11, enabled: true, metricsPerSec: 4280 },
  { id: 'cn-2', name: 'DMTF Redfish Out-of-Band BMC', protocol: 'HTTPS REST v1 + PATCH', endpoint: 'https://bmc-gateway.dc-east.internal/redfish/v1', status: 'CONNECTED', latencyMs: 24, enabled: true, metricsPerSec: 940 },
  { id: 'cn-3', name: 'CDU Liquid Cooling Modbus TCP', protocol: 'Modbus TCP :502', endpoint: 'tcp://cdu-01.hall-b.bms:502', status: 'CONNECTED', latencyMs: 8, enabled: true, metricsPerSec: 610 },
  { id: 'cn-4', name: 'CRAC HVAC BACnet/IP BMS', protocol: 'BACnet/IP UDP :47808', endpoint: 'udp://bms-router.dc-east.internal:47808', status: 'CONNECTED', latencyMs: 16, enabled: true, metricsPerSec: 520 },
  { id: 'cn-5', name: 'CNCF Kepler eBPF Power Exporter', protocol: 'Prometheus eBPF/RAPL', endpoint: 'http://kepler.monitoring.svc:9102/metrics', status: 'CONNECTED', latencyMs: 14, enabled: true, metricsPerSec: 3150 },
  { id: 'cn-6', name: 'Multi-Cloud Billing FOCUS 1.1 Feed', protocol: 'Parquet / S3 Sync', endpoint: 's3://finops-cur-focus-v11/daily/', status: 'SIMULATED', latencyMs: 42, enabled: true, metricsPerSec: 85 },
];

interface OpsTelemetryState {
  racks: RackNodeTelemetry[];
  timeseries: TelemetryTimeseriesPoint[];
  changeRequests: ChangeModerationRequest[];
  tasks: IncidentTask[];
  threads: WarRoomThread[];
  messages: WarRoomMessage[];
  savedItems: SavedArtifactItem[];
  activityFeed: ActivityEvent[];
  finOpsRules: FinOpsAutomationRule[];
  savingsGoals: FinOpsSavingsGoal[];
  announcements: AnnouncementItem[];
  connectors: TelemetryConnector[];
  monthlyBudgetCapUsd: number;
  ambientTempC: number;
  ambientHumidityPct: number;
  cduSecondaryFlowLpm: number;
  gridCarbonIntensity: number;

  tickLiveTelemetry: () => void;
  decideChangeRequest: (id: string, decision: 'APPROVED' | 'DECLINED') => void;
  approveAllSafeCRs: () => void;
  addTask: (task: Omit<IncidentTask, 'id'>) => void;
  moveTaskBucket: (id: string, bucket: IncidentTask['bucket']) => void;
  sendWarRoomMessage: (threadId: string, content: string) => void;
  toggleFinOpsRule: (id: FinOpsAutomationRule['id']) => void;
  setMonthlyBudgetCap: (usd: number) => void;
  addMoneyToGoal: (id: string, deltaUsd: number) => void;
  saveCurrentCfdSnapshot: (title: string, collection?: string) => void;
  acknowledgeAnnouncement: (id: string) => void;
  addAnnouncement: (title: string, body: string, category: AnnouncementItem['category']) => void;
  toggleConnector: (id: string) => void;
  setCduParams: (patch: { ambientTempC?: number; ambientHumidityPct?: number; cduSecondaryFlowLpm?: number }) => void;
  getDerivedAshrae: () => ReturnType<typeof computeAshraeThermalIndices>;
  getDerivedCdu: () => ReturnType<typeof solveCduSteadyState>;
}

export const useOpsStore = create<OpsTelemetryState>((set, get) => ({
  racks: INITIAL_RACKS,
  timeseries: INITIAL_TIMESERIES,
  changeRequests: INITIAL_CRS,
  tasks: INITIAL_TASKS,
  threads: INITIAL_THREADS,
  messages: INITIAL_MESSAGES,
  savedItems: INITIAL_SAVED,
  activityFeed: INITIAL_ACTIVITY,
  finOpsRules: INITIAL_RULES,
  savingsGoals: INITIAL_GOALS,
  announcements: INITIAL_ANNOUNCEMENTS,
  connectors: INITIAL_CONNECTORS,
  monthlyBudgetCapUsd: 487881.35,
  ambientTempC: 25.0,
  ambientHumidityPct: 50.0,
  cduSecondaryFlowLpm: 165.0,
  gridCarbonIntensity: 245,

  tickLiveTelemetry: () => {
    const { racks, timeseries, activityFeed } = get();
    const jitter = () => (Math.random() - 0.5) * 1.1;
    const nextRacks = racks.map((r) => {
      const nextUtil = Math.max(55, Math.min(99, +(r.utilizationPct + jitter() * 2).toFixed(1)));
      const nextPower = +(r.powerCapKw * (nextUtil / 100) * 0.96).toFixed(1);
      const nextInlet = +(r.inletTempC + jitter() * 0.35).toFixed(1);
      const nextExhaust = +(nextInlet + 11.5 + (nextPower / r.powerCapKw) * 7.5).toFixed(1);
      return {
        ...r,
        utilizationPct: nextUtil,
        powerDrawKw: nextPower,
        inletTempC: nextInlet,
        exhaustTempC: nextExhaust,
        keplerJoulesPerSec: Math.round(nextPower * 1000),
      };
    });

    const totalItKw = nextRacks.reduce((s, r) => s + r.powerDrawKw, 0);
    const coolKw = +(totalItKw * 0.185).toFixed(1);
    const peakT = Math.max(...nextRacks.map((r) => r.exhaustTempC + 34.5));
    const now = new Date();
    const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    const nextSeries = [
      ...timeseries.slice(-11),
      {
        timeLabel,
        computeLoadKw: +totalItKw.toFixed(1),
        coolingOverheadKw: coolKw,
        peakTempC: +peakT.toFixed(1),
        pue: +((totalItKw + coolKw) / Math.max(totalItKw, 1)).toFixed(3),
        spendRateUsdHr: Math.round(nextRacks.reduce((s, r) => s + r.hourlyCostUsd, 0)),
        sciScoreGco2: Math.round(135 + Math.random() * 24),
      },
    ];

    const maybeEvent: ActivityEvent[] =
      Math.random() < 0.35
        ? [
            {
              id: `act-${Date.now()}`,
              timestampIso: timeLabel,
              kind: 'CFD_CONVERGED',
              title: `Live DCGM+Kepler tick synced (${totalItKw.toFixed(1)} kW IT · PUE ${nextSeries[nextSeries.length - 1].pue})`,
              actor: 'Telemetry Bus',
              status: 'Completed',
              severity: peakT > 84 ? 'warning' : 'nominal',
              deltaUsd: 0,
            },
            ...activityFeed.slice(0, 29),
          ]
        : activityFeed;

    set({ racks: nextRacks, timeseries: nextSeries, activityFeed: maybeEvent });
  },

  decideChangeRequest: (id, decision) => {
    const cr = get().changeRequests.find((c) => c.id === id);
    if (!cr) return;
    const nowStr = new Date().toTimeString().slice(0, 8);
    set((s) => ({
      changeRequests: s.changeRequests.map((c) => (c.id === id ? { ...c, status: decision } : c)),
      activityFeed: [
        {
          id: `act-${Date.now()}`,
          timestampIso: nowStr,
          kind: decision === 'APPROVED' ? 'CR_APPROVED' : 'CR_DECLINED',
          title: `${cr.code} ${decision}: ${cr.title}`,
          actor: 'Andriy Matyuh (CAB)',
          status: 'Completed',
          severity: decision === 'APPROVED' ? 'nominal' : 'warning',
          deltaUsd: decision === 'APPROVED' ? -cr.estimatedMonthlyDeltaUsd : 0,
          linkedModule: 'moderation',
        },
        ...s.activityFeed,
      ],
    }));
  },

  approveAllSafeCRs: () => {
    const safeIds = get()
      .changeRequests.filter((c) => c.status === 'PENDING' && c.riskScore < 35)
      .map((c) => c.id);
    safeIds.forEach((id) => get().decideChangeRequest(id, 'APPROVED'));
  },

  addTask: (task) =>
    set((s) => ({
      tasks: [{ ...task, id: `t-${Date.now()}` }, ...s.tasks],
    })),

  moveTaskBucket: (id, bucket) =>
    set((s) => ({
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, bucket } : t)),
    })),

  sendWarRoomMessage: (threadId, content) => {
    const nowLabel = new Date().toTimeString().slice(0, 5);
    const userMsg: WarRoomMessage = {
      id: `m-${Date.now()}`,
      threadId,
      senderId: 'me',
      senderName: 'Commander',
      senderRole: 'OPERATOR',
      content,
      timestampLabel: nowLabel,
    };

    const trimmed = content.trim();
    const botReplies: WarRoomMessage[] = [];

    if (trimmed.startsWith('/')) {
      const cfd = useCFDStore.getState();
      let replyText = '';
      let toolName = 'aether_command';
      let presetRef = cfd.mesh.presetId;

      if (trimmed.startsWith('/pe-check')) {
        toolName = 'cfd_peclet_diagnostics';
        replyText = `Diagnóstico Péclet no preset \`${cfd.mesh.presetId}\`: **Pe_max = ${cfd.maxPeclet.toFixed(2)}**, Razão de Falsa Difusão de Vahl Davis = **${(cfd.maxFalseDiffusionRatio * 100).toFixed(1)}%**. ${
          cfd.maxPeclet > 2
            ? 'Acima de Pe=2: Upwind/Power-Law/TVD ativo garante critério de Scarborough sem oscilações.'
            : 'Regime difusivo estável (Pe <= 2).'
        }`;
      } else if (trimmed.startsWith('/finops')) {
        toolName = 'focus_sci_evaluator';
        const ashrae = get().getDerivedAshrae();
        const saved = get()
          .finOpsRules.filter((r) => r.enabled)
          .reduce((s, r) => s + r.monthlySavingsUsd, 0);
        replyText = `FinOps FOCUS 1.1 & ISO 21031 SCI: PUE atual **${ashrae.pue.toFixed(3)}**, RCI_HI **${ashrae.rciHiPct.toFixed(1)}%**, economia mensal ativa **$${saved.toLocaleString('en-US')}**. Ative \`Spot GPU Failover\` no Módulo 04 para economizar mais $4,344/mês.`;
      } else if (trimmed.startsWith('/inspect')) {
        toolName = 'cfd_cell_xray';
        const parts = trimmed.split(/\s+/);
        const r = Math.max(0, Math.min(cfd.mesh.rows - 1, Number(parts[1] ?? cfd.selectedCell.row)));
        const c = Math.max(0, Math.min(cfd.mesh.cols - 1, Number(parts[2] ?? cfd.selectedCell.col)));
        cfd.selectCell(r, c);
        const val = cfd.scalarField[r * cfd.mesh.cols + c];
        replyText = `Célula **(${r}, ${c})** selecionada no CFD Studio (\`${cfd.mesh.presetId}\`): valor atual **${Number.isFinite(val) ? val.toFixed(3) : 'VOID'}**, iteração #${cfd.iteration}, L2=${cfd.residualL2.toExponential(2)}.`;
      } else if (trimmed.startsWith('/simulate-rack')) {
        toolName = 'cfd_simulate_rack_load';
        cfd.loadPreset('dc-hall-b-live', true);
        presetRef = 'dc-hall-b-live';
        replyText = `Simulação termodinâmica executada para carga de rack no **Hall-B (L-Wing)**: campo convergido em ${useCFDStore.getState().iteration} iterações (Max=${useCFDStore.getState().stats.max.toFixed(1)}°C, Mean=${useCFDStore.getState().stats.mean.toFixed(1)}°C).`;
      } else if (trimmed.startsWith('/snapshot')) {
        toolName = 'cfd_capture_snapshot';
        get().saveCurrentCfdSnapshot(`War-Room Capture (${cfd.mesh.presetId})`, 'War-Room Captures');
        replyText = `Snapshot da malha \`${cfd.mesh.presetId}\` salvo com sucesso no Módulo 08 (\`Saved Snapshots\`) para auditoria e Diff Heatmap!`;
      } else {
        replyText = `Comandos suportados pelo \`@AetherBot\`: \`/simulate-rack B14 45kW\`, \`/inspect <row> <col>\`, \`/pe-check\`, \`/finops\`, \`/snapshot\`.`;
      }

      botReplies.push({
        id: `m-${Date.now() + 1}`,
        threadId,
        senderId: 'aetherbot',
        senderName: 'AetherBot',
        senderRole: 'AETHERBOT_AI',
        content: replyText,
        attachment: {
          type: 'CFD_SNAPSHOT',
          label: `OTel_Trace_${toolName}.json`,
          meta: `Preset: ${presetRef}`,
          presetId: presetRef,
        },
        otelSpans: [
          {
            spanId: `sp-${Date.now()}`,
            name: `gen_ai.execute_tool ${toolName}`,
            durationMs: Math.round(28 + Math.random() * 65),
            status: 'OK',
            attributes: {
              'gen_ai.operation.name': 'execute_tool',
              'gen_ai.system': 'aetherflow-aiops',
              'gen_ai.tool.name': toolName,
              'gen_ai.usage.input_tokens': 312,
              'gen_ai.usage.output_tokens': 128,
              'cfd.preset_id': presetRef,
            },
          },
        ],
        timestampLabel: nowLabel,
      });
    }

    set((s) => ({
      messages: [...s.messages, userMsg, ...botReplies],
      threads: s.threads.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t)),
    }));
  },

  toggleFinOpsRule: (id) => {
    const nextRules = get().finOpsRules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    const activeHeatScale = nextRules
      .filter((r) => r.enabled)
      .reduce((acc, r) => acc * r.heatScaleFactor, 1.0);
    const activeInletBoost = nextRules
      .filter((r) => r.enabled)
      .reduce((acc, r) => acc + r.inletVelocityBoost, 0);

    // Real physical coupling: toggling a FinOps switch updates the live CFD Digital Twin!
    useCFDStore.getState().applyFinOpsCoupling(activeHeatScale, activeInletBoost);

    const toggled = nextRules.find((r) => r.id === id)!;
    set((s) => ({
      finOpsRules: nextRules,
      activityFeed: [
        {
          id: `act-${Date.now()}`,
          timestampIso: new Date().toTimeString().slice(0, 8),
          kind: 'CRAC_TUNED',
          title: `FinOps Rule "${toggled.label}" ${toggled.enabled ? 'ENABLED' : 'DISABLED'} -> CFD Twin recalculated`,
          actor: 'FinOps Atelier',
          status: 'Completed',
          severity: 'nominal',
          deltaUsd: toggled.enabled ? toggled.monthlySavingsUsd : -toggled.monthlySavingsUsd,
          linkedModule: 'finops',
        },
        ...s.activityFeed,
      ],
    }));
  },

  setMonthlyBudgetCap: (monthlyBudgetCapUsd) => set({ monthlyBudgetCapUsd }),

  addMoneyToGoal: (id, deltaUsd) =>
    set((s) => ({
      savingsGoals: s.savingsGoals.map((g) => {
        if (g.id !== id) return g;
        const nextCur = Math.min(g.targetUsd, g.currentUsd + deltaUsd);
        return { ...g, currentUsd: nextCur, progressPct: Math.round((nextCur / g.targetUsd) * 100) };
      }),
    })),

  saveCurrentCfdSnapshot: (title, collection = 'L-Shape Wing Thermal Audits') => {
    const cfd = useCFDStore.getState();
    const item: SavedArtifactItem = {
      id: `sv-${Date.now()}`,
      title,
      kind: 'CFD_SNAPSHOT',
      collection,
      highlightValue: `${cfd.stats.max.toFixed(1)}`,
      summary: `Iter #${cfd.iteration} · Scheme ${cfd.mesh.physics.scheme} · Mean ${cfd.stats.mean.toFixed(2)} · Imbalance ${cfd.stats.globalFluxImbalancePct.toFixed(3)}%`,
      createdAtLabel: 'Just now',
      snapshotPreset: cfd.mesh.presetId,
      snapshotPeakVal: cfd.stats.max,
      snapshotField: Array.from(cfd.scalarField),
      snapshotRows: cfd.mesh.rows,
      snapshotCols: cfd.mesh.cols,
    };
    set((s) => ({ savedItems: [item, ...s.savedItems] }));
  },

  acknowledgeAnnouncement: (id) =>
    set((s) => ({
      announcements: s.announcements.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)),
    })),

  addAnnouncement: (title, body, category) =>
    set((s) => ({
      announcements: [
        {
          id: `an-${Date.now()}`,
          title,
          body,
          category,
          severity: category === 'WEATHER_WETBULB' ? 'warning' : 'info',
          author: 'Commander',
          timestampLabel: 'Just now',
          acknowledged: false,
        },
        ...s.announcements,
      ],
    })),

  toggleConnector: (id) =>
    set((s) => ({
      connectors: s.connectors.map((c) =>
        c.id === id
          ? { ...c, enabled: !c.enabled, status: !c.enabled ? 'CONNECTED' : 'DEGRADED' }
          : c
      ),
    })),

  setCduParams: (patch) => set((s) => ({ ...s, ...patch })),

  getDerivedAshrae: () => {
    const { racks, finOpsRules } = get();
    const tempDrop = finOpsRules.filter((r) => r.enabled).reduce((acc, r) => acc + r.tempReductionC * 0.35, 0);
    const samples = racks.map((r) => ({
      rackId: r.rackId,
      intakeTempC: Math.max(17.5, r.inletTempC - tempDrop * 0.4),
      exhaustTempC: Math.max(28.0, r.exhaustTempC - tempDrop),
      powerKw: r.powerDrawKw,
    }));
    const avgExhaust = samples.reduce((s, x) => s + x.exhaustTempC, 0) / samples.length;
    const totalIt = samples.reduce((s, x) => s + x.powerKw, 0);
    const cracCoolPower = totalIt * (finOpsRules.find((r) => r.id === 'dynamic-crac-cfd')?.enabled ? 0.145 : 0.215);
    return computeAshraeThermalIndices(samples, 18.0, avgExhaust - 1.2, cracCoolPower, 180, 'A2');
  },

  getDerivedCdu: () => {
    const { racks, ambientTempC, ambientHumidityPct, cduSecondaryFlowLpm } = get();
    const gb200 = racks.find((r) => r.gpuModel === 'GB200 NVL72');
    const liquidLoadKw = (gb200?.powerDrawKw ?? 128.4) * 0.82;
    return solveCduSteadyState(
      {
        itLiquidLoadKw: liquidLoadKw,
        primarySupplyTempC: 18.0,
        secondaryFlowLpm: cduSecondaryFlowLpm,
        roomAmbientTempC: ambientTempC,
        roomRelativeHumidityPct: ambientHumidityPct,
        hxEffectivenessEpsilon: 0.82,
      },
      32.0
    );
  },
}));
