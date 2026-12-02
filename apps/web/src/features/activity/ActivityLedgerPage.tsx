import React, { useState } from 'react';
import { Activity, Download, Search, ShieldCheck, TrendingUp, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useOpsStore } from '@/app/store/useOpsStore';
import { TactileStatCard } from '@/components/primitives/TactileStatCard';

/**
 * Módulo 09 — Live Activity Ledger & Audit Stream (Ref: 0A953023 Activity + Live Feed).
 */
export const ActivityLedgerPage: React.FC = () => {
  const activityFeed = useOpsStore((s) => s.activityFeed);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Completed' | 'Pending' | 'In Progress'>('All');
  const [search, setSearch] = useState('');

  const filtered = activityFeed.filter((e) => {
    const matchStatus = statusFilter === 'All' || e.status === statusFilter;
    const matchQuery =
      e.title.toLowerCase().includes(search.toLowerCase()) ||
      e.actor.toLowerCase().includes(search.toLowerCase()) ||
      e.kind.toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchQuery;
  });

  const handleExportCsv = () => {
    const header = 'id,timestamp,kind,title,actor,status,severity,delta_usd\n';
    const rows = filtered
      .map(
        (e) =>
          `${e.id},${e.timestampIso},${e.kind},"${e.title.replace(/"/g, '""')}",${e.actor},${e.status},${e.severity},${e.deltaUsd}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aetherflow_audit_ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TactileStatCard title="Audit Events" targetValue={activityFeed.length + 1410} icon={Activity} />
        <TactileStatCard title="Committed Savings" targetValue={135357} prefix="$" icon={TrendingUp} highlight="emerald" />
        <TactileStatCard title="Mitigated SLA Value" targetValue={194900} prefix="$" icon={ShieldCheck} />
        <TactileStatCard title="Pending Gates" targetValue={4} icon={AlertTriangle} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left Audit Table */}
        <div className="aether-card space-y-3 p-4 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['All', 'Completed', 'Pending', 'In Progress'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    statusFilter === st
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                      : 'aether-recessed opacity-75'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="aether-recessed flex items-center gap-1.5 px-2.5 py-1.5">
                <Search size={13} className="opacity-60" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar ledger..."
                  className="w-36 bg-transparent text-xs outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--text-on-accent)]"
              >
                <Download size={13} /> Export CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[10px] uppercase opacity-60">
                <tr>
                  <th className="pb-2">Time</th>
                  <th className="pb-2">Event</th>
                  <th className="pb-2">Actor</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[var(--bg-surface-alt)]">
                    <td className="py-2.5 font-mono-tabular text-[11px] opacity-70">{ev.timestampIso}</td>
                    <td className="py-2.5 font-medium">{ev.title}</td>
                    <td className="py-2.5 text-[11px] opacity-75">{ev.actor}</td>
                    <td className="py-2.5">
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                        {ev.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular font-bold">
                      {ev.deltaUsd === 0 ? '—' : ev.deltaUsd > 0 ? `+$${ev.deltaUsd}` : `-$${Math.abs(ev.deltaUsd)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Live Streaming Feed (Ref: 0A953023 Live feed) */}
        <div className="aether-card space-y-3 p-4 xl:col-span-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold">Live Telemetry Feed</h3>
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] font-bold text-emerald-400">
              <span className="h-2 w-2 animate-ping rounded-full bg-emerald-400" /> STREAMING
            </span>
          </div>

          <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
            <AnimatePresence initial={false}>
              {activityFeed.slice(0, 12).map((ev) => (
                <motion.div
                  key={ev.id}
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-mono-tabular text-[10px] opacity-65">
                    <span>{ev.kind}</span>
                    <span>{ev.timestampIso}</span>
                  </div>
                  <p className="mt-1 font-medium leading-snug">{ev.title}</p>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
};
