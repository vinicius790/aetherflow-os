import React, { useState } from 'react';
import { Activity, CheckCircle2, Flame, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { ChangeModerationRequest } from '@aether/shared-types';
import { useOpsStore } from '@/app/store/useOpsStore';
import { useCFDStore } from '@/app/store/useCFDStore';
import { useThemeStore } from '@/app/store/useThemeStore';
import { MiniCFDBeforeAfterCanvas } from './MiniCFDBeforeAfterCanvas';
import { CanaryRolloutGateModal } from './CanaryRolloutGateModal';

/**
 * Módulo 05 — Change Moderation & Thermal Approval Gate
 * Ref: 189F90EE Admin Dashboard V2 (Moderation Card Grid) + Argo Rollouts Canary Gate.
 */
export const ChangeModerationPage: React.FC = () => {
  const { changeRequests, decideChangeRequest, approveAllSafeCRs } = useOpsStore();
  const loadPreset = useCFDStore((s) => s.loadPreset);
  const setActiveModule = useThemeStore((s) => s.setActiveModule);
  const [inspectedCrId, setInspectedCrId] = useState<string | null>(null);

  const inspectedCr = changeRequests.find((c) => c.id === inspectedCrId) ?? null;

  const openCrInStudio = (cr: ChangeModerationRequest) => {
    loadPreset(cr.presetTarget, true);
    setActiveModule('cfd-studio');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-extrabold">
            Change Moderation &amp; Thermal Canary Approval Gate
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Score de risco SRE em 5 dimensões (ΔT CFD, RCI_HI, Dew-Point CDU, Blast Radius, FOCUS 1.1) acoplado a Argo Rollouts.
          </p>
        </div>

        <button
          type="button"
          onClick={approveAllSafeCRs}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow hover:brightness-110"
        >
          <ShieldCheck size={15} /> Approve Safe Selected (Risk &lt; 35)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {changeRequests.map((cr) => {
          const tempDelta = cr.predictedMaxTempAfterC - cr.predictedMaxTempBeforeC;
          return (
            <div key={cr.id} className="aether-card flex flex-col justify-between gap-3 p-4">
              <div className="space-y-3">
                <MiniCFDBeforeAfterCanvas cr={cr} />

                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-base font-extrabold">
                    {cr.estimatedMonthlyDeltaUsd >= 0
                      ? `+$${cr.estimatedMonthlyDeltaUsd.toLocaleString()}/mo`
                      : `-$${Math.abs(cr.estimatedMonthlyDeltaUsd).toLocaleString()}/mo`}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${
                      cr.canaryGateStatus === 'PASS'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : cr.canaryGateStatus === 'WARN'
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {cr.canaryGateStatus}
                  </span>
                </div>

                <div>
                  <div className="font-mono-tabular text-[10px] opacity-60">{cr.code} · {cr.authorName}</div>
                  <h3 className="mt-0.5 text-sm font-bold leading-snug">{cr.title}</h3>
                </div>

                <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
                  <div className="aether-recessed px-2 py-1.5">
                    <div className="text-[9px] opacity-60">ΔT Peak</div>
                    <div className={tempDelta > 0 ? 'font-bold text-rose-400' : 'font-bold text-emerald-400'}>
                      {tempDelta >= 0 ? `+${tempDelta.toFixed(1)}°C` : `${tempDelta.toFixed(1)}°C`}
                    </div>
                  </div>
                  <div className="aether-recessed px-2 py-1.5">
                    <div className="text-[9px] opacity-60">Risk Score</div>
                    <div className={cr.riskScore >= 70 ? 'font-bold text-rose-400' : 'font-bold text-cyan-400'}>
                      {cr.riskScore}/100
                    </div>
                  </div>
                  <div className="aether-recessed px-2 py-1.5">
                    <div className="text-[9px] opacity-60">RCI_HI After</div>
                    <div className="font-bold">{cr.predictedRciHiAfter.toFixed(1)}%</div>
                  </div>
                  <div className="aether-recessed px-2 py-1.5">
                    <div className="text-[9px] opacity-60">Blast Radius</div>
                    <div className="font-bold">{cr.blastRadiusGpus} GPUs</div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                {cr.status === 'PENDING' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => decideChangeRequest(cr.id, 'APPROVED')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110"
                    >
                      <CheckCircle2 size={13} /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => decideChangeRequest(cr.id, 'DECLINED')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-rose-500/20 py-1.5 text-xs font-bold text-rose-400 hover:bg-rose-500/30"
                    >
                      <XCircle size={13} /> Decline
                    </button>
                  </div>
                ) : (
                  <div
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-1.5 font-mono-tabular text-xs font-bold ${
                      cr.status === 'APPROVED'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    <ShieldAlert size={13} /> {cr.status}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setInspectedCrId(cr.id)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] py-1.5 text-[11px] font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <Activity size={12} /> Inspect Canary Gate (5D / Argo / OTel)
                </button>

                <button
                  type="button"
                  onClick={() => openCrInStudio(cr)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] py-1.5 text-[11px] font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <Flame size={12} /> Open in CFD Studio
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <CanaryRolloutGateModal
        cr={inspectedCr}
        isOpen={inspectedCr !== null}
        onClose={() => setInspectedCrId(null)}
        onApprove={(id) => decideChangeRequest(id, 'APPROVED')}
        onDecline={(id) => decideChangeRequest(id, 'DECLINED')}
        onOpenInStudio={openCrInStudio}
      />
    </div>
  );
};
