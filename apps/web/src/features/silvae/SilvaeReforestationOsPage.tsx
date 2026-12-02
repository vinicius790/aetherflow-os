import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Cpu,
  Droplets,
  Flame,
  Layers,
  LayoutGrid,
  Leaf,
  MapPin,
  MessageSquare,
  Satellite,
  Search,
  ShieldCheck,
  Sprout,
  Trees,
  Users,
} from 'lucide-react';
import {
  computeCanadianForestFwi,
  computeChave2014VerraCarbon,
  computeDataCenterNetZeroOffset,
  computeFao56PenmanMonteithIrrigation,
  computeSentinel2SpectralIndices,
} from '@/engines/eco/silvaeGeoCarbonEngine';

type MapLayerId = 'NDVI' | 'SURVIVAL' | 'CARBON' | 'FIRE_RISK';
type SilvaeLeftNavId =
  | 'Overview'
  | 'Plots'
  | 'Canopy'
  | 'Field teams'
  | 'Messages'
  | 'Credits';

interface ForestPlotRecord {
  id: string;
  label: string;
  systemType: 'Native mix' | 'Agroforestry' | 'Riparian buffer';
  areaHa: number;
  speciesCount: number;
  plantedYear: number;
  survivalPct: number;
  survivalDeltaMonthPct: number;
  treesToReplant: number;
  soilMoisturePct: number;
  dbhCm: number;
  heightM: number;
  woodDensity: number;
  polygonPoints: string;
  badgePos: { x: number; y: number };
  bands: {
    b02Blue: number;
    b03Green: number;
    b04Red: number;
    b08Nir: number;
    b8aNarrowNir: number;
    b11Swir1: number;
    b12Swir2: number;
  };
}

const SILVAE_PLOTS: ForestPlotRecord[] = [
  {
    id: 'plot-07',
    label: 'Plot 07',
    systemType: 'Native mix',
    areaHa: 18,
    speciesCount: 42,
    plantedYear: 2025,
    survivalPct: 82,
    survivalDeltaMonthPct: 4,
    treesToReplant: 1240,
    soilMoisturePct: 19,
    dbhCm: 6.8,
    heightM: 4.2,
    woodDensity: 0.62,
    polygonPoints: '190,145 360,115 415,245 225,280',
    badgePos: { x: 255, y: 215 },
    bands: {
      b02Blue: 0.06,
      b03Green: 0.09,
      b04Red: 0.13,
      b08Nir: 0.31,
      b8aNarrowNir: 0.32,
      b11Swir1: 0.28,
      b12Swir2: 0.22,
    },
  },
  {
    id: 'plot-05',
    label: 'Plot 05',
    systemType: 'Native mix',
    areaHa: 44,
    speciesCount: 58,
    plantedYear: 2023,
    survivalPct: 95,
    survivalDeltaMonthPct: 2,
    treesToReplant: 210,
    soilMoisturePct: 31,
    dbhCm: 14.2,
    heightM: 9.8,
    woodDensity: 0.66,
    polygonPoints: '420,55 620,40 650,155 445,175',
    badgePos: { x: 525, y: 105 },
    bands: {
      b02Blue: 0.03,
      b03Green: 0.06,
      b04Red: 0.05,
      b08Nir: 0.48,
      b8aNarrowNir: 0.5,
      b11Swir1: 0.19,
      b12Swir2: 0.11,
    },
  },
  {
    id: 'plot-08',
    label: 'Plot 08',
    systemType: 'Riparian buffer',
    areaHa: 32,
    speciesCount: 36,
    plantedYear: 2024,
    survivalPct: 93,
    survivalDeltaMonthPct: 3,
    treesToReplant: 340,
    soilMoisturePct: 34,
    dbhCm: 11.4,
    heightM: 7.6,
    woodDensity: 0.59,
    polygonPoints: '455,205 675,180 700,305 480,320',
    badgePos: { x: 560, y: 265 },
    bands: {
      b02Blue: 0.03,
      b03Green: 0.06,
      b04Red: 0.06,
      b08Nir: 0.44,
      b8aNarrowNir: 0.46,
      b11Swir1: 0.18,
      b12Swir2: 0.1,
    },
  },
];

const MONTHLY_CARBON_CREDITS_KT = [
  { month: 'Jan', tco2e: 2.4 },
  { month: 'Feb', tco2e: 2.9 },
  { month: 'Mar', tco2e: 4.2, highlight: true },
  { month: 'Apr', tco2e: 3.1 },
  { month: 'May', tco2e: 2.7 },
  { month: 'Jun', tco2e: 3.5 },
  { month: 'Jul', tco2e: 3.8 },
  { month: 'Aug', tco2e: 3.3 },
  { month: 'Sep', tco2e: 4.0 },
  { month: 'Oct', tco2e: 3.6 },
  { month: 'Nov', tco2e: 3.9 },
  { month: 'Dec', tco2e: 4.5 },
];

const LEFT_NAV_ITEMS: { id: SilvaeLeftNavId; icon: React.ComponentType<{ className?: string }>; badge?: string }[] = [
  { id: 'Overview', icon: LayoutGrid },
  { id: 'Plots', icon: MapPin, badge: '3' },
  { id: 'Canopy', icon: Layers },
  { id: 'Field teams', icon: Users, badge: '2' },
  { id: 'Messages', icon: MessageSquare, badge: '3' },
  { id: 'Credits', icon: Award },
];

export const SilvaeReforestationOsPage: React.FC = () => {
  const [activeLayer, setActiveLayer] = useState<MapLayerId>('NDVI');
  const [activeLeftNav, setActiveLeftNav] = useState<SilvaeLeftNavId>('Overview');
  const [selectedPlotId, setSelectedPlotId] = useState<string>('plot-07');
  const [irrigatingPlot07, setIrrigatingPlot07] = useState<boolean>(false);
  const [activeDripLines, setActiveDripLines] = useState<number>(3);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dcItPowerKw, setDcItPowerKw] = useState<number>(11500);
  const [selectedSpectralCode, setSelectedSpectralCode] = useState<
    'NDVI' | 'NDMI' | 'EVI' | 'EVI2' | 'SAVI' | 'NBR'
  >('NDVI');

  const selectedPlot = useMemo(
    () => SILVAE_PLOTS.find((p) => p.id === selectedPlotId) ?? SILVAE_PLOTS[0],
    [selectedPlotId]
  );

  const effectiveBands = useMemo(() => {
    if (selectedPlot.id === 'plot-07' && irrigatingPlot07) {
      return {
        ...selectedPlot.bands,
        b04Red: 0.09,
        b08Nir: 0.39,
        b11Swir1: 0.21,
      };
    }
    return selectedPlot.bands;
  }, [selectedPlot, irrigatingPlot07]);

  const spectral = useMemo(
    () => computeSentinel2SpectralIndices(effectiveBands),
    [effectiveBands]
  );

  const effectiveSoilMoisture =
    selectedPlot.id === 'plot-07' && irrigatingPlot07
      ? 28
      : selectedPlot.soilMoisturePct;

  const fao56 = useMemo(
    () =>
      computeFao56PenmanMonteithIrrigation({
        tempMeanC: 29.4,
        relHumidityPct: 38,
        wind2mMs: 3.1,
        netRadiationMjM2Day: 19.8,
        ndvi: spectral.ndvi,
        soilMoistureVolPct: effectiveSoilMoisture,
        areaHa: selectedPlot.areaHa,
        activeDripLines,
        totalDripLines: 4,
      }),
    [spectral.ndvi, effectiveSoilMoisture, selectedPlot.areaHa, activeDripLines]
  );

  const plotCarbon = useMemo(
    () =>
      computeChave2014VerraCarbon({
        plotId: selectedPlot.id,
        areaHa: selectedPlot.areaHa,
        treesPerHa: 1660,
        survivalRatePct: selectedPlot.survivalPct,
        meanWoodDensityGcm3: selectedPlot.woodDensity,
        meanDbhCm: selectedPlot.dbhCm,
        meanHeightM: selectedPlot.heightM,
      }),
    [selectedPlot]
  );

  const fireWeather = useMemo(
    () =>
      computeCanadianForestFwi({
        tempC: 31.0,
        relHumidityPct: irrigatingPlot07 ? 52 : 34,
        windKmh: 16,
        rain24hMm: 0.0,
        prevFfmc: 89.5,
        prevDmc: 46.0,
        prevDc: 310.0,
      }),
    [irrigatingPlot07]
  );

  const netZeroCoupling = useMemo(
    () =>
      computeDataCenterNetZeroOffset({
        dcItPowerKw,
        pue: 1.14,
        gridIntensityGco2Kwh: 385,
        totalRestoredAreaHa: 840,
        monthlyIssuedVcuTonnes: irrigatingPlot07 ? 4280 : 4200,
      }),
    [dcItPowerKw, irrigatingPlot07]
  );

  const handleLeftNavSelect = (navId: SilvaeLeftNavId) => {
    setActiveLeftNav(navId);
    if (navId === 'Canopy') setActiveLayer('NDVI');
    if (navId === 'Plots') setActiveLayer('SURVIVAL');
    if (navId === 'Credits') setActiveLayer('CARBON');
  };

  const spectralItems: {
    code: 'NDVI' | 'NDMI' | 'EVI' | 'EVI2' | 'SAVI' | 'NBR';
    label: string;
    value: number;
    formula: string;
  }[] = [
    {
      code: 'NDVI',
      label: 'Normalized Diff. Vegetation',
      value: spectral.ndvi,
      formula: '(B08 - B04) / (B08 + B04)',
    },
    {
      code: 'NDMI',
      label: 'Canopy Moisture Index',
      value: spectral.ndmi,
      formula: '(B08 - B11) / (B08 + B11)',
    },
    {
      code: 'EVI',
      label: 'Enhanced Vegetation Index',
      value: spectral.evi,
      formula: '2.5*(B08-B04)/(B08+6*B04-7.5*B02+1)',
    },
    {
      code: 'EVI2',
      label: '2-Band Enhanced Vegetation',
      value: spectral.evi2,
      formula: '2.5*(B08-B04)/(B08+2.4*B04+1)',
    },
    {
      code: 'SAVI',
      label: 'Soil-Adjusted Vegetation',
      value: spectral.savi,
      formula: '1.5*(B08-B04)/(B08+B04+0.5)',
    },
    {
      code: 'NBR',
      label: 'Normalized Burn Ratio',
      value: spectral.nbr,
      formula: '(B08 - B12) / (B08 + B12)',
    },
  ];

  const fwiComponents = [
    { code: 'FFMC', label: 'Fine Fuel Moisture', val: fireWeather.ffmc, max: 101 },
    { code: 'DMC', label: 'Duff Moisture Code', val: fireWeather.dmc, max: 120 },
    { code: 'DC', label: 'Drought Code', val: fireWeather.dc, max: 500 },
    { code: 'ISI', label: 'Initial Spread Index', val: fireWeather.isi, max: 35 },
    { code: 'BUI', label: 'Buildup Index', val: fireWeather.bui, max: 150 },
    { code: 'FWI', label: 'Fire Weather Index', val: fireWeather.fwi, max: 50 },
    { code: 'DSR', label: 'Daily Severity Rating', val: fireWeather.dsr, max: 25 },
  ];

  const activeSpectralDetail =
    spectralItems.find((item) => item.code === selectedSpectralCode) ?? spectralItems[0];

  return (
    <section
      aria-label="Silvae Reforestation & Carbon Offset OS (Ref 789D8A74)"
      className="grid grid-cols-1 gap-4 rounded-3xl border border-lime-400/20 bg-[#0A140E] p-4 text-emerald-50 shadow-2xl xl:grid-cols-12"
    >
      <div className="flex flex-col gap-4 xl:col-span-8">
        {/* SATELLITE VIEWPORT WITH FLOATING LEFT GLASS MINI-NAVIGATION PILL MENU */}
        <div className="relative min-h-[430px] overflow-hidden rounded-3xl border border-lime-400/20 bg-gradient-to-br from-[#0F2417] via-[#132E1D] to-[#09150E] p-4">
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 rounded-2xl border border-lime-400/30 bg-black/50 px-3.5 py-2 backdrop-blur-md">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lime-400 text-xs font-bold text-[#0A140E]">
                  e
                </span>
                <span className="text-base font-semibold tracking-tight text-white">
                  Silvae.
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/45 px-3.5 py-2 text-xs text-emerald-100/80 backdrop-blur-md">
                <Search className="h-3.5 w-3.5 text-lime-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search plots, species, teams..."
                  className="w-48 bg-transparent text-xs text-white placeholder:text-emerald-200/50 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-black/55 p-1.5 backdrop-blur-md">
              {(['NDVI', 'SURVIVAL', 'CARBON', 'FIRE_RISK'] as MapLayerId[]).map((layer) => (
                <button
                  key={layer}
                  type="button"
                  onClick={() => setActiveLayer(layer)}
                  className={`rounded-xl px-3 py-1.5 font-mono text-xs font-medium transition-all ${
                    activeLayer === layer
                      ? 'bg-lime-400 text-[#0A140E] shadow-md'
                      : 'text-emerald-100/75 hover:bg-white/10'
                  }`}
                >
                  {layer === 'FIRE_RISK' ? 'Fire risk' : layer}
                </button>
              ))}
            </div>
          </div>

          {/* Floating Left Glass Mini-Navigation Pill Menu (Ref 789D8A74) */}
          <nav
            aria-label="Silvae Viewport Navigation"
            className="absolute left-4 top-20 z-20 flex w-36 flex-col gap-1 rounded-2xl border border-white/15 bg-[#0A160F]/85 p-1.5 shadow-2xl backdrop-blur-xl"
          >
            {LEFT_NAV_ITEMS.map((item) => {
              const IconComp = item.icon;
              const isActive = activeLeftNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLeftNavSelect(item.id)}
                  className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-lime-400 text-[#0A140E] font-semibold shadow-sm'
                      : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <IconComp className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.id}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                        isActive
                          ? 'bg-[#0A140E]/20 text-[#0A140E]'
                          : 'bg-lime-400/20 text-lime-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Active Sub-View Status Pill */}
          <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2 rounded-2xl border border-lime-400/25 bg-black/65 px-3 py-1.5 font-mono text-[11px] text-emerald-100 backdrop-blur-md">
            <Satellite className="h-3.5 w-3.5 text-lime-400" />
            <span>View: {activeLeftNav}</span>
            <span className="text-emerald-400/60">·</span>
            <span className="text-lime-300">Sentinel-2 L2A 10m</span>
          </div>

          <svg
            viewBox="0 0 760 340"
            className="mt-2 h-[335px] w-full select-none rounded-2xl"
            role="img"
            aria-label="Mapa de Talhões Florestais Sentinel-2"
          >
            <defs>
              <pattern id="canopy-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="6" cy="6" r="2.2" fill="rgba(163, 230, 53, 0.14)" />
                <circle cx="18" cy="16" r="2.6" fill="rgba(74, 222, 128, 0.12)" />
              </pattern>
            </defs>
            <rect width="760" height="340" fill="url(#canopy-grid)" />

            <path
              d="M 40 290 Q 260 200 430 180 T 730 95"
              fill="none"
              stroke="rgba(217, 249, 157, 0.18)"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {SILVAE_PLOTS.filter((plot) =>
              searchQuery.trim() === ''
                ? true
                : plot.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  plot.systemType.toLowerCase().includes(searchQuery.toLowerCase())
            ).map((plot) => {
              const isSelected = plot.id === selectedPlot.id;
              const isStressed = plot.id === 'plot-07' && !irrigatingPlot07;
              const strokeColor = isStressed
                ? '#FACC15'
                : isSelected
                  ? '#A3E635'
                  : 'rgba(163, 230, 53, 0.45)';
              const fillColor =
                activeLayer === 'FIRE_RISK' && isStressed
                  ? 'rgba(249, 115, 22, 0.24)'
                  : isStressed
                    ? 'rgba(250, 204, 21, 0.18)'
                    : 'rgba(163, 230, 53, 0.14)';

              return (
                <g
                  key={plot.id}
                  onClick={() => setSelectedPlotId(plot.id)}
                  className="cursor-pointer transition-opacity hover:opacity-95"
                >
                  <polygon
                    points={plot.polygonPoints}
                    fill={fillColor}
                    stroke={strokeColor}
                    strokeWidth={isSelected ? 2.8 : 1.6}
                    strokeDasharray={isStressed ? '6 3' : undefined}
                  />
                  <g transform={`translate(${plot.badgePos.x}, ${plot.badgePos.y})`}>
                    <rect
                      x="-58"
                      y="-14"
                      width="116"
                      height="26"
                      rx="13"
                      fill={isStressed ? '#EAB308' : '#132A1C'}
                      stroke={strokeColor}
                      strokeWidth="1.4"
                    />
                    <text
                      x="0"
                      y="3"
                      textAnchor="middle"
                      fill={isStressed ? '#0A140E' : '#ECFDF5'}
                      fontSize="11"
                      fontWeight="700"
                    >
                      {plot.label} ·{' '}
                      {isStressed
                        ? 'Stressed'
                        : irrigatingPlot07 && plot.id === 'plot-07'
                          ? 'Irrigating'
                          : 'Healthy'}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>

          {/* Floating Plot Telemetry Card */}
          <div className="absolute bottom-4 right-4 z-20 w-80 rounded-3xl border border-lime-400/35 bg-[#0C1A12]/90 p-4 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                {irrigatingPlot07 ? '💧 Drip Active · FAO-56' : '⚠️ Low vigor'}
              </span>
              <span className="font-mono text-[11px] text-emerald-200/70">
                Sentinel-2 {activeLayer}
              </span>
            </div>

            <h3 className="mt-2 text-base font-semibold text-white">
              {selectedPlot.label} - {selectedPlot.systemType}
            </h3>
            <p className="text-xs text-emerald-200/70">
              {selectedPlot.areaHa} ha · {selectedPlot.speciesCount} species · Planted{' '}
              {selectedPlot.plantedYear}
            </p>

            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-lime-300">
                {selectedPlot.survivalPct}% survival
              </span>
              <span className="font-mono text-xs text-emerald-300">
                +{selectedPlot.survivalDeltaMonthPct}% this month
              </span>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-2 font-mono text-[11px]">
              <div>
                <div className="text-emerald-200/60">NDVI</div>
                <div className="font-bold text-white">{spectral.ndvi.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-emerald-200/60">Soil</div>
                <div className="font-bold text-amber-300">{effectiveSoilMoisture}%</div>
              </div>
              <div>
                <div className="text-emerald-200/60">Replant</div>
                <div className="font-bold text-white">
                  {selectedPlot.treesToReplant.toLocaleString()}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIrrigatingPlot07((v) => !v)}
              className={`mt-3 flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-semibold transition-all ${
                irrigatingPlot07
                  ? 'border border-lime-400/50 bg-lime-400/20 text-lime-200'
                  : 'bg-lime-400 text-[#0A140E] shadow-lg hover:bg-lime-300'
              }`}
            >
              <Droplets className="h-4 w-4" />
              <span>
                {irrigatingPlot07
                  ? `Team 2 · Irrigating now (${fao56.netIrrigationRequiredMm} mm)`
                  : 'Start irrigation'}
              </span>
            </button>
          </div>
        </div>

        {/* ROW 2: FOREST MIX & CARBON CREDITS */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#102016] p-5">
            <div>
              <h3 className="text-base font-semibold text-white">Forest Mix</h3>
              <p className="text-xs text-emerald-200/65">Restored area by system</p>
            </div>

            <div className="my-4 flex items-center justify-between gap-4">
              <div className="relative flex h-32 w-32 items-center justify-center rounded-full border-8 border-lime-400/85 shadow-inner">
                <div className="flex flex-col items-center">
                  <span className="text-2xl font-bold text-white">840</span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-200/70">
                    HECTARES
                  </span>
                </div>
              </div>

              <div className="flex flex-1 flex-col gap-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-emerald-100">
                    <span className="h-2.5 w-2.5 rounded-full bg-lime-400" />
                    Native forest
                  </span>
                  <span className="font-mono text-sm font-bold text-white">48%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-emerald-100">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    Agroforestry
                  </span>
                  <span className="font-mono text-sm font-bold text-white">32%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-emerald-100">
                    <span className="h-2.5 w-2.5 rounded-full bg-teal-500" />
                    Riparian buffer
                  </span>
                  <span className="font-mono text-sm font-bold text-white">20%</span>
                </div>
              </div>
            </div>

            <div className="border-t border-white/10 pt-2.5 font-mono text-[11px] text-emerald-200/75">
              Chave et al. (2014) Plot Est.:{' '}
              <strong className="text-lime-300">
                {plotCarbon.netIssuableVcuTonnes.toLocaleString()} tCO2e
              </strong>{' '}
              (Verra VM0047 v1.1)
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#102016] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-white">Carbon Credits</h3>
                <p className="text-xs text-emerald-200/65">
                  Credits issued per month, next 12
                </p>
              </div>
              <span className="rounded-xl bg-lime-400/20 px-2.5 py-1 font-mono text-xs font-semibold text-lime-300">
                Mar · 4.2k tCO2e
              </span>
            </div>

            <div className="mt-4 flex h-32 items-end justify-between gap-1.5 pt-4">
              {MONTHLY_CARBON_CREDITS_KT.map((bar) => {
                const heightPct = Math.round((bar.tco2e / 5.0) * 100);
                return (
                  <div key={bar.month} className="flex flex-1 flex-col items-center gap-1.5">
                    <div className="flex h-24 w-full items-end justify-center">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-2.5 rounded-full transition-all ${
                          bar.highlight
                            ? 'bg-lime-400 shadow-[0_0_12px_rgba(163,230,53,0.8)]'
                            : 'bg-emerald-500/40 hover:bg-lime-400/70'
                        }`}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-emerald-200/65">
                      {bar.month}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2.5 font-mono text-[11px] text-emerald-200/75">
              <span>Canadian FWI: {fireWeather.fwi} ({fireWeather.dangerClass})</span>
              <span className="text-lime-300">
                GreenOps SCI Offset: {netZeroCoupling.sciOffsetCoveragePct}%
              </span>
            </div>
          </div>
        </div>

        {/* ROW 3: INTERACTIVE SPECTRAL BAND TELEMETRY INSPECTOR (6 INDICES) & CANADIAN FWI (7 COMPONENTS) */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Sentinel-2 L2A Multispectral Inspector */}
          <div className="flex flex-col justify-between rounded-3xl border border-lime-400/20 bg-[#0E1D14] p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-lime-400" />
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Sentinel-2 L2A Spectral Inspector
                  </h3>
                  <p className="text-[11px] text-emerald-200/65">
                    {selectedPlot.label} · Vigor: {spectral.vigorClass}
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-lime-400/30 bg-lime-400/10 px-2 py-0.5 font-mono text-[10px] text-lime-300">
                {activeSpectralDetail.code}: {activeSpectralDetail.value.toFixed(3)}
              </span>
            </div>

            <div className="my-3 grid grid-cols-3 gap-2">
              {spectralItems.map((idx) => {
                const isSelected = idx.code === selectedSpectralCode;
                return (
                  <button
                    key={idx.code}
                    type="button"
                    onClick={() => setSelectedSpectralCode(idx.code)}
                    className={`flex flex-col rounded-2xl border p-2.5 text-left transition-all ${
                      isSelected
                        ? 'border-lime-400 bg-lime-400/15 shadow-md'
                        : 'border-white/10 bg-black/35 hover:border-lime-400/40'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-bold text-lime-300">
                      {idx.code}
                    </span>
                    <span className="mt-0.5 font-mono text-base font-bold text-white">
                      {idx.value.toFixed(3)}
                    </span>
                    <span className="mt-0.5 truncate text-[10px] text-emerald-200/60">
                      {idx.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-2.5 font-mono text-[11px] text-emerald-200/75">
              <span>Eq: {activeSpectralDetail.formula}</span>
              <span>
                B08:{effectiveBands.b08Nir} · B11:{effectiveBands.b11Swir1}
              </span>
            </div>
          </div>

          {/* Canadian Forest Fire Weather Index (Van Wagner 1987) 7 Components */}
          <div className="flex flex-col justify-between rounded-3xl border border-amber-400/20 bg-[#0E1D14] p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-400" />
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Canadian FWI Fire Telemetry
                  </h3>
                  <p className="text-[11px] text-emerald-200/65">
                    Van Wagner (1987) · 6 Codes + DSR Severity
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                {fireWeather.dangerClass}
              </span>
            </div>

            <div className="my-3 grid grid-cols-4 gap-2">
              {fwiComponents.map((comp) => {
                const ratioPct = Math.min(100, Math.round((comp.val / comp.max) * 100));
                return (
                  <div
                    key={comp.code}
                    className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/35 p-2"
                  >
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-bold text-amber-300">{comp.code}</span>
                      <span className="text-emerald-200/60">{ratioPct}%</span>
                    </div>
                    <div className="my-1 font-mono text-sm font-bold text-white">
                      {comp.val}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        style={{ width: `${ratioPct}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-lime-400 via-amber-400 to-orange-500"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-2.5 font-mono text-[11px] text-emerald-200/75">
              <span>Temp: 31.0°C · Wind: 16 km/h</span>
              <span className="text-lime-300">
                RH: {irrigatingPlot07 ? '52% (Drip Microclimate)' : '34% (Dry)'}
              </span>
            </div>
          </div>
        </div>

        {/* ROW 4: DATA CENTER GREENOPS ISO/IEC 21031:2024 SCI NET-ZERO COUPLING BANNER */}
        <div className="rounded-3xl border border-lime-400/30 bg-gradient-to-r from-[#0D2115] via-[#122B1B] to-[#0D2115] p-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime-400/20 text-lime-300">
                <Cpu className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    Data Center GreenOps ISO/IEC 21031:2024 SCI Net-Zero Coupling
                  </h3>
                  <span className="flex items-center gap-1 rounded-full bg-lime-400/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-lime-300">
                    <ShieldCheck className="h-3 w-3" />
                    {netZeroCoupling.iso21031Status}
                  </span>
                </div>
                <p className="text-xs text-emerald-200/70">
                  Real-time Scope 2 datacenter operational carbon offset via Verra VM0047 VCU retirement
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/40 px-3 py-1.5 font-mono text-xs">
              <span className="text-emerald-200/70">DC IT Load:</span>
              {[9500, 11500, 14000].map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => setDcItPowerKw(kw)}
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition-all ${
                    dcItPowerKw === kw
                      ? 'bg-lime-400 text-[#0A140E]'
                      : 'text-emerald-100/70 hover:bg-white/10'
                  }`}
                >
                  {(kw / 1000).toFixed(1)} MW
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
              <div className="font-mono text-[10px] uppercase text-emerald-200/60">
                SCI Offset Coverage
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-lime-300">
                {netZeroCoupling.sciOffsetCoveragePct}%
              </div>
              <div className="font-mono text-[10px] text-emerald-200/60">
                PUE 1.14 · {netZeroCoupling.dcMonthlyEnergyMwh.toLocaleString()} MWh/mo
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
              <div className="font-mono text-[10px] uppercase text-emerald-200/60">
                Net Carbon Balance
              </div>
              <div
                className={`mt-1 font-mono text-lg font-bold ${
                  netZeroCoupling.netCarbonBalanceTonnesMonth >= 0
                    ? 'text-lime-300'
                    : 'text-amber-300'
                }`}
              >
                {netZeroCoupling.netCarbonBalanceTonnesMonth >= 0 ? '+' : ''}
                {netZeroCoupling.netCarbonBalanceTonnesMonth} tCO2e/mo
              </div>
              <div className="font-mono text-[10px] text-emerald-200/60">
                Scope 2: {netZeroCoupling.dcMonthlyScope2EmissionsTonnes} tCO2e
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
              <div className="font-mono text-[10px] uppercase text-emerald-200/60">
                Tree Equivalence
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-white">
                {netZeroCoupling.matureTreeEquivalenceCount.toLocaleString()}
              </div>
              <div className="font-mono text-[10px] text-emerald-200/60">
                Active native trees absorbing
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
              <div className="font-mono text-[10px] uppercase text-emerald-200/60">
                100% Parity Footprint
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-300">
                {netZeroCoupling.hectaresRequiredFor100Pct} ha
              </div>
              <div className="font-mono text-[10px] text-emerald-200/60">
                Of 840 ha restored reserve
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: RESTORATION OVERVIEW, FIELD ORDER FO-0712 & MESSAGES */}
      <aside className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-[#0F1F15] p-5 xl:col-span-4">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">Restoration Overview</h2>
              <p className="text-xs text-emerald-200/65">dMRV Telemetry & Field Dispatch</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-lime-400 font-mono text-xs font-bold text-[#0A140E]">
                MC
              </span>
              <div className="text-xs">
                <div className="font-semibold text-white">Marina C.</div>
                <div className="text-[10px] text-emerald-200/65">Restoration lead</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <div className="flex items-center justify-between text-xs text-emerald-200/75">
                <span>CO2 captured</span>
                <Leaf className="h-3.5 w-3.5 text-lime-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-white">
                  {irrigatingPlot07 ? '12.8' : '12.5'} <small className="text-xs">kt</small>
                </span>
                <span className="rounded-full bg-lime-400/20 px-2 py-0.5 font-mono text-[10px] text-lime-300">
                  On track
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <div className="flex items-center justify-between text-xs text-emerald-200/75">
                <span>Teams in the field</span>
                <Users className="h-3.5 w-3.5 text-lime-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-white">
                  {irrigatingPlot07 ? '3' : '2'}
                </span>
                <span className="rounded-full bg-lime-400/20 px-2 py-0.5 font-mono text-[10px] text-lime-300">
                  {irrigatingPlot07 ? '+1 sent' : '2 out'}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <div className="flex items-center justify-between text-xs text-emerald-200/75">
                <span>Planted today</span>
                <Sprout className="h-3.5 w-3.5 text-lime-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-white">
                  {irrigatingPlot07 ? '1,860' : '1,480'}
                </span>
                <span className="rounded-full bg-lime-400/20 px-2 py-0.5 font-mono text-[10px] text-lime-300">
                  Rising
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <div className="flex items-center justify-between text-xs text-emerald-200/75">
                <span>Survival rate</span>
                <Trees className="h-3.5 w-3.5 text-lime-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-lime-300">91%</span>
                <span className="font-mono text-[10px] text-emerald-200/70">ALL PLOTS</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-lime-400/25 bg-black/45 p-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono text-[11px] text-emerald-200/65">
                  Field order FO-0712
                </span>
                <h4 className="text-sm font-semibold text-white">
                  Plot 07 · Drip line · Team 2
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-800 font-mono text-[11px] font-bold text-lime-300">
                  AS
                </span>
                <div className="text-[11px]">
                  <div className="text-emerald-200/60">Field lead</div>
                  <div className="font-semibold text-white">Ana Souza</div>
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between font-mono text-xs">
              <span>Lines running {activeDripLines}/4</span>
              <span className="font-bold text-lime-300">
                {Math.round((activeDripLines / 4) * 100)}%
              </span>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((lineIdx) => (
                <button
                  key={lineIdx}
                  type="button"
                  onClick={() => setActiveDripLines(lineIdx)}
                  className={`h-5 rounded-lg transition-all ${
                    lineIdx <= activeDripLines
                      ? 'bg-lime-400 shadow-[0_0_10px_rgba(163,230,53,0.5)]'
                      : 'bg-white/10 hover:bg-white/20'
                  }`}
                  aria-label={`Linha de gotejamento ${lineIdx}`}
                />
              ))}
            </div>

            <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] text-emerald-200/70">
              <span>ET0: {fao56.et0MmDay} mm/d</span>
              <span>Ks: {fao56.ksWaterStress}</span>
              <span>Vol: {fao56.totalVolumeM3} m³</span>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-white">Recent Messages</h4>
              <span className="font-mono text-xs text-lime-300">View all</span>
            </div>

            {[
              {
                badge: 'T2',
                author: 'Team 2',
                text: 'Drip irrigation running on Plot 07',
                time: 'now',
              },
              {
                badge: 'AS',
                author: 'Ana Souza',
                text: 'Plot 07 seedlings are stressed, water first',
                time: '1h',
              },
              {
                badge: 'WS',
                author: 'Weather station',
                text: 'No rain for 9 days, irrigate before noon',
                time: '3h',
              },
            ].map((msg) => (
              <div
                key={msg.author}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/35 p-3"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime-400/20 font-mono text-xs font-bold text-lime-300">
                    {msg.badge}
                  </span>
                  <div className="text-xs">
                    <div className="font-semibold text-white">{msg.author}</div>
                    <div className="text-emerald-200/75">{msg.text}</div>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-emerald-200/60">{msg.time}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </section>
  );
};
