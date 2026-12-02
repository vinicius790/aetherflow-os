import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bell,
  Bookmark,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Headset,
  Layers,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  Trees,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { WorkspaceModuleId } from '@aether/shared-types';
import { AETHER_SPRINGS } from '@aether/design-tokens';
import { useThemeStore } from '@/app/store/useThemeStore';
import { useOpsStore } from '@/app/store/useOpsStore';
import { NoticeCrystalWidget } from './NoticeCrystalWidget';

interface NavGroup {
  id: string;
  label: string;
  items: Array<{
    id: WorkspaceModuleId;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badge?: number;
    statusDot?: string;
  }>;
}

const V10_PROJECT_DOTS: Array<{ label: string; color: string; moduleId: WorkspaceModuleId }> = [
  { label: 'Carbon V10', color: '#34d399', moduleId: 'aurora-carbon-hub' },
  { label: 'Switchboard', color: '#a855f7', moduleId: 'switchboard-agents' },
  { label: 'Kanbo Sprint', color: '#f59e0b', moduleId: 'kanbo-sprint-os' },
];

/**
 * Calcula path SVG de contorno escultural com cintura côncava contínua (Ref: DA800378 LUMEN).
 */
function buildCurvedPath(w: number, h: number, waist: number): string {
  const r = 26;
  const topY = h * 0.22;
  const midY = h * 0.54;
  const botY = h * 0.84;

  return [
    `M ${r},0`,
    `L ${w - r},0`,
    `Q ${w},0 ${w},${r}`,
    `L ${w},${topY}`,
    `C ${w},${topY + 75} ${w - waist},${midY - 70} ${w - waist},${midY}`,
    `C ${w - waist},${midY + 70} ${w},${botY - 55} ${w},${botY}`,
    `L ${w},${h - r}`,
    `Q ${w},${h} ${w - r},${h}`,
    `L ${r},${h}`,
    `Q 0,${h} 0,${h - r}`,
    `L 0,${botY}`,
    `C 0,${botY - 55} ${waist * 0.35},${midY + 70} ${waist * 0.35},${midY}`,
    `C ${waist * 0.35},${midY - 70} 0,${topY + 75} 0,${topY}`,
    `L 0,${r}`,
    `Q 0,0 ${r},0 Z`,
  ].join(' ');
}

export const LumenCurvedSidebar: React.FC = () => {
  const { theme, activeModule, sidebarCollapsed, setActiveModule, toggleSidebar } = useThemeStore();
  const pendingCRs = useOpsStore((s) => s.changeRequests.filter((c) => c.status === 'PENDING').length);
  const unreadMsgs = useOpsStore((s) => s.threads.reduce((acc, t) => acc + t.unreadCount, 0));
  const peakRackTemp = useOpsStore((s) => Math.max(...s.racks.map((r) => r.hbmTempC)));
  const [sidebarGeometry, setSidebarGeometry] = useState<'lumen' | 'v10'>('lumen');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    infra: true,
    ops: true,
    nextgen: true,
    finops: true,
  });

  const isV10Capsule = sidebarGeometry === 'v10';

  const navGroups: NavGroup[] = [
    {
      id: 'infra',
      label: 'INFRA & DIGITAL TWIN',
      items: [
        { id: 'overview', label: 'Command Overview', icon: LayoutDashboard, statusDot: '#22d3ee' },
        { id: 'cfd-studio', label: 'CFD Twin Studio', icon: Flame, statusDot: '#fb923c' },
        { id: 'analytics', label: 'Cluster Analytics', icon: BarChart3, statusDot: '#38bdf8' },
      ],
    },
    {
      id: 'ops',
      label: 'OPERATIONS & CAB',
      items: [
        { id: 'moderation', label: 'Change Moderation', icon: ShieldCheck, badge: pendingCRs, statusDot: '#f43f5e' },
        { id: 'tasks', label: 'Incident Tasks', icon: ListChecks, statusDot: '#f59e0b' },
        { id: 'messages', label: 'War-Room Chat', icon: MessageSquare, badge: unreadMsgs, statusDot: '#818cf8' },
        { id: 'activity', label: 'Live Activity', icon: Activity, statusDot: '#10b981' },
      ],
    },
    {
      id: 'nextgen',
      label: 'AURORA V10, AI & SPRINT OS',
      items: [
        { id: 'aurora-carbon-hub', label: 'Aurora Carbon V10', icon: Zap, statusDot: '#34d399' },
        { id: 'switchboard-agents', label: 'Switchboard AI', icon: Bot, statusDot: '#a855f7' },
        { id: 'kanbo-sprint-os', label: 'Kanbo Sprint OS', icon: Layers, statusDot: '#8b5cf6' },
      ],
    },
    {
      id: 'finops',
      label: 'FINOPS, ECO-TWIN & WORKFORCE',
      items: [
        { id: 'finops', label: 'FinOps & SCI', icon: Wallet, statusDot: '#10b981' },
        { id: 'silvae-eco-twin', label: 'Silvae Eco-Twin OS', icon: Trees, statusDot: '#a3e635' },
        { id: 'support-sla', label: 'Glassy v43 SLA Hub', icon: Headset, statusDot: '#e11d48' },
        { id: 'v60-files-calls', label: 'V60 Files & Calls + V57', icon: PhoneCall, statusDot: '#9e3b5d' },
        { id: 'crew-workforce-os', label: 'Crew 3D & Payroll OS', icon: Users, statusDot: '#facc15' },
        { id: 'saved', label: 'Saved & Audio', icon: Bookmark, statusDot: '#38bdf8' },
        { id: 'announcements', label: 'Alerts & BMS API', icon: Bell, statusDot: '#fb7185' },
      ],
    },
  ];

  const width = sidebarCollapsed ? 78 : 272;
  const waist = sidebarCollapsed ? 0 : 14;
  const svgHeight = 820;
  const curvePath = buildCurvedPath(width, svgHeight, waist);

  const isLightSidebar =
    theme === 'v29-pearl' || theme === 'rosewood-v60' || theme === 'kanbo-cream-lavender';
  const severity: 'nominal' | 'warning' | 'critical' =
    peakRackTemp >= 92 ? 'critical' : peakRackTemp >= 84 ? 'warning' : 'nominal';

  return (
    <motion.aside
      aria-label="Navegação Principal AETHERFLOW"
      animate={{ width }}
      transition={AETHER_SPRINGS.sidebarMorph}
      className="relative z-30 hidden h-[calc(100vh-24px)] shrink-0 select-none flex-col lg:flex"
    >
      {/* Camada geométrica: LUMEN Concave (DA800378) vs Aurora V10 Capsule (2CBEA51E) */}
      {isV10Capsule ? (
        <div
          className={`pointer-events-none absolute inset-0 rounded-full border-2 shadow-2xl backdrop-blur-xl transition-all ${
            isLightSidebar
              ? 'border-slate-200/90 bg-white/95'
              : theme === 'crew-cobalt-hr'
                ? 'border-amber-300/35 bg-gradient-to-b from-[#173799]/95 via-[#0f256e]/95 to-[#09184a]/98'
                : 'border-emerald-400/30 bg-gradient-to-b from-[#14171c]/96 via-[#0d1014]/96 to-[#091513]/96 ring-1 ring-inset ring-white/10'
          }`}
        />
      ) : (
        <svg
          viewBox={`0 0 ${width} ${svgHeight}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full drop-shadow-2xl"
        >
          <defs>
            <linearGradient id="lumenGlassFill" x1="0" y1="0" x2="1" y2="1">
              {isLightSidebar ? (
                <>
                  <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
                  <stop offset="100%" stopColor="rgba(248,250,252,0.92)" />
                </>
              ) : theme === 'skeuo-atelier' ? (
                <>
                  <stop offset="0%" stopColor="rgba(42,38,34,0.96)" />
                  <stop offset="100%" stopColor="rgba(24,21,18,0.98)" />
                </>
              ) : theme === 'crew-cobalt-hr' ? (
                <>
                  <stop offset="0%" stopColor="rgba(24,58,156,0.94)" />
                  <stop offset="100%" stopColor="rgba(11,27,82,0.97)" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="rgba(14,48,66,0.78)" />
                  <stop offset="50%" stopColor="rgba(8,29,42,0.74)" />
                  <stop offset="100%" stopColor="rgba(6,22,34,0.84)" />
                </>
              )}
            </linearGradient>
            <linearGradient id="lumenSpecularStroke" x1="0" y1="0" x2="1" y2="1">
              <stop
                offset="0%"
                stopColor={isLightSidebar ? 'rgba(15,23,42,0.12)' : 'rgba(165,243,252,0.45)'}
              />
              <stop
                offset="50%"
                stopColor={isLightSidebar ? 'rgba(255,93,77,0.18)' : 'rgba(255,255,255,0.12)'}
              />
              <stop
                offset="100%"
                stopColor={isLightSidebar ? 'rgba(15,23,42,0.08)' : 'rgba(56,189,248,0.35)'}
              />
            </linearGradient>
          </defs>
          <path
            d={curvePath}
            fill="url(#lumenGlassFill)"
            stroke="url(#lumenSpecularStroke)"
            strokeWidth={1.35}
          />
        </svg>
      )}

      {/* Conteúdo interno da Sidebar */}
      <div
        className={`relative z-10 flex h-full flex-col justify-between overflow-hidden px-3 ${
          isV10Capsule ? 'py-6' : 'py-4'
        } ${isLightSidebar ? 'text-slate-900' : 'text-slate-100'}`}
      >
        {/* Header LUMEN / V10 Toggle Pill + AETHERFLOW + Toggle Expand */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-1 px-1">
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center shadow-md ${
                    isV10Capsule
                      ? 'rounded-full bg-gradient-to-br from-emerald-400 to-cyan-400 text-slate-950'
                      : 'rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 text-slate-950'
                  }`}
                >
                  <Sparkles size={16} />
                </div>
                <div>
                  <div className="font-display text-sm font-extrabold tracking-tight">
                    AETHERFLOW
                  </div>
                  <div className="font-mono-tabular text-[10px] opacity-60">
                    {isV10Capsule ? 'AURORA V10 · 2CBEA51E' : 'LUMEN · DA800378'}
                  </div>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'Expand Sidebar ([)' : 'Collapse Sidebar ([)'}
              className={`flex h-8 w-8 items-center justify-center border transition ${
                isV10Capsule ? 'rounded-full' : 'rounded-xl'
              } ${sidebarCollapsed ? 'mx-auto' : ''} ${
                isLightSidebar
                  ? 'border-slate-200 bg-slate-100 hover:bg-slate-200'
                  : 'border-white/15 bg-white/10 hover:bg-white/20'
              }`}
            >
              {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            </button>
          </div>

          {/* Compact Geometry Toggle Pill: LUMEN Concave vs Aurora V10 Capsule */}
          <div
            role="group"
            aria-label="Sidebar Geometry Mode"
            className={`flex items-center rounded-full border p-0.5 font-mono-tabular text-[10px] font-bold ${
              isLightSidebar
                ? 'border-slate-200 bg-slate-100/90'
                : 'border-white/10 bg-black/25'
            } ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}
          >
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => setSidebarGeometry((g) => (g === 'lumen' ? 'v10' : 'lumen'))}
                title="Switch Sidebar Geometry (LUMEN vs V10)"
                className="w-full rounded-full bg-emerald-400/20 px-1.5 py-1 text-center text-[9px] text-emerald-300"
              >
                {isV10Capsule ? 'V10' : 'LMN'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setSidebarGeometry('lumen')}
                  className={`flex-1 rounded-full px-2.5 py-1 transition ${
                    !isV10Capsule
                      ? isLightSidebar
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-cyan-400/25 text-cyan-200 shadow-sm'
                      : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  LUMEN
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarGeometry('v10')}
                  className={`flex-1 rounded-full px-2.5 py-1 transition ${
                    isV10Capsule
                      ? isLightSidebar
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-emerald-400/25 text-emerald-300 shadow-sm'
                      : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  V10
                </button>
              </>
            )}
          </div>

          {/* Card de Identidade (AP em Aurora V10 2CBEA51E / AM em LUMEN DA800378) */}
          <div
            className={`flex items-center gap-2.5 border p-2 ${
              isV10Capsule ? 'rounded-full px-2.5' : 'rounded-2xl'
            } ${
              isLightSidebar
                ? 'border-slate-200/80 bg-slate-50/90'
                : 'border-white/10 bg-white/5'
            } ${sidebarCollapsed ? 'justify-center' : ''}`}
          >
            <div
              className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold text-slate-950 ${
                isV10Capsule
                  ? 'bg-gradient-to-tr from-emerald-300 via-teal-400 to-amber-300'
                  : 'bg-gradient-to-tr from-emerald-400 via-cyan-400 to-indigo-500'
              }`}
            >
              {isV10Capsule ? 'AP' : 'AM'}
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-slate-900 bg-emerald-400" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-bold">
                    {isV10Capsule ? 'Aurora P.' : 'Andriy M.'}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold ${
                      isV10Capsule
                        ? 'bg-emerald-400/20 text-emerald-400'
                        : 'bg-cyan-400/20 text-cyan-400'
                    }`}
                  >
                    {isV10Capsule ? 'V10' : 'PRO'}
                  </span>
                </div>
                <div className="font-mono-tabular text-[10px] opacity-60">
                  {isV10Capsule ? 'Capsule · 2CBEA51E' : 'Uid 604218935'}
                </div>
              </div>
            )}
          </div>

          {/* Colored Project Status Dots Strip (Aurora V10 Capsule Ref: 2CBEA51E) */}
          {isV10Capsule && (
            <div
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 ${
                isLightSidebar
                  ? 'border-slate-200/80 bg-slate-100/70'
                  : 'border-white/10 bg-white/[0.04]'
              } ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}
            >
              {V10_PROJECT_DOTS.map((proj) => (
                <button
                  key={proj.moduleId}
                  type="button"
                  onClick={() => setActiveModule(proj.moduleId)}
                  title={proj.label}
                  className="flex items-center gap-1 text-[10px] font-medium opacity-85 transition hover:opacity-100"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: proj.color, boxShadow: `0 0 8px ${proj.color}` }}
                  />
                  {!sidebarCollapsed && <span className="truncate">{proj.label.split(' ')[0]}</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Menu Hierárquico com Accordion */}
        <nav className="my-3 flex-1 space-y-3 overflow-y-auto pr-0.5">
          {navGroups.map((group) => {
            const isOpen = openGroups[group.id] ?? true;
            return (
              <div key={group.id} className="space-y-1">
                {!sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                    }
                    className="flex w-full items-center justify-between px-2 py-0.5 text-[10px] font-bold tracking-wider opacity-50 hover:opacity-90"
                  >
                    <span>{group.label}</span>
                    <ChevronDown
                      size={12}
                      className={`transition-transform ${isOpen ? '' : '-rotate-90'}`}
                    />
                  </button>
                )}

                <AnimatePresence initial={false}>
                  {(sidebarCollapsed || isOpen) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="space-y-0.5 overflow-hidden"
                    >
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeModule === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveModule(item.id)}
                            title={item.label}
                            className={`relative flex w-full items-center gap-2.5 px-2.5 py-2 text-xs font-medium transition ${
                              isV10Capsule ? 'rounded-full' : 'rounded-xl'
                            } ${
                              sidebarCollapsed ? 'justify-center' : 'justify-between'
                            } ${
                              active
                                ? 'text-white'
                                : isLightSidebar
                                  ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                                  : 'text-slate-300/80 hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="lumenActiveNavPill"
                                transition={AETHER_SPRINGS.pillSlide}
                                className={`absolute inset-0 shadow-md ${
                                  isV10Capsule ? 'rounded-full' : 'rounded-xl'
                                }`}
                                style={{
                                  background:
                                    theme === 'v29-pearl'
                                      ? '#ff5d4d'
                                      : theme === 'rosewood-v60'
                                        ? '#9e3b5d'
                                        : theme === 'kanbo-cream-lavender'
                                          ? '#7c3aed'
                                          : theme === 'crew-cobalt-hr'
                                            ? 'linear-gradient(135deg, #2563eb, #f59e0b)'
                                            : theme === 'skeuo-atelier'
                                              ? 'linear-gradient(135deg, #10b981, #059669)'
                                              : 'linear-gradient(135deg, rgba(34,211,238,0.34), rgba(99,102,241,0.34))',
                                  border:
                                    isV10Capsule
                                      ? '1px solid rgba(52,211,153,0.45)'
                                      : theme === 'oceanic-glass'
                                        ? '1px solid rgba(103,232,249,0.45)'
                                        : 'none',
                                }}
                              />
                            )}
                            <span className="relative z-10 flex items-center gap-2.5">
                              <Icon size={16} />
                              {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                            </span>
                            {!sidebarCollapsed && (
                              <span className="relative z-10 flex items-center gap-1.5">
                                {isV10Capsule && item.statusDot && (
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: item.statusDot }}
                                  />
                                )}
                                {item.badge !== undefined && item.badge > 0 && (
                                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                                    {item.badge}
                                  </span>
                                )}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>

        {/* Card Editorial 3D NOTICE (Ref: DA800378) */}
        <div className="pt-2">
          <NoticeCrystalWidget
            collapsed={sidebarCollapsed}
            severity={severity}
            onInspect={() => setActiveModule('cfd-studio')}
          />
        </div>
      </div>
    </motion.aside>
  );
};
