// ============================================================================
// AETHERFLOW v6.0 — KANBO SPRINT OS (BOARD, BEZIER GANTT TIMELINE, TEAM & INBOX)
// Direct Traceability: Video 588054E4 — "Dashboard Kanbo — Projects, tasks and
// sprint planning for teams" (@BUILDINDEX.DEV)
// ============================================================================
import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Diamond,
  Flame,
  GitPullRequest,
  HeartHandshake,
  Kanban,
  Layers,
  MessageSquare,
  Palette,
  Send,
  Sparkles,
  StickyNote,
  Users,
  Zap,
} from 'lucide-react';
import { BlobTabs, type BlobTabItem } from '@/components/primitives/BlobTabs';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

export type KanboTabId = 'BOARD' | 'TIMELINE' | 'TEAM' | 'INBOX';
export type KanboColumnId = 'BACKLOG' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';

interface ChecklistSubItem {
  id: string;
  text: string;
  done: boolean;
}

interface KanboBoardCard {
  id: string;
  code: string;
  title: string;
  tag: string;
  tagColor: string;
  column: KanboColumnId;
  assignee: string;
  avatarBg: string;
  points: number;
  dueLabel: string;
  kind?: 'task' | 'sticky' | 'tokens';
  stickyTone?: { bg: string; border: string; text: string };
  stickyBody?: string;
  checklist?: ChecklistSubItem[];
  swatches?: Array<{ name: string; hex: string }>;
}

interface GanttBarItem {
  id: string;
  label: string;
  owner: string;
  track: string;
  startDay: number; // 0..14 corresponding to Oct 12..Oct 26
  durationDays: number;
  color: string;
  progressPct: number;
  dependsOn?: string[];
  milestoneDay?: number;
  milestoneLabel?: string;
}

interface EngineerWorkload {
  id: string;
  name: string;
  role: string;
  avatar: string;
  avatarColor: string;
  capacityPts: number;
  featurePts: number;
  reviewPts: number;
  bugfixPts: number;
  status: string;
}

interface InboxComment {
  id: string;
  author: string;
  role: string;
  avatarColor: string;
  timestamp: string;
  body: string;
}

interface InboxThreadItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'Design Review' | 'PR Mention' | 'Sprint Blocker' | 'Token Sync';
  timeAgo: string;
  unread: boolean;
  statusChip: 'Needs review' | 'Approved' | 'Changes requested';
  branch: string;
  assignee: string;
  comments: InboxComment[];
}

const COLUMN_ORDER: KanboColumnId[] = ['BACKLOG', 'IN_PROGRESS', 'REVIEW', 'DONE'];

const COLUMN_META: Record<KanboColumnId, { label: string; dotColor: string }> = {
  BACKLOG: { label: 'Backlog', dotColor: '#94a3b8' },
  IN_PROGRESS: { label: 'In progress', dotColor: '#8B5CF6' },
  REVIEW: { label: 'Review', dotColor: '#FBBF24' },
  DONE: { label: 'Done', dotColor: '#10B981' },
};

const DESIGN_TOKEN_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Iris Primary', hex: '#8B5CF6' },
  { name: 'Coral Pulse', hex: '#F43F5E' },
  { name: 'Amber Signal', hex: '#FBBF24' },
  { name: 'Mint Verified', hex: '#10B981' },
];

const INITIAL_CARDS: KanboBoardCard[] = [
  {
    id: 'kb-1',
    code: 'KNB-141',
    title: 'Offline queue delta sync & conflict resolver',
    tag: 'Kernel v6.0',
    tagColor: '#8B5CF6',
    column: 'BACKLOG',
    assignee: 'MV',
    avatarBg: '#6366f1',
    points: 8,
    dueLabel: 'Oct 24',
    checklist: [
      { id: 'c1', text: 'CRDT vector clock serializer', done: true },
      { id: 'c2', text: 'SQLite WAL background flush', done: false },
      { id: 'c3', text: 'Retry jitter backoff spec', done: false },
    ],
  },
  {
    id: 'kb-sticky-1',
    code: 'NOTE-01',
    title: 'UX research note · Haptic detents',
    tag: 'Sticky note',
    tagColor: '#FBBF24',
    column: 'BACKLOG',
    assignee: 'CM',
    avatarBg: '#d97706',
    points: 2,
    dueLabel: 'Oct 22',
    kind: 'sticky',
    stickyTone: {
      bg: '#FEF3C7',
      border: '#FCD34D',
      text: '#78350F',
    },
    stickyBody:
      'Keep spring stiffness at 520 on BlobTabs pill transitions — testers loved the tactile squish on iOS 18.',
  },
  {
    id: 'kb-2',
    code: 'KNB-144',
    title: 'Biometric passkey sheet & FaceID fallback',
    tag: 'Mobile 2.0',
    tagColor: '#F43F5E',
    column: 'IN_PROGRESS',
    assignee: 'LC',
    avatarBg: '#ec4899',
    points: 5,
    dueLabel: 'Oct 21',
    checklist: [
      { id: 'c4', text: 'WebAuthn attestation bridge', done: true },
      { id: 'c5', text: 'Biometric prompt motion curve', done: true },
      { id: 'c6', text: 'Recovery key QR export', done: false },
    ],
  },
  {
    id: 'kb-tokens',
    code: 'KNB-146',
    title: 'Design tokens',
    tag: 'UI System',
    tagColor: '#8B5CF6',
    column: 'IN_PROGRESS',
    assignee: 'CM',
    avatarBg: '#8B5CF6',
    points: 3,
    dueLabel: 'Oct 20',
    kind: 'tokens',
    swatches: DESIGN_TOKEN_SWATCHES,
  },
  {
    id: 'kb-3',
    code: 'KNB-148',
    title: 'Notification settings screen',
    tag: 'Design Review',
    tagColor: '#FBBF24',
    column: 'REVIEW',
    assignee: 'CM',
    avatarBg: '#8B5CF6',
    points: 5,
    dueLabel: 'Today',
    checklist: [
      { id: 'c7', text: 'Quiet hours schedule picker', done: true },
      { id: 'c8', text: 'Per-channel push / digest toggles', done: true },
      { id: 'c9', text: 'WCAG AAA contrast audit', done: true },
      { id: 'c10', text: 'Final copy sign-off (@Ava)', done: false },
    ],
  },
  {
    id: 'kb-sticky-2',
    code: 'NOTE-02',
    title: 'QA reminder · Lavender dark surface',
    tag: 'Sticky note',
    tagColor: '#F43F5E',
    column: 'REVIEW',
    assignee: 'NS',
    avatarBg: '#f43f5e',
    points: 1,
    dueLabel: 'Today',
    kind: 'sticky',
    stickyTone: {
      bg: '#FCE7F3',
      border: '#F9A8D4',
      text: '#831843',
    },
    stickyBody:
      'Verify notification badge dot contrast on warm blush ivory (#FAF6F8) and midnight themes before RC1 cut.',
  },
  {
    id: 'kb-4',
    code: 'KNB-139',
    title: 'Liquid BlobTabs spring navigation bar',
    tag: 'Shipped',
    tagColor: '#10B981',
    column: 'DONE',
    assignee: 'NS',
    avatarBg: '#10B981',
    points: 5,
    dueLabel: 'Oct 18',
    checklist: [
      { id: 'c11', text: 'Poisson height squish formula', done: true },
      { id: 'c12', text: 'Keyboard roving tabindex', done: true },
    ],
  },
  {
    id: 'kb-5',
    code: 'KNB-140',
    title: 'WebGPU telemetry frame budget < 2.1ms',
    tag: 'Kernel v6.0',
    tagColor: '#10B981',
    column: 'DONE',
    assignee: 'AL',
    avatarBg: '#0ea5e9',
    points: 8,
    dueLabel: 'Oct 19',
  },
];

const GANTT_ITEMS: GanttBarItem[] = [
  {
    id: 'g-tokens',
    label: 'Design tokens & OKLCH palette lock',
    owner: 'Chloe M.',
    track: 'Design System',
    startDay: 0,
    durationDays: 4,
    color: '#8B5CF6',
    progressPct: 100,
    milestoneDay: 4,
    milestoneLabel: 'Tokens v2 Freeze',
  },
  {
    id: 'g-nav',
    label: 'BlobTabs shell & gesture router',
    owner: 'Noah S.',
    track: 'Mobile Shell',
    startDay: 3,
    durationDays: 4,
    color: '#10B981',
    progressPct: 100,
    dependsOn: ['g-tokens'],
  },
  {
    id: 'g-auth',
    label: 'Passkey sheet & Kernel v6.0 IPC bridge',
    owner: 'Liam C.',
    track: 'Core Runtime',
    startDay: 5,
    durationDays: 5,
    color: '#F43F5E',
    progressPct: 82,
    dependsOn: ['g-tokens'],
    milestoneDay: 10,
    milestoneLabel: 'Security Gate',
  },
  {
    id: 'g-notif',
    label: 'Notification settings screen & push matrix',
    owner: 'Chloe M.',
    track: 'Product UI',
    startDay: 6,
    durationDays: 5,
    color: '#FBBF24',
    progressPct: 90,
    dependsOn: ['g-nav'],
  },
  {
    id: 'g-sync',
    label: 'Offline CRDT delta sync & RC1 release cut',
    owner: 'Marcus V.',
    track: 'Release QA',
    startDay: 10,
    durationDays: 4,
    color: '#8B5CF6',
    progressPct: 45,
    dependsOn: ['g-auth', 'g-notif'],
    milestoneDay: 14,
    milestoneLabel: 'Mobile 2.0 RC1',
  },
];

const WORKLOAD_ENGINEERS: EngineerWorkload[] = [
  {
    id: 'eng-1',
    name: 'Chloe Mercer',
    role: 'Design Systems Lead',
    avatar: 'CM',
    avatarColor: '#8B5CF6',
    capacityPts: 42,
    featurePts: 24,
    reviewPts: 10,
    bugfixPts: 4,
    status: '90% allocated · Reviewing Notification settings',
  },
  {
    id: 'eng-2',
    name: 'Liam Chen',
    role: 'Kernel & Mobile Runtime',
    avatar: 'LC',
    avatarColor: '#F43F5E',
    capacityPts: 45,
    featurePts: 28,
    reviewPts: 8,
    bugfixPts: 6,
    status: '93% allocated · Passkey attestation',
  },
  {
    id: 'eng-3',
    name: 'Marcus Vance',
    role: 'Staff Sync Architect',
    avatar: 'MV',
    avatarColor: '#6366F1',
    capacityPts: 45,
    featurePts: 22,
    reviewPts: 11,
    bugfixPts: 5,
    status: '84% allocated · Offline CRDT queue',
  },
  {
    id: 'eng-4',
    name: 'Noah Sterling',
    role: 'Motion & UI Engineering',
    avatar: 'NS',
    avatarColor: '#10B981',
    capacityPts: 40,
    featurePts: 20,
    reviewPts: 9,
    bugfixPts: 4,
    status: '82% allocated · Spring micro-interactions',
  },
  {
    id: 'eng-5',
    name: 'Ava Lindqvist',
    role: 'VP Eng · Tech Lead',
    avatar: 'AL',
    avatarColor: '#F59E0B',
    capacityPts: 36,
    featurePts: 12,
    reviewPts: 16,
    bugfixPts: 3,
    status: '86% allocated · Sprint 14 release gate',
  },
];

const INITIAL_INBOX_THREADS: InboxThreadItem[] = [
  {
    id: 'inb-notif',
    title: 'Notification settings screen',
    subtitle: 'Chloe Mercer requested final design + token sign-off on KNB-148',
    category: 'Design Review',
    timeAgo: '4m ago',
    unread: true,
    statusChip: 'Needs review',
    branch: 'feat/mobile-2.0-notification-settings',
    assignee: 'Chloe Mercer',
    comments: [
      {
        id: 'cm-1',
        author: 'Chloe Mercer',
        role: 'Design Systems Lead',
        avatarColor: '#8B5CF6',
        timestamp: '10:24 AM',
        body: 'Updated the Quiet Hours card to use Iris Primary (#8B5CF6) active toggles and Amber Signal (#FBBF24) digest badges. Ready for final Sprint 14 check!',
      },
      {
        id: 'cm-2',
        author: 'Noah Sterling',
        role: 'Motion & UI Eng',
        avatarColor: '#10B981',
        timestamp: '10:31 AM',
        body: 'Spring transitions feel super crisp at 60fps. Verified reduced-motion fallback and dark surface token mappings.',
      },
    ],
  },
  {
    id: 'inb-passkey',
    title: 'Biometric passkey sheet fallback flow',
    subtitle: 'Liam Chen pushed 3 commits to feat/webauthn-mobile-v2',
    category: 'PR Mention',
    timeAgo: '28m ago',
    unread: true,
    statusChip: 'Approved',
    branch: 'feat/webauthn-mobile-v2',
    assignee: 'Liam Chen',
    comments: [
      {
        id: 'cm-3',
        author: 'Liam Chen',
        role: 'Kernel & Mobile Runtime',
        avatarColor: '#F43F5E',
        timestamp: '09:58 AM',
        body: 'Added hardware key recovery QR sheet and zero-copy CBOR credential parser. Benchmark is 0.4ms on A17.',
      },
    ],
  },
  {
    id: 'inb-tokens',
    title: 'Kanbo semantic token sync (v6.0.4)',
    subtitle: 'Automated Figma -> @aether/design-tokens pipeline checks passed',
    category: 'Token Sync',
    timeAgo: '1h ago',
    unread: true,
    statusChip: 'Approved',
    branch: 'chore/kanbo-tokens-sync',
    assignee: 'Ava Lindqvist',
    comments: [
      {
        id: 'cm-4',
        author: 'Ava Lindqvist',
        role: 'VP Engineering',
        avatarColor: '#F59E0B',
        timestamp: '09:12 AM',
        body: 'All 4 core sprint swatches (#8B5CF6, #F43F5E, #FBBF24, #10B981) passed AAA contrast checks on cream-lavender surfaces.',
      },
    ],
  },
  {
    id: 'inb-crdt',
    title: 'SQLite WAL lock contention on cold boot',
    subtitle: 'Marcus Vance linked root-cause trace on KNB-141',
    category: 'Sprint Blocker',
    timeAgo: '3h ago',
    unread: false,
    statusChip: 'Changes requested',
    branch: 'fix/sqlite-wal-checkpoint',
    assignee: 'Marcus Vance',
    comments: [
      {
        id: 'cm-5',
        author: 'Marcus Vance',
        role: 'Staff Sync Architect',
        avatarColor: '#6366F1',
        timestamp: '07:45 AM',
        body: 'Moving initial checkpoint off the UI thread resolved the 18ms spike; queuing final stress test before moving KNB-141 out of Backlog.',
      },
    ],
  },
];

/**
 * Computes a smooth horizontal cubic-Bézier SVG path (`M ... C ...`)
 * connecting the right edge of a predecessor Gantt bar to the left edge
 * of a successor Gantt bar.
 */
export function buildSprintDependencyBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  const dx = Math.max(28, Math.abs(x2 - x1) * 0.52);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export const KanboSprintOsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<KanboTabId>('BOARD');
  const [cards, setCards] = useState<KanboBoardCard[]>(INITIAL_CARDS);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [selectedGanttId, setSelectedGanttId] = useState<string>('g-notif');
  const [pulseMood, setPulseMood] = useState<'FLOW' | 'STEADY' | 'HEADS_DOWN'>('FLOW');
  const [threads, setThreads] = useState<InboxThreadItem[]>(INITIAL_INBOX_THREADS);
  const [selectedThreadId, setSelectedThreadId] = useState<string>('inb-notif');
  const [replyDraft, setReplyDraft] = useState<string>('');

  // Baseline sprint progress: 34/40 tasks completed (85%), dynamically responsive to Board moves
  const initialDoneCount = 2; // kb-4 & kb-5 start in DONE
  const currentBoardDone = useMemo(
    () => cards.filter((c) => c.column === 'DONE').length,
    [cards]
  );
  const completedTasks = Math.min(40, Math.max(0, 34 + (currentBoardDone - initialDoneCount)));
  const totalTasks = 40;
  const sprintPct = Math.round((completedTasks / totalTasks) * 100);

  const unreadCount = useMemo(
    () => threads.filter((t) => t.unread).length,
    [threads]
  );

  const tabs: BlobTabItem<KanboTabId>[] = useMemo(
    () => [
      { id: 'BOARD', label: 'Board', badge: cards.length },
      { id: 'TIMELINE', label: 'Timeline', badge: GANTT_ITEMS.length },
      { id: 'TEAM', label: 'Team', badge: WORKLOAD_ENGINEERS.length },
      { id: 'INBOX', label: 'Inbox', badge: unreadCount },
    ],
    [cards.length, unreadCount]
  );

  const handleAdvanceCard = (cardId: string) => {
    aetherAudio.playTactileClick(660);
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== cardId) return card;
        const idx = COLUMN_ORDER.indexOf(card.column);
        const nextCol = COLUMN_ORDER[(idx + 1) % COLUMN_ORDER.length] ?? 'BACKLOG';
        return { ...card, column: nextCol };
      })
    );
  };

  const handleToggleChecklist = (cardId: string, itemId: string) => {
    aetherAudio.playTactileClick(540);
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== cardId || !card.checklist) return card;
        return {
          ...card,
          checklist: card.checklist.map((item) =>
            item.id === itemId ? { ...item, done: !item.done } : item
          ),
        };
      })
    );
  };

  const handleCopySwatch = (hex: string) => {
    aetherAudio.playTactileClick(740);
    setCopiedHex(hex);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(hex).catch(() => undefined);
    }
    window.setTimeout(() => {
      setCopiedHex((curr) => (curr === hex ? null : curr));
    }, 1400);
  };

  const handleSelectThread = (threadId: string) => {
    aetherAudio.playTactileClick(600);
    setSelectedThreadId(threadId);
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, unread: false } : t))
    );
  };

  const handleUpdateThreadStatus = (
    threadId: string,
    statusChip: InboxThreadItem['statusChip']
  ) => {
    aetherAudio.playTactileClick(700);
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, statusChip } : t))
    );
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    aetherAudio.playTactileClick(780);
    const newComment: InboxComment = {
      id: `cm-${Date.now()}`,
      author: 'You · Sprint Lead',
      role: 'Principal Reviewer',
      avatarColor: '#8B5CF6',
      timestamp: 'Just now',
      body: trimmed,
    };
    setThreads((prev) =>
      prev.map((t) =>
        t.id === selectedThreadId
          ? { ...t, unread: false, comments: [...t.comments, newComment] }
          : t
      )
    );
    setReplyDraft('');
  };

  const selectedThread =
    threads.find((t) => t.id === selectedThreadId) ?? threads[0]!;

  // Gantt coordinate geometry (SVG viewBox 760 x 310)
  const GANTT_LEFT = 210;
  const GANTT_RIGHT = 736;
  const GANTT_SPAN = GANTT_RIGHT - GANTT_LEFT;
  const TOTAL_DAYS = 14; // Oct 12 .. Oct 26
  const TODAY_DAY_OFFSET = 9; // Oct 21
  const ROW_TOP = 54;
  const ROW_HEIGHT = 50;

  const dayToX = (day: number) => GANTT_LEFT + (day / TOTAL_DAYS) * GANTT_SPAN;
  const rowCenterY = (rowIndex: number) => ROW_TOP + rowIndex * ROW_HEIGHT + 18;

  const selectedGantt =
    GANTT_ITEMS.find((g) => g.id === selectedGanttId) ?? GANTT_ITEMS[0]!;

  return (
    <div className="flex flex-col gap-4" data-testid="kanbo-sprint-os-page">
      {/* =====================================================================
          TOP SPRINT HEADER + LIQUID BLOBTABS + LAVENDER PROGRESS HERO CARD
         ===================================================================== */}
      <header className="aether-card flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wide uppercase"
              style={{
                background: 'rgba(139, 92, 246, 0.14)',
                color: '#8B5CF6',
                border: '1px solid rgba(139, 92, 246, 0.28)',
              }}
            >
              <Kanban className="h-3.5 w-3.5" />
              Kanbo Sprint OS
            </span>
            <span className="aether-recessed inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[var(--text-secondary)]">
              <Calendar className="h-3.5 w-3.5 text-[#8B5CF6]" />
              Sprint 14 · Oct 12–26
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
              <Sparkles className="h-3 w-3" /> On track
            </span>
          </div>

          <div>
            <h1 className="font-display text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Mobile app 2.0 / AetherFlow Kernel v6.0
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Cross-functional product, design tokens &amp; kernel runtime sprint workspace
            </p>
          </div>

          <div className="pt-0.5">
            <BlobTabs
              tabs={tabs}
              activeId={activeTab}
              onChange={(id) => {
                aetherAudio.playTactileClick(640);
                setActiveTab(id);
              }}
              accentColor="#8B5CF6"
            />
          </div>
        </div>

        {/* Right Lavender Hero Card: Sprint progress: 85% (34/40 tasks completed) */}
        <div
          className="relative overflow-hidden rounded-2xl p-4 sm:min-w-[290px]"
          style={{
            background:
              'linear-gradient(135deg, rgba(139, 92, 246, 0.20) 0%, rgba(196, 181, 253, 0.28) 55%, rgba(244, 63, 94, 0.10) 100%)',
            border: '1px solid rgba(139, 92, 246, 0.34)',
            boxShadow: '0 12px 28px -8px rgba(139, 92, 246, 0.22)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold tracking-wider text-[#7C3AED] uppercase dark:text-[#C4B5FD]">
                Active Milestone
              </span>
              <div className="font-display mt-0.5 text-lg font-extrabold text-[var(--text-primary)]">
                Sprint progress: {sprintPct}%
              </div>
              <div className="font-mono-tabular mt-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                {completedTasks}/{totalTasks} tasks completed
              </div>
            </div>
            <div className="flex -space-x-2">
              {['CM', 'LC', 'MV', 'NS'].map((initials, idx) => (
                <span
                  key={initials}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-extrabold text-white shadow-sm dark:border-slate-900"
                  style={{
                    backgroundColor:
                      DESIGN_TOKEN_SWATCHES[idx % DESIGN_TOKEN_SWATCHES.length]?.hex ?? '#8B5CF6',
                  }}
                >
                  {initials}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/60 dark:bg-black/30">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${sprintPct}%`,
                background: 'linear-gradient(90deg, #8B5CF6 0%, #A855F7 60%, #EC4899 100%)',
              }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
            <span>5 days remaining</span>
            <span className="font-mono-tabular font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
              RC1 Target · Oct 26
            </span>
          </div>
        </div>
      </header>

      {/* =====================================================================
          VIEW 1: BOARD (4 INTERACTIVE COLUMNS, CHECKLISTS, STICKIES, SWATCHES)
         ===================================================================== */}
      {activeTab === 'BOARD' && (
        <section
          aria-label="Sprint Kanban Board"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4"
        >
          {COLUMN_ORDER.map((colId) => {
            const meta = COLUMN_META[colId];
            const colCards = cards.filter((c) => c.column === colId);

            return (
              <div
                key={colId}
                className="aether-card flex flex-col gap-3 p-3.5"
                data-testid={`kanbo-col-${colId.toLowerCase()}`}
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: meta.dotColor }}
                    />
                    <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                      {meta.label}
                    </h2>
                  </div>
                  <span className="font-mono-tabular aether-recessed px-2 py-0.5 text-xs font-bold text-[var(--text-secondary)]">
                    {colCards.length}
                  </span>
                </div>

                <div className="flex flex-col gap-3">
                  {colCards.map((card) => {
                    // Pastel Sticky Note Card
                    if (card.kind === 'sticky' && card.stickyTone) {
                      return (
                        <article
                          key={card.id}
                          className="rounded-2xl p-3.5 shadow-sm transition-transform hover:-translate-y-0.5"
                          style={{
                            backgroundColor: card.stickyTone.bg,
                            border: `1px solid ${card.stickyTone.border}`,
                            color: card.stickyTone.text,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide">
                              <StickyNote className="h-3.5 w-3.5" />
                              {card.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAdvanceCard(card.id)}
                              title="Advance card to next stage"
                              className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2 py-0.5 text-[10px] font-bold hover:bg-black/15"
                            >
                              Move <ArrowRight className="h-2.5 w-2.5" />
                            </button>
                          </div>
                          <p className="mt-2 text-xs leading-relaxed font-medium">
                            {card.stickyBody}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between text-[10px] font-bold opacity-80">
                            <span>{card.code}</span>
                            <span>{card.dueLabel}</span>
                          </div>
                        </article>
                      );
                    }

                    // Design Tokens Color Swatch Card
                    if (card.kind === 'tokens' && card.swatches) {
                      return (
                        <article
                          key={card.id}
                          className="aether-recessed rounded-2xl border border-[var(--border-subtle)] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--text-primary)]">
                              <Palette className="h-4 w-4 text-[#8B5CF6]" />
                              {card.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAdvanceCard(card.id)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#8B5CF6] hover:bg-[#8B5CF6]/25"
                            >
                              Advance <ArrowRight className="h-2.5 w-2.5" />
                            </button>
                          </div>
                          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                            Sprint 14 semantic palette · Click swatch to copy HEX
                          </p>

                          <div className="mt-3 grid grid-cols-2 gap-2">
                            {card.swatches.map((sw) => {
                              const isCopied = copiedHex === sw.hex;
                              return (
                                <button
                                  key={sw.hex}
                                  type="button"
                                  onClick={() => handleCopySwatch(sw.hex)}
                                  className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-left transition hover:scale-[1.02]"
                                >
                                  <span
                                    className="h-6 w-6 shrink-0 rounded-lg shadow-inner"
                                    style={{ backgroundColor: sw.hex }}
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[10px] font-bold text-[var(--text-primary)]">
                                      {sw.name}
                                    </span>
                                    <span className="font-mono-tabular flex items-center gap-1 text-[10px] font-semibold text-[var(--text-muted)]">
                                      {isCopied ? (
                                        <>
                                          <Check className="h-2.5 w-2.5 text-emerald-500" /> Copied
                                        </>
                                      ) : (
                                        <>
                                          {sw.hex} <Copy className="h-2.5 w-2.5 opacity-60" />
                                        </>
                                      )}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </article>
                      );
                    }

                    // Standard Interactive Sprint Card
                    const doneChecks = card.checklist?.filter((i) => i.done).length ?? 0;
                    const totalChecks = card.checklist?.length ?? 0;

                    return (
                      <article
                        key={card.id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5 shadow-xs transition hover:border-[#8B5CF6]/45"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: `${card.tagColor}1F`,
                              color: card.tagColor,
                            }}
                          >
                            {card.tag}
                          </span>
                          <span className="font-mono-tabular text-[10px] font-semibold text-[var(--text-muted)]">
                            {card.code} · {card.points} pts
                          </span>
                        </div>

                        <h3 className="mt-2 text-xs leading-snug font-bold text-[var(--text-primary)]">
                          {card.title}
                        </h3>

                        {card.checklist && card.checklist.length > 0 && (
                          <div className="mt-2.5 space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                            <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--text-muted)]">
                              <span>Checklist</span>
                              <span className="font-mono-tabular">
                                {doneChecks}/{totalChecks}
                              </span>
                            </div>
                            {card.checklist.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleToggleChecklist(card.id, item.id)}
                                className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[11px] transition hover:bg-black/5 dark:hover:bg-white/5"
                              >
                                <span
                                  className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                    item.done
                                      ? 'border-[#10B981] bg-[#10B981] text-white'
                                      : 'border-[var(--text-muted)]'
                                  }`}
                                >
                                  {item.done && <Check className="h-2.5 w-2.5" />}
                                </span>
                                <span
                                  className={`truncate ${
                                    item.done
                                      ? 'text-[var(--text-muted)] line-through'
                                      : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {item.text}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold text-white"
                              style={{ backgroundColor: card.avatarBg }}
                            >
                              {card.assignee}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                              <Clock className="h-3 w-3" />
                              {card.dueLabel}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleAdvanceCard(card.id)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#8B5CF6]/14 px-2.5 py-1 text-[10px] font-bold text-[#8B5CF6] transition hover:bg-[#8B5CF6] hover:text-white"
                          >
                            Advance <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* =====================================================================
          VIEW 2: TIMELINE (SPRINT GANTT WITH CUBIC-BEZIER DEPENDENCY ARROWS)
         ===================================================================== */}
      {activeTab === 'TIMELINE' && (
        <section aria-label="Sprint Gantt Timeline" className="aether-card flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
                Sprint 14 Dependency Roadmap · Oct 12–26
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Interactive Gantt schedule with cubic-Bézier predecessor links, milestone diamonds &amp; live Today cursor
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                <span className="h-2.5 w-2.5 rotate-45 bg-[#F59E0B]" /> Milestone Gate
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#F43F5E]">
                <span className="h-3 w-0.5 bg-[#F43F5E]" /> Today · Oct 21
              </span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3">
            <svg
              viewBox="0 0 760 315"
              className="min-w-[700px] w-full select-none"
              role="img"
              aria-label="Sprint 14 Gantt chart with dependency curves and Today marker"
            >
              <defs>
                <marker
                  id="kanbo-dep-arrow"
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#8B5CF6" />
                </marker>
              </defs>

              {/* Vertical Day Grid Columns (Oct 12 .. Oct 26) */}
              {Array.from({ length: TOTAL_DAYS + 1 }, (_, dayIdx) => {
                const x = dayToX(dayIdx);
                const dateNum = 12 + dayIdx;
                return (
                  <g key={dayIdx}>
                    <line
                      x1={x}
                      y1={34}
                      x2={x}
                      y2={298}
                      stroke="currentColor"
                      strokeOpacity={dayIdx % 2 === 0 ? 0.11 : 0.05}
                      strokeDasharray={dayIdx % 2 === 0 ? undefined : '3 3'}
                    />
                    {dayIdx % 2 === 0 && (
                      <text
                        x={x}
                        y={22}
                        textAnchor="middle"
                        className="fill-[var(--text-muted)] text-[10px] font-semibold"
                      >
                        Oct {dateNum}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Horizontal Row Guides & Left Track Labels */}
              {GANTT_ITEMS.map((item, idx) => {
                const cy = rowCenterY(idx);
                const isSelected = item.id === selectedGanttId;
                return (
                  <g
                    key={`row-${item.id}`}
                    onClick={() => {
                      aetherAudio.playTactileClick(610);
                      setSelectedGanttId(item.id);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      x={6}
                      y={cy - 20}
                      width={744}
                      height={40}
                      rx={10}
                      fill={isSelected ? 'rgba(139, 92, 246, 0.08)' : 'transparent'}
                    />
                    <text
                      x={14}
                      y={cy - 2}
                      className="fill-[var(--text-primary)] text-[11px] font-bold"
                    >
                      {item.label.length > 27 ? `${item.label.slice(0, 27)}…` : item.label}
                    </text>
                    <text
                      x={14}
                      y={cy + 12}
                      className="fill-[var(--text-muted)] text-[9.5px] font-medium"
                    >
                      {item.owner} · {item.track}
                    </text>
                  </g>
                );
              })}

              {/* Curved Cubic-Bézier Dependency Arrows */}
              {GANTT_ITEMS.flatMap((succ, succIdx) => {
                if (!succ.dependsOn) return [];
                return succ.dependsOn.map((predId) => {
                  const predIdx = GANTT_ITEMS.findIndex((p) => p.id === predId);
                  if (predIdx < 0) return null;
                  const pred = GANTT_ITEMS[predIdx]!;
                  const x1 = dayToX(pred.startDay + pred.durationDays);
                  const y1 = rowCenterY(predIdx);
                  const x2 = dayToX(succ.startDay) - 3;
                  const y2 = rowCenterY(succIdx);
                  const d = buildSprintDependencyBezier(x1, y1, x2, y2);

                  return (
                    <path
                      key={`${predId}->${succ.id}`}
                      d={d}
                      fill="none"
                      stroke="#8B5CF6"
                      strokeWidth={1.85}
                      strokeOpacity={0.85}
                      markerEnd="url(#kanbo-dep-arrow)"
                      data-testid={`bezier-dep-${predId}-${succ.id}`}
                    />
                  );
                });
              })}

              {/* Gantt Task Bars & Milestone Diamonds */}
              {GANTT_ITEMS.map((item, idx) => {
                const x = dayToX(item.startDay);
                const w = Math.max(24, (item.durationDays / TOTAL_DAYS) * GANTT_SPAN);
                const cy = rowCenterY(idx);
                const isSelected = item.id === selectedGanttId;

                return (
                  <g
                    key={`bar-${item.id}`}
                    onClick={() => {
                      aetherAudio.playTactileClick(650);
                      setSelectedGanttId(item.id);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={cy - 11}
                      width={w}
                      height={22}
                      rx={8}
                      fill={item.color}
                      fillOpacity={0.22}
                      stroke={item.color}
                      strokeWidth={isSelected ? 2 : 1.2}
                    />
                    <rect
                      x={x}
                      y={cy - 11}
                      width={(w * item.progressPct) / 100}
                      height={22}
                      rx={8}
                      fill={item.color}
                    />
                    <text
                      x={x + 8}
                      y={cy + 4}
                      className="fill-white text-[10px] font-extrabold drop-shadow-xs"
                    >
                      {item.progressPct}%
                    </text>

                    {/* Milestone Diamond */}
                    {item.milestoneDay !== undefined && (
                      <g
                        transform={`translate(${dayToX(item.milestoneDay)}, ${cy})`}
                        data-testid={`milestone-${item.id}`}
                      >
                        <polygon
                          points="0,-8 8,0 0,8 -8,0"
                          fill="#FBBF24"
                          stroke="#1e1528"
                          strokeWidth={1.4}
                        />
                        {item.milestoneLabel && (
                          <text
                            x={11}
                            y={3.5}
                            className="fill-[var(--text-primary)] text-[9.5px] font-bold"
                          >
                            {item.milestoneLabel}
                          </text>
                        )}
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Vertical Today Marker */}
              <g data-testid="gantt-today-marker">
                <line
                  x1={dayToX(TODAY_DAY_OFFSET)}
                  y1={30}
                  x2={dayToX(TODAY_DAY_OFFSET)}
                  y2={302}
                  stroke="#F43F5E"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <rect
                  x={dayToX(TODAY_DAY_OFFSET) - 26}
                  y={26}
                  width={52}
                  height={16}
                  rx={8}
                  fill="#F43F5E"
                />
                <text
                  x={dayToX(TODAY_DAY_OFFSET)}
                  y={37}
                  textAnchor="middle"
                  className="fill-white text-[9.5px] font-extrabold"
                >
                  Today
                </text>
              </g>
            </svg>
          </div>

          {/* Selected Stream Inspector Footer */}
          <div className="aether-recessed flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
            <div className="flex items-center gap-2.5">
              <Diamond className="h-4 w-4 text-[#8B5CF6]" />
              <span className="font-bold text-[var(--text-primary)]">{selectedGantt.label}</span>
              <span className="text-[var(--text-muted)]">
                ({selectedGantt.owner} · Oct {12 + selectedGantt.startDay}–Oct{' '}
                {12 + selectedGantt.startDay + selectedGantt.durationDays})
              </span>
            </div>
            <div className="font-mono-tabular flex items-center gap-3 font-bold">
              <span style={{ color: selectedGantt.color }}>
                Completion: {selectedGantt.progressPct}%
              </span>
              {selectedGantt.milestoneLabel && (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-amber-500">
                  Gate: {selectedGantt.milestoneLabel}
                </span>
              )}
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          VIEW 3: TEAM (TOP KPIS + LEFT WORKLOAD STACKED BARS + RIGHT TEAM PULSE)
         ===================================================================== */}
      {activeTab === 'TEAM' && (
        <section aria-label="Sprint Team Velocity and Workload" className="flex flex-col gap-4">
          {/* Top 3 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Lavender Velocity Card */}
            <div
              className="rounded-2xl p-4"
              style={{
                background:
                  'linear-gradient(135deg, rgba(139, 92, 246, 0.22) 0%, rgba(196, 181, 253, 0.30) 100%)',
                border: '1px solid rgba(139, 92, 246, 0.36)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
                  Sprint velocity
                </span>
                <Zap className="h-4 w-4 text-[#8B5CF6]" />
              </div>
              <div className="font-display font-mono-tabular mt-1.5 text-2xl font-extrabold text-[var(--text-primary)]">
                Sprint velocity: 228 pts
              </div>
              <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                +14% vs Sprint 13 rolling 3-sprint average (200 pts)
              </p>
            </div>

            {/* Cycle Time KPI */}
            <div className="aether-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--text-muted)]">Delivery speed</span>
                <Clock className="h-4 w-4 text-[#FBBF24]" />
              </div>
              <div className="font-display font-mono-tabular mt-1.5 text-2xl font-extrabold text-[var(--text-primary)]">
                Cycle time: 1.8d
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Down 0.4d from last sprint · p90 review turnaround 4.2h
              </p>
            </div>

            {/* PR Merge Rate KPI */}
            <div className="aether-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--text-muted)]">Code health</span>
                <GitPullRequest className="h-4 w-4 text-[#10B981]" />
              </div>
              <div className="font-display font-mono-tabular mt-1.5 text-2xl font-extrabold text-[var(--text-primary)]">
                PR merge rate: 94%
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                62/66 pull requests merged clean with zero CI rollbacks
              </p>
            </div>
          </div>

          {/* Bottom Split: Left Workload Stacked Capacity Bars + Right Team Pulse */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left Workload Card */}
            <div className="aether-card flex flex-col gap-4 p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#8B5CF6]" />
                  <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
                    Workload
                  </h2>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#8B5CF6]" /> Feature
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#FBBF24]" /> Review
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#F43F5E]" /> Bugfix
                  </span>
                </div>
              </div>

              <div className="space-y-3.5">
                {WORKLOAD_ENGINEERS.map((eng) => {
                  const assigned = eng.featurePts + eng.reviewPts + eng.bugfixPts;
                  const utilPct = Math.round((assigned / eng.capacityPts) * 100);
                  const featW = (eng.featurePts / eng.capacityPts) * 100;
                  const revW = (eng.reviewPts / eng.capacityPts) * 100;
                  const bugW = (eng.bugfixPts / eng.capacityPts) * 100;

                  return (
                    <div key={eng.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold text-white"
                            style={{ backgroundColor: eng.avatarColor }}
                          >
                            {eng.avatar}
                          </span>
                          <span className="font-bold text-[var(--text-primary)]">{eng.name}</span>
                          <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                            · {eng.role}
                          </span>
                        </div>
                        <span className="font-mono-tabular font-bold text-[var(--text-secondary)]">
                          {assigned}/{eng.capacityPts} pts ({utilPct}%)
                        </span>
                      </div>

                      {/* Horizontal Stacked Capacity Bar */}
                      <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--bg-surface-recessed)] p-0.5">
                        <div
                          className="h-full rounded-l-full bg-[#8B5CF6]"
                          style={{ width: `${featW}%` }}
                          title={`Feature: ${eng.featurePts} pts`}
                        />
                        <div
                          className="h-full bg-[#FBBF24]"
                          style={{ width: `${revW}%` }}
                          title={`Review: ${eng.reviewPts} pts`}
                        />
                        <div
                          className="h-full rounded-r-full bg-[#F43F5E]"
                          style={{ width: `${bugW}%` }}
                          title={`Bugfix: ${eng.bugfixPts} pts`}
                        />
                      </div>

                      <div className="text-[11px] text-[var(--text-muted)]">{eng.status}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Team Pulse Focus / Morale Card */}
            <div className="aether-card flex flex-col justify-between gap-4 p-5 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <HeartHandshake className="h-4 w-4 text-[#F43F5E]" />
                    <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
                      Team pulse
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/14 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500">
                    <Flame className="h-3 w-3" /> 9.2 / 10 Morale
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Sprint 14 async check-in · Focus windows &amp; sustainable pace index
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="aether-recessed p-3">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Deep-work focus
                    </span>
                    <div className="font-mono-tabular mt-1 text-xl font-extrabold text-[#8B5CF6]">
                      4.6h / day
                    </div>
                    <span className="text-[10px] text-emerald-500">No-meeting Tue/Thu active</span>
                  </div>
                  <div className="aether-recessed p-3">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Blocker resolution
                    </span>
                    <div className="font-mono-tabular mt-1 text-xl font-extrabold text-[#10B981]">
                      2.1h avg
                    </div>
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      1 active WAL check left
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    Log your current focus mode
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'FLOW', label: 'Deep Flow · Maker time' },
                        { id: 'STEADY', label: 'Pairing & PR Reviews' },
                        { id: 'HEADS_DOWN', label: 'RC1 Bug Bash' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          aetherAudio.playTactileClick(630);
                          setPulseMood(mode.id);
                        }}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                          pulseMood === mode.id
                            ? 'bg-[#8B5CF6] text-white shadow-sm'
                            : 'aether-recessed text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#8B5CF6]/25 bg-[#8B5CF6]/10 p-3 text-xs text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">Retro highlight:</strong> Adopting
                shared OKLCH &amp; Kanbo tokens cut mobile design-to-PR handoff time by 34% this
                sprint.
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          VIEW 4: INBOX (SPLIT-PANE TRIAGE + NOTIFICATION SETTINGS REVIEW THREAD)
         ===================================================================== */}
      {activeTab === 'INBOX' && (
        <section
          aria-label="Kanbo Triage Inbox"
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          {/* Left Notification List with Unread Dots */}
          <div className="aether-card flex flex-col gap-3 p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#8B5CF6]" />
                <h2 className="font-display text-sm font-extrabold text-[var(--text-primary)]">
                  Triage Inbox
                </h2>
                <span className="font-mono-tabular rounded-full bg-[#8B5CF6]/15 px-2 py-0.5 text-[11px] font-bold text-[#8B5CF6]">
                  {unreadCount} unread
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  aetherAudio.playTactileClick(580);
                  setThreads((prev) => prev.map((t) => ({ ...t, unread: false })));
                }}
                className="text-[11px] font-semibold text-[#8B5CF6] hover:underline"
              >
                Mark all read
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {threads.map((item) => {
                const isSelected = item.id === selectedThread.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectThread(item.id)}
                    className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] hover:border-[#8B5CF6]/40'
                    }`}
                  >
                    <span className="mt-1.5 flex h-2.5 w-2.5 shrink-0 items-center justify-center">
                      {item.unread ? (
                        <span
                          className="h-2.5 w-2.5 rounded-full bg-[#8B5CF6]"
                          data-testid={`unread-dot-${item.id}`}
                        />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]/40" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold tracking-wide text-[#8B5CF6] uppercase">
                          {item.category}
                        </span>
                        <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                          {item.timeAgo}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-xs font-extrabold text-[var(--text-primary)]">
                        {item.title}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Detailed Review Thread */}
          <div className="aether-card flex flex-col justify-between gap-4 p-5 lg:col-span-7">
            <div className="space-y-4">
              {/* Thread Header + Status Chips */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#8B5CF6]">
                      {selectedThread.category}
                    </span>
                    <span className="font-mono-tabular rounded-full bg-[var(--bg-surface-recessed)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                      {selectedThread.branch}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        selectedThread.statusChip === 'Approved'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : selectedThread.statusChip === 'Changes requested'
                            ? 'bg-rose-500/15 text-rose-500'
                            : 'bg-amber-500/15 text-amber-500'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {selectedThread.statusChip}
                    </span>
                  </div>
                  <h3 className="font-display mt-2 text-lg font-extrabold text-[var(--text-primary)]">
                    {selectedThread.title}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">{selectedThread.subtitle}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleUpdateThreadStatus(selectedThread.id, 'Approved')}
                    className="rounded-full bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white transition hover:opacity-90"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateThreadStatus(selectedThread.id, 'Changes requested')
                    }
                    className="aether-recessed rounded-full px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Request changes
                  </button>
                </div>
              </div>

              {/* Token & Component Spec Preview Box */}
              <div className="aether-recessed rounded-2xl p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-[#8B5CF6]" />
                    Referenced Design Token Preview
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    radius-card: 20px · WCAG AAA
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {DESIGN_TOKEN_SWATCHES.map((tok) => (
                    <span
                      key={tok.hex}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: tok.hex }}
                      />
                      <span>{tok.name}</span>
                      <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                        {tok.hex}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Comments Thread */}
              <div className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)]">
                  <MessageSquare className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  Review discussion ({selectedThread.comments.length})
                </div>

                {selectedThread.comments.map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold text-white"
                          style={{ backgroundColor: comment.avatarColor }}
                        >
                          {comment.author
                            .split(' ')
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join('')}
                        </span>
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                          {comment.author}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          · {comment.role}
                        </span>
                      </div>
                      <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                        {comment.timestamp}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {comment.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Reply Box */}
            <form onSubmit={handleSendReply} className="flex items-center gap-2 pt-2">
              <input
                type="text"
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                placeholder={`Reply to ${selectedThread.title}…`}
                aria-label="Write a review comment"
                className="aether-recessed flex-1 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#8B5CF6] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#7C3AED]"
              >
                <Send className="h-3.5 w-3.5" />
                Reply
              </button>
            </form>
          </div>
        </section>
      )}
    </div>
  );
};
