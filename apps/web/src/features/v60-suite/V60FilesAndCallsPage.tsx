// ============================================================================
// AETHERFLOW v5.0 — MODULE 13: V60 ROSEWOOD SUITE (FILES VAULT & VOIP CALLS)
// + V57 SPATIAL ARCHITECTURAL GLASS WORKSPACE
// Rastreabilidade Direta:
//   - Vídeo 11 (2704A11F-D3E0-48DD-A5D4-6D6251417405.MP4 — Dashboard V60: Overview, Files, Calls)
//   - Vídeo 12 (9E6C6CC9-D9F5-4AE0-BC3D-8AF078D0340E.MP4 — Glassy Dashboard V57: Home, Saved Tinted Glass)
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Folder,
  HardDrive,
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  Plus,
  Radio,
  Search,
  Sparkles,
  Star,
  Upload,
} from 'lucide-react';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

type V60SubTab = 'OVERVIEW_V60' | 'FILES_VAULT' | 'VOIP_CALLS' | 'SPATIAL_V57';

interface VaultFileItem {
  id: string;
  name: string;
  folder: 'Contracts' | 'Proposals' | 'Invoices' | 'Brand assets';
  sizeLabel: string;
  modifiedLabel: string;
  owner: string;
  tag: string;
}

const INITIAL_VAULT_FILES: VaultFileItem[] = [
  {
    id: 'f-1',
    name: 'Q4_Enterprise_Proposal_v3.pdf',
    folder: 'Proposals',
    sizeLabel: '14.2 MB',
    modifiedLabel: 'Today, 11:42 AM',
    owner: 'Marcus Bell',
    tag: '$148K Final Review',
  },
  {
    id: 'f-2',
    name: 'Zenith_Retail_MSA_Signed.pdf',
    folder: 'Contracts',
    sizeLabel: '8.7 MB',
    modifiedLabel: 'Yesterday, 4:15 PM',
    owner: 'Elena Rostova',
    tag: 'Verified SHA-256',
  },
  {
    id: 'f-3',
    name: 'Pricing_Matrix_2026_GB200.xlsx',
    folder: 'Invoices',
    sizeLabel: '4.1 MB',
    modifiedLabel: 'Nov 24, 2026',
    owner: 'Andriy Matyuh',
    tag: 'FOCUS 1.1 Schema',
  },
  {
    id: 'f-4',
    name: 'Brand_Guidelines_Lumen_v2.fig',
    folder: 'Brand assets',
    sizeLabel: '41.4 MB',
    modifiedLabel: 'Nov 21, 2026',
    owner: 'Robert Vance',
    tag: 'Spatial Glass V57',
  },
];

const DIALPAD_KEYS: Array<{ digit: string; sub: string; freqHz: number }> = [
  { digit: '1', sub: 'OO', freqHz: 697 },
  { digit: '2', sub: 'ABC', freqHz: 770 },
  { digit: '3', sub: 'DEF', freqHz: 852 },
  { digit: '4', sub: 'GHI', freqHz: 720 },
  { digit: '5', sub: 'JKL', freqHz: 800 },
  { digit: '6', sub: 'MNO', freqHz: 880 },
  { digit: '7', sub: 'PQRS', freqHz: 852 },
  { digit: '8', sub: 'TUV', freqHz: 900 },
  { digit: '9', sub: 'WXYZ', freqHz: 941 },
  { digit: '*', sub: 'SIP', freqHz: 640 },
  { digit: '0', sub: '+', freqHz: 960 },
  { digit: '#', sub: 'EXT', freqHz: 1020 },
];

const V57_SPATIAL_SAVED_CARDS = [
  {
    id: 'sp-1',
    title: 'Q4 Design System Spec',
    category: 'Architecture',
    updated: '2h ago',
    tint: 'from-sky-500/35 via-blue-600/20 to-slate-900/60 border-sky-400/40',
    accent: 'text-sky-300',
    metric: '98.4% Token Parity',
  },
  {
    id: 'sp-2',
    title: 'Client Onboarding Flow',
    category: 'Enterprise SLA',
    updated: '5h ago',
    tint: 'from-amber-500/35 via-orange-600/20 to-slate-900/60 border-amber-400/40',
    accent: 'text-amber-300',
    metric: '$48.5k MRR Impact',
  },
  {
    id: 'sp-3',
    title: 'Making Analytics Turn-Key',
    category: 'DCGM & Redfish',
    updated: 'Yesterday',
    tint: 'from-purple-500/35 via-indigo-600/20 to-slate-900/60 border-purple-400/40',
    accent: 'text-purple-300',
    metric: '164h Logged',
  },
  {
    id: 'sp-4',
    title: 'Visuals for Monthly Deck',
    category: 'CFD Heatmaps',
    updated: '2d ago',
    tint: 'from-emerald-500/35 via-teal-600/20 to-slate-900/60 border-emerald-400/40',
    accent: 'text-emerald-300',
    metric: '88% Completion',
  },
  {
    id: 'sp-5',
    title: 'Micro-interactions that Matter',
    category: 'Motion Physics',
    updated: '3d ago',
    tint: 'from-rose-500/35 via-pink-600/20 to-slate-900/60 border-rose-400/40',
    accent: 'text-rose-300',
    metric: '60 FPS W3C Wipe',
  },
  {
    id: 'sp-6',
    title: 'Competitor Teardown 2026',
    category: 'Strategy',
    updated: '4d ago',
    tint: 'from-cyan-500/35 via-sky-600/20 to-slate-900/60 border-cyan-400/40',
    accent: 'text-cyan-300',
    metric: '12 Active Projects',
  },
];

export const V60FilesAndCallsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<V60SubTab>('VOIP_CALLS');
  const [files, setFiles] = useState<VaultFileItem[]>(INITIAL_VAULT_FILES);
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [fileQuery, setFileQuery] = useState<string>('');

  // VoIP Live Call & Dialer State (Ref: 2704A11F F110-F148)
  const [dialedNumber, setDialedNumber] = useState<string>('+1 (415) 890-4321');
  const [callActive, setCallActive] = useState<boolean>(true);
  const [callMuted, setCallMuted] = useState<boolean>(false);
  const [callOnHold, setCallOnHold] = useState<boolean>(false);
  const [callRecording, setCallRecording] = useState<boolean>(true);
  const [callSeconds, setCallSeconds] = useState<number>(252); // 04:12 exact match

  useEffect(() => {
    if (!callActive || callOnHold) return;
    const id = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [callActive, callOnHold]);

  const formattedCallTimer = useMemo(() => {
    const mins = Math.floor(callSeconds / 60)
      .toString()
      .padStart(2, '0');
    const secs = (callSeconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }, [callSeconds]);

  const filteredFiles = useMemo(
    () =>
      files.filter(
        (f) =>
          (selectedFolder === 'ALL' || f.folder === selectedFolder) &&
          (f.name.toLowerCase().includes(fileQuery.toLowerCase()) ||
            f.owner.toLowerCase().includes(fileQuery.toLowerCase()))
      ),
    [files, selectedFolder, fileQuery]
  );

  const handleDialKey = (digit: string, freqHz: number) => {
    aetherAudio.playTactileClick(freqHz);
    setDialedNumber((prev) => (prev.length >= 22 ? digit : `${prev}${digit}`));
  };

  const handleUploadSimulatedFile = () => {
    aetherAudio.playTactileClick(820);
    const nextId = `f-${files.length + 1}`;
    setFiles((prev) => [
      {
        id: nextId,
        name: `CFD_HallB_Thermal_Audit_v${files.length + 1}.pdf`,
        folder: 'Proposals',
        sizeLabel: '6.8 MB',
        modifiedLabel: 'Just now',
        owner: 'Commander',
        tag: 'ASHRAE TC 9.9',
      },
      ...prev,
    ]);
  };

  return (
    <section
      aria-label="Dashboard V60 Rosewood Files & VoIP Calls + V57 Spatial Glass (Refs 2704A11F & 9E6C6CC9)"
      className="space-y-4"
    >
      {/* Hero Header Banner Rosewood V60 (Ref 2704A11F 00:01) */}
      <div
        className="relative overflow-hidden rounded-3xl border border-rose-300/25 p-6 text-white shadow-2xl"
        style={{
          background:
            'linear-gradient(125deg, #4a152b 0%, #7a2342 48%, #a63a5e 85%, #381020 100%)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-white/15 px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-rose-100 backdrop-blur-md">
                DASHBOARD V60 ROSEWOOD &amp; V57 SPATIAL GLASS
              </span>
              <span className="font-mono text-xs text-rose-200/80">
                Refs 2704A11F &amp; 9E6C6CC9
              </span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight">
              Good morning, Marcus — 4 deals closing this week ($148K in final review)
            </h1>
            <p className="mt-1 text-xs text-rose-100/80">
              Unified Cloud Files Vault (68.4 GB), Live VoIP War-Room Call Bridge (04:12 Renewal
              Walkthrough) &amp; Spatial V57 Architectural Workspace.
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-rose-200/80 bg-black/25 font-mono shadow-inner">
              <span className="text-base font-extrabold">68%</span>
              <span className="text-[9px] uppercase text-rose-200">Quota</span>
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/15 bg-black/30 p-1.5 backdrop-blur-md">
              {(
                [
                  { id: 'VOIP_CALLS', label: 'Calls & Dialer (V60)' },
                  { id: 'FILES_VAULT', label: 'Files Vault (68.4 GB)' },
                  { id: 'OVERVIEW_V60', label: 'V60 Executive ($440K)' },
                  { id: 'SPATIAL_V57', label: 'Spatial Glass V57' },
                ] as Array<{ id: V60SubTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? 'bg-white text-[#591831] shadow-md'
                      : 'text-rose-100/80 hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* SUB-ABA 1: VOIP CALLS & WAR-ROOM DIALER (Ref 2704A11F 00:04) */}
      {activeTab === 'VOIP_CALLS' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Coluna 1 (5 cols): Live Call Card com Waveform em Tempo Real ("Renewal terms walkthrough" 04:12) */}
          <div
            className="flex flex-col justify-between rounded-3xl border border-rose-400/30 p-6 text-white shadow-2xl lg:col-span-5"
            style={{
              background:
                'linear-gradient(155deg, #2d121e 0%, #591c35 55%, #1c0c14 100%)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 rounded-full bg-rose-500/25 px-3 py-1 font-mono text-xs font-semibold text-rose-200">
                <span className="h-2 w-2 animate-ping rounded-full bg-rose-400" />
                {callActive ? (callOnHold ? 'CALL ON HOLD' : 'LIVE CALL') : 'CALL ENDED'}
              </span>
              <span className="font-mono text-xl font-extrabold tabular-nums text-rose-200">
                {formattedCallTimer}
              </span>
            </div>

            <div className="my-5">
              <div className="font-mono text-xs uppercase tracking-wider text-rose-300/80">
                Zenith Retail • Enterprise GPU SLA Bridge
              </div>
              <h2 className="mt-1 font-display text-2xl font-extrabold">
                Renewal terms walkthrough
              </h2>
              <p className="mt-1 text-xs text-rose-100/75">
                Participants: Marcus Bell (Host), Elena Rostova (Thermal SRE), Wilson AI Copilot
              </p>

              {/* Barras de Waveform Acústico da Chamada */}
              <div className="mt-5 flex h-16 items-center justify-between gap-1 rounded-2xl border border-white/10 bg-black/35 px-4 py-2">
                {Array.from({ length: 28 }).map((_, idx) => {
                  const activeWave = callActive && !callMuted && !callOnHold;
                  const hPct = activeWave
                    ? 22 + Math.round(Math.abs(Math.sin(idx * 0.65 + callSeconds * 0.9)) * 74)
                    : 14;
                  return (
                    <span
                      key={idx}
                      style={{ height: `${hPct}%` }}
                      className={`w-1.5 rounded-full transition-all duration-300 ${
                        activeWave ? 'bg-rose-400' : 'bg-white/20'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Botões de Controle de Chamada */}
            <div className="grid grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => setCallMuted((m) => !m)}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 text-xs font-semibold transition ${
                  callMuted
                    ? 'border-amber-400/50 bg-amber-500/25 text-amber-200'
                    : 'border-white/15 bg-white/10 hover:bg-white/20'
                }`}
              >
                {callMuted ? <MicOff size={16} /> : <Mic size={16} />}
                <span>{callMuted ? 'Muted' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCallOnHold((h) => !h)}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 text-xs font-semibold transition ${
                  callOnHold
                    ? 'border-sky-400/50 bg-sky-500/25 text-sky-200'
                    : 'border-white/15 bg-white/10 hover:bg-white/20'
                }`}
              >
                <Pause size={16} />
                <span>{callOnHold ? 'Resume' : 'Hold'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCallRecording((r) => !r)}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 text-xs font-semibold transition ${
                  callRecording
                    ? 'border-rose-300/50 bg-rose-500/30 text-rose-100'
                    : 'border-white/15 bg-white/10 hover:bg-white/20'
                }`}
              >
                <Radio size={16} />
                <span>{callRecording ? 'Rec ON' : 'Record'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCallActive((a) => !a)}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-xs font-bold shadow-lg transition ${
                  callActive
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                }`}
              >
                {callActive ? <PhoneOff size={16} /> : <PhoneCall size={16} />}
                <span>{callActive ? 'End call' : 'Redial'}</span>
              </button>
            </div>
          </div>

          {/* Coluna 2 (4 cols): Interactive Tactile Dialer (Teclado 0-9, *, #) */}
          <div className="aether-card flex flex-col justify-between p-5 lg:col-span-4">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h3 className="font-display text-sm font-bold">Dialer</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  SIP / War-Room Direct Bridge
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDialedNumber('')}
                className="rounded-lg px-2 py-1 font-mono text-[11px] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"
              >
                Clear
              </button>
            </div>

            <div className="my-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-3 text-center font-mono text-lg font-bold tracking-wider">
              {dialedNumber || '+1 (___) ___-____'}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {DIALPAD_KEYS.map((k) => (
                <button
                  key={k.digit}
                  type="button"
                  onClick={() => handleDialKey(k.digit, k.freqHz)}
                  className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] py-2.5 transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] active:scale-95"
                >
                  <span className="font-mono text-base font-extrabold">{k.digit}</span>
                  <span className="font-mono text-[9px] tracking-widest opacity-60">
                    {k.sub}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                aetherAudio.playTactileClick(620);
                setCallActive(true);
                setCallSeconds(0);
              }}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#9e3b5d] py-3 text-xs font-bold text-white shadow-lg transition hover:bg-[#822c4a]"
            >
              <Phone size={15} />
              <span>Call Bridge ({dialedNumber || 'Direct'})</span>
            </button>
          </div>

          {/* Coluna 3 (3 cols): Call Metrics & Call Log (Ref 2704A11F 00:04) */}
          <div className="aether-card flex flex-col justify-between p-5 lg:col-span-3">
            <div>
              <h3 className="font-display text-sm font-bold">Call metrics</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">Today&apos;s bridge SLA</p>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">Calls today</div>
                  <div className="mt-1 font-mono text-xl font-extrabold">14</div>
                </div>
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">Avg duration</div>
                  <div className="mt-1 font-mono text-xl font-extrabold">8m 42s</div>
                </div>
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">Conversion</div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-emerald-500">
                    32%
                  </div>
                </div>
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">Missed</div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-rose-500">1</div>
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <div className="font-mono text-[11px] font-bold uppercase opacity-70">
                Recent Call Log
              </div>
              {[
                {
                  who: 'Zenith Retail CAB',
                  dur: '18m 12s',
                  time: '10:30 AM',
                  ok: true,
                },
                {
                  who: 'BrightView Media FinOps',
                  dur: '11m 05s',
                  time: '09:15 AM',
                  ok: true,
                },
                {
                  who: 'CDU Vendor Escalation',
                  dur: 'Missed',
                  time: '08:02 AM',
                  ok: false,
                },
              ].map((c) => (
                <div
                  key={c.who}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    {c.ok ? (
                      <PhoneIncoming size={14} className="text-emerald-500" />
                    ) : (
                      <PhoneMissed size={14} className="text-rose-500" />
                    )}
                    <div>
                      <div className="font-semibold">{c.who}</div>
                      <div className="font-mono text-[10px] opacity-65">{c.time}</div>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-semibold">{c.dur}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 2: FILES VAULT (68.4 GB Storage Ring + Folders + Recent Files — Ref 2704A11F 00:02-00:03) */}
      {activeTab === 'FILES_VAULT' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Storage Donut Card (68.4 GB / 100 GB) */}
          <div className="aether-card flex flex-col justify-between p-5 lg:col-span-4">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">Storage</h3>
                <HardDrive size={16} className="text-[#9e3b5d]" />
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Immutable Telemetry, Contracts &amp; CFD Snapshots
              </p>
            </div>

            <div className="my-5 flex items-center justify-center">
              <div className="relative flex h-40 w-40 flex-col items-center justify-center rounded-full border-[12px] border-[#9e3b5d] shadow-inner">
                <span className="font-mono text-2xl font-extrabold">68.4</span>
                <span className="font-mono text-[11px] opacity-70">of 100 GB used</span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#9e3b5d]" />
                  CFD Field Snapshots
                </span>
                <span className="font-mono font-bold">31.2 GB</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  Enterprise Contracts &amp; MSAs
                </span>
                <span className="font-mono font-bold">22.8 GB</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />
                  War-Room Audio Briefs
                </span>
                <span className="font-mono font-bold">14.4 GB</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleUploadSimulatedFile}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#9e3b5d] py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-[#7a2342]"
            >
              <Upload size={14} />
              <span>+ Upload Telemetry Artifact</span>
            </button>
          </div>

          {/* Folders Grid + Recent Files Table */}
          <div className="aether-card flex flex-col justify-between p-5 lg:col-span-8">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-base font-bold">Folders</h3>
                <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-1.5 text-xs">
                  <Search size={13} className="opacity-60" />
                  <input
                    value={fileQuery}
                    onChange={(e) => setFileQuery(e.target.value)}
                    placeholder="Filter files or owners..."
                    className="bg-transparent outline-none"
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { name: 'Contracts', count: '24 files', size: '22.8 GB' },
                  { name: 'Proposals', count: '18 files', size: '16.4 GB' },
                  { name: 'Invoices', count: '42 files', size: '11.0 GB' },
                  { name: 'Brand assets', count: '15 files', size: '18.2 GB' },
                ].map((folder) => {
                  const active = selectedFolder === folder.name;
                  return (
                    <button
                      key={folder.name}
                      type="button"
                      onClick={() =>
                        setSelectedFolder(active ? 'ALL' : folder.name)
                      }
                      className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                        active
                          ? 'border-[#9e3b5d] bg-[#9e3b5d]/15'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] hover:border-[#9e3b5d]/50'
                      }`}
                    >
                      <Folder size={20} className="text-[#9e3b5d]" />
                      <div className="mt-2 font-display text-xs font-bold">
                        {folder.name}
                      </div>
                      <div className="font-mono text-[10px] opacity-65">
                        {folder.count} • {folder.size}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-display text-sm font-bold">Recent files</h4>
                {selectedFolder !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedFolder('ALL')}
                    className="font-mono text-xs text-[#9e3b5d] underline"
                  >
                    Show all folders
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {filteredFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      {file.name.endsWith('.xlsx') ? (
                        <FileSpreadsheet size={16} className="text-emerald-500" />
                      ) : (
                        <FileText size={16} className="text-[#9e3b5d]" />
                      )}
                      <div>
                        <div className="font-semibold">{file.name}</div>
                        <div className="font-mono text-[10px] opacity-65">
                          {file.folder} • {file.owner}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-[11px]">
                      <span className="rounded-full bg-[#9e3b5d]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#9e3b5d]">
                        {file.tag}
                      </span>
                      <span className="opacity-70">{file.sizeLabel}</span>
                      <span className="hidden opacity-60 sm:inline">
                        {file.modifiedLabel}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 3: V60 EXECUTIVE OVERVIEW ($440K Close Quarter + $425K Pipeline + Hot Leads 4) */}
      {activeTab === 'OVERVIEW_V60' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="aether-card p-5">
            <div className="text-xs text-[var(--text-secondary)]">
              Close the quarter stronger
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold text-[#9e3b5d]">
              $440K
            </div>
            <div className="mt-3 flex items-center justify-between font-mono text-xs">
              <span>Closed: $310K</span>
              <span>Target: $210K</span>
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-500">
                49%
              </span>
            </div>
          </div>

          <div className="aether-card p-5">
            <div className="text-xs text-[var(--text-secondary)]">
              Pipeline by stage
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold">$425K</div>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center font-mono text-[10px]">
              <div className="rounded-lg bg-[#9e3b5d]/15 p-1.5">Lead $95K</div>
              <div className="rounded-lg bg-[#9e3b5d]/25 p-1.5">Qual $110K</div>
              <div className="rounded-lg bg-[#9e3b5d]/40 p-1.5 text-white">
                Prop $125K
              </div>
              <div className="rounded-lg bg-[#9e3b5d] p-1.5 text-white">
                Neg $95K
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-[#8c2d4f] p-5 text-white shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-200">
                Hot leads
              </span>
              <Sparkles size={16} className="text-rose-200" />
            </div>
            <div className="my-2 font-mono text-4xl font-extrabold">4</div>
            <div className="text-xs text-rose-100/80">
              Zenith Retail, Saffron AI, BrightView Media, Nova Core
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 4: GLASSY V57 SPATIAL ARCHITECTURAL WORKSPACE (Ref 9E6C6CC9) */}
      {activeTab === 'SPATIAL_V57' && (
        <div
          className="space-y-4 rounded-3xl border border-white/20 p-6 text-white shadow-2xl"
          style={{
            background:
              'radial-gradient(circle at 80% 15%, rgba(251, 146, 60, 0.28), transparent 45%), radial-gradient(circle at 15% 80%, rgba(56, 189, 248, 0.24), transparent 50%), rgba(20, 18, 22, 0.88)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-4">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-amber-300">
                GLASSY DASHBOARD V57 • SPATIAL ARCHITECTURAL VIEWPORT
              </span>
              <h2 className="font-display text-xl font-extrabold">
                Good evening, Robert — Spatial Saved &amp; Productivity Deck
              </h2>
            </div>

            <div className="grid grid-cols-4 gap-2 font-mono text-xs">
              <div className="rounded-2xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-md">
                <div className="text-[10px] text-white/70">Projects</div>
                <div className="text-base font-extrabold">12</div>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-md">
                <div className="text-[10px] text-white/70">Revenue</div>
                <div className="text-base font-extrabold text-emerald-300">$48.5k</div>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-md">
                <div className="text-[10px] text-white/70">Hours</div>
                <div className="text-base font-extrabold text-sky-300">164h</div>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-md">
                <div className="text-[10px] text-white/70">Completion</div>
                <div className="text-base font-extrabold text-amber-300">88%</div>
              </div>
            </div>
          </div>

          {/* Bento Grid 3x2 de Tinted Spatial Glass Cards (Ref 9E6C6CC9 00:04 Saved) */}
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {V57_SPATIAL_SAVED_CARDS.map((card) => (
              <div
                key={card.id}
                className={`flex flex-col justify-between rounded-3xl border bg-gradient-to-br p-5 shadow-xl backdrop-blur-xl transition hover:-translate-y-1 ${card.tint}`}
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-black/35 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white/90">
                    {card.category}
                  </span>
                  <Star size={14} className={card.accent} />
                </div>

                <div className="my-4">
                  <h3 className="font-display text-base font-extrabold text-white">
                    {card.title}
                  </h3>
                  <p className={`mt-1 font-mono text-xs font-bold ${card.accent}`}>
                    {card.metric}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-white/10 pt-2.5 font-mono text-[10px] text-white/70">
                  <span>Updated {card.updated}</span>
                  <span>Spatial Lens Ready</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
