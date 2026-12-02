import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Radio,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { IncidentTask, SavedArtifactItem } from '@aether/shared-types';
import { AudioWaveformPlayer } from '@/components/primitives/SkeuoControls';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

export type IncidentBadgeSeverity = IncidentTask['severity'] | 'RESOLVED';

export interface IncidentBadgeItem {
  label: string;
  severity?: IncidentBadgeSeverity;
}

export interface TranscriptSegment {
  timestamp: string;
  speaker: string;
  text: string;
}

export interface WarRoomWaveformCardProps {
  item: SavedArtifactItem;
  severity?: IncidentBadgeSeverity;
  incidentCode?: string;
  incidentBadges?: ReadonlyArray<string | IncidentBadgeItem>;
  speakerLabel?: string;
  transcriptSummary?: string;
  transcriptSegments?: ReadonlyArray<TranscriptSegment>;
  defaultExpanded?: boolean;
  className?: string;
}

const SEVERITY_STYLES: Record<IncidentBadgeSeverity, string> = {
  P0: 'border-rose-500/40 bg-rose-500/15 text-rose-500',
  P1: 'border-amber-500/40 bg-amber-500/15 text-amber-500',
  P2: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-500',
  P3: 'border-slate-400/35 bg-slate-500/15 text-[var(--text-secondary)]',
  RESOLVED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500',
};

function inferIncidentCode(item: SavedArtifactItem): string {
  const hashMatch = item.title.match(/#(\d+)/);
  if (hashMatch?.[1]) return `INC-${hashMatch[1]}`;
  return `WR-${item.id.toUpperCase()}`;
}

function inferSeverity(item: SavedArtifactItem): IncidentBadgeSeverity {
  const text = `${item.title} ${item.summary}`.toLowerCase();
  if (text.includes('critical') || text.includes('p0') || text.includes('throttle')) return 'P0';
  if (text.includes('incident') || text.includes('rack') || text.includes('recircula')) return 'P1';
  if (text.includes('post-mortem') || text.includes('debrief')) return 'RESOLVED';
  return 'P2';
}

function buildDefaultTranscriptSegments(item: SavedArtifactItem): TranscriptSegment[] {
  const duration = item.audioDurationSec ?? 160;
  const mid = Math.round(duration * 0.45);
  const end = Math.round(duration * 0.85);
  const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return [
    {
      timestamp: '0:08',
      speaker: 'SRE Lead',
      text: `Abertura do briefing "${item.title}" no escopo ${item.collection}.`,
    },
    {
      timestamp: fmt(mid),
      speaker: 'Thermal Ops',
      text: item.summary,
    },
    {
      timestamp: fmt(end),
      speaker: 'AetherBot AI',
      text: 'Mitigação registrada no ledger e parâmetros validados no Gêmeo Digital CFD.',
    },
  ];
}

/**
 * Módulo 08 — Card completo de briefing de áudio de War-Room com player waveform,
 * badges de incidente e painel retrátil de transcrição resumida.
 */
export const WarRoomWaveformCard: React.FC<WarRoomWaveformCardProps> = ({
  item,
  severity,
  incidentCode,
  incidentBadges,
  speakerLabel = 'War-Room SRE Audio',
  transcriptSummary,
  transcriptSegments,
  defaultExpanded = false,
  className = '',
}) => {
  const [transcriptOpen, setTranscriptOpen] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);

  const resolvedSeverity = severity ?? inferSeverity(item);
  const resolvedCode = incidentCode ?? inferIncidentCode(item);

  const normalizedBadges = useMemo<IncidentBadgeItem[]>(() => {
    if (incidentBadges && incidentBadges.length > 0) {
      return incidentBadges.map((b) => (typeof b === 'string' ? { label: b } : b));
    }
    return [
      { label: item.collection },
      { label: speakerLabel },
    ];
  }, [incidentBadges, item.collection, speakerLabel]);

  const segments = useMemo(
    () => (transcriptSegments && transcriptSegments.length > 0 ? transcriptSegments : buildDefaultTranscriptSegments(item)),
    [transcriptSegments, item]
  );

  const resolvedSummary =
    transcriptSummary ??
    `${item.summary} (${item.collection} · duração ${Math.floor((item.audioDurationSec ?? 160) / 60)}m${String((item.audioDurationSec ?? 160) % 60).padStart(2, '0')}s).`;

  const handleToggleTranscript = (): void => {
    aetherAudio.playTactileClick(transcriptOpen ? 440 : 620);
    setTranscriptOpen((prev) => !prev);
  };

  const handleCopySummary = async (): Promise<void> => {
    aetherAudio.playTactileClick(580);
    const fullText = [
      `[${resolvedCode} · ${resolvedSeverity}] ${item.title}`,
      resolvedSummary,
      ...segments.map((seg) => `[${seg.timestamp}] ${seg.speaker}: ${seg.text}`),
    ].join('\n');

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(fullText);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className={`aether-card flex flex-col justify-between gap-3 p-4 ${className}`}>
      {/* Topo: Badges de Incidente + Timestamp */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`font-mono-tabular inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${SEVERITY_STYLES[resolvedSeverity]}`}
            >
              {resolvedSeverity === 'P0' ? <AlertOctagon size={11} /> : <ShieldAlert size={11} />}
              {resolvedSeverity}
            </span>

            <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-0.5 text-[10px] font-bold">
              <Radio size={11} className="text-[var(--accent)]" />
              {resolvedCode}
            </span>

            {normalizedBadges.map((badge, idx) => (
              <span
                key={`${badge.label}-${idx}`}
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  badge.severity
                    ? SEVERITY_STYLES[badge.severity]
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)]'
                }`}
              >
                {badge.label}
              </span>
            ))}
          </div>

          <span className="font-mono-tabular text-[10px] opacity-65">{item.createdAtLabel}</span>
        </div>

        {/* Título e descrição */}
        <div>
          <h3 className="font-display text-sm font-bold leading-snug">{item.title}</h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.summary}</p>
        </div>

        {/* Player interativo de Waveform */}
        <AudioWaveformPlayer seed={item.id} durationSec={item.audioDurationSec ?? 160} />
      </div>

      {/* Ação de Transcrição Resumida */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-expanded={transcriptOpen}
            onClick={handleToggleTranscript}
            className="inline-flex flex-1 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <FileText size={13} className="text-[var(--accent)]" />
              Transcrição Resumida
            </span>
            {transcriptOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {transcriptOpen && (
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              aria-label="Copiar transcrição resumida"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-1.5 text-[11px] font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          )}
        </div>

        {transcriptOpen && (
          <div className="aether-recessed space-y-2.5 p-3 text-xs">
            <div className="flex items-start gap-2">
              <Sparkles size={13} className="mt-0.5 shrink-0 text-[var(--accent)]" />
              <p className="leading-relaxed text-[var(--text-primary)]">{resolvedSummary}</p>
            </div>

            <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
              {segments.map((seg) => (
                <div key={`${seg.timestamp}-${seg.speaker}`} className="flex items-baseline gap-2 text-[11px]">
                  <span className="font-mono-tabular shrink-0 rounded bg-[var(--bg-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                    {seg.timestamp}
                  </span>
                  <span className="shrink-0 font-bold text-[var(--text-primary)]">{seg.speaker}:</span>
                  <span className="text-[var(--text-secondary)]">{seg.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
};
