import { useCallback, useEffect, useMemo } from 'react';
import { ThemeMode, WorkspaceModuleId } from '@aether/shared-types';
import { useThemeStore } from '@/app/store/useThemeStore';

/** Ordem canônica dos 9 primeiros módulos mapeados para as teclas `1..9`. */
export const GLOBAL_HOTKEY_MODULES: readonly WorkspaceModuleId[] = [
  'overview',
  'cfd-studio',
  'analytics',
  'finops',
  'moderation',
  'tasks',
  'messages',
  'saved',
  'activity',
] as const;

/** Ordem cíclica dos 3 temas visuais acionados por `Alt+T`. */
export const THEME_CYCLE_ORDER: readonly ThemeMode[] = [
  'oceanic-glass',
  'skeuo-atelier',
  'v29-pearl',
] as const;

export interface GlobalHotkeyBinding {
  combo: string;
  description: string;
}

export interface UseGlobalHotkeysOptions {
  /** Ativa ou desativa o listener global de atalhos (padrão: `true`). */
  enabled?: boolean;
  /** Lista customizada para os atalhos `1..9` (padrão: `GLOBAL_HOTKEY_MODULES`). */
  moduleOrder?: readonly WorkspaceModuleId[];
  /** Callback customizado ao acionar `Cmd/Ctrl+K`. */
  onToggleCommandPalette?: () => void;
  /** Callback customizado ao acionar `[`. */
  onToggleSidebar?: () => void;
  /** Callback customizado ao selecionar módulo via `1..9`. */
  onSelectModule?: (moduleId: WorkspaceModuleId) => void;
  /** Callback customizado ao ciclar temas via `Alt+T`. */
  onCycleTheme?: (nextTheme: ThemeMode) => void;
}

export interface UseGlobalHotkeysResult {
  activeTheme: ThemeMode;
  cycleTheme: () => ThemeMode;
  shortcuts: readonly GlobalHotkeyBinding[];
}

function isEditableElement(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Hook centralizado de atalhos globais de teclado do AETHERFLOW:
 * - `Cmd/Ctrl + K`: abre/fecha a Command Palette (`Escape` fecha quando aberta)
 * - `[`: expande/recolhe a `LumenCurvedSidebar`
 * - `1..9`: alterna rapidamente entre os módulos principais do workspace
 * - `Alt + T`: cicla entre os 3 temas (`oceanic-glass`, `skeuo-atelier`, `v29-pearl`)
 */
export function useGlobalHotkeys(
  options: UseGlobalHotkeysOptions = {}
): UseGlobalHotkeysResult {
  const {
    enabled = true,
    moduleOrder = GLOBAL_HOTKEY_MODULES,
    onToggleCommandPalette,
    onToggleSidebar,
    onSelectModule,
    onCycleTheme,
  } = options;

  const theme = useThemeStore((s) => s.theme);
  const commandPaletteOpen = useThemeStore((s) => s.commandPaletteOpen);
  const setTheme = useThemeStore((s) => s.setTheme);
  const setActiveModule = useThemeStore((s) => s.setActiveModule);
  const toggleSidebar = useThemeStore((s) => s.toggleSidebar);
  const setCommandPaletteOpen = useThemeStore((s) => s.setCommandPaletteOpen);

  const cycleTheme = useCallback((): ThemeMode => {
    const idx = THEME_CYCLE_ORDER.indexOf(theme);
    const nextTheme =
      THEME_CYCLE_ORDER[(idx === -1 ? 0 : idx + 1) % THEME_CYCLE_ORDER.length];

    if (onCycleTheme) {
      onCycleTheme(nextTheme);
    } else {
      setTheme(nextTheme);
    }
    return nextTheme;
  }, [onCycleTheme, setTheme, theme]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;

      // Cmd/Ctrl + K: alterna Command Palette (funciona mesmo com foco em inputs)
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (onToggleCommandPalette) {
          onToggleCommandPalette();
        } else {
          setCommandPaletteOpen(!commandPaletteOpen);
        }
        return;
      }

      // Escape: fecha Command Palette quando aberta
      if (e.key === 'Escape' && commandPaletteOpen) {
        e.preventDefault();
        setCommandPaletteOpen(false);
        return;
      }

      // Demais atalhos não devem interferir durante digitação em campos editáveis
      if (isEditableElement(e.target)) return;

      // Alt + T: cicla entre os 3 temas visuais (verifica code e key para compatibilidade macOS/Windows)
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.repeat &&
        (e.code === 'KeyT' || e.key.toLowerCase() === 't')
      ) {
        e.preventDefault();
        cycleTheme();
        return;
      }

      // Ignora combinações com modificadores para atalhos sem modificador
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // '[': alterna sidebar
      if (e.key === '[' && !e.repeat) {
        e.preventDefault();
        if (onToggleSidebar) {
          onToggleSidebar();
        } else {
          toggleSidebar();
        }
        return;
      }

      // '1'..'9': alterna módulo do workspace
      if (/^[1-9]$/.test(e.key) && !e.repeat) {
        const index = Number(e.key) - 1;
        const targetModule = moduleOrder[index];
        if (!targetModule) return;

        e.preventDefault();
        if (onSelectModule) {
          onSelectModule(targetModule);
        } else {
          setActiveModule(targetModule);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    commandPaletteOpen,
    cycleTheme,
    enabled,
    moduleOrder,
    onSelectModule,
    onToggleCommandPalette,
    onToggleSidebar,
    setActiveModule,
    setCommandPaletteOpen,
    toggleSidebar,
  ]);

  const shortcuts = useMemo<readonly GlobalHotkeyBinding[]>(
    () => [
      { combo: 'Cmd/Ctrl+K', description: 'Abrir ou fechar Command Palette' },
      { combo: '[', description: 'Expandir ou recolher sidebar lateral' },
      { combo: '1..9', description: 'Alternar entre os módulos 01..09' },
      { combo: 'Alt+T', description: 'Ciclar entre os 3 temas visuais' },
    ],
    []
  );

  return {
    activeTheme: theme,
    cycleTheme,
    shortcuts,
  };
}
