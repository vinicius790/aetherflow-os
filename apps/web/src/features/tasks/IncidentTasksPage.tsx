import React, { useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, Flame, ListChecks, Plus, ShieldAlert } from 'lucide-react';
import { IncidentTask } from '@aether/shared-types';
import { useOpsStore } from '@/app/store/useOpsStore';
import { useCFDStore } from '@/app/store/useCFDStore';
import { useThemeStore } from '@/app/store/useThemeStore';
import { TactileStatCard } from '@/components/primitives/TactileStatCard';
import { BlobTabs } from '@/components/primitives/BlobTabs';

const BUCKETS: Array<{ id: IncidentTask['bucket']; label: string }> = [
  { id: 'OVERDUE', label: 'Overdue / P0 Escalated' },
  { id: 'TODAY', label: 'Today // Active Shift' },
  { id: 'UPCOMING', label: 'Upcoming Maintenance' },
  { id: 'COMPLETED', label: 'Completed & Verified' },
];

/**
 * Módulo 06 — Incident Tasks & Remediation Board (Ref: BCB55635 Dashboard V29 Tasks).
 */
export const IncidentTasksPage: React.FC = () => {
  const { tasks, addTask, moveTaskBucket } = useOpsStore();
  const loadPreset = useCFDStore((s) => s.loadPreset);
  const selectCell = useCFDStore((s) => s.selectCell);
  const setActiveModule = useThemeStore((s) => s.setActiveModule);

  const [catFilter, setCatFilter] = useState<'ALL' | IncidentTask['category']>('ALL');
  const [newTitle, setNewTitle] = useState('');

  const filtered =
    catFilter === 'ALL' ? tasks : tasks.filter((t) => t.category === catFilter);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addTask({
      title: newTitle.trim(),
      description: 'Runbook operacional criado a partir do Remediation Board.',
      bucket: 'TODAY',
      category: 'THERMAL_ALERT',
      severity: 'P1',
      assignee: 'Commander',
      dueLabel: 'Today · New',
    });
    setNewTitle('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-extrabold">
            Incident Tasks &amp; SRE Remediation Board
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Tarefas vinculadas diretamente às coordenadas (r, c) do Gêmeo Digital CFD.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveModule('kanbo-sprint-os')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] transition hover:border-[var(--accent)]"
          >
            <span>Open Kanbo Sprint &amp; Gantt OS</span>
            <ArrowUpRight size={13} />
          </button>

          <form onSubmit={handleCreate} className="flex gap-2">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Novo incidente ou runbook..."
              className="aether-recessed w-60 px-3 py-1.5 text-xs outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--text-on-accent)]"
            >
              <Plus size={14} /> New Task
            </button>
          </form>
        </div>
      </div>

      {/* 4 Summary Counter Tiles (Ref: BCB55635) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TactileStatCard
          title="Overdue / Critical"
          targetValue={tasks.filter((t) => t.bucket === 'OVERDUE').length}
          icon={ShieldAlert}
          highlight="coral"
        />
        <TactileStatCard
          title="Today In Progress"
          targetValue={tasks.filter((t) => t.bucket === 'TODAY').length}
          icon={Clock}
        />
        <TactileStatCard
          title="Upcoming Scheduled"
          targetValue={tasks.filter((t) => t.bucket === 'UPCOMING').length}
          icon={ListChecks}
        />
        <TactileStatCard
          title="Completed Verified"
          targetValue={tasks.filter((t) => t.bucket === 'COMPLETED').length}
          icon={CheckCircle2}
        />
      </div>

      {/* Category Filter Pills via Viscous BlobTabs (Ref: 588054E4) */}
      <BlobTabs
        activeId={catFilter}
        onChange={(cat) => setCatFilter(cat)}
        accentColor="var(--accent)"
        tabs={[
          { id: 'ALL', label: 'All Tasks', badge: tasks.length },
          { id: 'THERMAL_ALERT', label: 'Thermal Alerts' },
          { id: 'SRE', label: 'SRE & Canary' },
          { id: 'CAPACITY', label: 'Capacity' },
          { id: 'FINOPS', label: 'FinOps' },
        ]}
      />

      {/* 2x2 Temporal Buckets Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {BUCKETS.map((b) => {
          const items = filtered.filter((t) => t.bucket === b.id);
          return (
            <div key={b.id} className="aether-card space-y-3 p-4">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <h2 className="font-display text-sm font-bold">{b.label}</h2>
                <span className="font-mono-tabular rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">
                  {items.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {items.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold">{t.title}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                          t.severity === 'P0'
                            ? 'bg-rose-500/20 text-rose-400'
                            : 'bg-cyan-500/20 text-cyan-400'
                        }`}
                      >
                        {t.severity}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{t.description}</p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <span className="opacity-70">{t.assignee} · {t.dueLabel}</span>
                      <div className="flex items-center gap-1.5">
                        {t.linkedCell && (
                          <button
                            type="button"
                            onClick={() => {
                              loadPreset(t.linkedCell!.presetId, true);
                              selectCell(t.linkedCell!.row, t.linkedCell!.col);
                              setActiveModule('cfd-studio');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-0.5 font-mono-tabular font-bold text-amber-400"
                          >
                            <Flame size={10} /> Cell ({t.linkedCell.row},{t.linkedCell.col})
                          </button>
                        )}
                        {b.id !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() => moveTaskBucket(t.id, 'COMPLETED')}
                            className="rounded-lg bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-400 hover:bg-emerald-500/30"
                          >
                            Mark Done
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {items.length === 0 && (
                  <p className="py-4 text-center text-xs opacity-50">Nenhuma tarefa neste estágio.</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
