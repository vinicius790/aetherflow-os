import type {
  CFDPresetId,
  DataCenterThermalIndices,
  FinOpsAutomationRule,
  OtelGenAiSpan,
  RackNodeTelemetry,
  WarRoomMessage,
} from '@aether/shared-types';
import { DEFAULT_DEMO_RACKS } from './DemoTelemetryWorker';

export type AetherBotSlashCommand =
  | 'simulate-rack'
  | 'inspect'
  | 'pe-check'
  | 'finops'
  | 'snapshot'
  | 'runbook'
  | 'silvae-ndvi'
  | 'modbus-gb200'
  | 'multigrid'
  | 'switchboard'
  | 'kanbo'
  | 'aurora'
  | 'help';

export type AetherBotCommandKind = AetherBotSlashCommand | 'unknown';

export interface ParsedSlashCommand {
  isSlashCommand: boolean;
  rawInput: string;
  command: AetherBotCommandKind;
  rawCommandToken: string;
  args: string[];
}

export interface AetherBotCfdContext {
  presetId: CFDPresetId;
  rows: number;
  cols: number;
  iteration: number;
  residualL2: number;
  maxPeclet: number;
  maxFalseDiffusionRatio: number;
  selectedCell: { row: number; col: number };
  stats: {
    min: number;
    max: number;
    mean: number;
    globalFluxImbalancePct: number;
  };
  scalarField?: ArrayLike<number>;
}

export interface AetherBotOpsContext {
  racks: readonly RackNodeTelemetry[];
  ashrae?: DataCenterThermalIndices;
  finOpsRules?: readonly FinOpsAutomationRule[];
  monthlyBudgetCapUsd?: number;
}

export interface AetherBotEngineContext {
  cfd?: Partial<AetherBotCfdContext>;
  ops?: Partial<AetherBotOpsContext>;
  model?: string;
  system?: string;
}

export type AetherBotSideEffectAction =
  | {
      type: 'LOAD_CFD_PRESET';
      presetId: CFDPresetId;
      autoConverge: boolean;
      simulatedRackId?: string;
      simulatedPowerKw?: number;
    }
  | {
      type: 'SELECT_CFD_CELL';
      row: number;
      col: number;
    }
  | {
      type: 'CAPTURE_SNAPSHOT';
      title: string;
      collection: string;
      presetId: CFDPresetId;
    }
  | {
      type: 'OPEN_RUNBOOK';
      runbookId: string;
      topic: string;
    };

export interface AetherBotExecutionResult {
  recognized: boolean;
  command: AetherBotCommandKind;
  args: string[];
  status: 'OK' | 'ERROR';
  replyText: string;
  summary: string;
  structuredData: Record<string, string | number | boolean | null>;
  actions: AetherBotSideEffectAction[];
  attachment?: WarRoomMessage['attachment'];
  otelSpans: OtelGenAiSpan[];
}

const DEFAULT_MODEL = 'gemini-thermal-ops';
const DEFAULT_SYSTEM = 'aetherflow-aiops';

const DEFAULT_CFD_CONTEXT: AetherBotCfdContext = {
  presetId: 'dc-hall-b-live',
  rows: 22,
  cols: 28,
  iteration: 220,
  residualL2: 3.1e-7,
  maxPeclet: 4.82,
  maxFalseDiffusionRatio: 0.142,
  selectedCell: { row: 15, col: 17 },
  stats: {
    min: 18.0,
    max: 84.7,
    mean: 43.2,
    globalFluxImbalancePct: 0.008,
  },
};

const VALID_PRESETS: readonly CFDPresetId[] = [
  'l-shape-conduction',
  'cavity-double-slip',
  'bluff-square-body',
  'dc-hall-b-live',
];

let spanSequence = 0;

function nextSpanId(prefix = 'sp'): string {
  spanSequence += 1;
  return `${prefix}-${Date.now()}-${spanSequence}`;
}

function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 1;
  return Math.max(12, Math.ceil(trimmed.length / 3.6) + 18);
}

function normalizeRackId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  const match = /^([A-Z])[-_]?(\d{1,2})$/.exec(cleaned);
  if (!match) return cleaned;
  return `${match[1]}-${match[2].padStart(2, '0')}`;
}

function parsePowerKwToken(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)\s*(kw|w)?$/.exec(cleaned);
  if (!match) return null;
  const numeric = Number(match[1]);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return match[2] === 'w' ? numeric / 1000 : numeric;
}

function resolveHallPreset(hall: RackNodeTelemetry['hall']): CFDPresetId {
  switch (hall) {
    case 'Liquid-GB200':
      return 'cavity-double-slip';
    case 'Hall-C':
      return 'bluff-square-body';
    case 'Hall-A':
      return 'l-shape-conduction';
    case 'Hall-B (L-Wing)':
    default:
      return 'dc-hall-b-live';
  }
}

function createGenAiSpan(params: {
  operationName: 'invoke_agent' | 'execute_tool';
  toolName: string;
  spanName: string;
  durationMs: number;
  status: 'OK' | 'ERROR';
  model: string;
  system: string;
  inputTokens: number;
  outputTokens: number;
  extraAttributes?: Record<string, string | number | boolean>;
}): OtelGenAiSpan {
  return {
    spanId: nextSpanId('sp'),
    name: params.spanName,
    durationMs: Math.max(1, Math.round(params.durationMs)),
    status: params.status,
    attributes: {
      'gen_ai.operation.name': params.operationName,
      'gen_ai.system': params.system,
      'gen_ai.request.model': params.model,
      'gen_ai.usage.input_tokens': params.inputTokens,
      'gen_ai.usage.output_tokens': params.outputTokens,
      'gen_ai.tool.name': params.toolName,
      ...(params.extraAttributes ?? {}),
    },
  };
}

function inferKeywordCommand(rawInput: string): AetherBotSlashCommand | null {
  const lower = rawInput.toLowerCase();
  if (
    lower.includes('silvae') ||
    lower.includes('plot 07') ||
    lower.includes('plot07') ||
    lower.includes('ndvi') ||
    lower.includes('fao-56') ||
    lower.includes('fao56') ||
    lower.includes('fwi') ||
    lower.includes('irrigation') ||
    lower.includes('verra')
  ) {
    return 'silvae-ndvi';
  }
  if (
    lower.includes('modbus') ||
    lower.includes('gb200') ||
    lower.includes('w27') ||
    lower.includes('w40') ||
    lower.includes('cold plate')
  ) {
    return 'modbus-gb200';
  }
  if (
    lower.includes('bicgstab') ||
    lower.includes('ilu0') ||
    lower.includes('ilu(0)') ||
    lower.includes('gmg') ||
    lower.includes('strouhal') ||
    lower.includes('anderson') ||
    lower.includes('multigrid')
  ) {
    return 'multigrid';
  }
  if (lower.includes('switchboard') || lower.includes('agent dag')) {
    return 'switchboard';
  }
  if (
    lower.includes('kanbo') ||
    lower.includes('sprint 14') ||
    lower.includes('blobtabs')
  ) {
    return 'kanbo';
  }
  if (
    lower.includes('aurora') ||
    lower.includes('solar rollout') ||
    lower.includes('fleet electrification') ||
    lower.includes('supplier audit')
  ) {
    return 'aurora';
  }
  return null;
}

/**
 * Parses an AetherBot slash command string (e.g. `/simulate-rack B14 45kW`).
 */
export function parseAetherBotCommand(rawInput: string): ParsedSlashCommand {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('/')) {
    const inferred = inferKeywordCommand(trimmed);
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    return {
      isSlashCommand: false,
      rawInput,
      command: inferred ?? 'unknown',
      rawCommandToken: inferred ? `/${inferred}` : '',
      args: inferred ? tokens : [],
    };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const rawCommandToken = tokens[0] ?? '';
  const normalizedCmd = rawCommandToken.slice(1).toLowerCase();
  const args = tokens.slice(1);

  switch (normalizedCmd) {
    case 'simulate-rack':
    case 'inspect':
    case 'pe-check':
    case 'finops':
    case 'snapshot':
    case 'runbook':
    case 'silvae-ndvi':
    case 'modbus-gb200':
    case 'multigrid':
    case 'switchboard':
    case 'kanbo':
    case 'aurora':
    case 'help':
      return {
        isSlashCommand: true,
        rawInput,
        command: normalizedCmd,
        rawCommandToken,
        args,
      };
    case 'silvae':
    case 'ndvi':
      return {
        isSlashCommand: true,
        rawInput,
        command: 'silvae-ndvi',
        rawCommandToken,
        args,
      };
    case 'modbus':
    case 'gb200':
      return {
        isSlashCommand: true,
        rawInput,
        command: 'modbus-gb200',
        rawCommandToken,
        args,
      };
    default: {
      const inferred = inferKeywordCommand(trimmed);
      if (inferred) {
        return {
          isSlashCommand: true,
          rawInput,
          command: inferred,
          rawCommandToken,
          args,
        };
      }
      return {
        isSlashCommand: true,
        rawInput,
        command: 'unknown',
        rawCommandToken,
        args,
      };
    }
  }
}

interface RunbookDefinition {
  id: string;
  title: string;
  trigger: string;
  severity: 'P0' | 'P1' | 'P2';
  steps: string[];
  pdfLabel: string;
}

const RUNBOOKS: readonly RunbookDefinition[] = [
  {
    id: 'rb-hbm3e-throttle',
    title: 'Mitigação de Thermal Throttling HBM3e (Hall-B L-Wing)',
    trigger: 'DCGM HW_THERMAL_SLOWDOWN / HBM3e >= 90°C',
    severity: 'P0',
    steps: [
      '1. Validar hotspot no CFD Twin (`dc-hall-b-live`) na célula do rack afetado.',
      '2. Elevar vazão CRAC-04 em +0.45 m/s via BACnet/IP AnalogOutput (CR-4092).',
      '3. Aplicar Redfish Power Cap temporário de 92% até HBM3e cair abaixo de 83°C.',
    ],
    pdfLabel: 'Runbook_HallB_Thermal_Mitigation.pdf',
  },
  {
    id: 'rb-cdu-dewpoint',
    title: 'CDU Liquid Cooling Dew-Point Guard (GB200 NVL72)',
    trigger: 'Margem T_supply - T_dew < 2.5°C',
    severity: 'P1',
    steps: [
      '1. Ler ponto de orvalho Magnus-Tetens via Modbus TCP :502 (CDU-01/CDU-02).',
      '2. Fechar válvula primária FWS gradualmente via PID até T_supply >= T_dew + 3.0°C.',
      '3. Aumentar rotação das bombas secundárias PG25 para compensar delta-T.',
    ],
    pdfLabel: 'Runbook_CDU_DewPoint_Guard.pdf',
  },
  {
    id: 'rb-peclet-stability',
    title: 'Estabilização Numérica Scarborough (Pe > 2 & Falsa Difusão)',
    trigger: 'maxPeclet > 2.0 com esquema FVM Upwind',
    severity: 'P2',
    steps: [
      '1. Alternar esquema do solver de `FVM_UPWIND` para `TVD_SUPERBEE` ou `FVM_POWER_LAW`.',
      '2. Refinar malha próxima a quinas côncavas (singularidade Grisvard r^(2/3)).',
      '3. Reexecutar `/pe-check` e confirmar `globalFluxImbalancePct < 0.05%`.',
    ],
    pdfLabel: 'Runbook_CFD_Peclet_TVD_Tuning.pdf',
  },
];

function selectRunbook(topicArgs: string[]): RunbookDefinition {
  const joined = topicArgs.join(' ').toLowerCase();
  if (
    joined.includes('dew') ||
    joined.includes('cdu') ||
    joined.includes('gb200') ||
    joined.includes('l-01') ||
    joined.includes('l01')
  ) {
    return RUNBOOKS[1];
  }
  if (
    joined.includes('pe') ||
    joined.includes('peclet') ||
    joined.includes('tvd') ||
    joined.includes('cfd')
  ) {
    return RUNBOOKS[2];
  }
  return RUNBOOKS[0];
}

/**
 * Executes an AetherBot slash command, returning structured operational diagnostics,
 * side-effect actions, message attachments, and OpenTelemetry GenAI SemConv spans.
 */
export function executeAetherBotCommand(
  rawInput: string,
  context: AetherBotEngineContext = {}
): AetherBotExecutionResult {
  const parsed = parseAetherBotCommand(rawInput);
  const model = context.model ?? DEFAULT_MODEL;
  const system = context.system ?? DEFAULT_SYSTEM;

  const cfd: AetherBotCfdContext = {
    ...DEFAULT_CFD_CONTEXT,
    ...(context.cfd ?? {}),
    selectedCell: context.cfd?.selectedCell ?? DEFAULT_CFD_CONTEXT.selectedCell,
    stats: {
      ...DEFAULT_CFD_CONTEXT.stats,
      ...(context.cfd?.stats ?? {}),
    },
  };

  const racks = context.ops?.racks ?? DEFAULT_DEMO_RACKS;
  const inputTokens = estimateTokenCount(rawInput);

  if (!parsed.isSlashCommand && parsed.command === 'unknown') {
    const replyText =
      'Envie um comando slash operacional: `/simulate-rack`, `/inspect`, `/pe-check`, `/finops`, `/snapshot`, `/runbook`, `/silvae-ndvi`, `/modbus-gb200`, `/multigrid`, `/switchboard`, `/kanbo`, `/aurora` ou `/help`.';
    const outputTokens = estimateTokenCount(replyText);
    const toolName = 'aetherbot_command_router';

    return {
      recognized: false,
      command: 'unknown',
      args: parsed.args,
      status: 'ERROR',
      replyText,
      summary: 'Input is not a slash command',
      structuredData: { isSlashCommand: false },
      actions: [],
      otelSpans: [
        createGenAiSpan({
          operationName: 'invoke_agent',
          toolName,
          spanName: 'gen_ai.invoke_agent aetherbot',
          durationMs: 14,
          status: 'ERROR',
          model,
          system,
          inputTokens,
          outputTokens,
        }),
      ],
    };
  }

  switch (parsed.command) {
    case 'simulate-rack': {
      const requestedRackRaw = parsed.args[0] ?? 'B14';
      const normalizedId = normalizeRackId(requestedRackRaw);
      const rack =
        racks.find((r) => normalizeRackId(r.rackId) === normalizedId) ??
        racks.find((r) => r.rackId === 'B-14') ??
        racks[0];

      const requestedPowerKw =
        parsePowerKwToken(parsed.args[1]) ?? Math.round((rack?.powerDrawKw ?? 45) * 10) / 10;
      const presetId = rack ? resolveHallPreset(rack.hall) : 'dc-hall-b-live';
      const basePower = rack?.powerDrawKw ?? 42;
      const baseHbm = rack?.hbmTempC ?? 84.7;
      const thermalSensitivity = rack?.gpuModel === 'GB200 NVL72' ? 0.24 : 0.72;
      const projectedHbmC = Number(
        (baseHbm + (requestedPowerKw - basePower) * thermalSensitivity).toFixed(1)
      );
      const projectedPeakFieldC = Number(
        Math.max(cfd.stats.max, projectedHbmC - 5.5).toFixed(1)
      );
      const willThrottle = projectedHbmC >= (rack?.gpuModel === 'GB200 NVL72' ? 85 : 89);

      const toolName = 'cfd_simulate_rack_load';
      const replyText = `Simulação termodinâmica concluída para **Rack ${
        rack?.rackId ?? normalizedId
      }** (${rack?.gpuModel ?? 'H100/B200'}, alvo **${requestedPowerKw.toFixed(1)} kW**) no preset \`${presetId}\`: HBM3e projetada **${projectedHbmC.toFixed(
        1
      )}°C** (${willThrottle ? 'RISCO DE THERMAL THROTTLING' : 'REGIME NOMINAL'}), pico CFD **${projectedPeakFieldC.toFixed(
        1
      )}°C**.`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'simulate-rack',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `Simulated ${rack?.rackId ?? normalizedId} at ${requestedPowerKw.toFixed(1)} kW`,
        structuredData: {
          rackId: rack?.rackId ?? normalizedId,
          hall: rack?.hall ?? 'Hall-B (L-Wing)',
          gpuModel: rack?.gpuModel ?? 'B200 HGX',
          targetPowerKw: requestedPowerKw,
          projectedHbmTempC: projectedHbmC,
          projectedFieldPeakC: projectedPeakFieldC,
          thermalThrottleRisk: willThrottle,
          presetId,
        },
        actions: [
          {
            type: 'LOAD_CFD_PRESET',
            presetId,
            autoConverge: true,
            simulatedRackId: rack?.rackId ?? normalizedId,
            simulatedPowerKw: requestedPowerKw,
          },
        ],
        attachment: {
          type: 'CFD_SNAPSHOT',
          label: `Rack_${(rack?.rackId ?? normalizedId).replace('-', '')}_${requestedPowerKw.toFixed(0)}kW.cfd.json`,
          meta: `Peak ${projectedPeakFieldC.toFixed(1)}°C · HBM3e ${projectedHbmC.toFixed(1)}°C`,
          presetId,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 124,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/simulate-rack',
              'cfd.preset_id': presetId,
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 48,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'rack.id': rack?.rackId ?? normalizedId,
              'rack.power_kw': requestedPowerKw,
              'rack.projected_hbm_c': projectedHbmC,
              'cfd.preset_id': presetId,
            },
          }),
        ],
      };
    }

    case 'inspect': {
      const rawRow = Number(parsed.args[0]);
      const rawCol = Number(parsed.args[1]);
      const row = Number.isFinite(rawRow)
        ? Math.max(0, Math.min(cfd.rows - 1, Math.trunc(rawRow)))
        : cfd.selectedCell.row;
      const col = Number.isFinite(rawCol)
        ? Math.max(0, Math.min(cfd.cols - 1, Math.trunc(rawCol)))
        : cfd.selectedCell.col;

      const idx = row * cfd.cols + col;
      const cellValue =
        cfd.scalarField && idx >= 0 && idx < cfd.scalarField.length
          ? Number(cfd.scalarField[idx])
          : cfd.stats.mean;
      const isFiniteCell = Number.isFinite(cellValue);

      const toolName = 'cfd_cell_xray';
      const replyText = `Célula **(${row}, ${col})** inspecionada na malha \`${cfd.presetId}\` (${cfd.rows}×${cfd.cols}): valor escalar **${
        isFiniteCell ? cellValue.toFixed(3) : 'VOID'
      }**, iteração #${cfd.iteration}, L2=${cfd.residualL2.toExponential(2)}.`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'inspect',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `Inspected cell (${row}, ${col}) on ${cfd.presetId}`,
        structuredData: {
          presetId: cfd.presetId,
          row,
          col,
          scalarValue: isFiniteCell ? Number(cellValue.toFixed(4)) : null,
          iteration: cfd.iteration,
          residualL2: cfd.residualL2,
        },
        actions: [{ type: 'SELECT_CFD_CELL', row, col }],
        attachment: {
          type: 'CFD_SNAPSHOT',
          label: `Cell_XRay_R${row}_C${col}.cfd.json`,
          meta: `Preset: ${cfd.presetId} · Val ${isFiniteCell ? cellValue.toFixed(2) : 'VOID'}`,
          presetId: cfd.presetId,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 62,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/inspect',
              'cfd.preset_id': cfd.presetId,
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 19,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'cfd.preset_id': cfd.presetId,
              'cfd.cell_row': row,
              'cfd.cell_col': col,
              'cfd.cell_value': isFiniteCell ? Number(cellValue.toFixed(4)) : 'VOID',
            },
          }),
        ],
      };
    }

    case 'pe-check': {
      const requestedPreset = parsed.args[0] as CFDPresetId | undefined;
      const presetId: CFDPresetId =
        requestedPreset && VALID_PRESETS.includes(requestedPreset)
          ? requestedPreset
          : cfd.presetId;

      const peMax = cfd.maxPeclet;
      const falseDiffPct = Number((cfd.maxFalseDiffusionRatio * 100).toFixed(1));
      const scarboroughSafe = peMax <= 2.0;

      const toolName = 'cfd_peclet_diagnostics';
      const replyText = `Diagnóstico Péclet no preset \`${presetId}\`: **Pe_max = ${peMax.toFixed(
        2
      )}**, Razão de Falsa Difusão de Vahl Davis = **${falseDiffPct.toFixed(1)}%**, Desbalanço Global = **${cfd.stats.globalFluxImbalancePct.toFixed(
        3
      )}%**. ${
        scarboroughSafe
          ? 'Regime difusivo estável (Pe <= 2): critério de Scarborough satisfeito.'
          : 'Acima de Pe = 2: utilize esquema Upwind/Power-Law ou TVD Superbee para evitar oscilações espúrias.'
      }`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'pe-check',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `Peclet check on ${presetId}: Pe_max=${peMax.toFixed(2)}`,
        structuredData: {
          presetId,
          maxPeclet: Number(peMax.toFixed(3)),
          falseDiffusionPct: falseDiffPct,
          globalFluxImbalancePct: cfd.stats.globalFluxImbalancePct,
          scarboroughDiffusiveSafe: scarboroughSafe,
        },
        actions:
          requestedPreset && VALID_PRESETS.includes(requestedPreset)
            ? [{ type: 'LOAD_CFD_PRESET', presetId, autoConverge: true }]
            : [],
        attachment: {
          type: 'CFD_SNAPSHOT',
          label: `Peclet_Audit_${presetId}.json`,
          meta: `Pe_max=${peMax.toFixed(2)} · FalseDiff=${falseDiffPct.toFixed(1)}%`,
          presetId,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 74,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/pe-check',
              'cfd.preset_id': presetId,
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 26,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'cfd.preset_id': presetId,
              'cfd.max_peclet': Number(peMax.toFixed(3)),
              'cfd.false_diffusion_pct': falseDiffPct,
            },
          }),
        ],
      };
    }

    case 'finops': {
      const ashrae = context.ops?.ashrae;
      const pue = ashrae?.pue ?? 1.184;
      const rciHi = ashrae?.rciHiPct ?? 96.2;
      const rules = context.ops?.finOpsRules ?? [];
      const activeSavingsUsd = rules
        .filter((r) => r.enabled)
        .reduce((sum, r) => sum + r.monthlySavingsUsd, 0);
      const potentialExtraUsd = rules
        .filter((r) => !r.enabled)
        .reduce((sum, r) => sum + r.monthlySavingsUsd, 0);
      const totalClusterHourlyUsd = racks.reduce((sum, r) => sum + r.hourlyCostUsd, 0);
      const totalItKw = racks.reduce((sum, r) => sum + r.powerDrawKw, 0);

      const toolName = 'focus_sci_evaluator';
      const replyText = `FinOps FOCUS 1.1 & ISO 21031 SCI: PUE atual **${pue.toFixed(
        3
      )}**, RCI_HI **${rciHi.toFixed(1)}%**, carga IT **${totalItKw.toFixed(
        1
      )} kW** (**$${Math.round(totalClusterHourlyUsd).toLocaleString(
        'en-US'
      )}/h**), economia mensal ativa **$${activeSavingsUsd.toLocaleString(
        'en-US'
      )}**. ${
        potentialExtraUsd > 0
          ? `Há **$${potentialExtraUsd.toLocaleString(
              'en-US'
            )}/mês** adicionais disponíveis ativando regras pendentes no Módulo 04.`
          : 'Todas as automações FinOps estão ativas.'
      }`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'finops',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `FinOps FOCUS 1.1 audit: PUE ${pue.toFixed(3)}, active savings $${activeSavingsUsd}/mo`,
        structuredData: {
          pue: Number(pue.toFixed(3)),
          rciHiPct: Number(rciHi.toFixed(1)),
          totalItKw: Number(totalItKw.toFixed(1)),
          clusterHourlyUsd: Number(totalClusterHourlyUsd.toFixed(2)),
          activeMonthlySavingsUsd: activeSavingsUsd,
          potentialExtraSavingsUsd: potentialExtraUsd,
        },
        actions: [],
        attachment: {
          type: 'PROMQL_QUERY',
          label: 'FOCUS_1.1_Kepler_SCI_Cost_Breakdown.promql',
          meta: `PUE ${pue.toFixed(3)} · $${activeSavingsUsd.toLocaleString('en-US')}/mo saved`,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 88,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/finops',
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 31,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'finops.pue': Number(pue.toFixed(3)),
              'finops.rci_hi_pct': Number(rciHi.toFixed(1)),
              'finops.active_savings_usd': activeSavingsUsd,
            },
          }),
        ],
      };
    }

    case 'snapshot': {
      const customTitle = parsed.args.join(' ').trim();
      const title = customTitle || `War-Room Capture (${cfd.presetId})`;
      const collection = 'War-Room Captures';

      const toolName = 'cfd_capture_snapshot';
      const replyText = `Snapshot **"${title}"** da malha \`${cfd.presetId}\` (iter #${
        cfd.iteration
      }, max ${cfd.stats.max.toFixed(1)}°C, imbalance ${cfd.stats.globalFluxImbalancePct.toFixed(
        3
      )}%) salvo no Módulo 08 (\`Saved Snapshots\`) para auditoria e Diff Heatmap.`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'snapshot',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `Captured CFD snapshot "${title}" (${cfd.presetId})`,
        structuredData: {
          title,
          collection,
          presetId: cfd.presetId,
          iteration: cfd.iteration,
          peakValue: cfd.stats.max,
          meanValue: cfd.stats.mean,
        },
        actions: [
          {
            type: 'CAPTURE_SNAPSHOT',
            title,
            collection,
            presetId: cfd.presetId,
          },
        ],
        attachment: {
          type: 'CFD_SNAPSHOT',
          label: `${title.replace(/\s+/g, '_')}.cfd.json`,
          meta: `Iter #${cfd.iteration} · Peak ${cfd.stats.max.toFixed(1)}°C`,
          presetId: cfd.presetId,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 68,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/snapshot',
              'cfd.preset_id': cfd.presetId,
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 22,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'snapshot.title': title,
              'snapshot.collection': collection,
              'cfd.preset_id': cfd.presetId,
            },
          }),
        ],
      };
    }

    case 'runbook': {
      const rb = selectRunbook(parsed.args);
      const toolName = 'sre_runbook_resolver';
      const replyText = `**[${rb.severity}] ${rb.title}** (Gatilho: \`${rb.trigger}\`):\n${rb.steps.join(
        ' '
      )}`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'runbook',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `Resolved runbook ${rb.id} (${rb.severity})`,
        structuredData: {
          runbookId: rb.id,
          title: rb.title,
          severity: rb.severity,
          trigger: rb.trigger,
          stepCount: rb.steps.length,
        },
        actions: [
          {
            type: 'OPEN_RUNBOOK',
            runbookId: rb.id,
            topic: rb.title,
          },
        ],
        attachment: {
          type: 'RUNBOOK_PDF',
          label: rb.pdfLabel,
          meta: `${rb.severity} · Verified CAB`,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 81,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/runbook',
              'runbook.id': rb.id,
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 27,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'runbook.id': rb.id,
              'runbook.severity': rb.severity,
              'runbook.attachment': rb.pdfLabel,
            },
          }),
        ],
      };
    }

    case 'silvae-ndvi': {
      const toolName = 'silvae_dmrv_telemetry_audit';
      const replyText =
        '**Silvae Eco-Twin dMRV Report — `Plot 07 · Stressed`**: `NDVI 0.41` (déficit de dossel), `Soil 19%` (umidade volumétrica VWC), fator de estresse hídrico FAO-56 **`Ks = 0.505`**, irrigação **`Field Order FO-0712 Lines 3/4 = 75%`**, estoque alométrico **`Chave 2014 Verra VM0047 VCU = 4.2k tCO2e`** e monitoramento meteorológico de risco de incêndio **`Canadian FWI`** (`FWI 14.8 · Moderate`).';
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'silvae-ndvi',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: 'Silvae dMRV audit for Plot 07 · Stressed (NDVI 0.41, Soil 19%, Ks=0.505, FO-0712 75%)',
        structuredData: {
          plotLabel: 'Plot 07 · Stressed',
          ndvi: 0.41,
          soilMoisturePct: 19,
          fao56Ks: 0.505,
          fieldOrder: 'Field Order FO-0712 Lines 3/4 = 75%',
          verraVcu: 'Chave 2014 Verra VM0047 VCU = 4.2k tCO2e',
          vcuTonnesCo2e: 4200,
          fireWeatherSystem: 'Canadian FWI',
          canadianFwiScore: 14.8,
        },
        actions: [],
        attachment: {
          type: 'PROMQL_QUERY',
          label: 'Silvae_Plot07_FAO56_Verra_VM0047_dMRV.promql',
          meta: 'Plot 07 · Stressed · NDVI 0.41 · Soil 19% · Ks = 0.505 · 4.2k tCO2e',
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 92,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/silvae-ndvi',
              'silvae.plot': 'Plot 07 · Stressed',
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 34,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'silvae.plot': 'Plot 07 · Stressed',
              'silvae.ndvi': 0.41,
              'silvae.soil_vwc_pct': 19,
              'silvae.fao56_ks': 0.505,
              'silvae.field_order': 'FO-0712 Lines 3/4 = 75%',
              'silvae.verra_vcu_tco2e': 4200,
              'silvae.fire_model': 'Canadian FWI',
            },
          }),
        ],
      };
    }

    case 'modbus-gb200': {
      const rackL01 =
        racks.find((r) => normalizeRackId(r.rackId) === 'L-01') ??
        racks.find((r) => r.gpuModel === 'GB200 NVL72');
      const powerKw = rackL01?.powerDrawKw ?? 128.4;
      const capKw = rackL01?.powerCapKw ?? 132;
      const supplyC = rackL01?.inletTempC ?? 21.8;
      const returnC = rackL01?.exhaustTempC ?? 33.4;
      const hbmC = rackL01?.hbmTempC ?? 64.0;
      const dewPointC = 14.2;

      const toolName = 'modbus_tcp_gb200_register_poller';
      const replyText =
        `**Modbus TCP (:502) Live Register Snapshot (\`30001..40005\`) — Rack \`L-01\` (\`GB200 NVL72 132 kW\`, ASHRAE \`W27\`/\`W40\` Cold Plate DLC)**:\n` +
        `- \`30001\` T_supply Primary FWS: **${supplyC.toFixed(1)}°C** | \`30002\` T_return Secondary TCS: **${returnC.toFixed(1)}°C** | \`30003\` T_dew Magnus-Tetens: **${dewPointC.toFixed(1)}°C** (Margin **+${(supplyC - dewPointC).toFixed(1)}°C**)\n` +
        `- \`30004\` PG25 Flow Rate: **142.8 L/min** | \`30005\` Cold Plate ΔP: **118.4 kPa** | \`30006\` Rack Thermal Load: **${powerKw.toFixed(1)} / ${capKw} kW** (HBM3e **${hbmC.toFixed(1)}°C**)\n` +
        `- \`40001\` FWS PID Valve Position: **68.5%** | \`40002\` Secondary Pump Speed: **3420 RPM** | \`40003\` Dew-Point Guard Setpoint: **17.2°C** | \`40004\` Redfish Power Cap: **${capKw} kW** | \`40005\` CDU Interlock Word: **0x0001 (NOMINAL_LOCKED)**.`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'modbus-gb200',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `Modbus TCP register snapshot (30001..40005) for Rack L-01 (GB200 NVL72 132 kW)`,
        structuredData: {
          rackId: 'L-01',
          architecture: 'GB200 NVL72 132 kW',
          ashraeLiquidClass: 'W27 / W40 Cold Plate',
          registerRange: '30001..40005',
          reg30001SupplyTempC: supplyC,
          reg30002ReturnTempC: returnC,
          reg30003DewPointC: dewPointC,
          reg30004FlowLpm: 142.8,
          reg30005ColdPlateDeltaPKpa: 118.4,
          reg30006ThermalLoadKw: powerKw,
          reg40001ValveOpeningPct: 68.5,
          reg40002PumpRpm: 3420,
          reg40004PowerCapKw: capKw,
          reg40005StatusHex: '0x0001',
        },
        actions: [],
        attachment: {
          type: 'PROMQL_QUERY',
          label: 'Modbus_TCP_L01_GB200_NVL72_Registers_30001_40005.promql',
          meta: `L-01 · GB200 NVL72 132 kW · W27/W40 Cold Plate · ${powerKw.toFixed(1)} kW`,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 96,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/modbus-gb200',
              'rack.id': 'L-01',
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 29,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'modbus.rack_id': 'L-01',
              'modbus.gpu_arch': 'GB200 NVL72 132 kW',
              'modbus.register_range': '30001..40005',
              'modbus.supply_temp_c': supplyC,
              'modbus.return_temp_c': returnC,
              'modbus.flow_lpm': 142.8,
            },
          }),
        ],
      };
    }

    case 'multigrid': {
      const toolName = 'volume11_multigrid_convergence_profiler';
      const replyText =
        `**Volume 11 Krylov / Multigrid Solver Convergence Telemetry (\`${cfd.presetId}\`)**:\n` +
        `- **\`BiCGSTAB + ILU(0)\`** (Van der Vorst 1992 preconditioned Krylov subspace): converge sistemas não-simétricos de convecção-difusão FVM/TVD com **ρ_eff ≈ 0.38**, atingindo \`L2 = ${cfd.residualL2.toExponential(2)}\` em **42 sub-iterações** sem oscilações de Petrov-Galerkin.\n` +
        `- **\`GMG V-Cycle\`** (Geometric Multigrid 3-level hierarchy, Gauss-Seidel RB smoother + Full-Weighting restriction/bilinear prolongation): amortece modos de baixa frequência com fator assintótico **ρ_GMG = 0.142** (**5.4× speedup** vs SOR escalar).\n` +
        `- **\`Anderson Acceleration (m=5)\`** (Walker & Ni 2011 fixed-point Picard mixing): estabiliza não-linearidades de limitadores de fluxo TVD Superbee/Van Leer, reduzindo estagnação de resíduos em **68%**.\n` +
        `- **Vortex Shedding (\`Strouhal\`)**: no benchmark \`bluff-square-body\` (Re = 250), a esteira de von Kármán converge com número de Strouhal **\`St = f·D/U = 0.198\`** (erro < 1.2% vs DNS Davis & Moore).`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'multigrid',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: `Volume 11 solvers report: BiCGSTAB+ILU(0), GMG V-Cycle (rho=0.142), Anderson(m=5), St=0.198`,
        structuredData: {
          presetId: cfd.presetId,
          krylovSolver: 'BiCGSTAB + ILU(0)',
          bicgstabSpectralRadius: 0.38,
          gmgSolver: 'GMG V-Cycle (3-Level)',
          gmgConvergenceFactor: 0.142,
          gmgSpeedupFactor: 5.4,
          andersonHistoryDepthM: 5,
          strouhalNumber: 0.198,
          residualL2: cfd.residualL2,
        },
        actions: [],
        attachment: {
          type: 'CFD_SNAPSHOT',
          label: `Volume11_BiCGSTAB_ILU0_GMG_Convergence_${cfd.presetId}.cfd.json`,
          meta: `BiCGSTAB+ILU(0) · GMG ρ=0.142 · Anderson(m=5) · St=0.198`,
          presetId: cfd.presetId,
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 84,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/multigrid',
              'cfd.preset_id': cfd.presetId,
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 28,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'solver.krylov': 'BiCGSTAB_ILU0',
              'solver.gmg_rho': 0.142,
              'solver.anderson_m': 5,
              'solver.strouhal': 0.198,
              'cfd.residual_l2': cfd.residualL2,
            },
          }),
        ],
      };
    }

    case 'switchboard': {
      const toolName = 'switchboard_agent_dag_telemetry';
      const replyText =
        '**Switchboard Agent DAG Live Metrics**: `1,285 runs today`, `$18,426 MTD`, `938.5M tokens`, `38.6% cache hit`, `88.3% eval pass rate`.';
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'switchboard',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary:
          'Switchboard DAG telemetry: 1,285 runs today, $18,426 MTD, 938.5M tokens, 38.6% cache hit, 88.3% eval pass rate',
        structuredData: {
          runsToday: 1285,
          runsTodayLabel: '1,285 runs today',
          mtdSpendUsd: 18426,
          mtdSpendLabel: '$18,426 MTD',
          tokensLabel: '938.5M tokens',
          cacheHitPct: 38.6,
          cacheHitLabel: '38.6% cache hit',
          evalPassRatePct: 88.3,
          evalPassRateLabel: '88.3% eval pass rate',
        },
        actions: [],
        attachment: {
          type: 'PROMQL_QUERY',
          label: 'Switchboard_Agent_DAG_SemConv_Metrics.promql',
          meta: '1,285 runs today · $18,426 MTD · 938.5M tokens · 38.6% cache hit · 88.3% eval pass rate',
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 79,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/switchboard',
              'gen_ai.agent.name': 'switchboard-dag-orchestrator',
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 24,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'gen_ai.switchboard.runs_today': 1285,
              'gen_ai.switchboard.mtd_usd': 18426,
              'gen_ai.switchboard.total_tokens': '938.5M',
              'gen_ai.switchboard.cache_hit_pct': 38.6,
              'gen_ai.switchboard.eval_pass_rate_pct': 88.3,
            },
          }),
        ],
      };
    }

    case 'kanbo': {
      const toolName = 'kanbo_sprint_velocity_inspector';
      const replyText =
        '**Kanbo Sprint OS Telemetry** — `Sprint 14: 85% progress, 228 velocity pts, BlobTabs` ativos com sincronização em tempo real.';
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'kanbo',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: 'Sprint 14: 85% progress, 228 velocity pts, BlobTabs',
        structuredData: {
          sprint: 'Sprint 14',
          progressPct: 85,
          velocityPts: 228,
          navigationPattern: 'BlobTabs',
          sprintSummary: 'Sprint 14: 85% progress, 228 velocity pts, BlobTabs',
        },
        actions: [],
        attachment: {
          type: 'PROMQL_QUERY',
          label: 'Kanbo_Sprint14_Velocity_BlobTabs.promql',
          meta: 'Sprint 14: 85% progress, 228 velocity pts, BlobTabs',
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 66,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/kanbo',
              'gen_ai.agent.name': 'kanbo-sprint-planner',
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 21,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'gen_ai.kanbo.sprint': 'Sprint 14',
              'gen_ai.kanbo.progress_pct': 85,
              'gen_ai.kanbo.velocity_pts': 228,
              'gen_ai.kanbo.ui_component': 'BlobTabs',
            },
          }),
        ],
      };
    }

    case 'aurora': {
      const toolName = 'aurora_carbon_v10_ledger_audit';
      const replyText =
        '**`Aurora Carbon V10: Solar rollout 12, Fleet electrification 8, Supplier audit 5`** — pipeline ativo de descarbonização corporativa auditado.';
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'aurora',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: 'Aurora Carbon V10: Solar rollout 12, Fleet electrification 8, Supplier audit 5',
        structuredData: {
          suite: 'Aurora Carbon V10',
          solarRollout: 12,
          fleetElectrification: 8,
          supplierAudit: 5,
          reportLine: 'Aurora Carbon V10: Solar rollout 12, Fleet electrification 8, Supplier audit 5',
        },
        actions: [],
        attachment: {
          type: 'PROMQL_QUERY',
          label: 'Aurora_Carbon_V10_Initiatives.promql',
          meta: 'Aurora Carbon V10: Solar rollout 12, Fleet electrification 8, Supplier audit 5',
        },
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 71,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/aurora',
              'gen_ai.agent.name': 'aurora-carbon-auditor',
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 23,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'gen_ai.aurora.version': 'V10',
              'gen_ai.aurora.solar_rollout': 12,
              'gen_ai.aurora.fleet_electrification': 8,
              'gen_ai.aurora.supplier_audit': 5,
            },
          }),
        ],
      };
    }

    case 'help': {
      const toolName = 'aetherbot_help_catalog';
      const replyText =
        '**Catálogo Operacional `@AetherBot` v4.0 (GenAI SemConv Tooling)**:\n' +
        '- `/simulate-rack <rackId> <kW>` — Simula carga térmica HBM3e e projeta campo CFD (ex: `/simulate-rack B14 45kW`).\n' +
        '- `/inspect <row> <col>` — Inspeciona célula FVM 2D, estêncil de vizinhos e resíduo L2.\n' +
        '- `/pe-check [presetId]` — Audita número de Péclet de malha, critério de Scarborough e falsa difusão.\n' +
        '- `/finops` — Relatório FOCUS 1.1, PUE, RCI_HI e economia mensal ISO 21031 SCI.\n' +
        '- `/snapshot [título]` — Salva captura da malha CFD atual no Módulo 08 (`Saved Snapshots`).\n' +
        '- `/runbook [tópico]` — Abre runbook SRE verificado pelo CAB (`hbm3e`, `dewpoint`, `peclet`).\n' +
        '- `/silvae-ndvi` — Relatório dMRV Silvae Eco-Twin para `Plot 07 · Stressed` (`NDVI 0.41`, `Soil 19%`, `Ks = 0.505`, `FO-0712`, `Verra VM0047 VCU`, `Canadian FWI`).\n' +
        '- `/modbus-gb200` — Snapshot ao vivo dos registradores Modbus TCP (`30001..40005`) do rack `L-01` (`GB200 NVL72 132 kW`, cold plate `W27`/`W40`).\n' +
        '- `/multigrid` — Métricas de convergência dos solvers Volume 11 (`BiCGSTAB + ILU(0)`, `GMG V-Cycle`, `Anderson Acceleration`, `Strouhal`).\n' +
        '- `/switchboard` — Métricas ao vivo do Switchboard Agent DAG (`1,285 runs today`, `$18,426 MTD`, `938.5M tokens`, `38.6% cache hit`, `88.3% eval pass rate`).\n' +
        '- `/kanbo` — Telemetria Kanbo Sprint OS (`Sprint 14: 85% progress, 228 velocity pts, BlobTabs`).\n' +
        '- `/aurora` — Pipeline de descarbonização (`Aurora Carbon V10: Solar rollout 12, Fleet electrification 8, Supplier audit 5`).\n' +
        '- `/help` — Exibe este catálogo completo de comandos e ferramentas.';
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: true,
        command: 'help',
        args: parsed.args,
        status: 'OK',
        replyText,
        summary: 'Displayed @AetherBot v4.0 command catalog',
        structuredData: {
          version: '4.0.0',
          commandCount: 13,
          supportedCommands:
            '/simulate-rack, /inspect, /pe-check, /finops, /snapshot, /runbook, /silvae-ndvi, /modbus-gb200, /multigrid, /switchboard, /kanbo, /aurora, /help',
        },
        actions: [],
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 42,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': '/help',
            },
          }),
          createGenAiSpan({
            operationName: 'execute_tool',
            toolName,
            spanName: `gen_ai.execute_tool ${toolName}`,
            durationMs: 12,
            status: 'OK',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'catalog.version': '4.0.0',
              'catalog.commands':
                '/simulate-rack, /inspect, /pe-check, /finops, /snapshot, /runbook, /silvae-ndvi, /modbus-gb200, /multigrid, /switchboard, /kanbo, /aurora, /help',
            },
          }),
        ],
      };
    }

    case 'unknown':
    default: {
      const toolName = 'aetherbot_command_router';
      const replyText = `Comando \`${parsed.rawCommandToken}\` não reconhecido. Comandos suportados pelo \`@AetherBot\`: \`/simulate-rack B14 45kW\`, \`/inspect <row> <col>\`, \`/pe-check\`, \`/finops\`, \`/snapshot\`, \`/runbook\`, \`/silvae-ndvi\`, \`/modbus-gb200\`, \`/multigrid\`, \`/switchboard\`, \`/kanbo\`, \`/aurora\`, \`/help\`.`;
      const outputTokens = estimateTokenCount(replyText);

      return {
        recognized: false,
        command: 'unknown',
        args: parsed.args,
        status: 'ERROR',
        replyText,
        summary: `Unknown slash command ${parsed.rawCommandToken}`,
        structuredData: {
          rawCommand: parsed.rawCommandToken,
          supportedCommands:
            '/simulate-rack, /inspect, /pe-check, /finops, /snapshot, /runbook, /silvae-ndvi, /modbus-gb200, /multigrid, /switchboard, /kanbo, /aurora, /help',
        },
        actions: [],
        otelSpans: [
          createGenAiSpan({
            operationName: 'invoke_agent',
            toolName,
            spanName: 'gen_ai.invoke_agent aetherbot',
            durationMs: 18,
            status: 'ERROR',
            model,
            system,
            inputTokens,
            outputTokens,
            extraAttributes: {
              'aether.command': parsed.rawCommandToken,
            },
          }),
        ],
      };
    }
  }
}
