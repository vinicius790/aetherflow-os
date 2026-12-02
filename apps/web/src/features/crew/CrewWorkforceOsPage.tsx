// ============================================================================
// AETHERFLOW v5.0 — MODULE 14: CREW WORKFORCE OS (PEOPLE 3D CONSTELLATION,
// TIME OFF GANTT, HIRING PIPELINE FUNNEL & PAYROLL COUNTDOWN)
// Rastreabilidade Direta: Vídeo 13 (36C3365A-C38F-4584-BAB9-A4601DA2DE39.MP4)
// Build Index (@BUILDINDEX.DEV) — Implementa literalmente a projeção perspectiva 3D
// mostrada em `components/charts/Constellation.tsx` no vídeo!
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Check,
  Clock,
  DollarSign,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

type CrewTabId = 'PEOPLE_OVERVIEW' | 'TIME_OFF' | 'HIRING_PIPELINE' | 'PAYROLL';

export interface ConstellationNode3D {
  id: string;
  name: string;
  role: string;
  dept: 'Engineering' | 'Thermal-SRE' | 'AI-Research' | 'Product-Design';
  x: number;
  y: number;
  z: number;
  color: string;
}

/**
 * Equação literal extraída frame-a-frame de `components/charts/Constellation.tsx`
 * no Vídeo 13 (`36C3365A-C38F-4584-BAB9-A4601DA2DE39.MP4`):
 *
 * const project = (x: number, y: number, z: number) => {
 *   const x1 = x * cry - z * sry;
 *   const z1 = x * sry + z * cry;
 *   const y2 = y * crx - z1 * srx;
 *   const z2 = y * srx + z1 * crx;
 *   const k = F / (z2 + CAM);
 *   return { x: cx + x1 * k * W, cy: cy + y2 * k * (F / CAM), z: z2 };
 * };
 */
export function projectConstellationPoint3D(
  x: number,
  y: number,
  z: number,
  rotYRad: number,
  rotXRad: number,
  width: number,
  height: number,
  focalLengthF = 2.4,
  camDist = 3.2
): { x: number; cy: number; k: number; z: number } {
  const cry = Math.cos(rotYRad);
  const sry = Math.sin(rotYRad);
  const crx = Math.cos(rotXRad);
  const srx = Math.sin(rotXRad);

  const cx = width * 0.5;
  const cyCenter = height * 0.5;
  const W = Math.min(width, height) * 0.42;

  const x1 = x * cry - z * sry;
  const z1 = x * sry + z * cry;
  const y2 = y * crx - z1 * srx;
  const z2 = y * srx + z1 * crx;
  const k = focalLengthF / Math.max(0.35, z2 + camDist);

  return {
    x: cx + x1 * k * W,
    cy: cyCenter + y2 * k * W * (focalLengthF / camDist),
    k,
    z: z2,
  };
}

const CONSTELLATION_NODES: ConstellationNode3D[] = [
  { id: 'n1', name: 'Ava Lindqvist', role: 'VP Engineering', dept: 'Engineering', x: -0.55, y: -0.25, z: 0.2, color: '#38bdf8' },
  { id: 'n2', name: 'Marcus Vance', role: 'Staff Rust/WASM', dept: 'Engineering', x: -0.75, y: -0.05, z: 0.45, color: '#38bdf8' },
  { id: 'n3', name: 'Liam Chen', role: 'WebGPU Kernel Lead', dept: 'Engineering', x: -0.42, y: 0.18, z: -0.3, color: '#38bdf8' },
  { id: 'n4', name: 'Elena Rostova', role: 'Principal Thermal SRE', dept: 'Thermal-SRE', x: 0.52, y: -0.32, z: 0.15, color: '#facc15' },
  { id: 'n5', name: 'Ana Souza', role: 'CDU & Silvae Lead', dept: 'Thermal-SRE', x: 0.74, y: -0.1, z: -0.25, color: '#facc15' },
  { id: 'n6', name: 'Devon Brooks', role: 'Redfish BMC Eng', dept: 'Thermal-SRE', x: 0.38, y: 0.12, z: 0.5, color: '#facc15' },
  { id: 'n7', name: 'Sora Takahashi', role: 'PINN / FNO Scientist', dept: 'AI-Research', x: 0.05, y: 0.55, z: -0.2, color: '#34d399' },
  { id: 'n8', name: 'Nadia Al-Mansoor', role: 'OTel GenAI Architect', dept: 'AI-Research', x: -0.18, y: 0.68, z: 0.35, color: '#34d399' },
  { id: 'n9', name: 'Chloe Mercer', role: 'Design Systems Lead', dept: 'Product-Design', x: 0.12, y: -0.62, z: -0.4, color: '#c084fc' },
  { id: 'n10', name: 'Noah Sterling', role: 'Motion & Shaders', dept: 'Product-Design', x: -0.15, y: -0.5, z: 0.3, color: '#c084fc' },
];

interface LeaveRequestItem {
  id: string;
  person: string;
  role: string;
  type: 'Annual PTO' | 'Conference' | 'Sick leave';
  dates: string;
  days: number;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
}

const INITIAL_LEAVE_REQUESTS: LeaveRequestItem[] = [
  { id: 'lr-1', person: 'Paul Estrada', role: 'Staff Kernel Engineer', type: 'Annual PTO', dates: 'Nov 12 – Nov 18', days: 5, status: 'PENDING' },
  { id: 'lr-2', person: 'Mila Kowalski', role: 'Senior Product Designer', type: 'Conference', dates: 'Nov 20 – Nov 22', days: 3, status: 'PENDING' },
  { id: 'lr-3', person: 'Devon Brooks', role: 'Thermal Reliability SRE', type: 'Sick leave', dates: 'Nov 25 – Nov 26', days: 2, status: 'PENDING' },
];

export const CrewWorkforceOsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<CrewTabId>('PEOPLE_OVERVIEW');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestItem[]>(INITIAL_LEAVE_REQUESTS);
  const [payrollExecuted, setPayrollExecuted] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Renderizador Canvas2D HiDPI da Constelação 3D (Ref 36C3365A Constellation.tsx)
  useEffect(() => {
    if (activeTab !== 'PEOPLE_OVERVIEW') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let angleY = 0.35;
    const angleX = 0.22;

    const renderFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(300, rect.width);
      const h = Math.max(260, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      // Literal call from video 36C3365A line 179-180:
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      angleY += 0.0045;

      const projected = CONSTELLATION_NODES.filter(
        (n) => selectedDept === 'ALL' || n.dept === selectedDept
      ).map((node) => ({
        node,
        proj: projectConstellationPoint3D(node.x, node.y, node.z, angleY, angleX, w, h),
      }));

      // Conexões neurais entre membros da constelação
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const a = projected[i];
          const b = projected[j];
          const sameDept = a.node.dept === b.node.dept;
          const dist = Math.hypot(a.proj.x - b.proj.x, a.proj.cy - b.proj.cy);
          if (sameDept || dist < 155) {
            ctx.beginPath();
            ctx.moveTo(a.proj.x, a.proj.cy);
            ctx.lineTo(b.proj.x, b.proj.cy);
            ctx.strokeStyle = sameDept
              ? `${a.node.color}66`
              : 'rgba(148, 163, 184, 0.16)';
            ctx.lineWidth = sameDept ? 1.6 : 0.9;
            ctx.stroke();
          }
        }
      }

      // Desenho dos nós com brilho radial
      for (const { node, proj } of projected) {
        const radius = Math.max(4.5, 7.5 * proj.k);
        const grad = ctx.createRadialGradient(
          proj.x,
          proj.cy,
          1,
          proj.x,
          proj.cy,
          radius * 2.8
        );
        grad.addColorStop(0, node.color);
        grad.addColorStop(1, 'rgba(11, 17, 32, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(proj.x, proj.cy, radius * 2.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(proj.x, proj.cy, radius * 0.65, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 11px Inter, sans-serif';
        ctx.fillText(node.name, proj.x + radius + 5, proj.cy + 3);
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [activeTab, selectedDept]);

  const handleLeaveDecision = (id: string, status: 'APPROVED' | 'DECLINED') => {
    aetherAudio.playTactileClick(status === 'APPROVED' ? 840 : 420);
    setLeaveRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status } : r))
    );
  };

  return (
    <section
      aria-label="Crew Workforce OS — People 3D Constellation, Time Off, Hiring & Payroll (Ref 36C3365A)"
      className="space-y-4"
    >
      {/* Top Bar Azul-Cobalto & Amarelo Solar (Ref 36C3365A Parallax Labs) */}
      <header className="aether-card flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#2563eb] font-display text-sm font-extrabold text-white shadow-md">
            PL
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-extrabold">
                Parallax Labs • Crew Workforce OS
              </span>
              <span className="rounded-md bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-500">
                Ref 36C3365A (@BUILDINDEX.DEV)
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              3D Euler-Perspective People Constellation, Gantt Time-Off, Hiring Funnel &amp; $1.42M
              Payroll Engine
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-1.5">
          {(
            [
              { id: 'PEOPLE_OVERVIEW', label: 'People overview (120)' },
              { id: 'TIME_OFF', label: 'Time off (13.5d)' },
              { id: 'HIRING_PIPELINE', label: 'Hiring (482 → 7)' },
              { id: 'PAYROLL', label: 'Payroll ($1.42M)' },
            ] as Array<{ id: CrewTabId; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                activeTab === tab.id
                  ? 'bg-[#2563eb] text-white shadow-md'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* ABA 1: PEOPLE OVERVIEW + 3D PEOPLE CONSTELLATION (Ref 36C3365A 00:00-00:01) */}
      {activeTab === 'PEOPLE_OVERVIEW' && (
        <div className="space-y-4">
          {/* 4 KPIs Superiores (120 Amarelo | 7 Open roles | 2.8 yrs | 6.8% Turnover) */}
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div className="rounded-3xl bg-[#facc15] p-5 text-slate-950 shadow-lg">
              <div className="flex items-center justify-between text-xs font-bold uppercase">
                <span>Total headcount</span>
                <Users size={16} />
              </div>
              <div className="mt-2 font-mono text-4xl font-extrabold">120</div>
              <div className="mt-1 font-mono text-xs font-semibold">
                +8 engineers this quarter
              </div>
            </div>

            <div className="aether-card p-5">
              <div className="text-xs text-[var(--text-secondary)]">Open roles</div>
              <div className="mt-2 font-mono text-3xl font-extrabold">7</div>
              <div className="mt-1 font-mono text-xs text-emerald-500">
                12 active offers in flight
              </div>
            </div>

            <div className="aether-card p-5">
              <div className="text-xs text-[var(--text-secondary)]">Avg tenure</div>
              <div className="mt-2 font-mono text-3xl font-extrabold">
                2.8 <small className="text-sm font-normal">yrs</small>
              </div>
              <div className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                94% senior retention
              </div>
            </div>

            <div className="aether-card p-5">
              <div className="text-xs text-[var(--text-secondary)]">Turnover rate</div>
              <div className="mt-2 font-mono text-3xl font-extrabold">6.8%</div>
              <div className="mt-1 font-mono text-xs text-emerald-500">
                -1.4% below industry avg
              </div>
            </div>
          </div>

          {/* Centro: 3D People Constellation Canvas + Direita: Engagement Score +62 & Time Away */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="relative overflow-hidden rounded-3xl border border-blue-500/30 bg-[#0b1120] p-5 text-white shadow-2xl lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-extrabold">
                    People constellation
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    3D Perspective Projection: k = F / (z2 + CAM) • HiDPI Canvas2D
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {['ALL', 'Engineering', 'Thermal-SRE', 'AI-Research', 'Product-Design'].map(
                    (dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => setSelectedDept(dept)}
                        className={`rounded-xl px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                          selectedDept === dept
                            ? 'bg-blue-600 text-white'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                      >
                        {dept}
                      </button>
                    )
                  )}
                </div>
              </div>

              <canvas
                ref={canvasRef}
                className="mt-3 h-[310px] w-full rounded-2xl bg-[#070b16]"
              />
            </div>

            <div className="flex flex-col justify-between gap-4 lg:col-span-4">
              <div className="aether-card p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      Engagement score
                    </div>
                    <div className="mt-1 font-mono text-3xl font-extrabold text-emerald-500">
                      +62
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-mono text-xs font-bold text-emerald-500">
                    Top 5% eNPS
                  </span>
                </div>
              </div>

              <div className="aether-card flex-1 p-5">
                <h3 className="font-display text-sm font-bold">Time away</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  On-call &amp; PTO coverage today
                </p>
                <div className="mt-3 space-y-2.5">
                  {[
                    { name: 'Olivia Bennett', tag: 'Annual PTO • Back Mon' },
                    { name: 'Lucas Meyer', tag: 'KubeCon Speaker • Back Fri' },
                    { name: 'Hannah Abbott', tag: 'Parental Leave' },
                  ].map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-2 text-xs"
                    >
                      <span className="font-semibold">{p.name}</span>
                      <span className="font-mono text-[10px] opacity-70">{p.tag}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: TIME OFF (Gantt Timeline + Pending Requests + Leave Balance 13.5 / 2 / 4 — Ref 36C3365A 00:02-00:03) */}
      {activeTab === 'TIME_OFF' && (
        <div className="space-y-4">
          {/* Gantt Timeline Horizontal */}
          <div className="aether-card p-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">
                  Team Time Off Timeline (November)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  24/7 NOC Thermal SRE Quorum Guard: Minimum 3 senior engineers on-call
                </p>
              </div>
              <Calendar size={16} className="text-[#2563eb]" />
            </div>

            <div className="mt-4 space-y-2.5">
              {[
                { name: 'Paul Estrada', startCol: '20%', width: '28%', color: 'bg-blue-600', label: 'PTO (5d)' },
                { name: 'Mila Kowalski', startCol: '48%', width: '18%', color: 'bg-amber-400 text-slate-950', label: 'Conf (3d)' },
                { name: 'Devon Brooks', startCol: '68%', width: '14%', color: 'bg-emerald-500', label: 'Sick (2d)' },
              ].map((row) => (
                <div key={row.name} className="flex items-center gap-3 text-xs">
                  <span className="w-36 shrink-0 font-semibold">{row.name}</span>
                  <div className="relative h-7 flex-1 rounded-xl bg-[var(--bg-surface-recessed)]">
                    <div
                      style={{ left: row.startCol, width: row.width }}
                      className={`absolute top-1 flex h-5 items-center justify-center rounded-lg px-2 font-mono text-[10px] font-bold text-white ${row.color}`}
                    >
                      {row.label}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Pending Requests com Approve / Decline */}
            <div className="aether-card p-5 lg:col-span-7">
              <h3 className="font-display text-sm font-bold">Pending requests</h3>
              <div className="mt-3 space-y-2.5">
                {leaveRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold">{req.person}</div>
                      <div className="font-mono text-[11px] opacity-70">
                        {req.type} • {req.dates} ({req.days} days)
                      </div>
                    </div>

                    {req.status === 'PENDING' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLeaveDecision(req.id, 'APPROVED')}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#2563eb] px-3 py-1.5 font-semibold text-white shadow-sm hover:bg-blue-500"
                        >
                          <Check size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLeaveDecision(req.id, 'DECLINED')}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 font-semibold hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <X size={13} /> Decline
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          req.status === 'APPROVED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        {req.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Leave Balance (13.5 Annual | 2 Sick | 4 Floating — Ref 36C3365A 00:03) */}
            <div className="aether-card flex flex-col justify-between p-5 lg:col-span-5">
              <h3 className="font-display text-sm font-bold">Leave balance</h3>
              <div className="my-4 grid grid-cols-3 gap-3 text-center">
                {[
                  { val: '13.5', label: 'Annual leave', ring: 'border-blue-600' },
                  { val: '2', label: 'Sick leave', ring: 'border-amber-400' },
                  { val: '4', label: 'Floating days', ring: 'border-emerald-500' },
                ].map((g) => (
                  <div
                    key={g.label}
                    className="flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3"
                  >
                    <div
                      className={`flex h-16 w-16 items-center justify-center rounded-full border-4 ${g.ring} font-mono text-base font-extrabold`}
                    >
                      {g.val}
                    </div>
                    <span className="mt-2 text-[11px] font-medium opacity-75">
                      {g.label}
                    </span>
                  </div>
                ))}
              </div>
              <div className="font-mono text-[11px] opacity-65">
                Accrual rate: +1.75 days/month • Zero SLA conflict
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: HIRING PIPELINE (Funnel 482->146->88->12->7 + Time to Hire 22 days + Candidates — Ref 36C3365A 00:04-00:05) */}
      {activeTab === 'HIRING_PIPELINE' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Pipeline Funnel Card Azul-Noturno */}
            <div className="rounded-3xl border border-blue-500/30 bg-[#0b1120] p-5 text-white shadow-xl lg:col-span-8">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-extrabold">
                  Pipeline funnel
                </h3>
                <span className="font-mono text-xs text-blue-300">
                  Conversion: 1.45% Applied → Hired
                </span>
              </div>

              <div className="mt-5 grid grid-cols-5 gap-3 text-center">
                {[
                  { stage: 'Applied', count: 482, color: 'border-blue-500/50 bg-blue-500/15' },
                  { stage: 'Screen', count: 146, color: 'border-sky-400/50 bg-sky-400/15' },
                  { stage: 'Interview', count: 88, color: 'border-indigo-400/50 bg-indigo-400/15' },
                  { stage: 'Offer', count: 12, color: 'border-amber-400/60 bg-amber-400/20 text-amber-200' },
                  { stage: 'Hired', count: 7, color: 'border-emerald-400/60 bg-emerald-400/20 text-emerald-200' },
                ].map((s) => (
                  <div
                    key={s.stage}
                    className={`rounded-2xl border p-3.5 ${s.color}`}
                  >
                    <div className="font-mono text-2xl font-extrabold">{s.count}</div>
                    <div className="mt-1 text-xs opacity-80">{s.stage}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Time to Hire 22 days */}
            <div className="aether-card flex flex-col justify-between p-5 lg:col-span-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">Time to hire</span>
                <Clock size={15} className="text-[#2563eb]" />
              </div>
              <div className="my-2 font-mono text-4xl font-extrabold">
                22 <small className="text-base font-normal">days</small>
              </div>
              <div className="font-mono text-xs text-emerald-500">
                -4 days faster vs Q3 benchmark
              </div>
            </div>
          </div>

          {/* Candidates Kanban 4 Colunas */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            {[
              {
                col: 'Applied (482)',
                items: [
                  { name: 'Klara Novak', role: 'Staff Rust/WASM', score: '4.9' },
                  { name: 'Tariq Hassan', role: 'WebGPU Shader Eng', score: '4.8' },
                ],
              },
              {
                col: 'Screen (146)',
                items: [
                  { name: 'Felix Lindholm', role: 'Thermal CFD Scientist', score: '4.9' },
                  { name: 'Mei-Ling Zhou', role: 'ML Infra SRE', score: '4.7' },
                ],
              },
              {
                col: 'Interview (88)',
                items: [
                  { name: 'Mateo Silva', role: 'Principal FinOps Arch', score: '5.0' },
                  { name: 'Anya Petrova', role: 'Redfish/Modbus Eng', score: '4.8' },
                ],
              },
              {
                col: 'Offer (12)',
                items: [
                  { name: 'Dr. Julian Vance', role: 'Lead PINN/Multigrid', score: '5.0' },
                ],
              },
            ].map((group) => (
              <div key={group.col} className="aether-card space-y-2.5 p-4">
                <div className="border-b border-[var(--border-subtle)] pb-2 font-display text-xs font-bold">
                  {group.col}
                </div>
                {group.items.map((cand) => (
                  <div
                    key={cand.name}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>{cand.name}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono text-amber-500">
                        <Star size={11} /> {cand.score}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] opacity-70">
                      {cand.role}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA 4: PAYROLL (Friday Oct 30 Countdown 03:14:22:08 + $1,086,400 + $1.42M Donut + $1,546,120 Ledger — Ref 36C3365A 00:06-00:08) */}
      {activeTab === 'PAYROLL' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Card Azul-Cobalto Next Payroll Run */}
          <div className="flex flex-col justify-between rounded-3xl bg-gradient-to-br from-[#1d4ed8] to-[#1e3a8a] p-6 text-white shadow-2xl lg:col-span-5">
            <div>
              <span className="rounded-full bg-white/15 px-3 py-0.5 font-mono text-[11px] font-semibold uppercase">
                Next payroll run
              </span>
              <h3 className="mt-2 font-display text-2xl font-extrabold">
                Friday, Oct 30
              </h3>

              {/* Countdown 03 : 14 : 22 : 08 */}
              <div className="mt-4 grid grid-cols-4 gap-2 text-center font-mono">
                {[
                  { v: '03', l: 'DAYS' },
                  { v: '14', l: 'HRS' },
                  { v: '22', l: 'MIN' },
                  { v: '08', l: 'SEC' },
                ].map((b) => (
                  <div
                    key={b.l}
                    className="rounded-2xl border border-white/20 bg-black/25 py-2.5"
                  >
                    <div className="text-xl font-extrabold">{b.v}</div>
                    <div className="text-[9px] opacity-75">{b.l}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="my-5">
              <div className="text-xs text-blue-200">Net direct deposit batch</div>
              <div className="font-mono text-3xl font-extrabold">$1,086,400</div>
            </div>

            <button
              type="button"
              onClick={() => {
                aetherAudio.playTactileClick(880);
                setPayrollExecuted(true);
              }}
              className="w-full rounded-2xl bg-[#facc15] py-3 font-display text-xs font-extrabold text-slate-950 shadow-lg transition hover:bg-amber-300"
            >
              {payrollExecuted
                ? '✓ Payroll Batch Dispatched ($1,086,400)'
                : 'Run payroll now'}
            </button>
          </div>

          {/* Centro: Total Payroll Cost $1.42M + Cost by Dept */}
          <div className="aether-card flex flex-col justify-between p-5 lg:col-span-3">
            <div>
              <h3 className="font-display text-sm font-bold">Total payroll cost</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Monthly gross + benefits
              </p>
            </div>

            <div className="my-4 flex items-center justify-center">
              <div className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-[10px] border-[#2563eb] shadow-inner">
                <span className="font-mono text-2xl font-extrabold">$1.42M</span>
                <span className="font-mono text-[10px] opacity-70">120 Staff</span>
              </div>
            </div>

            <div className="space-y-1.5 font-mono text-xs">
              <div className="flex justify-between">
                <span>Engineering &amp; CFD</span>
                <strong>$820K</strong>
              </div>
              <div className="flex justify-between">
                <span>Thermal SRE &amp; Ops</span>
                <strong>$340K</strong>
              </div>
              <div className="flex justify-between">
                <span>Product &amp; Design</span>
                <strong>$260K</strong>
              </div>
            </div>
          </div>

          {/* Direita: Upcoming Payments Ledger ($1,546,120) */}
          <div className="aether-card flex flex-col justify-between p-5 lg:col-span-4">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h3 className="font-display text-sm font-bold">Upcoming payments</h3>
              <DollarSign size={15} className="text-[#2563eb]" />
            </div>

            <div className="my-3 space-y-2 text-xs">
              {[
                { item: 'US & EU Bi-weekly Payroll', amt: '$1,086,400' },
                { item: 'Federal & State Payroll Taxes', amt: '$284,520' },
                { item: '401(k) & Pension Contributions', amt: '$96,800' },
                { item: 'Health & Dental Benefits', amt: '$78,400' },
              ].map((p) => (
                <div
                  key={p.item}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-2"
                >
                  <span>{p.item}</span>
                  <span className="font-mono font-bold">{p.amt}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 font-mono text-sm font-extrabold">
              <span>Total Scheduled</span>
              <span className="text-[#2563eb]">$1,546,120</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
