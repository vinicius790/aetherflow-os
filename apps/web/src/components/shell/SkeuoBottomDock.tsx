import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bot,
  Flame,
  Headset,
  Layers,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  PhoneCall,
  ShieldCheck,
  Trees,
  Users,
  Wallet,
} from 'lucide-react';
import { WorkspaceModuleId } from '@aether/shared-types';
import { AETHER_SPRINGS } from '@aether/design-tokens';
import { useThemeStore } from '@/app/store/useThemeStore';

const DOCK_ITEMS: Array<{
  id: WorkspaceModuleId;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'cfd-studio', label: 'CFD Twin', icon: Flame },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'finops', label: 'FinOps', icon: Wallet },
  { id: 'moderation', label: 'Moderation', icon: ShieldCheck },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'messages', label: 'War-Room', icon: MessageSquare },
  { id: 'silvae-eco-twin', label: 'Silvae OS', icon: Trees },
  { id: 'support-sla', label: 'SLA v43', icon: Headset },
  { id: 'v60-files-calls', label: 'V60 Calls', icon: PhoneCall },
  { id: 'crew-workforce-os', label: 'Crew 3D', icon: Users },
  { id: 'switchboard-agents', label: 'Agents', icon: Bot },
  { id: 'kanbo-sprint-os', label: 'Kanbo', icon: Layers },
  { id: 'activity', label: 'Activity', icon: Activity },
];

/**
 * Floating Bottom Hardware Dock (Ref: 0A953023 Skeuomorphism Dashboard).
 */
export const SkeuoBottomDock: React.FC = () => {
  const { activeModule, setActiveModule } = useThemeStore();

  return (
    <nav
      aria-label="Quick Switch Dock"
      className="fixed bottom-3 left-1/2 z-40 -translate-x-1/2"
    >
      <div className="aether-pill-dark flex items-center gap-1 rounded-full px-2 py-1.5">
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveModule(item.id)}
              className={`relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                active ? 'text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="skeuoDockActivePill"
                  transition={AETHER_SPRINGS.pillSlide}
                  className="absolute inset-0 rounded-full bg-white shadow-[0_2px_12px_rgba(255,255,255,0.45)]"
                />
              )}
              <span className="relative z-10 flex items-center gap-1.5">
                <Icon size={14} />
                <span className="hidden md:inline">{item.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
