import React, { useState } from 'react';
import { Bell, Check, Plug, Plus } from 'lucide-react';
import { useOpsStore } from '@/app/store/useOpsStore';
import { SkeuoSwitch } from '@/components/primitives/SkeuoControls';

/**
 * Módulo 10 — Announcements, Wet-Bulb Alerts & Telemetry Connectors Hub (Ref: 189F90EE).
 */
export const AnnouncementsConnectorsPage: React.FC = () => {
  const {
    announcements,
    connectors,
    acknowledgeAnnouncement,
    addAnnouncement,
    toggleConnector,
  } = useOpsStore();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    addAnnouncement(title.trim(), body.trim(), 'MAINTENANCE_UPS');
    setTitle('');
    setBody('');
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Left: Announcements Feed (Ref: 189F90EE) */}
      <div className="space-y-4 xl:col-span-7">
        <div className="aether-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h1 className="flex items-center gap-2 font-display text-lg font-extrabold">
              <Bell size={18} className="text-[var(--accent)]" /> Operational Announcements &amp; Weather Alerts
            </h1>
          </div>

          <form onSubmit={handlePublish} className="aether-recessed space-y-2 p-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título do comunicado operacional..."
              className="w-full bg-transparent text-xs font-semibold outline-none"
            />
            <div className="flex gap-2">
              <input
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Detalhes da janela de manutenção, wet-bulb ou kernel CFD..."
                className="flex-1 bg-transparent text-xs outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--text-on-accent)]"
              >
                <Plus size={13} /> New Announcement
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {announcements.map((an) => (
              <div
                key={an.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 font-mono-tabular text-[10px] opacity-70">
                      <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-bold text-[var(--accent)]">
                        {an.category}
                      </span>
                      <span>{an.author}</span>
                      <span>· {an.timestampLabel}</span>
                    </div>
                    <h3 className="mt-1 text-sm font-bold">{an.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => acknowledgeAnnouncement(an.id)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-bold ${
                      an.acknowledged
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'border border-[var(--border-subtle)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <Check size={12} /> {an.acknowledged ? 'Ack' : 'Acknowledge'}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{an.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Enterprise Hardware & Facility Connectors Hub */}
      <div className="aether-card space-y-3 p-5 xl:col-span-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold">
            <Plug size={17} className="text-cyan-400" /> Hardware, BMS &amp; Cloud Connectors
          </h2>
          <span className="font-mono-tabular text-xs font-bold text-emerald-400">
            {connectors.filter((c) => c.enabled).length}/{connectors.length} Online
          </span>
        </div>

        <div className="space-y-2.5">
          {connectors.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-bold">{c.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold ${
                      c.status === 'CONNECTED'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : c.status === 'SIMULATED'
                          ? 'bg-cyan-500/20 text-cyan-400'
                          : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
                <div className="truncate font-mono-tabular text-[10px] opacity-65">{c.endpoint}</div>
                <div className="font-mono-tabular text-[10px] opacity-75">
                  {c.protocol} · {c.latencyMs}ms · {c.metricsPerSec.toLocaleString()} pts/s
                </div>
              </div>
              <SkeuoSwitch
                checked={c.enabled}
                onChange={() => toggleConnector(c.id)}
                ariaLabel={`Toggle ${c.name}`}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
