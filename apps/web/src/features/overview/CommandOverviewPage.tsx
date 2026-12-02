import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  Bot,
  Cpu,
  Flame,
  Gauge,
  Headphones,
  Layers,
  Server,
  ShieldAlert,
  Sun,
  Trees,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { STAGGER_CONTAINER, STAGGER_ITEM } from '@aether/design-tokens';
import { useThemeStore } from '@/app/store/useThemeStore';
import { useOpsStore } from '@/app/store/useOpsStore';
import { TactileStatCard } from '@/components/primitives/TactileStatCard';
import { CFDCanvasViewport } from '@/features/cfd-studio/CFDCanvasViewport';

const PIPELINE_DATA = [
  { stage: 'Queued', value: 118 },
  { stage: 'CFD Sim', value: 146 },
  { stage: 'CAB Gate', value: 94 },
  { stage: 'Live Prod', value: 178 },
];

const POWER_SPLIT = [
  { name: 'AI GPUs', value: 62, color: '#22d3ee' },
  { name: 'CRAC/CDU', value: 22, color: '#10b981' },
  { name: 'Network', value: 10, color: '#f59e0b' },
  { name: 'UPS/Loss', value: 6, color: '#ff5d4d' },
];

/**
 * Módulo 01 — Command Overview
 * Funde Dashboard V29 (BCB55635: Close Quarter $555K + Pipeline $536K + Hot Racks + Today)
 * com Skeuomorphism Overview (0A953023) + Live Mini CFD Digital Twin Preview.
 */
export const CommandOverviewPage: React.FC = () => {
  const setActiveModule = useThemeStore((s) => s.setActiveModule);
  const { racks, timeseries, tasks, changeRequests } = useOpsStore();
  const ashrae = useOpsStore((s) => s.getDerivedAshrae());
  const totalItKw = racks.reduce((acc, r) => acc + r.powerDrawKw, 0);
  const hotRacksCount = racks.filter((r) => r.hbmTempC >= 80 || r.throttleClass !== 'NOMINAL').length;
  const pendingCrCount = changeRequests.filter((c) => c.status === 'PENDING').length;

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="show"
      className="space-y-4"
    >
      {/* Top KPI Row */}
      <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TactileStatCard
          title="Quarter Compute & Cooling"
          targetValue={555}
          prefix="$"
          suffix="K"
          changePct={14.2}
          subtitle="Committed $391K · Spot $164K"
          icon={TrendingUp}
          highlight="emerald"
          sparkline={timeseries.map((t) => t.spendRateUsdHr)}
          onClick={() => setActiveModule('finops')}
        />
        <TactileStatCard
          title="Cluster IT Load"
          targetValue={totalItKw}
          suffix=" kW"
          decimals={1}
          changePct={6.8}
          subtitle={`PUE ${ashrae.pue.toFixed(3)} · ASHRAE ${ashrae.complianceStatus}`}
          icon={Zap}
          sparkline={timeseries.map((t) => t.computeLoadKw)}
          onClick={() => setActiveModule('analytics')}
        />
        <TactileStatCard
          title="ASHRAE RCI_HI Compliance"
          targetValue={ashrae.rciHiPct}
          suffix="%"
          decimals={1}
          changePct={2.4}
          subtitle={`RTI ${ashrae.rtiPct.toFixed(1)}% · SHI ${ashrae.shi.toFixed(2)}`}
          icon={Gauge}
          onClick={() => setActiveModule('cfd-studio')}
        />
        <TactileStatCard
          title="Hot Racks & Throttle Alerts"
          targetValue={hotRacksCount}
          changePct={-12}
          subtitle={`Peak HBM 94°C · ${pendingCrCount} CAB Gates`}
          icon={ShieldAlert}
          highlight="coral"
          onClick={() => setActiveModule('moderation')}
        />
      </motion.div>

      {/* Main Bento Grid (V29 Inspired 8 + 4 cols) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          {/* Hero Target Bar + Capacity Pipeline */}
          <motion.div variants={STAGGER_ITEM} className="aether-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  Optimize Quarter PUE &amp; GPU Spend
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Target PUE ≤ 1.15 · Provisioning Capacity Pipeline $536K/mo
                </p>
              </div>
              <span className="font-mono-tabular rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent)]">
                99.81% System Uptime
              </span>
            </div>

            {/* Segmented Progress Bar (Ref: BCB55635) */}
            <div className="space-y-1.5">
              <div className="aether-recessed flex h-4 overflow-hidden p-0.5">
                <div className="h-full w-[48%] rounded-l-full bg-emerald-500" />
                <div className="h-full w-[26%] bg-cyan-400" />
                <div className="h-full w-[14%] rounded-r-full bg-[#ff5d4d]" />
              </div>
              <div className="flex flex-wrap justify-between font-mono-tabular text-[11px] opacity-75">
                <span>Reserved H100/GB200: $391K</span>
                <span>Elastic Spot: $164K</span>
                <span>Efficiency Gain: +13.8%</span>
              </div>
            </div>

            {/* Pipeline by Stage + Dual Spline */}
            <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-bold">
                  <span>Capacity Pipeline by Stage</span>
                  <span className="font-mono-tabular text-[var(--accent)]">$536K</span>
                </div>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={PIPELINE_DATA}>
                      <XAxis dataKey="stage" tick={{ fontSize: 11 }} stroke="currentColor" opacity={0.55} />
                      <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.4} />
                      <Tooltip
                        contentStyle={{
                          background: '#0f172a',
                          border: '1px solid rgba(148,163,184,0.25)',
                          borderRadius: 12,
                          fontSize: 11,
                        }}
                      />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                        {PIPELINE_DATA.map((entry, idx) => (
                          <Cell
                            key={entry.stage}
                            fill={idx === 3 ? '#10b981' : idx === 2 ? '#ff5d4d' : '#22d3ee'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-bold">
                  <span>Compute kW vs Cooling Overhead</span>
                  <span className="font-mono-tabular text-emerald-400">Live 24h</span>
                </div>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={timeseries}>
                      <XAxis dataKey="timeLabel" tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.5} />
                      <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.4} />
                      <Tooltip
                        contentStyle={{
                          background: '#0f172a',
                          border: '1px solid rgba(148,163,184,0.25)',
                          borderRadius: 12,
                          fontSize: 11,
                        }}
                      />
                      <Area type="monotone" dataKey="computeLoadKw" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.2} strokeWidth={2} />
                      <Area type="monotone" dataKey="coolingOverheadKw" stroke="#ff5d4d" fill="#ff5d4d" fillOpacity={0.22} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Bottom 3-Card Strip (Ref: BCB55635 Sales team / Follow-ups / Zenith) */}
          <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="aether-card p-4">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5"><Cpu size={14} /> On-Call SRE Pod</span>
                <span className="text-emerald-400">4 Active</span>
              </div>
              <div className="mt-3 space-y-2 text-xs">
                {['Marcus Bell · Thermal SRE', 'Elena Vance · CFD Lead', 'Ana Costa · Liquid CDU'].map((p) => (
                  <div key={p} className="flex items-center justify-between rounded-xl bg-[var(--bg-surface-alt)] px-2.5 py-1.5">
                    <span>{p}</span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  </div>
                ))}
              </div>
            </div>

            <div className="aether-card p-4">
              <div className="mb-1 flex items-center justify-between text-xs font-bold">
                <span>Facility Power Split</span>
                <span className="font-mono-tabular opacity-70">{totalItKw.toFixed(0)} kW</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-28 w-28 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={POWER_SPLIT} dataKey="value" innerRadius={28} outerRadius={44} paddingAngle={3}>
                        {POWER_SPLIT.map((s) => (
                          <Cell key={s.name} fill={s.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1 text-[11px]">
                  {POWER_SPLIT.map((s) => (
                    <div key={s.name} className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                      <span className="opacity-80">{s.name}</span>
                      <strong className="font-mono-tabular">{s.value}%</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="aether-card flex flex-col justify-between p-4">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5"><Server size={14} /> Priority Hall-B</span>
                <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono-tabular text-[10px] text-rose-400">
                  L-WING
                </span>
              </div>
              <p className="my-2 text-xs text-[var(--text-secondary)]">
                Rack B-14 atingiu 94°C HBM3e com recirculação RTI=114.8%. Simule o ajuste CRAC-04 antes da janela CAB.
              </p>
              <button
                type="button"
                onClick={() => setActiveModule('cfd-studio')}
                className="w-full rounded-xl bg-[var(--accent)] py-2 text-xs font-bold text-[var(--text-on-accent)] transition hover:brightness-110"
              >
                Abrir Gêmeo Digital →
              </button>
            </div>
          </motion.div>

          {/* v4.0 Cross-Module Live Status Strips: Silvae Eco-Twin & Glassy v43 NOC SLA */}
          <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Silvae Eco-Twin & Verra VM0047 Carbon Offset Card */}
            <div className="aether-card flex flex-col justify-between gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                    <Trees size={16} />
                  </span>
                  <div>
                    <h3 className="font-display text-xs font-extrabold">
                      Silvae Eco-Twin &amp; Verra VM0047 Carbon Offset
                    </h3>
                    <p className="text-[11px] font-semibold text-emerald-400">
                      100% ISO 21031 SCI Net-Zero Coverage
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-emerald-300">
                  840 ha Restored
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl bg-[var(--bg-surface-alt)] px-2.5 py-1.5">
                  <div className="text-[10px] opacity-65">Bio-Telemetry</div>
                  <div className="font-mono-tabular font-semibold">Plot 07 NDVI 0.41 · Drip FO-0712</div>
                </div>
                <div className="rounded-xl bg-[var(--bg-surface-alt)] px-2.5 py-1.5">
                  <div className="text-[10px] opacity-65">Monthly Sequestration</div>
                  <div className="font-mono-tabular font-semibold text-emerald-400">Mar · 4.2k tCO2e</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => useThemeStore.getState().setActiveModule('silvae-eco-twin')}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
              >
                <span>Open Silvae Eco-Twin</span>
                <ArrowUpRight size={13} />
              </button>
            </div>

            {/* Glassy v43 Enterprise Renewal & NOC SLA Card */}
            <div className="aether-card flex flex-col justify-between gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                    <Headphones size={16} />
                  </span>
                  <div>
                    <h3 className="font-display text-xs font-extrabold">
                      Glassy v43 Enterprise Renewal &amp; NOC SLA
                    </h3>
                    <p className="text-[11px] font-semibold text-cyan-400">
                      Saffron Retail ₹38.0L / $45.5K
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-cyan-300">
                  CSAT 4.8/5
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl bg-[var(--bg-surface-alt)] px-2.5 py-1.5">
                  <div className="text-[10px] opacity-65">SLA Response</div>
                  <div className="font-mono-tabular font-semibold">Avg Response 9m</div>
                </div>
                <div className="rounded-xl bg-[var(--bg-surface-alt)] px-2.5 py-1.5">
                  <div className="text-[10px] opacity-65">Customer Score</div>
                  <div className="font-mono-tabular font-semibold text-cyan-400">CSAT 4.8/5 · Tier-1</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => useThemeStore.getState().setActiveModule('support-sla')}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 py-1.5 text-xs font-bold text-cyan-300 transition hover:bg-cyan-500/20"
              >
                <span>Open Renewal &amp; NOC SLA</span>
                <ArrowUpRight size={13} />
              </button>
            </div>
          </motion.div>

          {/* Executive Cross-Module Quick-Jump Strip: Switchboard AI, Kanbo Sprint OS & Aurora Carbon */}
          <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <button
              type="button"
              onClick={() => setActiveModule('switchboard-agents')}
              className="aether-card group flex flex-col justify-between gap-2.5 p-3.5 text-left transition hover:border-violet-400/50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-400">
                    <Bot size={15} />
                  </span>
                  <div>
                    <h3 className="font-display text-xs font-extrabold">Switchboard AI Agent Ops</h3>
                    <span className="font-mono-tabular text-[10px] text-violet-400">6EE7C708</span>
                  </div>
                </div>
                <ArrowUpRight size={14} className="shrink-0 text-violet-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <p className="rounded-lg bg-[var(--bg-surface-alt)] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--text-secondary)]">
                1,285 Runs/day · 938.5M Tok · 88.3% Evals
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('kanbo-sprint-os')}
              className="aether-card group flex flex-col justify-between gap-2.5 p-3.5 text-left transition hover:border-indigo-400/50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                    <Layers size={15} />
                  </span>
                  <div>
                    <h3 className="font-display text-xs font-extrabold">Kanbo Sprint 14 OS</h3>
                    <span className="font-mono-tabular text-[10px] text-indigo-400">588054E4</span>
                  </div>
                </div>
                <ArrowUpRight size={14} className="shrink-0 text-indigo-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <p className="rounded-lg bg-[var(--bg-surface-alt)] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--text-secondary)]">
                85% Sprint · 228 Velocity pts · Dependency Gantt
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('aurora-carbon-hub')}
              className="aether-card group flex flex-col justify-between gap-2.5 p-3.5 text-left transition hover:border-amber-400/50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                    <Sun size={15} />
                  </span>
                  <div>
                    <h3 className="font-display text-xs font-extrabold">Aurora Carbon V10</h3>
                    <span className="font-mono-tabular text-[10px] text-amber-400">2CBEA51E</span>
                  </div>
                </div>
                <ArrowUpRight size={14} className="shrink-0 text-amber-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <p className="rounded-lg bg-[var(--bg-surface-alt)] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--text-secondary)]">
                Solar 12 · Fleet 8 · Audit 5
              </p>
            </button>
          </motion.div>
        </div>

        {/* Right Column: Live CFD Twin Preview + Today Handover (Ref: BCB55635) */}
        <div className="space-y-4 xl:col-span-4">
          <motion.div variants={STAGGER_ITEM} className="aether-card space-y-2.5 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-sm font-bold">
                <Flame size={15} className="text-[var(--accent)]" /> Live 2D CFD Digital Twin
              </h3>
              <button
                type="button"
                onClick={() => setActiveModule('cfd-studio')}
                className="text-xs font-bold text-[var(--accent)] hover:underline"
              >
                Full Studio →
              </button>
            </div>
            <CFDCanvasViewport compact onClickCompact={() => setActiveModule('cfd-studio')} />
            <p className="text-[11px] text-[var(--text-secondary)]">
              Clique no mapa térmico acima para inspecionar equações célula-a-célula e editar obstáculos/BCs.
            </p>
          </motion.div>

          <motion.div variants={STAGGER_ITEM} className="aether-card space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-sm font-bold">
                <Activity size={15} /> Today // Shift Handover
              </h3>
              <button
                type="button"
                onClick={() => setActiveModule('tasks')}
                className="text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                All Tasks
              </button>
            </div>
            <div className="space-y-2">
              {tasks.slice(0, 4).map((t) => (
                <div
                  key={t.id}
                  onClick={() => setActiveModule('tasks')}
                  className="cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-2.5 transition hover:border-[var(--accent)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold">{t.title}</span>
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
                  <div className="mt-1 flex justify-between text-[10px] opacity-65">
                    <span>{t.assignee}</span>
                    <span>{t.dueLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
};
