import React, { useState } from 'react';
import { Bot, FileText, Flame, Send, Terminal } from 'lucide-react';
import { useOpsStore } from '@/app/store/useOpsStore';
import { useCFDStore } from '@/app/store/useCFDStore';
import { useThemeStore } from '@/app/store/useThemeStore';

/**
 * Módulo 07 — War-Room Messages Split-Pane 3 Colunas (Ref: BCB55635)
 * + Comandos Slash interativos do @AetherBot + Inspetor de Traces OpenTelemetry GenAI (gen_ai.*).
 */
export const WarRoomMessagesPage: React.FC = () => {
  const { threads, messages, sendWarRoomMessage } = useOpsStore();
  const loadPreset = useCFDStore((s) => s.loadPreset);
  const setActiveModule = useThemeStore((s) => s.setActiveModule);

  const [activeThreadId, setActiveThreadId] = useState(threads[0].id);
  const [draft, setDraft] = useState('');

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const threadMessages = messages.filter((m) => m.threadId === activeThread.id);
  const latestOtelSpans =
    [...threadMessages].reverse().find((m) => m.otelSpans && m.otelSpans.length > 0)?.otelSpans ?? [];

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    sendWarRoomMessage(activeThread.id, draft);
    setDraft('');
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Coluna 1: Threads List (Ref: BCB55635) */}
      <div className="aether-card space-y-2 p-3 xl:col-span-3">
        <h2 className="px-2 font-display text-sm font-bold">War-Room Channels</h2>
        {threads.map((th) => {
          const active = th.id === activeThread.id;
          return (
            <button
              key={th.id}
              type="button"
              onClick={() => setActiveThreadId(th.id)}
              className={`w-full rounded-2xl border p-3 text-left transition ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-transparent hover:bg-[var(--bg-surface-alt)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold">{th.title}</span>
                {th.unreadCount > 0 && (
                  <span className="rounded-full bg-[#ff5d4d] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                    {th.unreadCount}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[11px] opacity-70">{th.subtitle}</p>
            </button>
          );
        })}

        <div className="aether-recessed mt-4 space-y-1 p-3 text-[11px]">
          <div className="flex items-center gap-1.5 font-bold text-cyan-400">
            <Terminal size={13} /> @AetherBot Slash Commands
          </div>
          {[
            '/pe-check',
            '/finops',
            '/simulate-rack B14 45kW',
            '/inspect 6 5',
            '/snapshot',
            '/switchboard',
            '/kanbo',
            '/aurora',
          ].map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => sendWarRoomMessage(activeThread.id, cmd)}
              className="block w-full rounded-lg px-2 py-1 text-left font-mono-tabular text-[11px] transition hover:bg-[var(--accent-soft)]"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      {/* Coluna 2: Live Chat Pane */}
      <div className="aether-card flex h-[620px] flex-col p-4 xl:col-span-6">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="font-display text-sm font-bold">{activeThread.title}</h2>
            <p className="text-[11px] opacity-70">{activeThread.subtitle}</p>
          </div>
          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-emerald-400">
            LIVE WAR ROOM
          </span>
        </div>

        <div className="my-3 flex-1 space-y-3 overflow-y-auto pr-1">
          {threadMessages.map((msg) => {
            const isMe = msg.senderId === 'me';
            const isBot = msg.senderRole === 'AETHERBOT_AI';
            return (
              <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                <div className="mb-1 flex items-center gap-1.5 text-[10px] opacity-65">
                  {isBot && <Bot size={12} className="text-cyan-400" />}
                  <span className="font-bold">{msg.senderName}</span>
                  <span>{msg.timestampLabel}</span>
                </div>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    isMe
                      ? 'bg-[#ff5d4d] text-white'
                      : isBot
                        ? 'border border-cyan-400/35 bg-cyan-500/10'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]'
                  }`}
                >
                  <p>{msg.content}</p>
                  {msg.attachment && (
                    <button
                      type="button"
                      onClick={() => {
                        if (msg.attachment?.presetId) {
                          loadPreset(msg.attachment.presetId, true);
                          setActiveModule('cfd-studio');
                        }
                      }}
                      className="mt-2 flex items-center gap-2 rounded-xl border border-white/15 bg-black/25 px-2.5 py-1.5 text-left text-[11px] hover:border-cyan-300"
                    >
                      {msg.attachment.type === 'CFD_SNAPSHOT' ? (
                        <Flame size={14} className="text-amber-400" />
                      ) : (
                        <FileText size={14} className="text-cyan-300" />
                      )}
                      <div>
                        <div className="font-bold">{msg.attachment.label}</div>
                        <div className="font-mono-tabular text-[10px] opacity-75">{msg.attachment.meta}</div>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleSend} className="flex gap-2 border-t border-[var(--border-subtle)] pt-3">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Enviar mensagem ou comando /pe-check, /finops, /simulate-rack..."
            className="aether-recessed flex-1 px-3 py-2 text-xs outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--text-on-accent)]"
          >
            <Send size={13} /> Send
          </button>
        </form>
      </div>

      {/* Coluna 3: Contextual Operator Inspector + OpenTelemetry GenAI Trace Tree */}
      <div className="aether-card space-y-4 p-4 xl:col-span-3">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-indigo-500 font-display text-base font-extrabold text-slate-950">
            {activeThread.contactName.slice(0, 2).toUpperCase()}
          </div>
          <h3 className="mt-2 font-display text-sm font-bold">{activeThread.contactName}</h3>
          <p className="text-[11px] opacity-70">{activeThread.contactTitle}</p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-center font-mono-tabular text-xs">
          <div className="aether-recessed p-2.5">
            <div className="text-[9px] opacity-60">IMPACT</div>
            <div className="font-bold text-[#ff5d4d]">{activeThread.slaImpactLabel}</div>
          </div>
          <div className="aether-recessed p-2.5">
            <div className="text-[9px] opacity-60">METRIC</div>
            <div className="font-bold text-emerald-400">{activeThread.mttrLabel}</div>
          </div>
        </div>

        {/* OpenTelemetry GenAI Semantic Conventions Span Inspector */}
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold">
            <div>
              <span>OTel GenAI Trace (gen_ai.*)</span>
              <span className="ml-2 font-mono-tabular text-[10px] text-cyan-400">SemConv v1.30</span>
            </div>
            <button
              type="button"
              onClick={() => useThemeStore.getState().setActiveModule('switchboard-agents')}
              className="rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2 py-1 font-mono-tabular text-[10px] font-bold text-cyan-300 transition hover:border-cyan-300 hover:bg-cyan-500/20"
            >
              Inspect in Switchboard DAG
            </button>
          </div>
          {latestOtelSpans.length > 0 ? (
            <div className="space-y-2">
              {latestOtelSpans.map((sp) => (
                <div key={sp.spanId} className="aether-recessed space-y-1 p-2.5 font-mono-tabular text-[10px]">
                  <div className="flex justify-between font-bold text-cyan-300">
                    <span className="truncate">{sp.name}</span>
                    <span>{sp.durationMs}ms</span>
                  </div>
                  {Object.entries(sp.attributes).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2 opacity-80">
                      <span className="truncate text-sky-300">{k}</span>
                      <span className="truncate">{String(v)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] opacity-60">
              Execute um comando slash (ex.: <code>/pe-check</code>) para inspecionar os spans OTel ao vivo.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
