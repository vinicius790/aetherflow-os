import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BatteryCharging,
  Building2,
  CheckCircle2,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Download,
  FileCheck2,
  FileText,
  Filter,
  Flame,
  Globe2,
  Home,
  Layers,
  Leaf,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingDown,
  Truck,
  Wind,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type AuroraNavId = 'home' | 'measure' | 'analyze' | 'reduce' | 'report';
type AuroraProjectId = 'solar' | 'fleet' | 'supplier';
type AccountingMethod = 'market' | 'location';
type UnitScale = 'tCO2e' | 'kgCO2e';

interface NavItemConfig {
  id: AuroraNavId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  subtitle: string;
}

interface ProjectConfig {
  id: AuroraProjectId;
  name: string;
  count: number;
  dotColor: string;
  ringColor: string;
  badgeBg: string;
  textAccent: string;
  hex: string;
  owner: string;
  targetReduction: number;
  marginalCost: number;
  completionPct: number;
  summary: string;
}

interface DataCenterNode {
  id: string;
  region: string;
  facility: string;
  pue: number;
  loadMw: number;
  gridIntensity: number;
  renewablePct: number;
  scope2Tons: number;
  projectLink: AuroraProjectId;
}

interface FleetDepot {
  id: string;
  hub: string;
  evUnits: number;
  iceUnits: number;
  mwhCharged: number;
  dieselDisplacedL: number;
  scope1Tons: number;
  scope2Tons: number;
}

interface EmissionFactorRow {
  id: string;
  category: string;
  scope: 'Scope 1' | 'Scope 2' | 'Scope 3';
  sourceDb: string;
  factorValue: string;
  marketTons: number;
  locationTons: number;
  projectTag: AuroraProjectId;
  uncertainty: string;
}

interface AuditReportItem {
  id: string;
  framework: 'GHG Protocol' | 'CSRD' | 'ISO 21031';
  code: string;
  title: string;
  period: string;
  assuranceLevel: string;
  coveragePct: number;
  emissionsVerified: number;
  auditor: string;
  dueLabel: string;
  highlights: string[];
}

const PROJECTS: ProjectConfig[] = [
  {
    id: 'solar',
    name: 'Solar rollout',
    count: 12,
    dotColor: 'bg-amber-400',
    ringColor: 'ring-amber-400/40',
    badgeBg: 'bg-amber-500/15 border-amber-400/30',
    textAccent: 'text-amber-400',
    hex: '#fbbf24',
    owner: 'Elena Rostova · Energy Ops',
    targetReduction: 4280,
    marginalCost: -18,
    completionPct: 78,
    summary: '12 behind-the-meter rooftop PV arrays & 24/7 hourly CFE solar PPAs across hyperscale data centers.',
  },
  {
    id: 'fleet',
    name: 'Fleet electrification',
    count: 8,
    dotColor: 'bg-emerald-400',
    ringColor: 'ring-emerald-400/40',
    badgeBg: 'bg-emerald-500/15 border-emerald-400/30',
    textAccent: 'text-emerald-400',
    hex: '#34d399',
    owner: 'Marcus Vance · Logistics',
    targetReduction: 2940,
    marginalCost: 14,
    completionPct: 64,
    summary: '8 regional distribution depots transitioning heavy-duty Class 8 & last-mile vans to smart bidirectional EV chargers.',
  },
  {
    id: 'supplier',
    name: 'Supplier audit',
    count: 5,
    dotColor: 'bg-sky-400',
    ringColor: 'ring-sky-400/40',
    badgeBg: 'bg-sky-500/15 border-sky-400/30',
    textAccent: 'text-sky-400',
    hex: '#38bdf8',
    owner: 'Ava Patel · Scope 3 Lead',
    targetReduction: 3610,
    marginalCost: 29,
    completionPct: 82,
    summary: '5 Tier-1 semiconductor, ASIC rack & low-carbon smelted aluminum vendor clusters audited with primary PCF telemetry.',
  },
];

const DATA_CENTER_NODES: DataCenterNode[] = [
  {
    id: 'dc-1',
    region: 'us-west-oregon',
    facility: 'Hillsboro Campus DC-04',
    pue: 1.11,
    loadMw: 18.4,
    gridIntensity: 94,
    renewablePct: 96,
    scope2Tons: 412,
    projectLink: 'solar',
  },
  {
    id: 'dc-2',
    region: 'eu-north-stockholm',
    facility: 'Mälaren Hydro Core DC-02',
    pue: 1.07,
    loadMw: 14.2,
    gridIntensity: 22,
    renewablePct: 100,
    scope2Tons: 68,
    projectLink: 'solar',
  },
  {
    id: 'dc-3',
    region: 'eu-central-frankfurt',
    facility: 'Mainz Cloud Compute Node',
    pue: 1.19,
    loadMw: 21.6,
    gridIntensity: 268,
    renewablePct: 84,
    scope2Tons: 1290,
    projectLink: 'supplier',
  },
  {
    id: 'dc-4',
    region: 'us-east-virginia',
    facility: 'Ashburn AI Cluster DC-01',
    pue: 1.16,
    loadMw: 26.8,
    gridIntensity: 241,
    renewablePct: 88,
    scope2Tons: 1485,
    projectLink: 'solar',
  },
];

const FLEET_DEPOTS: FleetDepot[] = [
  {
    id: 'fl-1',
    hub: 'Rotterdam Port Logistics Hub',
    evUnits: 46,
    iceUnits: 8,
    mwhCharged: 318,
    dieselDisplacedL: 94200,
    scope1Tons: 84,
    scope2Tons: 29,
  },
  {
    id: 'fl-2',
    hub: 'Pacific Northwest Corridor',
    evUnits: 38,
    iceUnits: 11,
    mwhCharged: 274,
    dieselDisplacedL: 81400,
    scope1Tons: 112,
    scope2Tons: 24,
  },
  {
    id: 'fl-3',
    hub: 'Bavaria Automated Freight',
    evUnits: 42,
    iceUnits: 14,
    mwhCharged: 295,
    dieselDisplacedL: 86900,
    scope1Tons: 138,
    scope2Tons: 61,
  },
  {
    id: 'fl-4',
    hub: 'Midwest Intermodal Depot',
    evUnits: 31,
    iceUnits: 19,
    mwhCharged: 212,
    dieselDisplacedL: 62100,
    scope1Tons: 194,
    scope2Tons: 52,
  },
];

const EMISSION_FACTORS: EmissionFactorRow[] = [
  {
    id: 'ef-1',
    category: 'Cat 1 · Semiconductor & Server Wafer Fab',
    scope: 'Scope 3',
    sourceDb: 'ecoinvent 3.10 · Primary PCF',
    factorValue: '1.84 kgCO₂e / compute-unit',
    marketTons: 4820,
    locationTons: 5390,
    projectTag: 'supplier',
    uncertainty: '±4.2%',
  },
  {
    id: 'ef-2',
    category: 'Hyperscale Data Center Grid Electricity',
    scope: 'Scope 2',
    sourceDb: 'EPA eGRID 2025 + Hourly GO/REC',
    factorValue: '0.094 – 0.268 kgCO₂e / kWh',
    marketTons: 3255,
    locationTons: 6910,
    projectTag: 'solar',
    uncertainty: '±1.8%',
  },
  {
    id: 'ef-3',
    category: 'Heavy-Duty Linehaul & Last-Mile Fleet',
    scope: 'Scope 1',
    sourceDb: 'DEFRA 2025 · EN 16258 Tank-to-Wheel',
    factorValue: '2.68 kgCO₂e / L diesel',
    marketTons: 1940,
    locationTons: 1940,
    projectTag: 'fleet',
    uncertainty: '±2.1%',
  },
  {
    id: 'ef-4',
    category: 'Cat 2 · Low-Carbon Aluminum Rack Enclosures',
    scope: 'Scope 3',
    sourceDb: 'IAI Smelter Verified EPD',
    factorValue: '4.12 kgCO₂e / kg Al',
    marketTons: 2685,
    locationTons: 3420,
    projectTag: 'supplier',
    uncertainty: '±5.0%',
  },
  {
    id: 'ef-5',
    category: 'EV Depot Smart Charging Network',
    scope: 'Scope 2',
    sourceDb: 'IEA Hourly Residual Mix 2025',
    factorValue: '0.062 kgCO₂e / kWh (Solar-matched)',
    marketTons: 890,
    locationTons: 1780,
    projectTag: 'fleet',
    uncertainty: '±2.4%',
  },
  {
    id: 'ef-6',
    category: 'Backup HVO Hydrotreated Generators',
    scope: 'Scope 1',
    sourceDb: 'GHG Protocol Stationary v4.2',
    factorValue: '0.31 kgCO₂e / L HVO100',
    marketTons: 1230,
    locationTons: 1230,
    projectTag: 'solar',
    uncertainty: '±3.0%',
  },
];

const AUDIT_REPORTS: AuditReportItem[] = [
  {
    id: 'rep-ghg',
    framework: 'GHG Protocol',
    code: 'GHG-CORP-2026-Q4',
    title: 'Corporate Standard & Scope 3 Value Chain Inventory',
    period: 'FY 2026 · Dual Reporting (Market & Location)',
    assuranceLevel: 'ISO 14064-3 Reasonable Assurance',
    coveragePct: 98.6,
    emissionsVerified: 14820,
    auditor: 'DNV Climate Assurance',
    dueLabel: 'Pending Sign-off',
    highlights: [
      '100% Scope 1 & 2 meter-level reconciliation across 12 solar sites & 8 EV depots',
      '82% primary supplier PCF share in Scope 3 Cat 1 & Cat 2 (up from 54% YoY)',
      'Zero material misstatements flagged in dual-ledger hourly REC retirement check',
    ],
  },
  {
    id: 'rep-csrd',
    framework: 'CSRD',
    code: 'ESRS-E1-2026-EU',
    title: 'EU CSRD — ESRS E1 Climate Change & Transition Plan',
    period: 'FY 2026 · Digital XBRL Tagged Filing',
    assuranceLevel: 'Limited-to-Reasonable CSRD Audit',
    coveragePct: 96.4,
    emissionsVerified: 14820,
    auditor: 'PwC Sustainability Assurance',
    dueLabel: 'Review Ready',
    highlights: [
      'Double materiality assessment linked to €42.8M Green CapEx in Solar & Fleet',
      'Internal shadow carbon price locked at $115 / tCO₂e for hardware procurement',
      'SBTi 1.5°C aligned pathway validated through 2030 (-62% absolute contraction)',
    ],
  },
  {
    id: 'rep-iso',
    framework: 'ISO 21031',
    code: 'ISO-21031-SCI-v2',
    title: 'ISO/IEC 21031 Software & Data Center Carbon Intensity (SCI)',
    period: 'Q4 2026 · Continuous Telemetry Audit',
    assuranceLevel: 'Green Software Foundation + ISO Certified',
    coveragePct: 99.2,
    emissionsVerified: 3255,
    auditor: 'TÜV Rheinland Digital Sustainability',
    dueLabel: 'Awaiting Stamp',
    highlights: [
      'SCI score reduced to 1.42 gCO₂e per 1,000 inference API calls (-31.4% YoY)',
      ' Embodied server carbon (M) amortized over 5-year lifecycle with rack reuse',
      'Carbon-aware workload shifting moved 19% batch jobs to Stockholm & Oregon solar peaks',
    ],
  },
];

const TRAJECTORY_SERIES = [
  { month: 'Jan', baseline: 1840, actual: 1620, target: 1580, solarSaved: 310, fleetSaved: 180, supplierSaved: 220 },
  { month: 'Feb', baseline: 1810, actual: 1540, target: 1530, solarSaved: 340, fleetSaved: 205, supplierSaved: 245 },
  { month: 'Mar', baseline: 1860, actual: 1490, target: 1480, solarSaved: 375, fleetSaved: 225, supplierSaved: 270 },
  { month: 'Apr', baseline: 1790, actual: 1380, target: 1430, solarSaved: 410, fleetSaved: 250, supplierSaved: 295 },
  { month: 'May', baseline: 1820, actual: 1310, target: 1380, solarSaved: 455, fleetSaved: 270, supplierSaved: 325 },
  { month: 'Jun', baseline: 1880, actual: 1235, target: 1320, solarSaved: 495, fleetSaved: 290, supplierSaved: 355 },
  { month: 'Jul', baseline: 1910, actual: 1190, target: 1270, solarSaved: 520, fleetSaved: 315, supplierSaved: 380 },
  { month: 'Aug', baseline: 1890, actual: 1140, target: 1220, solarSaved: 545, fleetSaved: 330, supplierSaved: 410 },
];

const HOURLY_TELEMETRY = [
  { time: '00:00', dcScope2: 48, fleetScope1: 34, fleetEvLoad: 62, cfePct: 81 },
  { time: '04:00', dcScope2: 44, fleetScope1: 29, fleetEvLoad: 74, cfePct: 84 },
  { time: '08:00', dcScope2: 39, fleetScope1: 52, fleetEvLoad: 48, cfePct: 91 },
  { time: '12:00', dcScope2: 19, fleetScope1: 46, fleetEvLoad: 88, cfePct: 98 },
  { time: '16:00', dcScope2: 24, fleetScope1: 49, fleetEvLoad: 79, cfePct: 95 },
  { time: '20:00', dcScope2: 41, fleetScope1: 38, fleetEvLoad: 67, cfePct: 86 },
];

export const AuroraCarbonWorkspacePage: React.FC = () => {
  const [activeNav, setActiveNav] = useState<AuroraNavId>('home');
  const [activeProject, setActiveProject] = useState<AuroraProjectId>('solar');
  const [projectFilterAll, setProjectFilterAll] = useState<boolean>(false);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isLightGlass, setIsLightGlass] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [accountingMethod, setAccountingMethod] = useState<AccountingMethod>('market');
  const [unitScale, setUnitScale] = useState<UnitScale>('tCO2e');
  const [showSettingsPanel, setShowSettingsPanel] = useState<boolean>(false);
  const [showQuickLogModal, setShowQuickLogModal] = useState<boolean>(false);
  const [isProUpgraded, setIsProUpgraded] = useState<boolean>(false);
  const [approvedReports, setApprovedReports] = useState<Record<string, boolean>>({});
  const [toastBanner, setToastBanner] = useState<string | null>(null);

  // Interactive Reduce sliders
  const [solarPpaPct, setSolarPpaPct] = useState<number>(88);
  const [fleetEvPct, setFleetEvPct] = useState<number>(74);
  const [supplierCleanPct, setSupplierCleanPct] = useState<number>(82);

  // Quick log inputs
  const [logNote, setLogNote] = useState<string>('Hillsboro Solar Block B — +420 MWh REC batch verified');
  const [customLoggedEntries, setCustomLoggedEntries] = useState<
    Array<{ id: string; project: AuroraProjectId; note: string; deltaTons: number; timestamp: string }>
  >([
    {
      id: 'init-1',
      project: 'solar',
      note: 'Stockholm Hydro PPA hourly certificate sync complete',
      deltaTons: -142,
      timestamp: '14m ago',
    },
  ]);

  const pendingReportCount = useMemo(() => {
    const remaining = AUDIT_REPORTS.filter((r) => !approvedReports[r.id]).length;
    return remaining;
  }, [approvedReports]);

  const navItems: NavItemConfig[] = useMemo(
    () => [
      { id: 'home', label: 'Home', icon: Home, subtitle: 'Executive net-zero pulse & active initiatives' },
      { id: 'measure', label: 'Measure', icon: Activity, subtitle: 'Scope 1/2/3 Data Center & Fleet live telemetry' },
      { id: 'analyze', label: 'Analyze', icon: BarChart3, subtitle: 'GHG emission factor attribution & dual-ledger variance' },
      { id: 'reduce', label: 'Reduce', icon: TrendingDown, subtitle: 'Marginal abatement curves & initiative simulators' },
      {
        id: 'report',
        label: 'Report',
        icon: FileText,
        badge: pendingReportCount > 0 ? pendingReportCount : undefined,
        subtitle: 'GHG Protocol, EU CSRD & ISO 21031 audit assurance',
      },
    ],
    [pendingReportCount],
  );

  const selectedProjectObj = useMemo(
    () => PROJECTS.find((p) => p.id === activeProject) ?? PROJECTS[0],
    [activeProject],
  );

  const formatMass = (tons: number): string => {
    if (unitScale === 'kgCO2e') {
      return `${Math.round(tons * 1000).toLocaleString()} kgCO₂e`;
    }
    return `${tons.toLocaleString()} tCO₂e`;
  };

  const triggerToast = (msg: string) => {
    setToastBanner(msg);
    window.setTimeout(() => {
      setToastBanner((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  const filteredNavItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return navItems;
    return navItems.filter(
      (item) => item.label.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q),
    );
  }, [navItems, searchQuery]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return PROJECTS;
    return PROJECTS.filter(
      (p) => p.name.toLowerCase().includes(q) || p.summary.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const abatementCurveData = useMemo(() => {
    const solarScale = solarPpaPct / 88;
    const fleetScale = fleetEvPct / 74;
    const supplierScale = supplierCleanPct / 82;

    return [
      {
        lever: 'Solar Rooftop PV',
        project: 'solar' as AuroraProjectId,
        tonsAbated: Math.round(2340 * solarScale),
        costPerTon: -28,
        cumulative: Math.round(2340 * solarScale),
      },
      {
        lever: '24/7 Hourly Solar PPA',
        project: 'solar' as AuroraProjectId,
        tonsAbated: Math.round(1940 * solarScale),
        costPerTon: -9,
        cumulative: Math.round((2340 + 1940) * solarScale),
      },
      {
        lever: 'Carbon-Aware Batch Shift',
        project: 'solar' as AuroraProjectId,
        tonsAbated: Math.round(820 * solarScale),
        costPerTon: -4,
        cumulative: Math.round((2340 + 1940 + 820) * solarScale),
      },
      {
        lever: 'Depot Smart EV Vans',
        project: 'fleet' as AuroraProjectId,
        tonsAbated: Math.round(1680 * fleetScale),
        costPerTon: 8,
        cumulative: Math.round(5100 * solarScale + 1680 * fleetScale),
      },
      {
        lever: 'Class-8 Electric Freight',
        project: 'fleet' as AuroraProjectId,
        tonsAbated: Math.round(1260 * fleetScale),
        costPerTon: 19,
        cumulative: Math.round(5100 * solarScale + 2940 * fleetScale),
      },
      {
        lever: 'Low-Carbon Smelter Al',
        project: 'supplier' as AuroraProjectId,
        tonsAbated: Math.round(1590 * supplierScale),
        costPerTon: 24,
        cumulative: Math.round(5100 * solarScale + 2940 * fleetScale + 1590 * supplierScale),
      },
      {
        lever: 'Tier-1 Fab Clean Wafer',
        project: 'supplier' as AuroraProjectId,
        tonsAbated: Math.round(2020 * supplierScale),
        costPerTon: 34,
        cumulative: Math.round(5100 * solarScale + 2940 * fleetScale + 3610 * supplierScale),
      },
    ];
  }, [solarPpaPct, fleetEvPct, supplierCleanPct]);

  const totalAbatedDynamic = useMemo(
    () => abatementCurveData.reduce((acc, row) => acc + row.tonsAbated, 0),
    [abatementCurveData],
  );

  const totalInventoryTons = accountingMethod === 'market' ? 14820 : 20670;

  const handleAddQuickEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logNote.trim()) return;
    const entry = {
      id: `log-${Date.now()}`,
      project: activeProject,
      note: logNote.trim(),
      deltaTons: activeProject === 'solar' ? -95 : activeProject === 'fleet' ? -64 : -110,
      timestamp: 'Just now',
    };
    setCustomLoggedEntries((prev) => [entry, ...prev]);
    setShowQuickLogModal(false);
    triggerToast(`Logged carbon abatement event under ${selectedProjectObj.name}`);
  };

  // Theme tokens for the Aurora V10 Glassy showcase
  const shellBg = isLightGlass
    ? 'bg-gradient-to-br from-slate-100 via-emerald-50/60 to-amber-50/50 text-slate-900'
    : 'bg-[#06090e] text-slate-100';

  const chamberGlass = isLightGlass
    ? 'bg-white/75 border-slate-300/80 shadow-[0_24px_70px_-15px_rgba(15,23,42,0.16),inset_0_1px_1px_rgba(255,255,255,0.9)] text-slate-800'
    : 'bg-slate-900/65 border-white/[0.13] shadow-[0_28px_80px_-12px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.16)] text-slate-100';

  const notchGlass = isLightGlass
    ? 'bg-white/80 border-slate-300/80 shadow-[12px_18px_38px_-10px_rgba(15,23,42,0.14),inset_0_1px_1px_rgba(255,255,255,0.95)]'
    : 'bg-slate-900/75 border-white/[0.14] shadow-[14px_20px_44px_-10px_rgba(0,0,0,0.82),inset_0_1px_1px_rgba(255,255,255,0.14)]';

  const cardSurface = isLightGlass
    ? 'bg-white/80 border-slate-200/90 shadow-sm'
    : 'bg-slate-900/55 border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]';

  const mutedText = isLightGlass ? 'text-slate-500' : 'text-slate-400';
  const subtleSurface = isLightGlass ? 'bg-slate-100/85 border-slate-200/80' : 'bg-white/[0.04] border-white/[0.08]';

  return (
    <div className={`relative min-h-screen w-full overflow-x-hidden transition-colors duration-500 ${shellBg}`}>
      {/* Ambient Aurora Borealis Glass Refraction Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -left-24 -top-24 h-[440px] w-[440px] rounded-full blur-[130px] transition-opacity duration-700 ${
            isLightGlass ? 'bg-emerald-300/35' : 'bg-emerald-500/18'
          }`}
        />
        <div
          className={`absolute left-48 top-1/3 h-[360px] w-[360px] rounded-full blur-[130px] transition-opacity duration-700 ${
            isLightGlass ? 'bg-amber-300/30' : 'bg-orange-500/14'
          }`}
        />
        <div
          className={`absolute right-12 top-16 h-[420px] w-[420px] rounded-full blur-[140px] transition-opacity duration-700 ${
            isLightGlass ? 'bg-sky-300/30' : 'bg-cyan-500/12'
          }`}
        />
      </div>

      {/* Floating Toast Notification */}
      {toastBanner && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-2xl border border-orange-400/40 bg-slate-950/90 px-4 py-3 text-xs font-medium text-orange-100 shadow-2xl backdrop-blur-xl">
          <Sparkles className="h-4 w-4 text-orange-400" />
          <span>{toastBanner}</span>
        </div>
      )}

      <div className="relative z-10 mx-auto flex max-w-[1640px] flex-col gap-6 p-4 md:p-6 lg:flex-row lg:items-start">
        {/* =====================================================================
            LEFT SHOWCASE: GLASSY SIDEBAR V10 — DUAL-CHAMBER CAPSULE (@CODE.XR)
           ===================================================================== */}
        <aside
          aria-label="Aurora Glassy Sidebar V10"
          className="shrink-0 select-none lg:sticky lg:top-6"
        >
          {isCollapsed ? (
            /* ---------------- COLLAPSED NARROW CAPSULE RAIL ---------------- */
            <div className="flex items-start gap-2">
              <div
                className={`flex w-[76px] flex-col items-center justify-between rounded-[36px] border py-4 backdrop-blur-2xl transition-all duration-500 ${chamberGlass}`}
                style={{ minHeight: '720px' }}
              >
                {/* Top Logo + Expand Pill */}
                <div className="flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsCollapsed(false)}
                    title="Expand Aurora — Carbon workspace"
                    className="group relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-orange-500 p-[1px] shadow-lg shadow-emerald-500/20 transition-transform hover:scale-105"
                  >
                    <div className="flex h-full w-full items-center justify-center rounded-[15px] bg-slate-950/85">
                      <Leaf className="h-5 w-5 text-emerald-300 transition-transform group-hover:rotate-12" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCollapsed(false)}
                    title="Expand Dual-Chamber Sidebar"
                    className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                      isLightGlass
                        ? 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                        : 'border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </button>
                </div>

                {/* Circular Nav Icons */}
                <nav className="my-3 flex flex-col items-center gap-2">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveNav(item.id)}
                        title={item.label}
                        className={`group relative flex h-11 w-11 items-center justify-center rounded-full transition-all ${
                          active
                            ? isLightGlass
                              ? 'bg-slate-900 text-white shadow-md'
                              : 'border border-white/25 bg-white/15 text-white shadow-[0_0_20px_rgba(251,146,60,0.22)]'
                            : isLightGlass
                              ? 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                              : 'text-slate-400 hover:bg-white/[0.07] hover:text-slate-100'
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px]" />
                        {item.badge !== undefined && (
                          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white shadow">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                {/* Divider */}
                <div className={`h-px w-8 ${isLightGlass ? 'bg-slate-300' : 'bg-white/10'}`} />

                {/* 3 Colored Project Dots (Solar amber, Fleet green, Supplier blue) */}
                <div className="my-3 flex flex-col items-center gap-3.5">
                  {PROJECTS.map((proj) => {
                    const isSelected = !projectFilterAll && activeProject === proj.id;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => {
                          setProjectFilterAll(false);
                          setActiveProject(proj.id);
                        }}
                        title={`${proj.name} (${proj.count})`}
                        className={`group relative flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                          isSelected
                            ? `ring-2 ${proj.ringColor} ${isLightGlass ? 'bg-slate-200/80' : 'bg-white/10'}`
                            : 'hover:bg-white/5'
                        }`}
                      >
                        <span className={`h-3 w-3 rounded-full ${proj.dotColor} shadow-sm transition-transform group-hover:scale-125`} />
                      </button>
                    );
                  })}
                </div>

                {/* Bottom Theme + Orange AP Avatar */}
                <div className="flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsLightGlass((v) => !v)}
                    title="Toggle Sun / Moon Glass Refraction"
                    className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                      isLightGlass
                        ? 'border-slate-200 bg-amber-100/70 text-amber-700'
                        : 'border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {isLightGlass ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCollapsed(false)}
                    title="Ava Patel (ava@aurora.app)"
                    className="relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-orange-400 via-orange-500 to-amber-600 text-xs font-bold tracking-tight text-white shadow-lg shadow-orange-500/30 ring-2 ring-orange-400/30 transition-transform hover:scale-105"
                  >
                    AP
                    <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-emerald-400" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* ---------------- EXPANDED DUAL-CHAMBER ASYMMETRIC CAPSULE ---------------- */
            <div className="relative flex items-start">
              {/* CHAMBER 1: Primary Frosted Workspace Capsule */}
              <div
                className={`relative z-10 flex w-[292px] flex-col justify-between rounded-[32px] border p-4 backdrop-blur-2xl transition-all duration-500 ${chamberGlass}`}
                style={{ minHeight: '740px' }}
              >
                {/* Top Luminous Specular Edge */}
                <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />

                <div className="space-y-4">
                  {/* Brand Header: Aurora — Carbon workspace */}
                  <div className="flex items-center justify-between px-1 pt-0.5">
                    <div className="flex items-center gap-3">
                      <div className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-orange-500 p-[1px] shadow-lg shadow-emerald-500/20">
                        <div className="flex h-full w-full items-center justify-center rounded-[15px] bg-slate-950/90">
                          <Leaf className="h-5 w-5 text-emerald-300" />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[15px] font-semibold tracking-tight">Aurora</span>
                          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-semibold uppercase tracking-wider text-emerald-400">
                            V10
                          </span>
                        </div>
                        <p className={`text-[11px] font-medium ${mutedText}`}>Carbon workspace</p>
                      </div>
                    </div>
                    <span
                      className={`rounded-lg border px-1.5 py-0.5 font-mono text-[10px] ${
                        isLightGlass
                          ? 'border-slate-200 bg-slate-100 text-slate-500'
                          : 'border-white/10 bg-white/[0.04] text-slate-400'
                      }`}
                    >
                      @CODE.XR
                    </span>
                  </div>

                  {/* Frosted Search Input */}
                  <div className="relative">
                    <Search
                      className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedText}`}
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search scopes, projects..."
                      aria-label="Search Aurora workspace"
                      className={`w-full rounded-2xl border py-2 pl-8 pr-11 text-xs outline-none transition-all ${
                        isLightGlass
                          ? 'border-slate-200/90 bg-slate-100/80 text-slate-800 placeholder:text-slate-400 focus:border-orange-400/60 focus:bg-white'
                          : 'border-white/10 bg-white/[0.05] text-slate-100 placeholder:text-slate-400 focus:border-orange-400/50 focus:bg-white/[0.09]'
                      }`}
                    />
                    {searchQuery ? (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-orange-400 hover:underline"
                      >
                        Clear
                      </button>
                    ) : (
                      <kbd
                        className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                          isLightGlass
                            ? 'border-slate-200 bg-white text-slate-400'
                            : 'border-white/10 bg-white/[0.04] text-slate-400'
                        }`}
                      >
                        ⌘K
                      </kbd>
                    )}
                  </div>

                  {/* Primary Navigation Items */}
                  <nav className="space-y-1" aria-label="Aurora primary navigation">
                    {filteredNavItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeNav === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveNav(item.id)}
                          className={`group flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left text-[13px] font-medium transition-all ${
                            isActive
                              ? isLightGlass
                                ? 'bg-slate-900 text-white shadow-md'
                                : 'border border-white/15 bg-gradient-to-r from-white/[0.14] to-white/[0.05] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                              : isLightGlass
                                ? 'text-slate-600 hover:bg-slate-200/65 hover:text-slate-900'
                                : 'text-slate-300/85 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon
                              className={`h-4 w-4 transition-colors ${
                                isActive
                                  ? 'text-orange-400'
                                  : isLightGlass
                                    ? 'text-slate-500 group-hover:text-slate-800'
                                    : 'text-slate-400 group-hover:text-slate-200'
                              }`}
                            />
                            <span>{item.label}</span>
                          </span>

                          {item.badge !== undefined && (
                            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-amber-500 px-1.5 text-[11px] font-bold text-white shadow-sm shadow-orange-500/40">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </nav>

                  {/* PROJECTS Section */}
                  <div className="pt-2">
                    <div className="mb-2 flex items-center justify-between px-2">
                      <span className={`text-[10px] font-bold uppercase tracking-[0.14em] ${mutedText}`}>
                        PROJECTS
                      </span>
                      <button
                        type="button"
                        onClick={() => setProjectFilterAll((prev) => !prev)}
                        className={`text-[10px] font-medium transition-colors ${
                          projectFilterAll ? 'text-orange-400' : `${mutedText} hover:text-orange-400`
                        }`}
                      >
                        {projectFilterAll ? 'Showing All' : 'Focus Mode'}
                      </button>
                    </div>

                    <div className="space-y-1">
                      {filteredProjects.map((project) => {
                        const isSelected = !projectFilterAll && activeProject === project.id;
                        return (
                          <button
                            key={project.id}
                            type="button"
                            onClick={() => {
                              setProjectFilterAll(false);
                              setActiveProject(project.id);
                            }}
                            className={`group flex w-full items-center justify-between rounded-2xl px-3 py-2 text-left text-xs font-medium transition-all ${
                              isSelected
                                ? isLightGlass
                                  ? 'border border-slate-300 bg-white text-slate-900 shadow-sm'
                                  : 'border border-white/15 bg-white/[0.09] text-white'
                                : isLightGlass
                                  ? 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                                  : 'text-slate-300/80 hover:bg-white/[0.05] hover:text-white'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 truncate">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${project.dotColor} ${
                                  isSelected ? `ring-4 ${project.ringColor}` : ''
                                }`}
                              />
                              <span className="truncate">{project.name}</span>
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${
                                isSelected
                                  ? 'bg-orange-500/20 font-semibold text-orange-400'
                                  : isLightGlass
                                    ? 'bg-slate-200/80 text-slate-600'
                                    : 'bg-white/[0.06] text-slate-400'
                              }`}
                            >
                              {project.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Bottom Stack: Go Pro Card + Ava Patel Footer */}
                <div className="mt-5 space-y-3">
                  {/* Go Pro Glass Card with Orange Upgrade Pill */}
                  <div
                    className={`relative overflow-hidden rounded-2xl border p-3.5 transition-all ${
                      isLightGlass
                        ? 'border-orange-300/70 bg-gradient-to-br from-orange-50 via-amber-50/80 to-white'
                        : 'border-orange-400/25 bg-gradient-to-br from-orange-500/[0.14] via-slate-900/70 to-emerald-500/[0.08]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                          <span className="text-xs font-semibold">
                            {isProUpgraded ? 'Aurora Pro Active' : 'Go Pro'}
                          </span>
                        </div>
                        <p className={`mt-1 text-[11px] leading-relaxed ${mutedText}`}>
                          {isProUpgraded
                            ? 'Hourly 24/7 CFE satellite grid matching & automated CSRD XBRL assurance enabled.'
                            : 'Unlock AI Scope 3 supplier factors & real-time CSRD XBRL assurance.'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <span className="font-mono text-[10px] text-orange-400/90">
                        {isProUpgraded ? 'Enterprise Tier' : '14-day trial'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsProUpgraded((prev) => !prev);
                          triggerToast(
                            !isProUpgraded
                              ? 'Upgraded workspace to Aurora Pro — Satellite Scope 3 engine unlocked!'
                              : 'Switched back to Standard workspace preview',
                          );
                        }}
                        className="rounded-full bg-gradient-to-r from-orange-500 to-amber-500 px-3.5 py-1 text-[11px] font-semibold text-white shadow-md shadow-orange-500/30 transition-transform hover:scale-105 active:scale-95"
                      >
                        {isProUpgraded ? 'Pro Enabled' : 'Upgrade'}
                      </button>
                    </div>
                  </div>

                  {/* Footer User Profile: AP — Ava Patel (ava@aurora.app) */}
                  <div
                    className={`flex items-center gap-3 rounded-2xl border p-2.5 ${subtleSurface}`}
                  >
                    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-400 via-orange-500 to-amber-600 text-xs font-bold text-white shadow-md shadow-orange-500/25">
                      AP
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-900 bg-emerald-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">Ava Patel</p>
                      <p className={`truncate text-[11px] ${mutedText}`}>ava@aurora.app</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* CHAMBER 2: Asymmetric Right Utility Notch Rail [|<-, +, Sun/Moon, Settings, Collapse] */}
              <div
                aria-label="Aurora V10 Utility Notch Rail"
                className={`relative z-20 -ml-2 mt-7 flex flex-col items-center gap-2 rounded-r-[24px] rounded-bl-[20px] border border-l-0 py-3 pl-3 pr-2.5 backdrop-blur-2xl transition-all duration-500 ${notchGlass}`}
              >
                {/* 1. Dock / Rail Left Action [|<-] */}
                <button
                  type="button"
                  onClick={() => setIsCollapsed(true)}
                  title="Dock to Narrow Capsule Rail (|<-)"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                    isLightGlass
                      ? 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>

                {/* 2. Quick Add Emission / Abatement Log [+] */}
                <button
                  type="button"
                  onClick={() => setShowQuickLogModal((v) => !v)}
                  title="Quick Log Carbon Entry (+)"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                    showQuickLogModal
                      ? 'border-orange-400 bg-orange-500 text-white shadow-md shadow-orange-500/30'
                      : isLightGlass
                        ? 'border-orange-300/70 bg-orange-100/80 text-orange-600 hover:bg-orange-200'
                        : 'border-orange-400/30 bg-orange-500/15 text-orange-300 hover:bg-orange-500/25'
                  }`}
                >
                  <Plus className="h-4 w-4" />
                </button>

                {/* 3. Sun / Moon Glass Theme Toggle */}
                <button
                  type="button"
                  onClick={() => setIsLightGlass((v) => !v)}
                  title="Toggle Sun / Moon Glass Mode"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                    isLightGlass
                      ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                      : 'text-slate-300 hover:bg-white/10 hover:text-amber-300'
                  }`}
                >
                  {isLightGlass ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>

                {/* 4. Workspace Settings Popover */}
                <button
                  type="button"
                  onClick={() => setShowSettingsPanel((v) => !v)}
                  title="Carbon Accounting Settings"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                    showSettingsPanel
                      ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-400/40'
                      : isLightGlass
                        ? 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Settings className="h-4 w-4" />
                </button>

                <div className={`my-0.5 h-px w-6 ${isLightGlass ? 'bg-slate-300' : 'bg-white/10'}`} />

                {/* 5. Collapse Capsule Trigger */}
                <button
                  type="button"
                  onClick={() => setIsCollapsed(true)}
                  title="Collapse Capsule"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                    isLightGlass
                      ? 'text-slate-500 hover:bg-slate-200/80 hover:text-slate-900'
                      : 'text-slate-400 hover:bg-white/10 hover:text-orange-300'
                  }`}
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* =====================================================================
            RIGHT DYNAMIC WORKSPACE CANVAS (Synchronized with Nav & Project)
           ===================================================================== */}
        <main className="min-w-0 flex-1 space-y-6">
          {/* Top Synchronized Workspace Header Bar */}
          <header
            className={`flex flex-col justify-between gap-4 rounded-[28px] border p-5 backdrop-blur-xl md:flex-row md:items-center ${cardSurface}`}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  Aurora Telemetry Live
                </span>

                {/* Active Project Pill */}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    projectFilterAll
                      ? 'border-orange-400/30 bg-orange-500/10 text-orange-400'
                      : `${selectedProjectObj.badgeBg} ${selectedProjectObj.textAccent}`
                  }`}
                >
                  {!projectFilterAll && (
                    <span className={`h-2 w-2 rounded-full ${selectedProjectObj.dotColor}`} />
                  )}
                  {projectFilterAll
                    ? 'All 3 Active Projects (25 workstreams)'
                    : `${selectedProjectObj.name} · ${selectedProjectObj.count} active nodes`}
                </span>

                <span className={`font-mono text-[11px] ${mutedText}`}>
                  {accountingMethod === 'market' ? 'Market-Based' : 'Location-Based'} · {unitScale}
                </span>
              </div>

              <h1 className="text-xl font-bold tracking-tight md:text-2xl">
                {navItems.find((n) => n.id === activeNav)?.label} —{' '}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-orange-400 bg-clip-text text-transparent">
                  {projectFilterAll ? 'Portfolio Carbon Ledger' : selectedProjectObj.name}
                </span>
              </h1>
              <p className={`text-xs md:text-sm ${mutedText}`}>
                {navItems.find((n) => n.id === activeNav)?.subtitle}
              </p>
            </div>

            {/* Quick Header Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Accounting Method Segmented Pill */}
              <div className={`flex rounded-xl border p-1 text-xs ${subtleSurface}`}>
                <button
                  type="button"
                  onClick={() => setAccountingMethod('market')}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all ${
                    accountingMethod === 'market'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : mutedText
                  }`}
                >
                  Market
                </button>
                <button
                  type="button"
                  onClick={() => setAccountingMethod('location')}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all ${
                    accountingMethod === 'location'
                      ? 'bg-orange-500 text-white shadow-sm'
                      : mutedText
                  }`}
                >
                  Location
                </button>
              </div>

              {isCollapsed && (
                <button
                  type="button"
                  onClick={() => setIsCollapsed(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/30 bg-orange-500/15 px-3 py-2 text-xs font-semibold text-orange-300 hover:bg-orange-500/25"
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                  Expand V10 Capsule
                </button>
              )}
            </div>
          </header>

          {/* Conditional Drawer: Quick-Add (+) Modal/Bar from Notch Rail */}
          {showQuickLogModal && (
            <form
              onSubmit={handleAddQuickEntry}
              className={`flex flex-col gap-3 rounded-2xl border border-orange-400/35 p-4 backdrop-blur-xl md:flex-row md:items-center ${cardSurface}`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-orange-400">
                <Plus className="h-4 w-4" />
                <span>Log Abatement / Meter Event ({selectedProjectObj.name}):</span>
              </div>
              <input
                type="text"
                value={logNote}
                onChange={(e) => setLogNote(e.target.value)}
                className={`flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none ${
                  isLightGlass
                    ? 'border-slate-300 bg-white text-slate-900'
                    : 'border-white/15 bg-slate-950/70 text-white'
                }`}
                placeholder="Describe REC retirement, EV depot charge batch, or supplier EPD..."
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-xl bg-orange-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-400"
                >
                  Commit to Ledger
                </button>
                <button
                  type="button"
                  onClick={() => setShowQuickLogModal(false)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs ${mutedText} hover:underline`}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Conditional Drawer: Notch Rail Settings Panel */}
          {showSettingsPanel && (
            <div
              className={`grid grid-cols-1 gap-4 rounded-2xl border border-emerald-400/30 p-4 backdrop-blur-xl md:grid-cols-3 ${cardSurface}`}
            >
              <div>
                <p className="text-xs font-semibold">Emission Mass Unit</p>
                <p className={`text-[11px] ${mutedText}`}>Applies live scaling across charts & tables</p>
                <div className="mt-2 flex gap-2">
                  {(['tCO2e', 'kgCO2e'] as UnitScale[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnitScale(u)}
                      className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                        unitScale === u
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : `${subtleSurface} ${mutedText}`
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold">Project Lens Scope</p>
                <p className={`text-[11px] ${mutedText}`}>Isolate selected sidebar project or aggregate</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setProjectFilterAll(false)}
                    className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                      !projectFilterAll
                        ? 'border-orange-400 bg-orange-500/20 text-orange-300'
                        : `${subtleSurface} ${mutedText}`
                    }`}
                  >
                    Selected ({selectedProjectObj.name})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectFilterAll(true)}
                    className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                      projectFilterAll
                        ? 'border-orange-400 bg-orange-500/20 text-orange-300'
                        : `${subtleSurface} ${mutedText}`
                    }`}
                  >
                    All Portfolio
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold">V10 Glass Refraction</p>
                  <p className={`text-[11px] ${mutedText}`}>Switch between Dark Obsidian & Light Pearl</p>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setIsLightGlass((v) => !v)}
                    className="rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium hover:bg-white/15"
                  >
                    {isLightGlass ? 'Switch to Obsidian Dark' : 'Switch to Frosted Light'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSettingsPanel(false)}
                    className="text-xs text-emerald-400 hover:underline"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              VIEW 1: HOME — Executive Net-Zero Overview & Project Pulse
             ================================================================= */}
          {activeNav === 'home' && (
            <div className="space-y-6">
              {/* Top 4 KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className={`rounded-2xl border p-4 backdrop-blur-xl ${cardSurface}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-medium ${mutedText}`}>Net Carbon Footprint</span>
                    <Globe2 className="h-4 w-4 text-emerald-400" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight">
                    {formatMass(totalInventoryTons)}
                  </p>
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                    <ArrowDownRight className="h-3.5 w-3.5" />
                    <span>-18.4% vs FY25 baseline</span>
                  </div>
                </div>

                <div className={`rounded-2xl border p-4 backdrop-blur-xl ${cardSurface}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-medium ${mutedText}`}>24/7 Carbon-Free Energy</span>
                    <Zap className="h-4 w-4 text-amber-400" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight">91.4%</p>
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-400">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span>Solar rollout · 12 arrays active</span>
                  </div>
                </div>

                <div className={`rounded-2xl border p-4 backdrop-blur-xl ${cardSurface}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-medium ${mutedText}`}>Active Abatement Run-Rate</span>
                    <TrendingDown className="h-4 w-4 text-sky-400" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight">
                    -{formatMass(totalAbatedDynamic)}
                  </p>
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-sky-400">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Across 25 tracked workstreams</span>
                  </div>
                </div>

                <div className={`rounded-2xl border p-4 backdrop-blur-xl ${cardSurface}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-medium ${mutedText}`}>Assurance & Disclosures</span>
                    <ShieldCheck className="h-4 w-4 text-orange-400" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight">
                    {pendingReportCount} Pending
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveNav('report')}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-orange-400 hover:underline"
                  >
                    <span>Open GHG / CSRD / ISO queue →</span>
                  </button>
                </div>
              </div>

              {/* Trajectory Chart + Focused Project Card */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                <div className={` rounded-[26px] border p-5 backdrop-blur-xl xl:col-span-2 ${cardSurface}`}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">
                        Decarbonization Trajectory vs SBTi 1.5°C Target
                      </h2>
                      <p className={`text-xs ${mutedText}`}>
                        Monthly actual emissions vs unmitigated baseline (tCO₂e)
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Baseline
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Actual Net
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-orange-400" /> 1.5°C Pathway
                      </span>
                    </div>
                  </div>

                  <div className="h-[290px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={TRAJECTORY_SERIES} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="auroraActualGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#34d399" stopOpacity={0.42} />
                            <stop offset="95%" stopColor="#34d399" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="auroraBaseGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#94a3b8" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#94a3b8" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                        <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: 'rgba(255,255,255,0.14)',
                            borderRadius: '14px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="baseline"
                          name="Baseline (tCO₂e)"
                          stroke="#64748b"
                          strokeDasharray="4 4"
                          fill="url(#auroraBaseGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="actual"
                          name="Verified Actual (tCO₂e)"
                          stroke="#34d399"
                          strokeWidth={2.5}
                          fill="url(#auroraActualGrad)"
                        />
                        <Line
                          type="monotone"
                          dataKey="target"
                          name="SBTi Target (tCO₂e)"
                          stroke="#fb923c"
                          strokeWidth={2}
                          dot={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Synchronized Active Project Spotlight + Ledger Feed */}
                <div className={`flex flex-col justify-between rounded-[26px] border p-5 backdrop-blur-xl ${cardSurface}`}>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className={`text-[11px] font-bold uppercase tracking-wider ${mutedText}`}>
                        Selected Project Spotlight
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${selectedProjectObj.badgeBg} ${selectedProjectObj.textAccent}`}>
                        {selectedProjectObj.count} Workstreams
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`h-3 w-3 rounded-full ${selectedProjectObj.dotColor}`} />
                        <h3 className="text-lg font-bold">{selectedProjectObj.name}</h3>
                      </div>
                      <p className={`mt-1 text-xs leading-relaxed ${mutedText}`}>
                        {selectedProjectObj.summary}
                      </p>
                    </div>

                    <div className={`rounded-2xl border p-3.5 ${subtleSurface}`}>
                      <div className="flex items-center justify-between text-xs">
                        <span className={mutedText}>Target Annual Abatement</span>
                        <span className="font-mono font-semibold text-emerald-400">
                          -{formatMass(selectedProjectObj.targetReduction)}/yr
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className={mutedText}>Marginal Abatement Cost</span>
                        <span className="font-mono font-semibold">
                          {selectedProjectObj.marginalCost < 0
                            ? `-$${Math.abs(selectedProjectObj.marginalCost)}/tCO₂e (Net Savings)`
                            : `$${selectedProjectObj.marginalCost}/tCO₂e`}
                        </span>
                      </div>
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className={mutedText}>{selectedProjectObj.owner}</span>
                          <span className="font-mono font-semibold">{selectedProjectObj.completionPct}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${selectedProjectObj.dotColor}`}
                            style={{ width: `${selectedProjectObj.completionPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Recent Ledger Events */}
                    <div className="space-y-2">
                      <p className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                        Recent Verified Ledger Events
                      </p>
                      {customLoggedEntries.slice(0, 2).map((entry) => (
                        <div
                          key={entry.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${subtleSurface}`}
                        >
                          <span className="truncate pr-2">{entry.note}</span>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-emerald-400">
                            {entry.deltaTons} tCO₂e
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveNav('reduce')}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2.5 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition-transform hover:scale-[1.01]"
                  >
                    <TrendingDown className="h-4 w-4" />
                    Model {selectedProjectObj.name} Abatement Curve
                  </button>
                </div>
              </div>

              {/* All 3 Projects Quick Switcher Strip */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {PROJECTS.map((proj) => {
                  const active = !projectFilterAll && activeProject === proj.id;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => {
                        setProjectFilterAll(false);
                        setActiveProject(proj.id);
                      }}
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        active
                          ? 'border-orange-400/50 bg-orange-500/[0.08] shadow-md'
                          : `${cardSurface} hover:border-white/20`
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-sm font-semibold">
                          <span className={`h-2.5 w-2.5 rounded-full ${proj.dotColor}`} />
                          {proj.name}
                        </span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-xs">
                          {proj.count}
                        </span>
                      </div>
                      <p className={`mt-1.5 line-clamp-2 text-xs ${mutedText}`}>{proj.summary}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* =================================================================
              VIEW 2: MEASURE — Scope 1/2/3 Data Center + Fleet Live Telemetry
             ================================================================= */}
          {activeNav === 'measure' && (
            <div className="space-y-6">
              {/* Scope 1 / Scope 2 / Scope 3 Breakdown Summary */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className={`rounded-2xl border p-4 ${cardSurface}`}>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
                      Scope 1 · Direct
                    </span>
                    <Flame className="h-4 w-4 text-amber-400" />
                  </div>
                  <p className="mt-3 font-mono text-2xl font-bold">{formatMass(3170)}</p>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    Fleet ICE tailpipe diesel + stationary HVO backup generators
                  </p>
                </div>

                <div className={`rounded-2xl border p-4 ${cardSurface}`}>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                      Scope 2 · {accountingMethod === 'market' ? 'Market-Based' : 'Location-Based'}
                    </span>
                    <Server className="h-4 w-4 text-emerald-400" />
                  </div>
                  <p className="mt-3 font-mono text-2xl font-bold">
                    {formatMass(accountingMethod === 'market' ? 4145 : 8690)}
                  </p>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    4 Hyperscale Data Centers (PUE 1.07–1.19) + 8 EV Charging Depots
                  </p>
                </div>

                <div className={`rounded-2xl border p-4 ${cardSurface}`}>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-400">
                      Scope 3 · Value Chain
                    </span>
                    <Layers className="h-4 w-4 text-sky-400" />
                  </div>
                  <p className="mt-3 font-mono text-2xl font-bold">
                    {formatMass(accountingMethod === 'market' ? 7505 : 8810)}
                  </p>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    Embodied ASIC servers, wafer fabs & low-carbon aluminum racks
                  </p>
                </div>
              </div>

              {/* 24h Intraday Data Center & Fleet Telemetry Chart */}
              <div className={`rounded-[26px] border p-5 ${cardSurface}`}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      24-Hour Data Center Grid Load vs EV Fleet Smart Charging Telemetry
                    </h2>
                    <p className={`text-xs ${mutedText}`}>
                      Midday solar peak shifts EV depot charging & AI batch compute to 98% CFE window
                    </p>
                  </div>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-400">
                    Avg PUE: 1.13 · 157 EVs Online
                  </span>
                </div>

                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={HOURLY_TELEMETRY} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                      <XAxis dataKey="time" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: 'rgba(255,255,255,0.14)',
                          borderRadius: '14px',
                          fontSize: '12px',
                          color: '#f8fafc',
                        }}
                      />
                      <Bar dataKey="dcScope2" name="DC Scope 2 (tCO₂e/4h)" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="fleetScope1" name="Fleet Tailpipe Scope 1 (tCO₂e/4h)" fill="#fbbf24" radius={[6, 6, 0, 0]} />
                      <Line
                        type="monotone"
                        dataKey="cfePct"
                        name="Hourly Solar/Hydro CFE (%)"
                        stroke="#34d399"
                        strokeWidth={2.5}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Dual Telemetry Tables: Data Center Regions + Fleet Electrification Depots */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {/* Data Center Telemetry */}
                <div className={`rounded-[26px] border p-5 ${cardSurface}`}>
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-amber-400" />
                      <h3 className="text-sm font-semibold">Data Center Cluster Telemetry (Scope 2 & 3)</h3>
                    </div>
                    <span className={`font-mono text-xs ${mutedText}`}>Smart Meter API · 5s poll</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className={`border-b border-white/10 ${mutedText}`}>
                          <th className="pb-2 font-medium">Region / Facility</th>
                          <th className="pb-2 font-medium">PUE</th>
                          <th className="pb-2 font-medium">Grid gCO₂</th>
                          <th className="pb-2 font-medium">CFE %</th>
                          <th className="pb-2 text-right font-medium">Scope 2</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {DATA_CENTER_NODES.map((dc) => (
                          <tr key={dc.id} className="hover:bg-white/[0.03]">
                            <td className="py-2.5">
                              <p className="font-semibold">{dc.region}</p>
                              <p className={`text-[11px] ${mutedText}`}>{dc.facility}</p>
                            </td>
                            <td className="py-2.5 font-mono text-emerald-400">{dc.pue.toFixed(2)}</td>
                            <td className="py-2.5 font-mono">{dc.gridIntensity} g/kWh</td>
                            <td className="py-2.5 font-mono font-semibold text-amber-400">{dc.renewablePct}%</td>
                            <td className="py-2.5 text-right font-mono">{formatMass(dc.scope2Tons)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Fleet Electrification Telemetry */}
                <div className={`rounded-[26px] border p-5 ${cardSurface}`}>
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Truck className="h-4 w-4 text-emerald-400" />
                      <h3 className="text-sm font-semibold">Fleet Electrification Depot Telemetry (Scope 1 & 2)</h3>
                    </div>
                    <span className={`font-mono text-xs ${mutedText}`}>8 Depots · OCPP 2.0.1</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className={`border-b border-white/10 ${mutedText}`}>
                          <th className="pb-2 font-medium">Logistics Hub</th>
                          <th className="pb-2 font-medium">EV / ICE</th>
                          <th className="pb-2 font-medium">Charged</th>
                          <th className="pb-2 font-medium">Diesel Saved</th>
                          <th className="pb-2 text-right font-medium">Net Scope 1+2</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {FLEET_DEPOTS.map((fl) => (
                          <tr key={fl.id} className="hover:bg-white/[0.03]">
                            <td className="py-2.5 font-semibold">{fl.hub}</td>
                            <td className="py-2.5 font-mono">
                              <span className="text-emerald-400">{fl.evUnits} EV</span> / {fl.iceUnits}
                            </td>
                            <td className="py-2.5 font-mono">{fl.mwhCharged} MWh</td>
                            <td className="py-2.5 font-mono text-emerald-400">
                              {(fl.dieselDisplacedL / 1000).toFixed(1)}k L
                            </td>
                            <td className="py-2.5 text-right font-mono">
                              {formatMass(fl.scope1Tons + fl.scope2Tons)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              VIEW 3: ANALYZE — Emission Factor Breakdown & Variance Attribution
             ================================================================= */}
          {activeNav === 'analyze' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
                {/* Market vs Location Bar Comparison */}
                <div className={`rounded-[26px] border p-5 xl:col-span-2 ${cardSurface}`}>
                  <h2 className="text-sm font-semibold">Market-Based vs Location-Based Attribution</h2>
                  <p className={`mt-0.5 text-xs ${mutedText}`}>
                    Hourly Solar PPAs & Supplier EPDs cut verified inventory by 5,850 tCO₂e
                  </p>

                  <div className="mt-4 h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={EMISSION_FACTORS.map((row) => ({
                          name: row.scope + ' · ' + row.category.split(' ')[0],
                          Market: row.marketTons,
                          Location: row.locationTons,
                        }))}
                        margin={{ top: 10, right: 10, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                        <YAxis stroke="#94a3b8" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: 'rgba(255,255,255,0.14)',
                            borderRadius: '14px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Bar dataKey="Location" name="Location-Based (tCO₂e)" fill="#64748b" radius={[5, 5, 0, 0]} />
                        <Bar dataKey="Market" name="Market-Based (tCO₂e)" fill="#34d399" radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Emission Factor Registry Table */}
                <div className={`rounded-[26px] border p-5 xl:col-span-3 ${cardSurface}`}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Filter className="h-4 w-4 text-orange-400" />
                      <h2 className="text-sm font-semibold">Verified Emission Factor Registry</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProjectFilterAll((v) => !v)}
                      className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1 text-xs font-medium hover:bg-white/10"
                    >
                      {projectFilterAll
                        ? 'Filter by Selected Sidebar Project'
                        : `Showing: ${selectedProjectObj.name} (Click for All)`}
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className={`border-b border-white/10 ${mutedText}`}>
                          <th className="pb-2 font-medium">Activity Category</th>
                          <th className="pb-2 font-medium">Scope</th>
                          <th className="pb-2 font-medium">Factor & Source DB</th>
                          <th className="pb-2 font-medium">Uncertainty</th>
                          <th className="pb-2 text-right font-medium">Attributed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {EMISSION_FACTORS.filter(
                          (ef) => projectFilterAll || ef.projectTag === activeProject,
                        ).map((ef) => (
                          <tr key={ef.id} className="hover:bg-white/[0.03]">
                            <td className="py-3 pr-2 font-semibold">{ef.category}</td>
                            <td className="py-3 pr-2">
                              <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[11px]">
                                {ef.scope}
                              </span>
                            </td>
                            <td className="py-3 pr-2">
                              <p className="font-mono text-emerald-400">{ef.factorValue}</p>
                              <p className={`text-[11px] ${mutedText}`}>{ef.sourceDb}</p>
                            </td>
                            <td className="py-3 font-mono text-[11px]">{ef.uncertainty}</td>
                            <td className="py-3 text-right font-mono font-semibold">
                              {formatMass(
                                accountingMethod === 'market' ? ef.marketTons : ef.locationTons,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              VIEW 4: REDUCE — Abatement Curves (Solar / Fleet / Supplier)
             ================================================================= */}
          {activeNav === 'reduce' && (
            <div className="space-y-6">
              {/* Interactive Project Selector Tabs + Live Abatement Simulator */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                {/* Interactive Lever Controls */}
                <div className={`space-y-5 rounded-[26px] border p-5 ${cardSurface}`}>
                  <div>
                    <h2 className="text-sm font-semibold">Interactive Abatement Levers</h2>
                    <p className={`text-xs ${mutedText}`}>
                      Adjust project rollout ambition to recompute marginal abatement curve
                    </p>
                  </div>

                  {/* Lever 1: Solar rollout */}
                  <div
                    onClick={() => {
                      setProjectFilterAll(false);
                      setActiveProject('solar');
                    }}
                    className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                      activeProject === 'solar'
                        ? 'border-amber-400/50 bg-amber-500/10'
                        : subtleSurface
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="flex items-center gap-2">
                        <Wind className="h-4 w-4 text-amber-400" />
                        Solar rollout (12 arrays)
                      </span>
                      <span className="font-mono text-amber-400">{solarPpaPct}% CFE</span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={100}
                      value={solarPpaPct}
                      onChange={(e) => setSolarPpaPct(Number(e.target.value))}
                      aria-label="Solar rollout PPA coverage percentage"
                      className="mt-2.5 w-full accent-amber-400"
                    />
                  </div>

                  {/* Lever 2: Fleet electrification */}
                  <div
                    onClick={() => {
                      setProjectFilterAll(false);
                      setActiveProject('fleet');
                    }}
                    className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                      activeProject === 'fleet'
                        ? 'border-emerald-400/50 bg-emerald-500/10'
                        : subtleSurface
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="flex items-center gap-2">
                        <BatteryCharging className="h-4 w-4 text-emerald-400" />
                        Fleet electrification (8 hubs)
                      </span>
                      <span className="font-mono text-emerald-400">{fleetEvPct}% EV Share</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={100}
                      value={fleetEvPct}
                      onChange={(e) => setFleetEvPct(Number(e.target.value))}
                      aria-label="Fleet electrification EV share percentage"
                      className="mt-2.5 w-full accent-emerald-400"
                    />
                  </div>

                  {/* Lever 3: Supplier audit */}
                  <div
                    onClick={() => {
                      setProjectFilterAll(false);
                      setActiveProject('supplier');
                    }}
                    className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                      activeProject === 'supplier'
                        ? 'border-sky-400/50 bg-sky-500/10'
                        : subtleSurface
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-sky-400" />
                        Supplier audit (5 clusters)
                      </span>
                      <span className="font-mono text-sky-400">{supplierCleanPct}% Primary EPD</span>
                    </div>
                    <input
                      type="range"
                      min={35}
                      max={100}
                      value={supplierCleanPct}
                      onChange={(e) => setSupplierCleanPct(Number(e.target.value))}
                      aria-label="Supplier audit clean mandate percentage"
                      className="mt-2.5 w-full accent-sky-400"
                    />
                  </div>

                  <div className={`rounded-2xl border p-3.5 ${subtleSurface}`}>
                    <p className={`text-[11px] ${mutedText}`}>Projected Annual Portfolio Abatement</p>
                    <p className="mt-1 font-mono text-xl font-bold text-emerald-400">
                      -{formatMass(totalAbatedDynamic)} / yr
                    </p>
                  </div>
                </div>

                {/* Marginal Abatement Curve (MACC) Chart */}
                <div className={`rounded-[26px] border p-5 xl:col-span-2 ${cardSurface}`}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">
                        Marginal Abatement Cost Curve (MACC) — Highlighting {selectedProjectObj.name}
                      </h2>
                      <p className={`text-xs ${mutedText}`}>
                        Bars show annual abatement volume; line shows $/tCO₂e marginal cost (negative = net OPEX savings)
                      </p>
                    </div>
                  </div>

                  <div className="h-[320px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={abatementCurveData} margin={{ top: 12, right: 16, left: -10, bottom: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                        <XAxis dataKey="lever" stroke="#94a3b8" fontSize={10} interval={0} angle={-12} textAnchor="end" />
                        <YAxis yAxisId="left" stroke="#94a3b8" fontSize={11} />
                        <YAxis yAxisId="right" orientation="right" stroke="#fb923c" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: 'rgba(255,255,255,0.14)',
                            borderRadius: '14px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Bar yAxisId="left" dataKey="tonsAbated" name="Abatement Potential (tCO₂e)" radius={[7, 7, 0, 0]}>
                          {abatementCurveData.map((entry) => {
                            const projCfg = PROJECTS.find((p) => p.id === entry.project) ?? PROJECTS[0];
                            const dimmed = !projectFilterAll && entry.project !== activeProject;
                            return (
                              <Cell
                                key={entry.lever}
                                fill={projCfg.hex}
                                fillOpacity={dimmed ? 0.3 : 0.95}
                              />
                            );
                          })}
                        </Bar>
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="costPerTon"
                          name="Marginal Cost ($/tCO₂e)"
                          stroke="#fb923c"
                          strokeWidth={2.5}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              VIEW 5: REPORT — GHG Protocol / CSRD / ISO 21031 Audit Assurance
             ================================================================= */}
          {activeNav === 'report' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {AUDIT_REPORTS.map((rep) => {
                  const isApproved = Boolean(approvedReports[rep.id]);
                  return (
                    <div
                      key={rep.id}
                      className={`flex flex-col justify-between rounded-[26px] border p-5 transition-all ${
                        isApproved
                          ? 'border-emerald-400/40 bg-emerald-500/[0.06]'
                          : cardSurface
                      }`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="rounded-full border border-orange-400/30 bg-orange-500/15 px-3 py-0.5 text-xs font-bold text-orange-400">
                            {rep.framework}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              isApproved
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {isApproved ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Signed & Sealed
                              </>
                            ) : (
                              rep.dueLabel
                            )}
                          </span>
                        </div>

                        <div>
                          <p className={`font-mono text-[11px] ${mutedText}`}>{rep.code}</p>
                          <h3 className="mt-0.5 text-base font-bold leading-snug">{rep.title}</h3>
                          <p className={`mt-1 text-xs ${mutedText}`}>{rep.period}</p>
                        </div>

                        <div className={`space-y-1.5 rounded-2xl border p-3 text-xs ${subtleSurface}`}>
                          <div className="flex justify-between">
                            <span className={mutedText}>Assurance Standard</span>
                            <span className="font-medium">{rep.assuranceLevel}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className={mutedText}>Primary Data Coverage</span>
                            <span className="font-mono font-semibold text-emerald-400">{rep.coveragePct}%</span>
                          </div>
                          <div className="flex justify-between">
                            <span className={mutedText}>Verified Volume</span>
                            <span className="font-mono font-semibold">{formatMass(rep.emissionsVerified)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className={mutedText}>Lead Verifier</span>
                            <span>{rep.auditor}</span>
                          </div>
                        </div>

                        <ul className="space-y-2 text-xs">
                          {rep.highlights.map((hl) => (
                            <li key={hl} className="flex items-start gap-2">
                              <FileCheck2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              <span className={mutedText}>{hl}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-5 flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setApprovedReports((prev) => ({ ...prev, [rep.id]: !prev[rep.id] }));
                            triggerToast(
                              !isApproved
                                ? `${rep.framework} (${rep.code}) cryptographically signed by Ava Patel`
                                : `${rep.framework} reopened for audit review`,
                            );
                          }}
                          className={`flex-1 rounded-xl py-2 text-xs font-semibold transition-all ${
                            isApproved
                              ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                              : 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/25 hover:opacity-95'
                          }`}
                        >
                          {isApproved ? 'Signed by AP ✓' : 'Sign & Attest'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerToast(`Exported ${rep.code} assurance package (XBRL + SHA-256 PDF)`)
                          }
                          title="Export Audit Package"
                          className={`flex h-9 w-9 items-center justify-center rounded-xl border ${subtleSurface} hover:border-orange-400/40`}
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default AuroraCarbonWorkspacePage;
