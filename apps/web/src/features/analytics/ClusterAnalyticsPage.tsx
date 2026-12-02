import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  DollarSign,
  Droplets,
  Flame,
  Gauge,
  Server,
  ShieldCheck,
  Thermometer,
} from 'lucide-react';
import {
  Area,
  AreaChart,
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
import { useThemeStore } from '@/app/store/useThemeStore';
import { TactileStatCard } from '@/components/primitives/TactileStatCard';
import {
  AshraeWaterClass,
  buildGb200CduModbusRegisterSnapshot,
  solveCduSteadyState,
} from '@/engines/cfd/cduLiquidCoolingModel';

const HALL_DONUT = [
  { name: 'Liquid-GB200', kw: 128.4, color: '#22d3ee' },
  { name: 'Hall-B (L-Wing)', kw: 145.2, color: '#ff5d4d' },
  { name: 'Hall-A', kw: 86.4, color: '#10b981' },
  { name: 'Hall-C', kw: 64.8, color: '#a855f7' },
];

const ASHRAE_WATER_CLASSES: Array<{
  id: AshraeWaterClass;
  label: string;
  primarySupplyTempC: number;
  targetSupplyTempC: number;
  modeDesc: string;
}> = [
  {
    id: 'W17',
    label: 'ASHRAE W17 (17°C Chilled)',
    primarySupplyTempC: 14.0,
    targetSupplyTempC: 20.0,
    modeDesc: 'Mechanical Chiller Required · Max Sub-Ambient Margin',
  },
  {
    id: 'W27',
    label: 'ASHRAE W27 (27°C Hybrid)',
    primarySupplyTempC: 22.0,
    targetSupplyTempC: 27.0,
    modeDesc: 'Cooling Tower + Trim Chiller · Standard DLC Loop',
  },
  {
    id: 'W32',
    label: 'ASHRAE W32 (32°C Warm-Water)',
    primarySupplyTempC: 27.5,
    targetSupplyTempC: 32.0,
    modeDesc: 'Chiller-Free Adiabatic Dry-Cooler (92% Year Hours)',
  },
  {
    id: 'W40',
    label: 'ASHRAE W40 (40°C Chiller-Free)',
    primarySupplyTempC: 35.0,
    targetSupplyTempC: 40.0,
    modeDesc: '100% Chiller-Free Dry-Cooler + District Heat Recovery',
  },
];

/**
 * Módulo 03 — Cluster Telemetry & Node Analytics (Ref: 189F90EE Admin Dashboard V2)
 * Inclui o grid 4x2 clássico de 8 KPIs culminando em 99.81% System Uptime + tabela DCGM/Redfish
 * + Painel NVIDIA GB200 NVL72 Direct-to-Chip CDU & Modbus TCP Telemetry (Vol. 11 Cap. 17.5).
 */
export const ClusterAnalyticsPage: React.FC = () => {
  const {
    racks,
    timeseries,
    ambientTempC,
    ambientHumidityPct,
    cduSecondaryFlowLpm,
    setCduParams,
  } = useOpsStore();
  const selectCell = useCFDStore((s) => s.selectCell);
  const loadPreset = useCFDStore((s) => s.loadPreset);
  const setActiveModule = useThemeStore((s) => s.setActiveModule);
  const [selectedHall, setSelectedHall] = useState<string>('ALL');
  const [ashraeWaterClass, setAshraeWaterClass] = useState<AshraeWaterClass>('W32');

  const visibleRacks =
    selectedHall === 'ALL' ? racks : racks.filter((r) => r.hall === selectedHall);

  const gb200Rack = racks.find((r) => r.rackId === 'L-01') ?? racks[0];
  const activeWaterCfg =
    ASHRAE_WATER_CLASSES.find((w) => w.id === ashraeWaterClass) ?? ASHRAE_WATER_CLASSES[2];

  const cduStateInput = {
    itLiquidLoadKw: Number(((gb200Rack?.powerDrawKw ?? 128.4) * 0.85).toFixed(2)),
    primarySupplyTempC: activeWaterCfg.primarySupplyTempC,
    secondaryFlowLpm: cduSecondaryFlowLpm,
    roomAmbientTempC: ambientTempC,
    roomRelativeHumidityPct: ambientHumidityPct,
    hxEffectivenessEpsilon: 0.84,
  };

  const cduPhysics = solveCduSteadyState(cduStateInput, activeWaterCfg.targetSupplyTempC);
  const modbusRegs = buildGb200CduModbusRegisterSnapshot(
    cduStateInput,
    ashraeWaterClass,
    activeWaterCfg.targetSupplyTempC
  );

  const inspectRackInCfd = (row: number, col: number) => {
    loadPreset('dc-hall-b-live', true);
    selectCell(row, col);
    setActiveModule('cfd-studio');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-extrabold">
            Cluster Telemetry &amp; Node Analytics
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Correlação In-Band NVIDIA DCGM Exporter &amp; Out-of-Band DMTF Redfish BMC (Power Cap vs Thermal Throttling).
          </p>
        </div>
        <div className="aether-recessed flex gap-1 p-1 text-xs">
          {['ALL', 'Hall-B (L-Wing)', 'Liquid-GB200', 'Hall-A', 'Hall-C'].map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setSelectedHall(h)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                selectedHall === h
                  ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              {h}
            </button>
          ))}
        </div>
      </div>

      {/* Top Hero Row: Dual Spline + Hall Power Donut (Ref: 189F90EE) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="aether-card p-5 xl:col-span-8">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold">
                Compute Load (kW) vs Cooling Thermal Overhead
              </h2>
              <p className="text-[11px] opacity-65">Stream contínuo DCGM + Kepler eBPF</p>
            </div>
            <span className="font-mono-tabular rounded-full bg-cyan-500/15 px-2.5 py-1 text-xs font-bold text-cyan-400">
              424.8 kW Total
            </span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeseries}>
                <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} stroke="currentColor" opacity={0.5} />
                <YAxis tick={{ fontSize: 11 }} stroke="currentColor" opacity={0.45} />
                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid rgba(148,163,184,0.25)',
                    borderRadius: 12,
                    fontSize: 11,
                  }}
                />
                <Area type="monotone" dataKey="computeLoadKw" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.22} strokeWidth={2.5} />
                <Area type="monotone" dataKey="peakTempC" stroke="#ff5d4d" fill="#ff5d4d" fillOpacity={0.18} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="aether-card flex flex-col justify-between p-5 xl:col-span-4">
          <div>
            <h2 className="font-display text-sm font-bold">Power Distribution by Hall</h2>
            <p className="text-[11px] opacity-65">ASHRAE Class A2 (Air) + W32 (DLC Liquid)</p>
          </div>
          <div className="relative mx-auto my-2 h-44 w-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={HALL_DONUT} dataKey="kw" innerRadius={54} outerRadius={76} paddingAngle={4}>
                  {HALL_DONUT.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-tabular text-lg font-extrabold">424.8</span>
              <span className="text-[10px] opacity-65">kW Load</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {HALL_DONUT.map((d) => (
              <div key={d.name} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                <span className="truncate opacity-80">{d.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Grid 4x2 de 8 KPI Cards Animados (Ref: 189F90EE exact parity ending in 99.81% System Uptime) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TactileStatCard title="Active GPU Clusters" targetValue={11} changePct={9.1} icon={Server} />
        <TactileStatCard title="Thermal Warnings" targetValue={6} changePct={-14.2} icon={AlertTriangle} />
        <TactileStatCard title="Running AI Jobs" targetValue={49} changePct={18.4} icon={Cpu} />
        <TactileStatCard title="Cluster Daily Spend" targetValue={42488} prefix="$" changePct={-4.6} icon={DollarSign} />
        <TactileStatCard title="Provisioned Nodes" targetValue={109} changePct={12.0} icon={Activity} />
        <TactileStatCard title="Throttle Rate" targetValue={2.9} suffix="%" decimals={1} changePct={-0.8} icon={Flame} />
        <TactileStatCard title="Open P1/P2 Tickets" targetValue={4} changePct={-20} icon={Gauge} />
        <TactileStatCard
          title="System Uptime"
          targetValue={99.81}
          suffix="%"
          decimals={2}
          changePct={0.14}
          icon={ShieldCheck}
          highlight="cyan"
        />
      </div>

      {/* Rack-Level DCGM + Redfish Diagnostic Matrix */}
      <div className="aether-card overflow-hidden p-4">
        <h3 className="mb-3 font-display text-sm font-bold">
          GPU Rack Inventory — DCGM Clock Throttle Diagnostics
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider opacity-65">
              <tr>
                <th className="pb-2">Rack</th>
                <th className="pb-2">Hall &amp; Arch</th>
                <th className="pb-2">Util %</th>
                <th className="pb-2">Power / Cap</th>
                <th className="pb-2">Inlet / HBM3e</th>
                <th className="pb-2">SM Clock</th>
                <th className="pb-2">DCGM Throttle Reason</th>
                <th className="pb-2 text-right">CFD Twin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] font-mono-tabular">
              {visibleRacks.map((r) => (
                <tr key={r.rackId} className="hover:bg-[var(--bg-surface-alt)]">
                  <td className="py-2.5 font-bold">{r.rackId}</td>
                  <td className="py-2.5 font-sans">
                    <div className="font-semibold">{r.gpuModel}</div>
                    <div className="text-[10px] opacity-65">{r.hall}</div>
                  </td>
                  <td className="py-2.5">{r.utilizationPct}%</td>
                  <td className="py-2.5">
                    {r.powerDrawKw} / {r.powerCapKw} kW
                  </td>
                  <td className="py-2.5">
                    {r.inletTempC}°C /{' '}
                    <strong className={r.hbmTempC >= 90 ? 'text-rose-400' : 'text-emerald-400'}>
                      {r.hbmTempC}°C
                    </strong>
                  </td>
                  <td className="py-2.5">{r.smClockMhz} MHz</td>
                  <td className="py-2.5 font-sans">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        r.throttleClass === 'CRITICAL_THERMAL_THROTTLE'
                          ? 'bg-rose-500/20 text-rose-400'
                          : r.throttleClass === 'INTENTIONAL_POWER_CAP'
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'bg-emerald-500/20 text-emerald-400'
                      }`}
                    >
                      {r.throttleClass}
                    </span>
                  </td>
                  <td className="py-2.5 text-right font-sans">
                    <button
                      type="button"
                      onClick={() => inspectRackInCfd(r.gridRow, r.gridCol)}
                      className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent)] hover:brightness-110"
                    >
                      Inspect ({r.gridRow},{r.gridCol})
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* NVIDIA GB200 NVL72 Direct-to-Chip CDU & Modbus TCP Telemetry Panel (Vol. 11 Cap. 17.5) */}
      <div className="aether-card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-cyan-400" />
              <h3 className="font-display text-sm font-bold">
                NVIDIA GB200 NVL72 Direct-to-Chip CDU &amp; Modbus TCP Telemetry (Rack L-01 · 132 kW)
              </h3>
            </div>
            <p className="text-[11px] opacity-65">
              Vol. 11 Cap. 17.5 — 72 Blackwell GPUs + 36 Grace CPUs Cold-Plate Loop · Magnus-Tetens Dew-Point Interlock (
              T_dew = {cduPhysics.dewPointC.toFixed(1)}°C, T_min,safe = {cduPhysics.safeMinSupplyTempC.toFixed(1)}°C)
            </p>
          </div>

          {/* ASHRAE Water Class Selector */}
          <div className="aether-recessed flex flex-wrap gap-1 p-1 text-xs">
            {ASHRAE_WATER_CLASSES.map((wc) => (
              <button
                key={wc.id}
                type="button"
                onClick={() => setAshraeWaterClass(wc.id)}
                className={`rounded-lg px-2.5 py-1 font-mono-tabular font-bold transition ${
                  ashraeWaterClass === wc.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                {wc.id} ({wc.targetSupplyTempC}°C)
              </button>
            ))}
          </div>
        </div>

        {/* Mode banner + Secondary Flow LPM Slider */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="aether-recessed flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs lg:col-span-7">
            <div>
              <span className="font-bold text-cyan-400">{activeWaterCfg.label}:</span>{' '}
              <span className="opacity-80">{activeWaterCfg.modeDesc}</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                modbusRegs.reg30001OperationalState === 2
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-rose-500/20 text-rose-400'
              }`}
            >
              {modbusRegs.reg30001OperationalState === 2 ? '2 · RUN_NOMINAL' : '3 · ALARM_INTERLOCK'}
            </span>
          </div>

          <div className="aether-recessed flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-xs lg:col-span-5">
            <div className="flex items-center gap-1.5">
              <Thermometer className="h-3.5 w-3.5 text-cyan-400" />
              <span className="font-semibold">TCS Flow Rate:</span>
            </div>
            <input
              type="range"
              min={110}
              max={220}
              step={5}
              value={cduSecondaryFlowLpm}
              onChange={(e) => setCduParams({ cduSecondaryFlowLpm: Number(e.target.value) })}
              className="h-1.5 w-32 accent-cyan-400"
            />
            <span className="font-mono-tabular font-bold text-cyan-400">
              {cduSecondaryFlowLpm.toFixed(0)} LPM (PG25)
            </span>
          </div>
        </div>

        {/* Modbus TCP Register Map Grid (Registers 30001 -> 40005) */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-9">
          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 30001</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">Op State</div>
            <div
              className={`mt-1 font-mono-tabular text-sm font-extrabold ${
                modbusRegs.reg30001OperationalState === 2 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {modbusRegs.reg30001OperationalState} ({modbusRegs.reg30001OperationalState === 2 ? 'NOMINAL' : 'ALARM'})
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 30003</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">ASHRAE Class</div>
            <div className="mt-1 font-mono-tabular text-sm font-extrabold text-cyan-400">
              W{modbusRegs.reg30003AshraeWaterClassEnum} ({modbusRegs.reg30003AshraeWaterClassEnum}°C)
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 30101</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">TCS Supply</div>
            <div className="mt-1 font-mono-tabular text-sm font-extrabold text-cyan-300">
              {modbusRegs.reg30101TcsSupplyTempC.toFixed(2)} °C
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 30103</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">TCS Return</div>
            <div className="mt-1 font-mono-tabular text-sm font-extrabold text-amber-400">
              {modbusRegs.reg30103TcsReturnTempC.toFixed(2)} °C
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 30105</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">Flow LPM</div>
            <div className="mt-1 font-mono-tabular text-sm font-extrabold">
              {modbusRegs.reg30105TcsFlowLpm.toFixed(1)} LPM
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 30111</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">Cold-Plate ΔP</div>
            <div
              className={`mt-1 font-mono-tabular text-sm font-extrabold ${
                modbusRegs.reg30111ColdPlateDeltaPKpa > 48 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {modbusRegs.reg30111ColdPlateDeltaPKpa.toFixed(2)} kPa
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 30207</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">Heat Rejection</div>
            <div className="mt-1 font-mono-tabular text-sm font-extrabold text-cyan-400">
              {modbusRegs.reg30207HeatRejectionKw.toFixed(1)} kW
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 40001</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">TCS Setpoint</div>
            <div className="mt-1 font-mono-tabular text-sm font-extrabold">
              {modbusRegs.reg40001TcsSupplySetpointC.toFixed(2)} °C
            </div>
          </div>

          <div className="aether-recessed rounded-xl p-2.5">
            <div className="font-mono-tabular text-[10px] opacity-60">REG 40005</div>
            <div className="mt-0.5 text-[11px] font-semibold opacity-80">FWS Valve %</div>
            <div className="mt-1 font-mono-tabular text-sm font-extrabold text-emerald-400">
              {modbusRegs.reg40005FwsValveOpeningPct.toFixed(1)}%
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
