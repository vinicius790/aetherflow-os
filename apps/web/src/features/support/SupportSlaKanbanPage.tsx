import React, { useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  FileCheck2,
  FileText,
  Layers,
  PhoneCall,
  PieChart,
  Send,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';

export type CurrencyDisplayMode = 'INR_CR_L' | 'USD_K_M' | 'BRL_K_M';

export type GlassyV43Tab = 'OVERVIEW' | 'COMPANIES' | 'REPORTS' | 'SUPPORT' | 'QUOTES';

export function formatEnterpriseCurrency(
  amountUsd: number,
  mode: CurrencyDisplayMode
): string {
  if (mode === 'INR_CR_L') {
    const inr = amountUsd * 83.5;
    if (inr >= 1e7) return `₹${(inr / 1e7).toFixed(2)}Cr`;
    if (inr >= 1e5) return `₹${(inr / 1e5).toFixed(1)}L`;
    return `₹${Math.round(inr).toLocaleString('en-IN')}`;
  }
  if (mode === 'BRL_K_M') {
    const brl = amountUsd * 5.15;
    if (brl >= 1e6) return `R$ ${(brl / 1e6).toFixed(2)}M`;
    if (brl >= 1e3) return `R$ ${(brl / 1e3).toFixed(1)}k`;
    return `R$ ${Math.round(brl)}`;
  }
  if (amountUsd >= 1e6) return `$${(amountUsd / 1e6).toFixed(2)}M`;
  if (amountUsd >= 1e3) return `$${(amountUsd / 1e3).toFixed(1)}K`;
  return `$${Math.round(amountUsd)}`;
}

type SupportStage = 'NEW' | 'IN_PROGRESS' | 'WAITING_ON_CLIENT' | 'RESOLVED';

interface SupportTicketItem {
  id: string;
  code: string;
  title: string;
  tenant: string;
  stage: SupportStage;
  slaRemainingMin: number;
  channel: 'War-Room' | 'PagerDuty' | 'Slack-Connect' | 'Redfish-Webhook';
  gpuImpact: string;
}

interface AccountWatchItem {
  id: string;
  company: string;
  industry: string;
  arrUsd: number;
  healthScore: number;
  nrrPct: number;
  stage: 'Negotiation' | 'Proposal Sent' | 'Technical Validation' | 'Closed Won';
  execSponsor: string;
  gpuFootprint: string;
}

interface QuoteProposalItem {
  id: string;
  quoteCode: string;
  account: string;
  skuSummary: string;
  totalUsd: number;
  discountPct: number;
  termMonths: number;
  status: 'Approved' | 'Awaiting CFO' | 'Sent to Legal' | 'Draft';
  validUntil: string;
}

const INITIAL_TICKETS: SupportTicketItem[] = [
  {
    id: 't-1',
    code: 'SLA-401',
    title: 'GB200 NVL72 Rack L-01 TCS Differential Pressure > 38 kPa',
    tenant: 'Saffron Retail AI',
    stage: 'NEW',
    slaRemainingMin: 11,
    channel: 'Redfish-Webhook',
    gpuImpact: '72x B200',
  },
  {
    id: 't-2',
    code: 'SLA-402',
    title: 'Hall-B Re-entrant Corner Thermal Drift (RCI_HI = 93.4%)',
    tenant: 'Zenith Retail Corp',
    stage: 'IN_PROGRESS',
    slaRemainingMin: 24,
    channel: 'War-Room',
    gpuImpact: '32x H100',
  },
  {
    id: 't-3',
    code: 'SLA-403',
    title: 'FOCUS 1.1 Spot GPU Failover Quota Approval',
    tenant: 'BrightView Media',
    stage: 'WAITING_ON_CLIENT',
    slaRemainingMin: 45,
    channel: 'Slack-Connect',
    gpuImpact: '16x H100',
  },
  {
    id: 't-4',
    code: 'SLA-404',
    title: 'CDU Dew-Point Guard Auto-Clamp Verified (+2.5°C Margin)',
    tenant: 'Nova Core Cluster',
    stage: 'RESOLVED',
    slaRemainingMin: 120,
    channel: 'PagerDuty',
    gpuImpact: 'Nominal',
  },
  {
    id: 't-5',
    code: 'SLA-405',
    title: 'NVLink5 Fabric Partition Telemetry Resync on Pod-04',
    tenant: 'Apex FinTech Labs',
    stage: 'IN_PROGRESS',
    slaRemainingMin: 18,
    channel: 'Redfish-Webhook',
    gpuImpact: '64x B200',
  },
];

const ACCOUNTS_TO_WATCH: AccountWatchItem[] = [
  {
    id: 'acc-1',
    company: 'Saffron Retail AI',
    industry: 'Retail & Commerce AI',
    arrUsd: 45509,
    healthScore: 94,
    nrrPct: 128,
    stage: 'Negotiation',
    execSponsor: 'A. Sharma',
    gpuFootprint: '64x H100 / GB200 Pod',
  },
  {
    id: 'acc-2',
    company: 'Zenith Retail Corp',
    industry: 'Autonomous Supply Chain',
    arrUsd: 38400,
    healthScore: 86,
    nrrPct: 118,
    stage: 'Proposal Sent',
    execSponsor: 'M. Verma',
    gpuFootprint: '32x H100 SXM5',
  },
  {
    id: 'acc-3',
    company: 'BrightView Media',
    industry: 'Generative Media & VFX',
    arrUsd: 29800,
    healthScore: 79,
    nrrPct: 112,
    stage: 'Technical Validation',
    execSponsor: 'K. Patel',
    gpuFootprint: '16x H100 + L40S',
  },
  {
    id: 'acc-4',
    company: 'Apex FinTech Labs',
    industry: 'Quantitative Finance',
    arrUsd: 62500,
    healthScore: 97,
    nrrPct: 136,
    stage: 'Closed Won',
    execSponsor: 'R. Iyer',
    gpuFootprint: '72x GB200 NVL72',
  },
];

const QUOTES_AND_PROPOSALS: QuoteProposalItem[] = [
  {
    id: 'q-1',
    quoteCode: 'Q-2026-089',
    account: 'Saffron Retail AI',
    skuSummary: '64-Node GB200/H100 Hybrid Pod + ASHRAE W27 DLC SLA',
    totalUsd: 45509,
    discountPct: 14.5,
    termMonths: 36,
    status: 'Approved',
    validUntil: '2026-12-15',
  },
  {
    id: 'q-2',
    quoteCode: 'Q-2026-092',
    account: 'Zenith Retail Corp',
    skuSummary: '32-Node H100 Inference Cluster + Zero-Trust Fabric',
    totalUsd: 38400,
    discountPct: 11.0,
    termMonths: 24,
    status: 'Awaiting CFO',
    validUntil: '2026-12-20',
  },
  {
    id: 'q-3',
    quoteCode: 'Q-2026-095',
    account: 'BrightView Media',
    skuSummary: 'FOCUS 1.1 Committed Burst + Sovereign EU Hall-B',
    totalUsd: 29800,
    discountPct: 9.5,
    termMonths: 12,
    status: 'Sent to Legal',
    validUntil: '2026-12-28',
  },
];

const NAV_TABS: { id: GlassyV43Tab; label: string; badge?: string }[] = [
  { id: 'OVERVIEW', label: 'Overview', badge: 'v43' },
  { id: 'COMPANIES', label: 'Companies', badge: '4' },
  { id: 'REPORTS', label: 'Reports' },
  { id: 'SUPPORT', label: 'Support', badge: 'SLA' },
  { id: 'QUOTES', label: 'Quotes', badge: '3' },
];

export const SupportSlaKanbanPage: React.FC = () => {
  const [currencyMode, setCurrencyMode] = useState<CurrencyDisplayMode>('INR_CR_L');
  const [activeTab, setActiveTab] = useState<GlassyV43Tab>('OVERVIEW');
  const [tickets, setTickets] = useState<SupportTicketItem[]>(INITIAL_TICKETS);

  const metrics = useMemo(
    () => ({
      quarterlyRevenue: formatEnterpriseCurrency(195209, currencyMode),
      activePipeline: formatEnterpriseCurrency(27545, currencyMode),
      saffronRenewal: formatEnterpriseCurrency(45509, currencyMode),
      avgDealSize: formatEnterpriseCurrency(18682, currencyMode),
    }),
    [currencyMode]
  );

  const revenueByMonth = useMemo(
    () => [
      { month: 'Jul', usd: 28400, pct: 58 },
      { month: 'Aug', usd: 31900, pct: 65 },
      { month: 'Sep', usd: 35600, pct: 73 },
      { month: 'Oct', usd: 41200, pct: 84 },
      { month: 'Nov', usd: 45509, pct: 93 },
      { month: 'Dec', usd: 49100, pct: 100 },
    ],
    []
  );

  const winRateTrend = useMemo(
    () => [
      { quarter: 'Q1', rate: 24, deals: 14 },
      { quarter: 'Q2', rate: 27, deals: 18 },
      { quarter: 'Q3', rate: 29, deals: 21 },
      { quarter: 'Q4', rate: 30, deals: 25 },
    ],
    []
  );

  const pipelineByStage = useMemo(
    () => [
      { stage: 'Discovery & Thermal Sizing', usd: 14200, sharePct: 22, color: 'bg-sky-400' },
      { stage: 'Technical Validation (PoC)', usd: 19800, sharePct: 31, color: 'bg-purple-400' },
      { stage: 'Proposal & FinOps FOCUS', usd: 16400, sharePct: 26, color: 'bg-amber-400' },
      { stage: 'Executive Negotiation', usd: 13500, sharePct: 21, color: 'bg-rose-500' },
    ],
    []
  );

  const revenueByIndustry = useMemo(
    () => [
      { industry: 'Quantitative Finance & HFT', usd: 68500, sharePct: 35, badge: 'text-emerald-300' },
      { industry: 'Retail & Commerce AI', usd: 54200, sharePct: 28, badge: 'text-rose-300' },
      { industry: 'Autonomous Supply Chain', usd: 41800, sharePct: 21, badge: 'text-amber-300' },
      { industry: 'Generative Media & VFX', usd: 30709, sharePct: 16, badge: 'text-sky-300' },
    ],
    []
  );

  const channelDistribution = useMemo(
    () => [
      { channel: 'Redfish-Webhook (DLC / Telemetry)', count: 2, pct: 40, bar: 'bg-rose-500' },
      { channel: 'War-Room (P1 Escalation)', count: 1, pct: 25, bar: 'bg-amber-400' },
      { channel: 'Slack-Connect (Enterprise Tenant)', count: 1, pct: 20, bar: 'bg-purple-400' },
      { channel: 'PagerDuty (NOC Auto-Resolve)', count: 1, pct: 15, bar: 'bg-emerald-400' },
    ],
    []
  );

  const csatTrend = useMemo(
    () => [
      { period: 'W1', score: 4.6, responses: 38 },
      { period: 'W2', score: 4.7, responses: 42 },
      { period: 'W3', score: 4.8, responses: 51 },
      { period: 'W4', score: 4.8, responses: 64 },
    ],
    []
  );

  const advanceTicket = (id: string) => {
    const order: SupportStage[] = ['NEW', 'IN_PROGRESS', 'WAITING_ON_CLIENT', 'RESOLVED'];
    setTickets((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const nextIdx = (order.indexOf(t.stage) + 1) % order.length;
        return { ...t, stage: order[nextIdx] };
      })
    );
  };

  const openTicketCount = tickets.filter((t) => t.stage !== 'RESOLVED').length;

  return (
    <section
      aria-label="Glassy v43 Enterprise Renewal & NOC Support SLA Hub (Ref B037BA64)"
      className="flex flex-col gap-5 rounded-3xl border border-white/10 bg-[#161216] p-6 text-slate-100 shadow-2xl"
    >
      {/* Top Header + Sub-Navigation Pill Bar + Multi-Currency Toggle */}
      <header className="flex flex-col gap-4 border-b border-white/10 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-mono text-xs uppercase tracking-wider text-rose-400">
              GLASSY V43 • ENTERPRISE REVOPS & NOC SLA COMMAND
            </span>
            <h2 className="text-lg font-semibold text-white">
              AI Cluster Capacity Renewals, Neon Health Gauges & Support SLA Board
            </h2>
          </div>

          <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1.5">
            {(['INR_CR_L', 'USD_K_M', 'BRL_K_M'] as CurrencyDisplayMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCurrencyMode(mode)}
                className={`rounded-xl px-3 py-1.5 font-mono text-xs font-semibold transition-all ${
                  currencyMode === mode
                    ? 'bg-rose-600 text-white shadow-lg'
                    : 'text-slate-400 hover:bg-white/10'
                }`}
              >
                {mode === 'INR_CR_L' ? '₹ Cr / L (v43)' : mode === 'USD_K_M' ? '$ USD' : 'R$ BRL'}
              </button>
            ))}
          </div>
        </div>

        {/* Sub-navigation Pill Bar matching B037BA64 top bar */}
        <nav
          aria-label="Glassy v43 Sub-Navigation"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-black/45 p-1.5">
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-rose-600 to-rose-500 text-white shadow-md shadow-rose-950/50'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                        isActive ? 'bg-black/30 text-rose-100' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 font-mono text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              Active View: <strong className="text-white">{activeTab}</strong>
            </span>
            <span className="hidden rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-200 sm:inline-block">
              Quotes & Proposals Synced
            </span>
          </div>
        </nav>
      </header>

      {/* Hero Card (Saffron Retail: Enterprise renewal ₹38.0L) + 3 Neon Circular Gauges (68%, 78%, 52%) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className="flex flex-col justify-between rounded-3xl border border-rose-500/35 p-6 shadow-2xl lg:col-span-7"
          style={{
            background:
              'radial-gradient(120% 110% at 82% 22%, rgba(225,29,72,0.52) 0%, rgba(88,18,38,0.72) 55%, rgba(22,18,22,0.95) 100%)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full border border-rose-300/30 bg-rose-500/20 px-3 py-1 font-mono text-xs font-semibold text-rose-200">
              HIGH-DENSITY GPU CLUSTER CONTRACT
            </span>
            <span className="font-mono text-xs text-rose-200/80">
              Q4 Revenue: {metrics.quarterlyRevenue} • Pipeline: {metrics.activePipeline}
            </span>
          </div>

          <div className="my-5">
            <h3 className="text-2xl font-bold tracking-tight text-white">
              Saffron Retail: Enterprise renewal
            </h3>
            <p className="mt-1 text-xs text-rose-100/80">
              Dedicated 64-node H100/GB200 inference pod reservation with guaranteed ASHRAE A1/W27
              thermal SLA and FOCUS 1.1 committed discount.
            </p>
            <div className="mt-4 flex items-baseline gap-4">
              <span className="font-mono text-3xl font-extrabold text-white">
                {metrics.saffronRenewal}
              </span>
              <span className="font-mono text-xs text-emerald-300">
                Win rate 30% • Avg deal {metrics.avgDealSize}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/25"
            >
              <PhoneCall className="h-3.5 w-3.5" /> Log call
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('QUOTES')}
              className="inline-flex items-center gap-2 rounded-2xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white shadow-lg hover:bg-rose-400"
            >
              <Send className="h-3.5 w-3.5" /> Send proposal
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-black/30 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <FileText className="h-3.5 w-3.5" /> Export
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 lg:col-span-5">
          {[
            {
              label: 'Cluster Quota Used',
              pct: 68,
              delta: '+24%',
              ringColor: 'border-purple-500 text-purple-300',
            },
            {
              label: 'NRR Retention Score',
              pct: 78,
              delta: '+19%',
              ringColor: 'border-amber-400 text-amber-300',
            },
            {
              label: 'Thermal Margin Cap',
              pct: 52,
              delta: '+12%',
              ringColor: 'border-sky-400 text-sky-300',
            },
          ].map((g) => (
            <div
              key={g.label}
              className="flex flex-col items-center justify-between rounded-3xl border border-white/10 bg-white/[0.03] p-4 text-center"
            >
              <span className="text-xs font-medium text-slate-300">{g.label}</span>
              <div
                className={`my-3 flex h-20 w-20 items-center justify-center rounded-full border-4 ${g.ringColor} font-mono text-lg font-bold shadow-inner`}
              >
                {g.pct}%
              </div>
              <span className="font-mono text-xs text-emerald-400">{g.delta} YoY</span>
            </div>
          ))}
        </div>
      </div>

      {/* 4 Support KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-xs text-slate-400">Open tickets</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white">{openTicketCount}</div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-xs text-slate-400">Avg first response</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">9m</div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-xs text-slate-400">SLA breaches</div>
          <div className="mt-1 font-mono text-2xl font-bold text-rose-400">1</div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-xs text-slate-400">CSAT score</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-300">4.8 / 5</div>
        </div>
      </div>

      {/* 4-Column Interactive Support SLA Kanban */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {(
          [
            { id: 'NEW', label: 'New' },
            { id: 'IN_PROGRESS', label: 'In progress' },
            { id: 'WAITING_ON_CLIENT', label: 'Waiting on client' },
            { id: 'RESOLVED', label: 'Resolved' },
          ] as { id: SupportStage; label: string }[]
        ).map((col) => (
          <div
            key={col.id}
            className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-black/35 p-3.5"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-semibold text-white">{col.label}</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                {tickets.filter((t) => t.stage === col.id).length}
              </span>
            </div>

            {tickets
              .filter((t) => t.stage === col.id)
              .map((t) => (
                <div
                  key={t.id}
                  onClick={() => advanceTicket(t.id)}
                  className="cursor-pointer rounded-xl border border-white/10 bg-white/[0.04] p-3 transition-all hover:border-rose-400/50 hover:bg-white/[0.07]"
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-rose-300">{t.code}</span>
                    <span className="text-slate-400">{t.channel}</span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-white">{t.title}</div>
                  <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>{t.tenant}</span>
                    <span className="text-amber-300">SLA {t.slaRemainingMin}m</span>
                  </div>
                </div>
              ))}
          </div>
        ))}
      </div>

      {/* 3 Bottom Analytical Widgets from Support: By channel, Customer satisfaction, SLA health */}
      <div
        aria-label="Support Analytical Widgets"
        className={`grid grid-cols-1 gap-4 lg:grid-cols-3 ${
          activeTab === 'SUPPORT' ? 'ring-1 ring-rose-500/40 rounded-3xl p-1' : ''
        }`}
      >
        {/* Widget 1: By channel distribution bars */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                By channel
              </h4>
              <p className="text-[11px] text-slate-400">
                NOC ticket intake distribution across telemetry & enterprise bridges
              </p>
            </div>
            <Layers className="h-4 w-4 text-rose-400" />
          </div>

          <div className="my-3 flex flex-col gap-2.5">
            {channelDistribution.map((item) => (
              <div key={item.channel} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{item.channel}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {item.count} ({item.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-black/50">
                  <div
                    className={`h-full rounded-full ${item.bar}`}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-white/10 pt-2 font-mono text-[11px] text-slate-400">
            <span>Auto-triaged via Redfish EventService</span>
            <span className="text-emerald-400">98.4% precision</span>
          </div>
        </div>

        {/* Widget 2: Customer satisfaction trend */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                Customer satisfaction
              </h4>
              <p className="text-[11px] text-slate-400">
                Rolling 4-week post-incident CSAT & executive war-room sentiment
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-amber-300" />
          </div>

          <div className="my-3 grid grid-cols-4 gap-2">
            {csatTrend.map((point) => (
              <div
                key={point.period}
                className="flex flex-col items-center rounded-xl border border-white/10 bg-black/30 p-2.5 text-center"
              >
                <span className="font-mono text-[10px] text-slate-400">{point.period}</span>
                <span className="my-1 font-mono text-base font-bold text-amber-300">
                  {point.score.toFixed(1)}
                </span>
                <span className="font-mono text-[10px] text-emerald-400">
                  n={point.responses}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-white/10 pt-2 font-mono text-[11px] text-slate-400">
            <span>Benchmark: 4.5 / 5.0</span>
            <span className="text-amber-300">+0.3 pts QoQ</span>
          </div>
        </div>

        {/* Widget 3: SLA health gauge */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                SLA health
              </h4>
              <p className="text-[11px] text-slate-400">
                ASHRAE W27 thermal response & P1 resolution compliance
              </p>
            </div>
            <ShieldAlert className="h-4 w-4 text-emerald-400" />
          </div>

          <div className="my-3 flex items-center justify-around gap-4">
            <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full border-4 border-emerald-400 bg-emerald-500/10 font-mono shadow-inner">
              <span className="text-xl font-extrabold text-emerald-300">96.4%</span>
              <span className="text-[10px] text-emerald-200/80">Within SLA</span>
            </div>

            <div className="flex flex-col gap-1.5 font-mono text-xs">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-400">P1 Acknowledge:</span>
                <span className="text-emerald-300">&lt; 2m (100%)</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-400">Thermal Clamp:</span>
                <span className="text-sky-300">9m avg</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-400">Breach Window:</span>
                <span className="text-rose-400">1 active</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/10 pt-2 font-mono text-[11px] text-slate-400">
            <span>Target SLA: 95.0%</span>
            <span className="text-emerald-400">+1.4% headroom</span>
          </div>
        </div>
      </div>

      {/* Reports & RevOps Analytical Bento Grid: Revenue by month, Win rate trend, Pipeline by stage, Revenue by industry */}
      <div
        aria-label="Reports & RevOps Breakdown"
        className={`grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 ${
          activeTab === 'REPORTS' ? 'ring-1 ring-rose-500/40 rounded-3xl p-1' : ''
        }`}
      >
        {/* Revenue by month */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
              Revenue by month
            </h4>
            <span className="font-mono text-[10px] text-rose-300">H2 Run-Rate</span>
          </div>
          <div className="my-3 flex flex-col gap-2">
            {revenueByMonth.map((m) => (
              <div key={m.month} className="flex items-center gap-2 font-mono text-xs">
                <span className="w-8 text-slate-400">{m.month}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-600 to-amber-400"
                    style={{ width: `${m.pct}%` }}
                  />
                </div>
                <span className="w-20 text-right text-[11px] text-slate-200">
                  {formatEnterpriseCurrency(m.usd, currencyMode)}
                </span>
              </div>
            ))}
          </div>
          <div className="border-t border-white/10 pt-2 font-mono text-[10px] text-slate-400">
            Peak Dec run-rate: {formatEnterpriseCurrency(49100, currencyMode)}
          </div>
        </div>

        {/* Win rate trend */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
              Win rate trend
            </h4>
            <span className="font-mono text-[10px] text-emerald-300">+600 bps YoY</span>
          </div>
          <div className="my-3 flex flex-col gap-2.5">
            {winRateTrend.map((w) => (
              <div
                key={w.quarter}
                className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 font-mono text-xs"
              >
                <span className="text-slate-300">{w.quarter}</span>
                <span className="font-bold text-emerald-400">{w.rate}%</span>
                <span className="text-[10px] text-slate-400">{w.deals} renewals</span>
              </div>
            ))}
          </div>
          <div className="border-t border-white/10 pt-2 font-mono text-[10px] text-slate-400">
            Current Q4 benchmark: 30% win rate
          </div>
        </div>

        {/* Pipeline by stage */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
              Pipeline by stage
            </h4>
            <PieChart className="h-3.5 w-3.5 text-purple-300" />
          </div>
          <div className="my-3 flex flex-col gap-2.5">
            {pipelineByStage.map((p) => (
              <div key={p.stage} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="truncate text-slate-300">{p.stage}</span>
                  <span className="font-mono text-slate-200">
                    {formatEnterpriseCurrency(p.usd, currencyMode)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div className={`h-full rounded-full ${p.color}`} style={{ width: `${p.sharePct}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-white/10 pt-2 font-mono text-[10px] text-slate-400">
            Weighted pipeline: {metrics.activePipeline}
          </div>
        </div>

        {/* Revenue by industry */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
              Revenue by industry
            </h4>
            <Building2 className="h-3.5 w-3.5 text-amber-300" />
          </div>
          <div className="my-3 flex flex-col gap-2.5">
            {revenueByIndustry.map((ind) => (
              <div
                key={ind.industry}
                className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] px-2.5 py-2 text-xs"
              >
                <div className="flex flex-col">
                  <span className="font-medium text-slate-200">{ind.industry}</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    Share: {ind.sharePct}%
                  </span>
                </div>
                <span className={`font-mono text-xs font-bold ${ind.badge}`}>
                  {formatEnterpriseCurrency(ind.usd, currencyMode)}
                </span>
              </div>
            ))}
          </div>
          <div className="border-t border-white/10 pt-2 font-mono text-[10px] text-slate-400">
            Total Q4 book: {metrics.quarterlyRevenue}
          </div>
        </div>
      </div>

      {/* Companies (Accounts to watch) & Quotes & Proposals Dual Ledger */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Accounts to watch (Companies tab focus) */}
        <div
          className={`flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-4 lg:col-span-7 ${
            activeTab === 'COMPANIES' ? 'ring-1 ring-rose-500/40' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                Accounts to watch • Enterprise GPU Tenants
              </h4>
              <p className="text-[11px] text-slate-400">
                Multi-currency ARR, NRR expansion score & ASHRAE liquid-cooled pod footprint
              </p>
            </div>
            <span className="rounded-full bg-rose-500/20 px-2.5 py-1 font-mono text-[10px] font-semibold text-rose-200">
              {ACCOUNTS_TO_WATCH.length} Active Accounts
            </span>
          </div>

          <div className="my-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 font-mono text-[10px] uppercase text-slate-400">
                  <th className="pb-2">Company</th>
                  <th className="pb-2">GPU Footprint</th>
                  <th className="pb-2">ARR Contract</th>
                  <th className="pb-2">NRR</th>
                  <th className="pb-2">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {ACCOUNTS_TO_WATCH.map((acc) => (
                  <tr key={acc.id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 font-sans">
                      <div className="font-semibold text-white">{acc.company}</div>
                      <div className="text-[10px] text-slate-400">{acc.industry}</div>
                    </td>
                    <td className="py-2.5 text-[11px] text-slate-300">{acc.gpuFootprint}</td>
                    <td className="py-2.5 font-bold text-rose-300">
                      {formatEnterpriseCurrency(acc.arrUsd, currencyMode)}
                    </td>
                    <td className="py-2.5 text-emerald-400">{acc.nrrPct}%</td>
                    <td className="py-2.5">
                      <span className="rounded-lg border border-white/10 bg-black/40 px-2 py-0.5 text-[10px] text-slate-200">
                        {acc.stage}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quotes & Proposals (Quotes tab focus) */}
        <div
          className={`flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-4 lg:col-span-5 ${
            activeTab === 'QUOTES' ? 'ring-1 ring-rose-500/40' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                Quotes & Proposals
              </h4>
              <p className="text-[11px] text-slate-400">
                Committed FOCUS 1.1 reservation schedules & SLA addenda
              </p>
            </div>
            <FileCheck2 className="h-4 w-4 text-rose-400" />
          </div>

          <div className="my-3 flex flex-col gap-2.5">
            {QUOTES_AND_PROPOSALS.map((q) => (
              <div
                key={q.id}
                className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-black/35 p-3"
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-bold text-rose-300">{q.quoteCode}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> {q.status}
                  </span>
                </div>
                <div className="text-xs font-semibold text-white">{q.account}</div>
                <div className="text-[11px] text-slate-400">{q.skuSummary}</div>
                <div className="mt-1 flex items-center justify-between border-t border-white/5 pt-1.5 font-mono text-[11px]">
                  <span className="font-bold text-white">
                    {formatEnterpriseCurrency(q.totalUsd, currencyMode)}
                  </span>
                  <span className="text-amber-300">
                    -{q.discountPct}% • {q.termMonths}mo
                  </span>
                  <span className="text-slate-400">Exp {q.validUntil}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

