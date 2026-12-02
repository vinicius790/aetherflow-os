import React, { useState } from 'react';
import { Bookmark, Flame, FolderOpen, Plus } from 'lucide-react';
import { SavedArtifactItem } from '@aether/shared-types';
import { useOpsStore } from '@/app/store/useOpsStore';
import { useCFDStore } from '@/app/store/useCFDStore';
import { useThemeStore } from '@/app/store/useThemeStore';
import { AudioWaveformPlayer } from '@/components/primitives/SkeuoControls';
import { BlobTabs } from '@/components/primitives/BlobTabs';

/**
 * Módulo 08 — Saved Snapshots, War-Room Audio Briefings & Collections (Ref: BCB55635 Saved).
 */
export const SavedSnapshotsPage: React.FC = () => {
  const { savedItems, saveCurrentCfdSnapshot } = useOpsStore();
  const loadPreset = useCFDStore((s) => s.loadPreset);
  const setActiveModule = useThemeStore((s) => s.setActiveModule);
  const [filter, setFilter] = useState<'ALL' | SavedArtifactItem['kind']>('ALL');

  const collections = Array.from(new Set(savedItems.map((i) => i.collection)));
  const visible = filter === 'ALL' ? savedItems : savedItems.filter((i) => i.kind === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-extrabold">
            Saved CFD Snapshots, Post-Mortems &amp; Audio Briefings
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Bento Grid de conhecimento técnico com player interativo de waveform e captura instantânea do Gêmeo Digital.
          </p>
        </div>
        <button
          type="button"
          onClick={() => saveCurrentCfdSnapshot(`Live Snapshot (${new Date().toTimeString().slice(0, 5)})`)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-[var(--text-on-accent)]"
        >
          <Plus size={14} /> Capture Current Twin
        </button>
      </div>

      <BlobTabs
        activeId={filter}
        onChange={(id) => setFilter(id)}
        accentColor="var(--accent)"
        tabs={[
          { id: 'ALL', label: 'All Artifacts', badge: savedItems.length },
          { id: 'CFD_SNAPSHOT', label: 'CFD Snapshots' },
          { id: 'WAR_ROOM_AUDIO', label: 'War-Room Audio' },
          { id: 'ARCHITECTURE_DOC', label: 'Architecture Docs' },
          { id: 'RUNBOOK_NOTE', label: 'Runbook Notes' },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:col-span-9">
          {visible.map((item) => (
            <div key={item.id} className="aether-card flex flex-col justify-between gap-3 p-4">
              <div className="space-y-2.5">
                {item.highlightValue && (
                  <div
                    className={`rounded-2xl p-4 ${
                      item.highlightAccent
                        ? 'bg-gradient-to-br from-[#ff5d4d] to-[#e14232] text-white'
                        : 'bg-gradient-to-br from-cyan-500/20 to-indigo-500/20'
                    }`}
                  >
                    <div className="font-mono-tabular text-2xl font-extrabold">
                      {item.highlightValue}
                    </div>
                    <div className="text-[11px] opacity-85">{item.collection}</div>
                  </div>
                )}

                {item.kind === 'WAR_ROOM_AUDIO' && (
                  <AudioWaveformPlayer
                    seed={item.id}
                    durationSec={item.audioDurationSec ?? 160}
                  />
                )}

                <div>
                  <div className="flex items-center justify-between text-[10px] opacity-65">
                    <span>{item.kind}</span>
                    <span>{item.createdAtLabel}</span>
                  </div>
                  <h3 className="mt-1 text-sm font-bold">{item.title}</h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.summary}</p>
                </div>
              </div>

              {item.snapshotPreset && (
                <button
                  type="button"
                  onClick={() => {
                    loadPreset(item.snapshotPreset!, true);
                    setActiveModule('cfd-studio');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] py-1.5 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <Flame size={13} /> Restore in CFD Studio
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Collections Sidebar (Ref: BCB55635 Saved) */}
        <div className="aether-card h-fit space-y-3 p-4 xl:col-span-3">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-bold">
            <FolderOpen size={15} className="text-[var(--accent)]" /> Collections
          </h3>
          <div className="space-y-2">
            {collections.map((col) => {
              const cnt = savedItems.filter((i) => i.collection === col).length;
              return (
                <div
                  key={col}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-2 truncate font-medium">
                    <Bookmark size={12} className="text-[var(--accent)]" /> {col}
                  </span>
                  <span className="font-mono-tabular font-bold opacity-70">{cnt}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
