import { create } from 'zustand';
import { ThemeMode, WorkspaceModuleId } from '@aether/shared-types';
import { triggerRadialViewTransition } from '@/engines/optics/radialViewTransition';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

interface ThemeState {
  theme: ThemeMode;
  activeModule: WorkspaceModuleId;
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  sonificationEnabled: boolean;
  transitionNonce: number;
  setTheme: (theme: ThemeMode, originX?: number, originY?: number) => void;
  setActiveModule: (mod: WorkspaceModuleId) => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleSonification: (residualL2?: number) => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: 'oceanic-glass',
  activeModule: 'overview',
  sidebarCollapsed: false,
  commandPaletteOpen: false,
  sonificationEnabled: false,
  transitionNonce: 1,

  setTheme: (theme, originX, originY) => {
    aetherAudio.playTactileClick(740);
    triggerRadialViewTransition(
      () => {
        if (typeof document !== 'undefined') {
          document.documentElement.setAttribute('data-theme', theme);
        }
        set({ theme });
      },
      originX,
      originY
    );
  },

  setActiveModule: (activeModule) => {
    aetherAudio.playTactileClick(580);
    set((s) => ({ activeModule, transitionNonce: s.transitionNonce + 1 }));
  },

  toggleSidebar: () => {
    aetherAudio.playTactileClick(460);
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }));
  },

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  toggleSonification: (residualL2 = 1e-4) => {
    const next = !get().sonificationEnabled;
    aetherAudio.setSonificationActive(next, residualL2);
    set({ sonificationEnabled: next });
  },
}));
