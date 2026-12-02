import React, { useMemo, useState } from 'react';
import { Calculator, AlertTriangle, CheckCircle2, Cpu, Zap } from 'lucide-react';
import { useCFDStore } from '@/app/store/useCFDStore';
import { buildCellInspection, colToExcelLabel } from '@/engines/cfd/formulaInspector';
import { ReactiveSpreadsheetEngine } from '@/engines/cfd/ReactiveSpreadsheetEngine';

const DIR_BADGE: Record<'W' | 'E' | 'N' | 'S', string> = {
  W: 'bg-blue-500/20 text-blue-400 border-blue-400/40',
  E: 'bg-purple-500/20 text-purple-400 border-purple-400/40',
  N: 'bg-emerald-500/20 text-emerald-400 border-emerald-400/40',
  S: 'bg-orange-500/20 text-orange-400 border-orange-400/40',
};

export type SccSolverMode = 'GAUSS_SEIDEL_SOR' | 'ANDERSON_ACCELERATED';

export interface SccBenchmarkMetrics {
  totalCyclicSccs: number;
  iterationsExecuted: number;
  maxDelta: number;
  converged: boolean;
  centerEquilibriumPhi: number;
  activeStencilCells: number;
}

function runLocal3x3StencilSccBenchmark(
  mesh: ReturnType<typeof useCFDStore.getState>['mesh'],
  scalarField: Float64Array,
  centerRow: number,
  centerCol: number,
  mode: SccSolverMode
): SccBenchmarkMetrics {
  const sheet = new ReactiveSpreadsheetEngine();

  // 1. Carrega campo escalar base como literais de contorno para o domínio
  for (let r = 0; r < mesh.rows; r++) {
    for (let c = 0; c < mesh.cols; c++) {
      const val = scalarField[r * mesh.cols + c];
      sheet.setLiteral(`${colToExcelLabel(c)}${r + 1}`, Number.isFinite(val) ? val : 0);
    }
  }

  // 2. Monta malha acoplada 3x3 em torno da célula selecionada para avaliação de SCC cíclica (Vol. 11 Cap. 17.4)
  const rMin = Math.max(0, centerRow - 1);
  const rMax = Math.min(mesh.rows - 1, centerRow + 1);
  const cMin = Math.max(0, centerCol - 1);
  const cMax = Math.min(mesh.cols - 1, centerCol + 1);

  let activeStencilCells = 0;

  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const cellInsp = buildCellInspection(mesh, scalarField, r, c);
      const activeTerms = cellInsp.neighbors.filter((n) => n.totalCoeffA > 0);
      if (activeTerms.length === 0 || cellInsp.centralCoeffAP <= 1e-12) continue;

      const addr = `${colToExcelLabel(c)}${r + 1}`;
      // Inicializa estado perturbado (0) antes de registrar fórmula acoplada para medir convergência de ponto fixo
      sheet.setLiteral(addr, 0);

      const terms = activeTerms.map((n) => {
        const nbAddr = `${colToExcelLabel(n.col)}${n.row + 1}`;
        return `${n.totalCoeffA.toFixed(6)}*${nbAddr}`;
      });
      if (Math.abs(cellInsp.sourceTermSu) > 1e-12) {
        terms.push(`(${cellInsp.sourceTermSu.toFixed(6)})`);
      }

      const formula = `=(${terms.join(' + ')}) / ${cellInsp.centralCoeffAP.toFixed(6)}`;
      sheet.setFormula(addr, formula);
      activeStencilCells++;
    }
  }

  const stats =
    mode === 'ANDERSON_ACCELERATED'
      ? sheet.recalculateAndersonAccelerated(500, 1e-8)
      : sheet.recalculate(500, 1e-8, 1.0);

  const centerAddr = `${colToExcelLabel(centerCol)}${centerRow + 1}`;
  return {
    ...stats,
    centerEquilibriumPhi: sheet.getValue(centerAddr),
    activeStencilCells,
  };
}

/**
 * Barra de Fórmulas Interativa estilo Excel (@CFDbyHand) + Inspetor Simbólico N/S/E/W
 * + Diagnóstico Tarjan SCC & Aceleração de Ponto Fixo de Anderson (Vol. 11 Cap. 17.4).
 */
export const FormulaBarXRay: React.FC = () => {
  const { mesh, scalarField, selectedCell, setCustomCellValue } = useCFDStore();
  const [customExpr, setCustomExpr] = useState('');
  const [evalMessage, setEvalMessage] = useState<string | null>(null);
  const [sccMode, setSccMode] = useState<SccSolverMode>('ANDERSON_ACCELERATED');
  const [showSccPanel, setShowSccPanel] = useState<boolean>(true);

  const inspection = useMemo(
    () => buildCellInspection(mesh, scalarField, selectedCell.row, selectedCell.col),
    [mesh, scalarField, selectedCell.row, selectedCell.col]
  );

  const sccComparison = useMemo(() => {
    const gaussSeidel = runLocal3x3StencilSccBenchmark(
      mesh,
      scalarField,
      selectedCell.row,
      selectedCell.col,
      'GAUSS_SEIDEL_SOR'
    );
    const anderson = runLocal3x3StencilSccBenchmark(
      mesh,
      scalarField,
      selectedCell.row,
      selectedCell.col,
      'ANDERSON_ACCELERATED'
    );
    return { gaussSeidel, anderson };
  }, [mesh, scalarField, selectedCell.row, selectedCell.col]);

  const activeMetrics =
    sccMode === 'ANDERSON_ACCELERATED' ? sccComparison.anderson : sccComparison.gaussSeidel;

  const cellCode = `${colToExcelLabel(selectedCell.col)}${selectedCell.row + 1}`;
  const maxPe = Math.max(...inspection.neighbors.map((n) => n.pecletLocal), 0);

  const handleEvalCustomFormula = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customExpr.trim()) return;
    try {
      const sheet = new ReactiveSpreadsheetEngine();
      for (let r = 0; r < mesh.rows; r++) {
        for (let c = 0; c < mesh.cols; c++) {
          const val = scalarField[r * mesh.cols + c];
          sheet.setLiteral(`${colToExcelLabel(c)}${r + 1}`, Number.isFinite(val) ? val : 0);
        }
      }
      const result = sheet.evaluateAdHocExpression(customExpr);
      setCustomCellValue(selectedCell.row, selectedCell.col, result);
      setEvalMessage(`Aplicado em ${cellCode} = ${result.toFixed(4)}`);
      setCustomExpr('');
    } catch {
      setEvalMessage('Fórmula inválida. Ex: =(B6+D6+C5+C7)/4');
    }
  };

  const handleApplyStencilEquilibrium = () => {
    if (Number.isFinite(activeMetrics.centerEquilibriumPhi)) {
      setCustomCellValue(selectedCell.row, selectedCell.col, activeMetrics.centerEquilibriumPhi);
      setEvalMessage(
        `SCC (${sccMode === 'ANDERSON_ACCELERATED' ? 'Anderson m=1' : 'Gauss-Seidel'}) → ${cellCode} = ${activeMetrics.centerEquilibriumPhi.toFixed(4)}`
      );
    }
  };

  return (
    <div className="aether-card space-y-3 p-4">
      {/* Linha principal fx estilo Excel */}
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-2.5 py-1 font-mono-tabular text-xs font-extrabold text-[var(--text-on-accent)]">
          <Calculator size={13} /> {cellCode} (R{selectedCell.row}, C{selectedCell.col})
        </span>

        <div className="aether-recessed flex-1 overflow-x-auto px-3 py-1.5 font-mono-tabular text-xs">
          <span className="mr-2 font-bold text-cyan-400">fx</span>
          <span>{inspection.excelFormulaColored}</span>
        </div>

        <span className="rounded-xl border border-[var(--border-subtle)] px-2.5 py-1 font-mono-tabular text-xs font-bold">
          φ = {Number.isFinite(inspection.currentValue) ? inspection.currentValue.toFixed(4) : 'VOID'}
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono-tabular text-[11px] font-bold ${
            maxPe > 2
              ? 'bg-amber-500/20 text-amber-400'
              : 'bg-emerald-500/20 text-emerald-400'
          }`}
        >
          {maxPe > 2 ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
          Pe_local = {maxPe.toFixed(2)}
        </span>

        <button
          type="button"
          onClick={() => setShowSccPanel((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 font-mono-tabular text-[11px] font-bold text-cyan-300 transition hover:bg-cyan-500/20"
          title="Alternar Diagnóstico Tarjan SCC & Aceleração de Ponto Fixo de Anderson (Vol. 11 Cap. 17.4)"
        >
          <Cpu size={12} />
          Tarjan SCC / Anderson
        </button>
      </div>

      {/* Equação Simbólica Discretizada (LaTeX / FVM Inspection) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-1.5 font-mono-tabular text-[11px]">
        <div className="overflow-x-auto">
          <span className="mr-2 font-bold text-purple-400">LaTeX FVM:</span>
          <span className="opacity-85">{inspection.latexEquation}</span>
        </div>
        <span className="text-[10px] opacity-65">
          Stencil: {inspection.cellKind} {inspection.isConcaveCornerAdjacent ? '· Canto Côncavo (Singular)' : ''}
        </span>
      </div>

      {/* Diagnóstico Vol. 11 Cap. 17.4: Tarjan SCC & Anderson Fixed-Point Acceleration no Stencil 3x3 */}
      {showSccPanel && (
        <div className="rounded-xl border border-cyan-500/30 bg-[var(--bg-surface-alt)] p-3 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 px-2 py-0.5 font-mono-tabular text-[10px] font-extrabold text-cyan-300">
                <Zap size={11} /> Vol. 11 Cap. 17.4 · Stencil 3×3 ({activeMetrics.activeStencilCells} células)
              </span>
              <span className="font-semibold opacity-85">
                Tarjan SCC &amp; Aceleração Secante de Ponto Fixo de Anderson ($m=1$)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSccMode('GAUSS_SEIDEL_SOR')}
                className={`rounded-lg px-2.5 py-1 font-mono-tabular text-[10px] font-bold transition ${
                  sccMode === 'GAUSS_SEIDEL_SOR'
                    ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                    : 'border border-[var(--border-subtle)] opacity-75 hover:opacity-100'
                }`}
              >
                Gauss-Seidel / SOR
              </button>
              <button
                type="button"
                onClick={() => setSccMode('ANDERSON_ACCELERATED')}
                className={`rounded-lg px-2.5 py-1 font-mono-tabular text-[10px] font-bold transition ${
                  sccMode === 'ANDERSON_ACCELERATED'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'border border-[var(--border-subtle)] opacity-75 hover:opacity-100'
                }`}
              >
                Anderson Fixed-Point
              </button>
              <button
                type="button"
                onClick={handleApplyStencilEquilibrium}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-mono-tabular text-[10px] font-bold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                Aplicar φ* ({activeMetrics.centerEquilibriumPhi.toFixed(4)})
              </button>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 font-mono-tabular">
              <div className="text-[10px] opacity-65">totalCyclicSccs (Tarjan)</div>
              <div className="mt-0.5 flex items-baseline justify-between">
                <span className="text-xs font-extrabold text-cyan-300">
                  {activeMetrics.totalCyclicSccs} SCC(s)
                </span>
                <span className="text-[10px] opacity-70">
                  GS: {sccComparison.gaussSeidel.totalCyclicSccs} · AA: {sccComparison.anderson.totalCyclicSccs}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 font-mono-tabular">
              <div className="text-[10px] opacity-65">iterationsExecuted (Tol 1e-8)</div>
              <div className="mt-0.5 flex items-baseline justify-between">
                <span className="text-xs font-extrabold text-emerald-400">
                  {activeMetrics.iterationsExecuted} iters
                </span>
                <span className="text-[10px] opacity-70">
                  GS: {sccComparison.gaussSeidel.iterationsExecuted} vs AA:{' '}
                  {sccComparison.anderson.iterationsExecuted}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 font-mono-tabular">
              <div className="text-[10px] opacity-65">maxDelta (Resíduo L∞)</div>
              <div className="mt-0.5 flex items-baseline justify-between">
                <span className="text-xs font-extrabold text-amber-300">
                  {activeMetrics.maxDelta.toExponential(2)}
                </span>
                <span className="text-[10px] opacity-70">
                  {activeMetrics.converged ? 'CONVERGED' : 'MAX_ITER'} · φ*={activeMetrics.centerEquilibriumPhi.toFixed(4)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Decomposição dos 4 Vizinhos (W, E, N, S) + Avaliação de Fórmula Customizada */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:col-span-8">
          {inspection.neighbors.map((nb) => (
            <div
              key={nb.direction}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-2 text-[11px]"
            >
              <div className="flex items-center justify-between">
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                    DIR_BADGE[nb.direction]
                  }`}
                >
                  {nb.direction}
                </span>
                <span className="font-mono-tabular text-[10px] opacity-65">{nb.boundaryType}</span>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between font-mono-tabular">
                <span className="opacity-70">a_{nb.direction}: {nb.totalCoeffA.toFixed(2)}</span>
                <span className="font-bold">φ={nb.neighborValue.toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleEvalCustomFormula} className="flex flex-col justify-between gap-1.5 lg:col-span-4">
          <div className="flex gap-1.5">
            <input
              value={customExpr}
              onChange={(e) => setCustomExpr(e.target.value)}
              placeholder={`Testar fórmula Excel em ${cellCode}: =AVERAGE(A1,B2)`}
              className="aether-recessed flex-1 px-2.5 py-1.5 font-mono-tabular text-[11px] outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-[var(--accent)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-on-accent)]"
            >
              Eval
            </button>
          </div>
          <div className="flex items-center justify-between font-mono-tabular text-[10px] opacity-70">
            <span>a_P = {inspection.centralCoeffAP.toFixed(3)} · Su = {inspection.sourceTermSu.toFixed(2)}</span>
            {evalMessage && <span className="text-emerald-400">{evalMessage}</span>}
          </div>
        </form>
      </div>
    </div>
  );
};
