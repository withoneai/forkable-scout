// The chat panel, on the right of every screen (⌘J). Copied from forkable-search's ChatDock:
// a "Looking at" line says what the AI sees, every claim links to the company it is about, and
// the steps show while it works. From Rill and Twenty: the AI never acts; it proposes cards and
// the click is the only thing that changes anything, then the card turns into a receipt line.

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { IconArrowUp, IconCheck, IconChevronDown, IconCornerDownRight, IconEye, IconLayoutColumns, IconPlayerPlay, IconPlayerStopFilled, IconPlus, IconSortDescending, IconSquareCheck, IconSquareX, IconUsers, IconX } from "@tabler/icons-react";
import { api, ago, type ChatMessage, type ChatStep, type ChatSummary, type Citation, type Proposal } from "../lib/api";
import { streamChat } from "../lib/chatStream";
import { useStore } from "../lib/store";
import { Favicon, Spinner } from "./bits";

interface Turn { id: string; question: string; steps: ChatStep[]; text: string | null; citations: Citation[]; proposals: Proposal[]; followups: string[]; error: string | null; needsAi?: boolean; streaming: boolean }

const keyFor = (huntId: string) => `scout-chat-${huntId}`;
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } };

function toTurns(messages: ChatMessage[]): Turn[] {
  const out: Turn[] = [];
  let q = "";
  for (const m of messages) {
    if (m.role === "user") { q = m.content; continue; }
    out.push({ id: m.id, question: q, steps: m.steps ?? [], text: m.content || null, citations: m.citations ?? [], proposals: m.proposals ?? [], followups: m.followups ?? [], error: m.error, streaming: false });
    q = "";
  }
  return out;
}

export function ChatDock({ onClose }: { onClose: () => void }) {
  const { me, hunt, huntId, companies, view, refresh, toast, setOpenId, setChatFilter, sort, setSort, setColumnDraft } = useStore();
  const nav = useNavigate();
  const loc = useLocation();
  const [chatId, setChatId] = useState<string | null>(() => (huntId ? read(keyFor(huntId)) : null));
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [live, setLive] = useState<Turn | null>(null);
  const [value, setValue] = useState("");
  const [menu, setMenu] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const pick = (id: string | null) => { setChatId(id); if (huntId) write(keyFor(huntId), id); };
  // A new hunt: its own last chat.
  useEffect(() => { abort.current?.abort(); setLive(null); setChatId(huntId ? read(keyFor(huntId)) : null); }, [huntId]);
  useEffect(() => { if (huntId) void api<{ chats: ChatSummary[] }>(`/chats?hunt=${huntId}`).then((r) => setChats(r.chats)).catch(() => {}); }, [huntId, chatId, live?.streaming]);
  useEffect(() => {
    if (!chatId) { setTurns([]); return; }
    let ok = true;
    api<{ messages: ChatMessage[] }>(`/chats/${chatId}`).then((r) => ok && setTurns(toTurns(r.messages))).catch(() => { if (ok) { setTurns([]); pick(null); } });
    return () => { ok = false; };
  }, [chatId]);
  useEffect(() => () => abort.current?.abort(), []);
  const all = live ? [...turns, live] : turns;
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [all.length, live?.text, live?.steps.length]);
  useEffect(() => { const el = box.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(160, el.scrollHeight)}px`; }, [value]);

  const ids = view?.ids ?? companies.filter((c) => c.status === "passed").map((c) => c.id);
  const lookingAt = view?.label ?? "the Passed tab";
  const streaming = !!live?.streaming;

  const send = (text: string) => {
    const message = text.trim();
    if (!message || streaming || !huntId) return;
    setValue("");
    const turn: Turn = { id: "live", question: message, steps: [], text: null, citations: [], proposals: [], followups: [], error: null, streaming: true };
    setLive(turn);
    let acc = turn;
    const up = (patch: Partial<Turn>) => { acc = { ...acc, ...patch }; setLive(acc); };
    const ctrl = new AbortController();
    abort.current = ctrl;
    void streamChat({ huntId, chatId, message, view: { tab: view?.tab, label: lookingAt, ids, sort } }, (ev) => {
      if (ev.type === "chat") { acc = { ...acc, id: ev.messageId }; if (ev.chatId !== chatId) pick(ev.chatId); }
      else if (ev.type === "step") { const i = acc.steps.findIndex((s) => s.id === ev.step.id); up({ steps: i >= 0 ? acc.steps.map((s, j) => (j === i ? ev.step : s)) : [...acc.steps, ev.step] }); }
      else if (ev.type === "answer") up({ text: ev.text, citations: ev.citations });
      else if (ev.type === "proposals") up({ proposals: ev.proposals });
      else if (ev.type === "followups") up({ followups: ev.items });
      else if (ev.type === "error") up({ error: ev.message, needsAi: ev.needsAi });
      else if (ev.type === "done") { const done = { ...acc, streaming: false }; setTurns((t) => [...t, done]); setLive(null); }
    }, ctrl.signal);
  };
  const stop = () => { abort.current?.abort(); if (live) { setTurns((t) => [...t, { ...live, streaming: false, error: live.text ? null : "Stopped." }]); setLive(null); } };

  const openCompany = (id: string) => { setOpenId(id); if (!loc.pathname.startsWith("/app/companies")) nav(`/app/companies?hunt=${huntId}`); };
  const nameOf = (id: string) => companies.find((c) => c.id === id)?.name ?? "a company";
  const names = (list: string[]) => { const n = list.map(nameOf); return n.length > 3 ? `${n.slice(0, 3).join(", ")} and ${n.length - 3} more` : n.join(", "); };

  /** The click that acts. The card then becomes a receipt line, kept with the chat. */
  const approve = async (turn: Turn, p: Proposal) => {
    try {
      let done = "Done";
      if (p.kind === "add_column") {
        const r = await api<{ runId: string | null; queued: boolean }>(`/hunts/${huntId}/columns`, { method: "POST", json: { label: p.label, question: p.question, type: p.type } });
        done = r.queued ? `Added ${p.label}. Scout fills it when the current run ends.` : `Added ${p.label}. Filling it now.`;
        if (!loc.pathname.startsWith("/app/companies")) nav(`/app/companies?hunt=${huntId}`);
      } else if (p.kind === "show") {
        setChatFilter({ label: p.label, ids: p.ids }); done = `Showing ${p.ids.length} ${p.ids.length === 1 ? "company" : "companies"}`;
        if (!loc.pathname.startsWith("/app/companies")) nav(`/app/companies?hunt=${huntId}`);
      } else if (p.kind === "sort") { setSort(p.by); done = `Sorted by ${p.by}`; }
      else if (p.kind === "find_people") { await api(`/hunts/${huntId}/people`, { method: "POST", json: { companyIds: p.ids } }); done = `Finding people at ${p.ids.length} ${p.ids.length === 1 ? "company" : "companies"}`; }
      else if (p.kind === "keep" || p.kind === "skip") {
        for (const id of p.ids) await api(`/companies/${id}`, { method: "PATCH", json: { stage: p.kind === "keep" ? "kept" : "skipped" } });
        done = `${p.kind === "keep" ? "Kept" : "Skipped"} ${p.ids.length} ${p.ids.length === 1 ? "company" : "companies"}`;
      } else if (p.kind === "run_again") { await api(`/hunts/${huntId}/run`, { method: "POST" }); done = "Looking for more companies"; }
      await mark(turn, p, done);
      await refresh();
    } catch (e) { toast((e as Error).message); }
  };
  const mark = async (turn: Turn, p: Proposal, done: string) => {
    setTurns((ts) => ts.map((t) => (t.id === turn.id ? { ...t, proposals: t.proposals.map((x) => (x.id === p.id ? { ...x, done } : x)) } : t)));
    if (chatId) await api(`/chats/${chatId}/proposals`, { method: "POST", json: { messageId: turn.id, proposalId: p.id, done } }).catch(() => {});
  };

  const topVendor = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of companies) if (c.built_with && !/^(not seen|in-house|their own)$/i.test(c.built_with)) for (const raw of c.built_with.split(/,\s*|\s+and\s+/)) { const v = raw.replace(/,?\s+(inc|llc|ltd|corp|corporation|co|gmbh)\.?$/i, "").trim(); if (v) n.set(v, (n.get(v) ?? 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }, [companies]);
  const suggestions = [
    "Which of these should I contact first, and why?",
    topVendor ? `Which ones use ${topVendor}?` : "What do the companies that passed have in common?",
    "Why were most of the others left out?",
  ];
  const last = all[all.length - 1];
  const aiName = me?.ai?.name ?? "Your AI";

  if (!hunt) return (
    <aside className="dock"><div className="dock-head"><span className="dock-title">Ask</span><span className="spacer" /><button className="icon-btn" onClick={onClose} title="Close (⌘J)"><IconX size={15} /></button></div>
      <div className="dock-empty"><p className="muted">Make a hunt first. Then ask anything about the companies it finds.</p></div></aside>
  );

  return (
    <aside className="dock" aria-label="Ask about these leads">
      <div className="dock-head">
        <span style={{ position: "relative", minWidth: 0 }}>
          <button className="dock-title-btn" onClick={() => setMenu((m) => !m)}><span className="ellipsis">{chats.find((c) => c.id === chatId)?.title ?? (live ? live.question : "Ask about these leads")}</span><IconChevronDown size={13} /></button>
          {menu && (
            <div className="menu" style={{ top: 30, left: 0, width: 280, maxHeight: 360, overflowY: "auto" }} onMouseLeave={() => setMenu(false)}>
              <button className="menu-item accent" onClick={() => { pick(null); setLive(null); setMenu(false); }}><IconPlus size={14} />New chat</button>
              {chats.map((c) => <button key={c.id} className="menu-item" onClick={() => { pick(c.id); setLive(null); setMenu(false); }}><span className="ellipsis">{c.title}</span><span className="menu-hint">{ago(c.updated_at)}</span></button>)}
            </div>
          )}
        </span>
        <span className="spacer" />
        <button className="icon-btn" onClick={() => { pick(null); setLive(null); }} title="New chat"><IconPlus size={15} /></button>
        <button className="icon-btn" onClick={onClose} title="Close (⌘J)"><IconX size={15} /></button>
      </div>
      <div className="dock-context"><span className="faint">Looking at</span><span className="ellipsis" style={{ fontWeight: 500 }}>{hunt.name} · {lookingAt}</span><span className="faint tabular" style={{ flexShrink: 0 }}>· {ids.length}</span></div>
      {me && !me.claude && me.claudeIssue && <div className="dock-warn">{me.claudeIssue} <span className="faint">Or pick another AI at the bottom left.</span></div>}

      <div className="dock-body" ref={scroller}>
        {all.length === 0 ? (
          <div className="dock-empty">
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ fontWeight: 500 }}>Ask about these leads</span>
              <span className="faint" style={{ fontSize: 12, lineHeight: 1.5 }}>{aiName} reads the companies on your screen and answers with a link to each one. It never changes anything; it suggests, and you approve.</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {suggestions.map((s) => <button key={s} className="dock-suggest" onClick={() => send(s)}><IconCornerDownRight size={13} /><span>{s}</span></button>)}
            </div>
          </div>
        ) : all.map((t) => (
          <div key={t.id} className="dock-turn">
            {t.question && <div className="dock-q">{t.question}</div>}
            {t.steps.length > 0 && (
              <div className="dock-steps">
                {t.steps.map((s) => <span key={s.id} className="status">{s.state === "running" ? <Spinner size={11} /> : <IconCheck size={12} style={{ color: "var(--accent)" }} />}{s.label}</span>)}
              </div>
            )}
            {t.text && <Answer text={t.text} citations={t.citations} onOpen={openCompany} />}
            {t.error && <div className="dock-error">{t.error}{t.needsAi && <span className="faint"> Pick another AI at the bottom left, or sign in to this one, then ask again.</span>}</div>}
            {t.proposals.map((p) => p.done ? (
              <div key={p.id} className="dock-receipt"><IconCheck size={13} style={{ color: "var(--accent)" }} />{p.done}</div>
            ) : (
              <Card key={p.id} p={p} names={names} count={companies.filter((c) => c.status === "passed" || c.status === "unclear").length}
                onApprove={() => approve(t, p)} onEdit={p.kind === "add_column" ? () => { setColumnDraft({ label: p.label, question: p.question, type: p.type }); void mark(t, p, `Opened ${p.label} to edit`); if (!loc.pathname.startsWith("/app/companies")) nav(`/app/companies?hunt=${huntId}`); } : undefined}
                onDismiss={() => mark(t, p, "Not now")} disabled={t.streaming} />
            ))}
          </div>
        ))}
      </div>

      {last && !streaming && last.followups.length > 0 && (
        <div className="dock-followups">{last.followups.map((f) => <button key={f} className="dock-suggest small" onClick={() => send(f)}><IconCornerDownRight size={12} /><span className="ellipsis">{f}</span></button>)}</div>
      )}
      <div className="dock-composer">
        <div className="dock-box">
          <textarea ref={box} rows={1} value={value} placeholder="Ask about these leads" onChange={(e) => setValue(e.target.value)} aria-label="Ask about these leads"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(value); } else if (e.key === "Escape") { if (value) setValue(""); else (e.target as HTMLTextAreaElement).blur(); } }} />
          <div className="dock-box-foot">
            <span className="faint" style={{ fontSize: 11 }}>{aiName} · ↵ to send</span>
            {streaming
              ? <button className="dock-send stop" onClick={stop} title="Stop"><IconPlayerStopFilled size={11} /></button>
              : <button className="dock-send" onClick={() => send(value)} disabled={!value.trim()} title="Send"><IconArrowUp size={14} /></button>}
          </div>
        </div>
        <span className="faint" style={{ fontSize: 11, textAlign: "center" }}>Nothing changes until you approve.</span>
      </div>
    </aside>
  );
}

/**
 * The answer, with each cited company as a link that opens it. When the sentence already names the
 * company, its name becomes the link; otherwise a small chip stands in. Each company links once
 * per paragraph. Lines starting "- " are a list.
 */
function Answer({ text, citations, onOpen }: { text: string; citations: Citation[]; onOpen: (id: string) => void }) {
  const byN = new Map(citations.map((c) => [c.n, c]));
  const render = (line: string) => {
    const out: React.ReactNode[] = [];
    const linked = new Set<string>();
    const parts = line.split(/(\[\d+\])/g);
    parts.forEach((part, i) => {
      const m = /^\[(\d+)\]$/.exec(part);
      if (!m) { out.push(part); return; }
      const c = byN.get(Number(m[1]));
      if (!c || linked.has(c.companyId)) { const last = out[out.length - 1]; if (typeof last === "string") out[out.length - 1] = last.replace(/\s+$/, ""); return; }
      linked.add(c.companyId);
      // The name in the text just before, within this sentence: make it the link.
      for (let j = out.length - 1; j >= 0; j--) {
        const prev = out[j];
        if (typeof prev !== "string") break;
        const at = prev.lastIndexOf(c.name);
        const sentence = prev.slice(at + c.name.length);
        if (at >= 0 && !/[.!?]\s/.test(sentence)) {
          out.splice(j, 1, prev.slice(0, at), <button key={`c${i}`} className="cite-name" onClick={() => onOpen(c.companyId)} title={`Open ${c.name}`}>{c.name}</button>, sentence.replace(/\s+$/, ""));
          return;
        }
        if (/[.!?]\s/.test(prev)) break;
      }
      out.push(" ", <button key={`c${i}`} className="cite" onClick={() => onOpen(c.companyId)} title={`Open ${c.name}`}><Favicon domain={c.domain} name={c.name} size={11} />{c.name}</button>);
    });
    return out.map((x, k) => (typeof x === "string" ? <Fragment key={`t${k}`}>{x}</Fragment> : x));
  };
  return (
    <div className="dock-a">
      {text.split("\n").filter((l) => l.trim()).map((l, i) => /^\s*[-•]\s+/.test(l)
        ? <div key={i} className="dock-li"><span className="faint">•</span><span>{render(l.replace(/^\s*[-•]\s+/, ""))}</span></div>
        : <p key={i}>{render(l)}</p>)}
    </div>
  );
}

const TYPE_LABEL = { text: "Text", number: "Number", yes_no: "Yes or no", list: "List" } as const;

function Card({ p, names, count, onApprove, onEdit, onDismiss, disabled }: { p: Proposal; names: (ids: string[]) => string; count: number; onApprove: () => Promise<void>; onEdit?: () => void; onDismiss: () => void; disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const n = "ids" in p ? p.ids.length : 0;
  const co = (k: number) => `${k} ${k === 1 ? "company" : "companies"}`;
  const [icon, title, detail, cost]: [React.ReactNode, string, string, string | null] =
    p.kind === "add_column" ? [<IconLayoutColumns size={14} />, `Add a column: ${p.label}`, `“${p.question}” · ${TYPE_LABEL[p.type]}`, `Fills the ${co(count)} that passed or are unclear: from saved pages first, then one more page where needed.`]
    : p.kind === "show" ? [<IconEye size={14} />, `Show ${co(n)}: ${p.label}`, names(p.ids), null]
    : p.kind === "sort" ? [<IconSortDescending size={14} />, `Sort by ${p.by}`, "", null]
    : p.kind === "find_people" ? [<IconUsers size={14} />, `Find people at ${co(n)}`, names(p.ids), "Uses your Apollo or Hunter credits."]
    : p.kind === "keep" ? [<IconSquareCheck size={14} />, `Keep ${co(n)} for review`, names(p.ids), null]
    : p.kind === "skip" ? [<IconSquareX size={14} />, `Skip ${co(n)}`, names(p.ids), null]
    : [<IconPlayerPlay size={14} />, "Look for more companies", "Runs this hunt again. New companies arrive with every column filled.", null];
  return (
    <div className="dock-card">
      <div className="dock-card-head"><span className="dock-card-icon">{icon}</span><span style={{ fontWeight: 500 }}>{title}</span></div>
      {(detail || cost) && <div className="dock-card-body">{detail && <span className="muted">{detail}</span>}{cost && <span className="faint">{cost}</span>}</div>}
      <div className="dock-card-actions">
        <button className="btn primary" disabled={busy || disabled} onClick={async () => { setBusy(true); await onApprove(); setBusy(false); }}>{busy ? <Spinner size={11} /> : null}Approve</button>
        {onEdit && <button className="btn" disabled={busy || disabled} onClick={onEdit}>Edit first</button>}
        <button className="btn ghost" disabled={busy || disabled} onClick={onDismiss}>Not now</button>
      </div>
    </div>
  );
}
