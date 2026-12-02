import React, { useMemo, useState } from 'react';
import { DollarSign, Globe, Leaf, Plus, ShieldCheck, Trees, TrendingUp, Zap } from 'lucide-react';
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
import { useOpsStore } from '@/app/store/useOpsStore';
import { useCFDStore } from '@/app/store/useCFDStore';
import { computeChave2014VerraCarbon } from '@/engines/eco/silvaeGeoCarbonEngine';
import { TactileStatCard } from '@/components/primitives/TactileStatCard';
import { CircularProgressRing, SkeuoSwitch } from '@/components/primitives/SkeuoControls';

type CurrencyMode = 'USD' | 'INR' | 'BRL';

const USD_TO_INR = 83.4219; // $487,881.35 -> ₹4.07 Cr
const USD_TO_BRL = 5.05;

function formatCurrencyAmount(usd: number, mode: CurrencyMode, compact = false): string {
  if (mode === 'USD') {
    if (compact) {
      return usd >= 1000 ? `$${(usd / 1000).toFixed(1)}k` : `$${usd.toFixed(0)}`;
    }
    return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (mode === 'INR') {
    const inr = usd * USD_TO_INR;
    if (inr >= 10_000_000) {
      return `₹${(inr / 10_000_000).toFixed(2)}Cr`;
    }
    if (inr >= 100_000) {
      return `₹${(inr / 100_000).toFixed(2)}L`;
    }
    return `₹${inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  }
  // BRL
  const brl = usd * USD_TO_BRL;
  if (compact) {
    return brl >= 1_000_000
      ? `R$${(brl / 1_000_000).toFixed(2)}M`
      : `R$${(brl / 1000).toFixed(1)}k`;
  }
  return `R$ ${brl.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const SPEND_CAT = [
  { name: 'GPU Compute', value: 124.2, color: '#10b981' },
  { name: 'CRAC/CDU Cooling', value: 44.1, color: '#22d3ee' },
  { name: 'Fabric IB/Eth', value: 24.8, color: '#f59e0b' },
  { name: 'NVMe Storage', value: 16.6, color: '#ff5d4d' },
];

const WEEKLY_SAVINGS = [
  { wk: 'W1', saved: 2400 },
  { wk: 'W2', saved: 3150 },
  { wk: 'W3', saved: 2980 },
  { wk: 'W4', saved: 4210 },
  { wk: 'W5', saved: 3890 },
  { wk: 'W6', saved: 4920 },
];

const MONTHLY_CARBON_OFFSET_SERIES = [
  { month: 'Oct', sciEmittedTonnes: 1.92, verraVcuRemovedKt: 1.85 },
  { month: 'Nov', sciEmittedTonnes: 2.04, verraVcuRemovedKt: 2.15 },
  { month: 'Dec', sciEmittedTonnes: 2.18, verraVcuRemovedKt: 2.48 },
  { month: 'Jan', sciEmittedTonnes: 1.88, verraVcuRemovedKt: 2.95 },
  { month: 'Feb', sciEmittedTonnes: 1.74, verraVcuRemovedKt: 3.55 },
  { month: 'Mar', sciEmittedTonnes: 1.61, verraVcuRemovedKt: 4.2 },
];

/**
 * Módulo 04 — FinOps FOCUS 1.1, GreenOps ISO 21031 (SCI) & Savings Goals
 * Ref: 0A953023 (Skeuomorphism Overview/Reports/Savings & Goals) + 189F90EE (Finance)
 * + Vol. 9/10 Multi-Currency v43 Cr/L & Silvae Verra VM0047 dMRV Carbon Coupling.
 * Os switches físicos alteram em tempo real o campo térmico no useCFDStore!
 */
export const FinOpsAtelierPage: React.FC = () => {
  const {
    finOpsRules,
    savingsGoals,
    monthlyBudgetCapUsd,
    timeseries,
    racks,
    gridCarbonIntensity,
    toggleFinOpsRule,
    setMonthlyBudgetCap,
    addMoneyToGoal,
  } = useOpsStore();
  const ashrae = useOpsStore((s) => s.getDerivedAshrae());
  const cfdPeak = useCFDStore((s) => s.stats.max);

  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>('USD');
  const [allocatedSilvaePlotsHa, setAllocatedSilvaePlotsHa] = useState<number>(480);

  const activeSavingsUsd = finOpsRules
    .filter((r) => r.enabled)
    .reduce((acc, r) => acc + r.monthlySavingsUsd, 0);

  // ISO/IEC 21031:2024 SCI Calculation (Kepler Joules -> Operational + Embodied / R)
  const totalWatts = racks.reduce((s, r) => s + r.keplerJoulesPerSec, 0);
  const kwhPerHour = (totalWatts / 1000) * ashrae.pue;
  const operationalGco2Hr = kwhPerHour * gridCarbonIntensity;
  const embodiedGco2Hr = racks.length * 68.5; // Amortizado 4 anos
  const sciPerMillionTokens = (operationalGco2Hr + embodiedGco2Hr) / 620; // 620M tokens/hr cluster rate

  // Annualized datacenter carbon footprint (Tonnes CO2e/yr)
  const annualOperationalTonnes = (operationalGco2Hr * 8760) / 1_000_000;
  const annualEmbodiedTonnes = (embodiedGco2Hr * 8760) / 1_000_000;
  const totalAnnualDatacenterCo2Tonnes = annualOperationalTonnes + annualEmbodiedTonnes;

  // Chave et al. (2014) + Verra VM0047 dMRV Forestry Offset Coupling
  const verraCarbon = useMemo(
    () =>
      computeChave2014VerraCarbon({
        plotId: 'SILVAE-PARANA-07A',
        areaHa: allocatedSilvaePlotsHa,
        treesPerHa: 1125,
        survivalRatePct: 91.5,
        meanWoodDensityGcm3: 0.62,
        meanDbhCm: 14.8,
        meanHeightM: 11.4,
        rootToShootRatio: 0.24,
        nonPermanenceBufferPct: 15.0,
      }),
    [allocatedSilvaePlotsHa]
  );

  const netZeroCoverageMultiple =
    verraCarbon.netIssuableVcuTonnes / Math.max(1, totalAnnualDatacenterCo2Tonnes);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-extrabold">
            FinOps FOCUS 1.1, Energy Budgets &amp; ISO 21031 SCI
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Switches autônomos abaixo acoplam diretamente ao Solver CFD 2D (reduzindo calor q̇ ou aumentando u_inlet CRAC ao vivo).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Multi-Currency Display Switcher ($ USD | ₹ INR Cr/L (v43) | R$ BRL) */}
          <div
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-1 text-xs"
            role="group"
            aria-label="Multi-Currency Display Switcher"
          >
            <Globe size={13} className="ml-1.5 text-[var(--text-secondary)]" />
            {(
              [
                { id: 'USD', label: '$ USD' },
                { id: 'INR', label: '₹ INR Cr/L (v43)' },
                { id: 'BRL', label: 'R$ BRL' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCurrencyMode(opt.id)}
                className={`rounded-lg px-2.5 py-1 font-mono-tabular text-[11px] font-bold transition ${
                  currencyMode === opt.id
                    ? 'bg-[var(--accent)] text-slate-950 shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="font-mono-tabular rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-400">
            Balance: {formatCurrencyAmount(487881.35, currencyMode)} (
            {currencyMode === 'INR' ? '$487,881.35' : '₹4.07Cr'})
          </span>

          <span className="font-mono-tabular rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-400">
            ISO 21031 SCI: {sciPerMillionTokens.toFixed(1)} gCO₂eq / 1M tokens
          </span>
        </div>
      </div>

      {/* Top 4 Metric Tiles (Ref: 189F90EE Finance + 0A953023 Reports) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TactileStatCard
          title="Total Infrastructure Budget"
          targetValue={
            currencyMode === 'INR'
              ? (monthlyBudgetCapUsd * USD_TO_INR) / 10_000_000
              : currencyMode === 'BRL'
                ? monthlyBudgetCapUsd * USD_TO_BRL
                : monthlyBudgetCapUsd
          }
          prefix={currencyMode === 'INR' ? '₹' : currencyMode === 'BRL' ? 'R$' : '$'}
          suffix={currencyMode === 'INR' ? 'Cr' : ''}
          decimals={2}
          changePct={13.8}
          subtitle={`Ref Balance: $487,881.35 / ₹4.07Cr`}
          icon={DollarSign}
          highlight="emerald"
        />
        <TactileStatCard
          title="Active CFD & FinOps Savings"
          targetValue={
            currencyMode === 'INR'
              ? ((activeSavingsUsd + 4344) * USD_TO_INR) / 100_000
              : currencyMode === 'BRL'
                ? (activeSavingsUsd + 4344) * USD_TO_BRL
                : activeSavingsUsd + 4344
          }
          prefix={currencyMode === 'INR' ? '₹' : currencyMode === 'BRL' ? 'R$' : '$'}
          suffix={currencyMode === 'INR' ? 'L' : ''}
          decimals={currencyMode === 'INR' ? 2 : 0}
          changePct={21.4}
          subtitle={`CFD Peak Now: ${cfdPeak.toFixed(1)}°C`}
          icon={TrendingUp}
        />
        <TactileStatCard
          title="Cooling Power Overhead"
          targetValue={
            currencyMode === 'INR'
              ? (8393 * USD_TO_INR) / 100_000
              : currencyMode === 'BRL'
                ? 8393 * USD_TO_BRL
                : 8393
          }
          prefix={currencyMode === 'INR' ? '₹' : currencyMode === 'BRL' ? 'R$' : '$'}
          suffix={currencyMode === 'INR' ? 'L' : ''}
          decimals={currencyMode === 'INR' ? 2 : 0}
          changePct={-9.2}
          subtitle={`PUE ${ashrae.pue.toFixed(3)} · Who keeps what: 52%`}
          icon={Zap}
        />
        <TactileStatCard
          title="Kepler SCI Carbon Rate"
          targetValue={sciPerMillionTokens}
          suffix=" g/1M"
          decimals={1}
          changePct={-16.5}
          subtitle={`Grid Intensity ${gridCarbonIntensity} gCO₂/kWh`}
          icon={Leaf}
        />
      </div>

      {/* Skeuomorphic Auto-Optimization Switches + Monthly Cap Slider (Ref: 0A953023) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="aether-card space-y-4 p-5 xl:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold">
                Autonomous Optimization Switches (Live CFD Coupling)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Alterne qualquer política física para recalcular o Gêmeo Digital e o custo FOCUS instantaneamente.
              </p>
            </div>
            <span className="font-mono-tabular text-xs font-bold text-emerald-400">
              +{formatCurrencyAmount(activeSavingsUsd, currencyMode)}/mo
            </span>
          </div>

          <div className="space-y-3">
            {finOpsRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-bold">{rule.label}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{rule.description}</div>
                  <div className="font-mono-tabular text-[10px] text-emerald-400">
                    Economia: {formatCurrencyAmount(rule.monthlySavingsUsd, currencyMode)}/mês · ΔT ≈ -{rule.tempReductionC}°C
                  </div>
                </div>
                <SkeuoSwitch
                  checked={rule.enabled}
                  onChange={() => toggleFinOpsRule(rule.id)}
                  ariaLabel={rule.label}
                />
              </div>
            ))}
          </div>

          {/* Monthly Spending Limit Slider (Ref: 0A953023) */}
          <div className="aether-recessed space-y-2 p-4">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Monthly Compute &amp; Energy Spending Limit</span>
              <span className="font-mono-tabular text-[var(--accent)]">
                {formatCurrencyAmount(monthlyBudgetCapUsd, currencyMode)}
              </span>
            </div>
            <input
              type="range"
              min={250000}
              max={750000}
              step={2500}
              value={monthlyBudgetCapUsd}
              onChange={(e) => setMonthlyBudgetCap(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>
        </div>

        {/* Reports Donut ($209.7k) + Weekly Savings Bars (Ref: 0A953023) */}
        <div className="space-y-4 xl:col-span-5">
          <div className="aether-card p-5">
            <h3 className="mb-2 font-display text-sm font-bold">
              Spending by Infrastructure Layer (FOCUS 1.1)
            </h3>
            <div className="flex items-center gap-4">
              <div className="relative h-40 w-40 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={SPEND_CAT} dataKey="value" innerRadius={48} outerRadius={70} paddingAngle={3}>
                      {SPEND_CAT.map((c) => (
                        <Cell key={c.name} fill={c.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono-tabular text-sm font-extrabold">
                    {formatCurrencyAmount(209700, currencyMode, true)}
                  </span>
                  <span className="text-[10px] opacity-60">Monthly</span>
                </div>
              </div>
              <div className="flex-1 space-y-2 text-xs">
                {SPEND_CAT.map((c) => (
                  <div key={c.name} className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </span>
                    <strong className="font-mono-tabular">
                      {formatCurrencyAmount(c.value * 1000, currencyMode, true)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="aether-card p-5">
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <span>Weekly kWh &amp; FinOps Contributions</span>
              <span className="font-mono-tabular text-emerald-400">
                {formatCurrencyAmount(19014.61, currencyMode)} Saved
              </span>
            </div>
            <div className="h-32">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={WEEKLY_SAVINGS}>
                  <XAxis dataKey="wk" tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.5} />
                  <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.4} />
                  <Tooltip contentStyle={{ background: '#0f172a', borderRadius: 10, fontSize: 11 }} />
                  <Bar dataKey="saved" fill="#10b981" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* GreenOps ISO/IEC 21031:2024 SCI <-> Silvae Verra VM0047 dMRV Carbon Offset Coupling Panel */}
      <div className="aether-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Trees size={18} />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold">
                GreenOps ISO/IEC 21031:2024 SCI &harr; Silvae Verra VM0047 dMRV Carbon Offset Coupling
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Balanço alométrico Chave et al. (2014) acoplando emissões operacionais (Kepler eBPF) + carbono incorporado do hardware contra remoções florestais VCU auditadas.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 font-mono-tabular text-xs font-bold text-emerald-400">
              <ShieldCheck size={13} /> 12.8 kt CO2 captured · Mar · 4.2k tCO2e
            </span>
            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/15 px-3 py-1 font-mono-tabular text-xs font-bold text-cyan-300">
              Net-Zero Coverage: {netZeroCoverageMultiple.toFixed(1)}x SCI Footprint
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left: Operational + Embodied vs Chave 2014 Verra VM0047 Breakdown */}
          <div className="space-y-3 xl:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5">
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Operational Carbon (O) · Kepler
                </div>
                <div className="mt-1 font-mono-tabular text-base font-extrabold text-amber-400">
                  {annualOperationalTonnes.toFixed(1)} tCO₂e/yr
                </div>
                <div className="mt-0.5 font-mono-tabular text-[10px] opacity-70">
                  {(operationalGco2Hr / 1000).toFixed(2)} kgCO₂/hr @ PUE {ashrae.pue.toFixed(3)}
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5">
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Embodied Hardware Carbon (M)
                </div>
                <div className="mt-1 font-mono-tabular text-base font-extrabold text-cyan-400">
                  {annualEmbodiedTonnes.toFixed(1)} tCO₂e/yr
                </div>
                <div className="mt-0.5 font-mono-tabular text-[10px] opacity-70">
                  {racks.length} Racks · 4-yr LCA Amortization
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                <div className="text-[11px] text-emerald-300">
                  Silvae Verra VM0047 Net VCUs
                </div>
                <div className="mt-1 font-mono-tabular text-base font-extrabold text-emerald-400">
                  {(verraCarbon.netIssuableVcuTonnes / 1000).toFixed(2)}k tCO₂e
                </div>
                <div className="mt-0.5 font-mono-tabular text-[10px] text-emerald-300/80">
                  Gross {(verraCarbon.grossCo2eTonnes / 1000).toFixed(2)}k t · 15% Buffer
                </div>
              </div>
            </div>

            <div className="aether-recessed space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <span>
                  Silvae Reforestation Plot Allocation (Chave 2014 Pan-Tropical Allometry: AGB = 0.0673 · (ρ·D²·H)^0.976)
                </span>
                <span className="font-mono-tabular text-emerald-400">
                  {allocatedSilvaePlotsHa} ha · {verraCarbon.survivingTreesCount.toLocaleString('en-US')} surviving trees
                </span>
              </div>
              <input
                type="range"
                min={120}
                max={960}
                step={20}
                value={allocatedSilvaePlotsHa}
                onChange={(e) => setAllocatedSilvaePlotsHa(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
              <div className="flex flex-wrap items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>
                  Single Tree AGB: <strong className="font-mono-tabular text-[var(--text-primary)]">{verraCarbon.singleTreeAgbKg} kg</strong> + BGB: <strong className="font-mono-tabular text-[var(--text-primary)]">{verraCarbon.singleTreeBgbKg} kg</strong>
                </span>
                <span>
                  Dry Biomass: <strong className="font-mono-tabular text-[var(--text-primary)]">{verraCarbon.totalDryBiomassTonnes.toLocaleString('en-US')} t</strong>
                </span>
                <span>
                  Cumulative Program: <strong className="font-mono-tabular text-emerald-400">12.8 kt CO2 captured</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Right: Monthly dMRV Carbon Capture Trajectory (Mar · 4.2k tCO2e) */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-4 xl:col-span-5">
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <span>Silvae dMRV Monthly Carbon Removal vs Cluster SCI</span>
              <span className="font-mono-tabular text-emerald-400">Mar · 4.2k tCO2e</span>
            </div>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={MONTHLY_CARBON_OFFSET_SERIES}>
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.5} />
                  <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.4} unit="kt" />
                  <Tooltip contentStyle={{ background: '#0f172a', borderRadius: 10, fontSize: 11 }} />
                  <Bar dataKey="verraVcuRemovedKt" name="Verra VCU Removed (kt)" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Savings & Sustainability Circular Goals Row (Ref: 0A953023 74%, 64%, 63%, 26%, 80%) */}
      <div className="aether-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-sm font-bold">
            Savings &amp; Decarbonization Goals (Circular Telemetry Rings)
          </h3>
          <span className="text-xs opacity-65">Clique em + Allocate para simular aportes FinOps</span>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {savingsGoals.map((g) => (
            <div
              key={g.id}
              className="flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-4 text-center"
            >
              <CircularProgressRing pct={g.progressPct} color={g.color} />
              <div className="mt-2.5 text-xs font-bold">{g.title}</div>
              <div className="text-[10px] opacity-65">{g.subtitle}</div>
              <div className="mt-1 font-mono-tabular text-[11px] opacity-80">
                {formatCurrencyAmount(g.currentUsd, currencyMode, true)} / {formatCurrencyAmount(g.targetUsd, currencyMode, true)}
              </div>
              <button
                type="button"
                onClick={() => addMoneyToGoal(g.id, 2500)}
                className="mt-2.5 inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-2.5 py-1 text-[10px] font-bold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Plus size={11} /> Add {formatCurrencyAmount(2500, currencyMode, true)}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Spend vs Carbon Curve */}
      <div className="aether-card p-5">
        <h3 className="mb-2 font-display text-sm font-bold">
          Hourly Spend Rate ($/hr) vs ISO 21031 SCI Trajectory
        </h3>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeseries}>
              <XAxis dataKey="timeLabel" tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.5} />
              <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.45} />
              <Tooltip contentStyle={{ background: '#0f172a', borderRadius: 10, fontSize: 11 }} />
              <Area type="monotone" dataKey="spendRateUsdHr" stroke="#10b981" fill="#10b981" fillOpacity={0.2} strokeWidth={2} />
              <Area type="monotone" dataKey="sciScoreGco2" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.18} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
