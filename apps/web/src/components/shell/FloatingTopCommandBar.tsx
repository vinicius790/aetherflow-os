import React from 'react';
import {
  Bot,
  Command,
  Palette,
  Volume2,
  VolumeX,
  Plus,
  Sparkles,
  Flame,
} from 'lucide-react';
import { ThemeMode, WorkspaceModuleId } from '@aether/shared-types';
import { useThemeStore } from '@/app/store/useThemeStore';
import { useOpsStore } from '@/app/store/useOpsStore';
import { useCFDStore } from '@/app/store/useCFDStore';

const THEMES: Array<{ id: ThemeMode; label: string; dot: string }> = [
  { id: 'skeuo-atelier', label: 'Skeuo', dot: '#10b981' },
  { id: 'v29-pearl', label: 'V29 Coral', dot: '#ff5d4d' },
  { id: 'oceanic-glass', label: 'Oceanic', dot: '#22d3ee' },
  { id: 'smoked-glass-v43', label: 'Glassy v43', dot: '#e11d48' },
  { id: 'forest-canopy-os', label: 'Silvae OS', dot: '#a3e635' },
  { id: 'rosewood-v60', label: 'V60 Rose', dot: '#9e3b5d' },
  { id: 'spatial-vision-v57', label: 'Spatial V57', dot: '#38bdf8' },
  { id: 'crew-cobalt-hr', label: 'Crew 3D', dot: '#facc15' },
  { id: 'aurora-carbon-v10', label: 'Aurora V10', dot: '#34d399' },
  { id: 'switchboard-violet-ai', label: 'Switchboard', dot: '#a855f7' },
  { id: 'kanbo-cream-lavender', label: 'Kanbo', dot: '#8b5cf6' },
];

export const FloatingTopCommandBar: React.FC = () => {
  const {
    theme,
    setTheme,
    setActiveModule,
    commandPaletteOpen,
    setCommandPaletteOpen,
    sonificationEnabled,
    toggleSonification,
  } = useThemeStore();
  const racks = useOpsStore((s) => s.racks);
  const residualL2 = useCFDStore((s) => s.residualL2);
  const hotRack = racks.reduce((best, r) => (r.hbmTempC > best.hbmTempC ? r : best), racks[0]);

  const quickCommands: Array<{ label: string; hint: string; action: () => void }> = [
    { label: 'Abrir CFD Digital Twin Studio', hint: 'Módulo 02', action: () => setActiveModule('cfd-studio') },
    { label: 'Carregar Preset L-Shape Plate (1FB67001)', hint: 'Laplace 2D', action: () => { useCFDStore.getState().loadPreset('l-shape-conduction'); setActiveModule('cfd-studio'); } },
    { label: 'Carregar Preset Cavity Double Slip (1CE1F232)', hint: 'Upwind 2*D', action: () => { useCFDStore.getState().loadPreset('cavity-double-slip'); setActiveModule('cfd-studio'); } },
    { label: 'Carregar Preset Bluff Square Body (7758CAD6)', hint: 'Wake Flow', action: () => { useCFDStore.getState().loadPreset('bluff-square-body'); setActiveModule('cfd-studio'); } },
    { label: 'Ir para Change Moderation Gate (CAB)', hint: 'Módulo 05', action: () => setActiveModule('moderation') },
    { label: 'Ir para FinOps FOCUS 1.1 & ISO 21031 SCI', hint: 'Módulo 04', action: () => setActiveModule('finops') },
    { label: 'Ir para War-Room Messages (@AetherBot)', hint: 'Módulo 07', action: () => setActiveModule('messages') },
    { label: 'Tema: Skeuomorphism Atelier (0A953023)', hint: 'Theme', action: () => setTheme('skeuo-atelier') },
    { label: 'Tema: V29 Executive Coral (BCB55635)', hint: 'Theme', action: () => setTheme('v29-pearl') },
    { label: 'Tema: Oceanic Glass Admin V2 (189F90EE)', hint: 'Theme', action: () => setTheme('oceanic-glass') },
    { label: 'Tema: Smoked Glass v43 (B037BA64)', hint: 'Theme', action: () => setTheme('smoked-glass-v43') },
    { label: 'Tema: Forest Canopy Silvae OS (789D8A74)', hint: 'Theme', action: () => setTheme('forest-canopy-os') },
    { label: 'Abrir Silvae Reforestation & Carbon OS (789D8A74)', hint: 'Módulo 11', action: () => setActiveModule('silvae-eco-twin') },
    { label: 'Abrir Glassy v43 RevOps & Support SLA Kanban (B037BA64)', hint: 'Módulo 12', action: () => setActiveModule('support-sla') },
    { label: 'Abrir Dashboard V60 Files Vault & VoIP Calls + V57 Spatial (2704A11F / 9E6C6CC9)', hint: 'Módulo 13', action: () => setActiveModule('v60-files-calls') },
    { label: 'Abrir Crew Workforce 3D Constellation, Time Off, Hiring & Payroll (36C3365A)', hint: 'Módulo 14', action: () => setActiveModule('crew-workforce-os') },
    { label: 'Abrir Aurora Carbon V10 Hub (2CBEA51E)', hint: 'Módulo 15', action: () => setActiveModule('aurora-carbon-hub') },
    { label: 'Abrir Switchboard AI Agents Hub', hint: 'Módulo 16', action: () => setActiveModule('switchboard-agents') },
    { label: 'Abrir Kanbo Sprint OS', hint: 'Módulo 17', action: () => setActiveModule('kanbo-sprint-os') },
    { label: 'Tema: Dashboard V60 Rosewood Burgundy (2704A11F)', hint: 'Theme', action: () => setTheme('rosewood-v60') },
    { label: 'Tema: Glassy V57 Spatial Vision (9E6C6CC9)', hint: 'Theme', action: () => setTheme('spatial-vision-v57') },
    { label: 'Tema: Crew Cobalt & Solar Gold (36C3365A)', hint: 'Theme', action: () => setTheme('crew-cobalt-hr') },
    { label: 'Tema: Aurora Carbon V10 (2CBEA51E)', hint: 'Theme', action: () => setTheme('aurora-carbon-v10') },
    { label: 'Tema: Switchboard Violet AI', hint: 'Theme', action: () => setTheme('switchboard-violet-ai') },
    { label: 'Tema: Kanbo Cream & Lavender', hint: 'Theme', action: () => setTheme('kanbo-cream-lavender') },
  ];

  const [query, setQuery] = React.useState('');
  const filtered = quickCommands.filter((c) =>
    c.label.toLowerCase().includes(query.toLowerCase()) || c.hint.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <>
      <header className="aether-card relative z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Saudação + Cluster */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
            <span className="font-display text-sm font-bold">Welcome, Commander</span>
          </div>
          <span className="hidden rounded-full border border-current/10 px-2.5 py-0.5 font-mono-tabular text-[11px] opacity-70 sm:inline-block">
            DC-US-EAST-H100/GB200
          </span>
        </div>

        {/* Pílula Central IA (Ref: 0A953023 "See you next ADM in 3mins, Wilson!") */}
        <button
          type="button"
          onClick={() => setActiveModule('messages')}
          className="aether-pill-dark group flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs transition hover:scale-[1.01]"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-cyan-400/20 text-cyan-300">
            <Bot size={14} />
          </span>
          <span className="max-w-[280px] truncate text-slate-200 sm:max-w-[380px]">
            AetherBot: Rack <strong className="text-rose-300">{hotRack.rackId}</strong> HBM{' '}
            <strong className="font-mono-tabular text-amber-300">{hotRack.hbmTempC}°C</strong> · Next CAB window in 3m
          </span>
          <Flame size={13} className="text-amber-400" />
        </button>

        {/* Controles Direitos: Tri-Modal Theme Switcher + Audio + Cmd+K + CTA */}
        <div className="flex items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Modo Visual Tri-Modal"
            className="aether-recessed flex items-center gap-1 p-1"
          >
            <Palette size={13} className="ml-1.5 opacity-60" />
            {THEMES.map((t) => {
              const selected = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={(e) => setTheme(t.id, e.clientX, e.clientY)}
                  className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-semibold transition ${
                    selected
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)] shadow-sm'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: selected ? '#ffffff' : t.dot }}
                  />
                  <span className="hidden md:inline">{t.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => toggleSonification(residualL2)}
            title="Web Audio NOC Sonification & Tactile Clicks"
            className="aether-recessed flex h-8 w-8 items-center justify-center rounded-xl transition hover:opacity-100"
          >
            {sonificationEnabled ? (
              <Volume2 size={15} className="text-emerald-400" />
            ) : (
              <VolumeX size={15} className="opacity-65" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="aether-recessed hidden items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-mono-tabular text-[11px] opacity-80 transition hover:opacity-100 sm:flex"
          >
            <Command size={12} /> K
          </button>

          <button
            type="button"
            onClick={() => setActiveModule('cfd-studio')}
            className="flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--text-on-accent)] shadow-md transition hover:brightness-110"
          >
            <Plus size={14} /> <span className="hidden xl:inline">Simulate Twin</span>
          </button>
        </div>
      </header>

      {/* Command Palette Modal (Cmd/Ctrl + K) */}
      {commandPaletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-24 backdrop-blur-sm"
          onClick={() => setCommandPaletteOpen(false)}
        >
          <div
            className="aether-card w-full max-w-lg overflow-hidden p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5">
              <Sparkles size={16} className="text-[var(--accent)]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar módulo, preset CFD (@CFDbyHand) ou tema..."
                className="w-full bg-transparent text-sm outline-none placeholder:opacity-50"
              />
              <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono-tabular text-[10px] opacity-60">
                ESC
              </kbd>
            </div>
            <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
              {filtered.map((cmd) => (
                <button
                  key={cmd.label}
                  type="button"
                  onClick={() => {
                    cmd.action();
                    setCommandPaletteOpen(false);
                    setQuery('');
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-[var(--accent-soft)]"
                >
                  <span className="font-medium">{cmd.label}</span>
                  <span className="font-mono-tabular text-[10px] opacity-60">{cmd.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
