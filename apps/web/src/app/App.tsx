import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useThemeStore } from '@/app/store/useThemeStore';
import { useOpsStore } from '@/app/store/useOpsStore';
import { LiquidGlassRefractionDefs } from '@/components/shell/LiquidGlassRefractionDefs';
import { LumenCurvedSidebar } from '@/components/shell/LumenCurvedSidebar';
import { FloatingTopCommandBar } from '@/components/shell/FloatingTopCommandBar';
import { SkeuoBottomDock } from '@/components/shell/SkeuoBottomDock';
import { RadialRevealOverlay } from '@/components/shell/RadialRevealOverlay';
import { ShimmerSkeletonGate } from '@/components/primitives/SkeuoControls';
import { CommandOverviewPage } from '@/features/overview/CommandOverviewPage';
import { CFDStudioPage } from '@/features/cfd-studio/CFDStudioPage';
import { ClusterAnalyticsPage } from '@/features/analytics/ClusterAnalyticsPage';
import { FinOpsAtelierPage } from '@/features/finops/FinOpsAtelierPage';
import { ChangeModerationPage } from '@/features/moderation/ChangeModerationPage';
import { IncidentTasksPage } from '@/features/tasks/IncidentTasksPage';
import { WarRoomMessagesPage } from '@/features/messages/WarRoomMessagesPage';
import { SavedSnapshotsPage } from '@/features/saved/SavedSnapshotsPage';
import { ActivityLedgerPage } from '@/features/activity/ActivityLedgerPage';
import { AnnouncementsConnectorsPage } from '@/features/announcements/AnnouncementsConnectorsPage';
import { SilvaeReforestationOsPage } from '@/features/silvae/SilvaeReforestationOsPage';
import { SupportSlaKanbanPage } from '@/features/support/SupportSlaKanbanPage';
import { V60FilesAndCallsPage } from '@/features/v60-suite/V60FilesAndCallsPage';
import { CrewWorkforceOsPage } from '@/features/crew/CrewWorkforceOsPage';
import { AuroraCarbonWorkspacePage } from '@/features/aurora/AuroraCarbonWorkspacePage';
import { SwitchboardAgentOsPage } from '@/features/switchboard/SwitchboardAgentOsPage';
import { KanboSprintOsPage } from '@/features/kanbo/KanboSprintOsPage';

export const App: React.FC = () => {
  const {
    theme,
    activeModule,
    toggleSidebar,
    setCommandPaletteOpen,
    commandPaletteOpen,
  } = useThemeStore();
  const tickLiveTelemetry = useOpsStore((s) => s.tickLiveTelemetry);

  // Sync data-theme attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Global Telemetry Heartbeat (Demo Autonomous Mode)
  useEffect(() => {
    const id = window.setInterval(() => tickLiveTelemetry(), 3800);
    return () => window.clearInterval(id);
  }, [tickLiveTelemetry]);

  // Global Hotkeys: Cmd/Ctrl+K (Palette), '[' (Sidebar), Escape (Close Palette)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        setCommandPaletteOpen(false);
      } else if (
        e.key === '[' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandPaletteOpen, setCommandPaletteOpen, toggleSidebar]);

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'overview':
        return <CommandOverviewPage />;
      case 'cfd-studio':
        return <CFDStudioPage />;
      case 'analytics':
        return <ClusterAnalyticsPage />;
      case 'finops':
        return <FinOpsAtelierPage />;
      case 'moderation':
        return <ChangeModerationPage />;
      case 'tasks':
        return <IncidentTasksPage />;
      case 'messages':
        return <WarRoomMessagesPage />;
      case 'saved':
        return <SavedSnapshotsPage />;
      case 'activity':
        return <ActivityLedgerPage />;
      case 'announcements':
        return <AnnouncementsConnectorsPage />;
      case 'silvae-eco-twin':
        return <SilvaeReforestationOsPage />;
      case 'support-sla':
        return <SupportSlaKanbanPage />;
      case 'v60-files-calls':
        return <V60FilesAndCallsPage />;
      case 'crew-workforce-os':
        return <CrewWorkforceOsPage />;
      case 'aurora-carbon-hub':
        return <AuroraCarbonWorkspacePage />;
      case 'switchboard-agents':
        return <SwitchboardAgentOsPage />;
      case 'kanbo-sprint-os':
        return <KanboSprintOsPage />;
    }
  };

  return (
    <RadialRevealOverlay>
      <LiquidGlassRefractionDefs />
      <div className="flex min-h-screen gap-3 p-3 pb-20">
        <LumenCurvedSidebar />

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <FloatingTopCommandBar />

          <main className="min-w-0 flex-1">
            <ShimmerSkeletonGate triggerKey={activeModule}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeModule}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                >
                  {renderActiveModule()}
                </motion.div>
              </AnimatePresence>
            </ShimmerSkeletonGate>
          </main>
        </div>
      </div>
      <SkeuoBottomDock />
    </RadialRevealOverlay>
  );
};
