import React, { useState } from 'react';
import { useCFDStore } from '@/app/store/useCFDStore';

/**
 * Inspetor Editável das Matrizes "U Velocity Field" e "V Velocity Field"
 * exatamente como exibidas abaixo do domínio no vídeo 1CE1F232 (Double Slip Cavity Flow).
 */
export const VelocityMatricesDrawer: React.FC = () => {
  const { mesh, updateVelocityCell } = useCFDStore();
  const [tab, setTab] = useState<'u' | 'v'>('u');
  const maxRows = Math.min(mesh.rows, 14);
  const maxCols = Math.min(mesh.cols, 14);
  const data = tab === 'u' ? mesh.uVelocity : mesh.vVelocity;

  return (
    <div className="aether-card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-sm font-bold">
            Coupled Vector Fields — U &amp; V Velocity Matrices (Ref: 1CE1F232)
          </h4>
          <p className="text-xs text-[var(--text-secondary)]">
            Clique em qualquer célula para editar diretamente a velocidade advectiva (m/s) e recalcular o transporte escalar φ.
          </p>
        </div>
        <div className="aether-recessed flex gap-1 p-1">
          <button
            type="button"
            onClick={() => setTab('u')}
            className={`rounded-lg px-3 py-1 font-mono-tabular text-xs font-bold ${
              tab === 'u' ? 'bg-[var(--accent)] text-[var(--text-on-accent)]' : 'opacity-70'
            }`}
          >
            U Velocity Field
          </button>
          <button
            type="button"
            onClick={() => setTab('v')}
            className={`rounded-lg px-3 py-1 font-mono-tabular text-xs font-bold ${
              tab === 'v' ? 'bg-[var(--accent)] text-[var(--text-on-accent)]' : 'opacity-70'
            }`}
          >
            V Velocity Field
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse font-mono-tabular text-[11px]">
          <tbody>
            {Array.from({ length: maxRows }, (_, r) => (
              <tr key={r}>
                <td className="pr-2 text-[10px] opacity-50">R{r}</td>
                {Array.from({ length: maxCols }, (_, c) => {
                  const val = data[r * mesh.cols + c] ?? 0;
                  return (
                    <td key={c} className="p-0.5">
                      <input
                        type="number"
                        step="0.1"
                        value={Number(val.toFixed(2))}
                        onChange={(e) => {
                          const num = parseFloat(e.target.value);
                          if (Number.isFinite(num)) updateVelocityCell(tab, r, c, num);
                        }}
                        className="w-12 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-1 py-0.5 text-center outline-none focus:border-[var(--accent)]"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
