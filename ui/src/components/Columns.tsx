// The table's columns, and the menus that change them (Twenty's pattern): a + at the end of the
// header adds one, a click on a header opens that column's menu, and Fields lists every column
// with a switch. A column you add is a name and one question; Scout fills it for every company.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  IconAlignLeft, IconArrowLeft, IconArrowRight, IconArrowsSort, IconBuildingSkyscraper, IconCash, IconEdit, IconEye, IconEyeOff, IconFilter,
  IconHash, IconListCheck, IconListDetails, IconMapPin, IconPlus, IconRefresh, IconSearch, IconSparkles, IconStack2, IconTarget, IconToggleLeft, IconTrash, IconUsers,
} from "@tabler/icons-react";
import { api, ApiError, KNOWN_FIELDS, type Column, type ColumnType, type Hunt } from "../lib/api";
import { useStore } from "../lib/store";
import { Check, Spinner } from "./bits";

export type ColKind = "sells" | "stage" | "raised" | "hq" | "rule" | "provider" | "custom" | "known" | "people" | "fit" | "why";
export interface ColDef { key: string; kind: ColKind; label: string; width: number; icon: ReactNode; question?: string; rule?: string; ruleIndex?: number; column?: Column }

const TYPE_ICON: Record<ColumnType, ReactNode> = { text: <IconAlignLeft size={16} />, number: <IconHash size={16} />, yes_no: <IconToggleLeft size={16} />, list: <IconListDetails size={16} /> };

/** Every column of a hunt's table, in order, hidden ones included. "Company" is always shown and not listed. */
export function tableColumns(h: Hunt | null): ColDef[] {
  const must = h?.must_haves ?? [];
  return [
    { key: "sells", kind: "sells", label: "What they sell", width: 250, icon: <IconAlignLeft size={16} /> },
    { key: "stage", kind: "stage", label: "Stage", width: 112, icon: <IconCash size={16} /> },
    { key: "raised", kind: "raised", label: "Raised", width: 92, icon: <IconCash size={16} /> },
    { key: "hq", kind: "hq", label: "HQ", width: 150, icon: <IconMapPin size={16} /> },
    ...must.map((m, i): ColDef => ({ key: `rule:${i}`, kind: "rule", label: h?.must_labels?.[i] || m.split(/\s+/).slice(0, 3).join(" "), width: 132, icon: <IconListCheck size={16} />, rule: m, ruleIndex: i, question: m })),
    { key: "provider", kind: "provider", label: h?.provider?.label ?? "Built with", width: 150, icon: <IconStack2 size={16} />, question: h?.provider?.question },
    ...(h?.columns ?? []).map((c): ColDef => ({ key: `col:${c.id}`, kind: c.known ? "known" : "custom", label: c.label, width: c.type === "number" ? 104 : c.type === "yes_no" ? 150 : 160, icon: c.known ? <IconCash size={16} /> : TYPE_ICON[c.type] ?? <IconSparkles size={16} />, question: c.question, column: c })),
    { key: "people", kind: "people", label: "People", width: 120, icon: <IconUsers size={16} /> },
    { key: "fit", kind: "fit", label: "Fit", width: 64, icon: <IconTarget size={16} /> },
    { key: "why", kind: "why", label: "Why them", width: 320, icon: <IconSparkles size={16} /> },
  ];
}

/** A menu pinned to the element that opened it. It stays inside the window and closes on Esc or a click outside. */
export function Popover({ anchor, onClose, width = 260, children, align = "left" }: { anchor: DOMRect; onClose: () => void; width?: number; children: ReactNode; align?: "left" | "right" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: align === "right" ? anchor.right - width : anchor.left, top: anchor.bottom + 4 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight;
    const left = Math.max(8, Math.min((align === "right" ? anchor.right - width : anchor.left), window.innerWidth - width - 8));
    const top = anchor.bottom + 4 + h > window.innerHeight - 8 ? Math.max(8, anchor.top - h - 4) : anchor.bottom + 4;
    setPos({ left, top });
  }, [anchor, width, align]);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    const t = setTimeout(() => addEventListener("mousedown", down), 0);
    addEventListener("keydown", key, true);
    return () => { clearTimeout(t); removeEventListener("mousedown", down); removeEventListener("keydown", key, true); };
  }, [onClose]);
  return <div ref={ref} className="menu popover" style={{ position: "fixed", left: pos.left, top: pos.top, width }} onClick={(e) => e.stopPropagation()}>{children}</div>;
}

const saveView = (huntId: string, body: { hidden?: string[]; order?: string[] }) => api(`/hunts/${huntId}/view`, { method: "PUT", json: body });

/** The + menu: data Scout already has, hidden columns, ideas for this hunt, and a new column. */
export function PlusMenu({ anchor, onClose, onNew }: { anchor: DOMRect; onClose: () => void; onNew: (draft?: { label: string; question: string; type: ColumnType }) => void }) {
  const { hunt, refresh, toast } = useStore();
  const [find, setFind] = useState("");
  const [ideas, setIdeas] = useState<{ label: string; question: string; type: ColumnType }[] | null>(null);
  const [ideasErr, setIdeasErr] = useState<string | null>(null);
  useEffect(() => {
    if (!hunt) return;
    let live = true;
    api<{ ideas: { label: string; question: string; type: ColumnType }[] }>(`/hunts/${hunt.id}/column-ideas`).then((r) => live && setIdeas(r.ideas)).catch((e) => live && setIdeasErr((e as Error).message));
    return () => { live = false; };
  }, [hunt?.id]);
  if (!hunt) return null;
  const hidden = new Set(hunt.hidden_cols ?? []);
  const cols = tableColumns(hunt);
  const match = (s: string) => !find.trim() || s.toLowerCase().includes(find.trim().toLowerCase());
  const known = KNOWN_FIELDS.filter((k) => !hunt.columns.some((c) => c.known === k.field) && match(k.label));
  const hiddenCols = cols.filter((c) => hidden.has(c.key) && match(c.label));
  const freshIdeas = (ideas ?? []).filter((i) => !hunt.columns.some((c) => c.label.toLowerCase() === i.label.toLowerCase()) && match(i.label));
  const addKnown = async (field: string, label: string) => {
    try { await api(`/hunts/${hunt.id}/columns`, { method: "POST", json: { known: field } }); toast(`${label} added`); onClose(); await refresh(); }
    catch (e) { toast((e as Error).message); }
  };
  const show = async (key: string, label: string) => { await saveView(hunt.id, { hidden: [...hidden].filter((k) => k !== key) }); toast(`${label} shown`); onClose(); await refresh(); };
  return (
    <Popover anchor={anchor} onClose={onClose} width={280} align="right">
      <div className="menu-search"><IconSearch size={14} /><input autoFocus placeholder="Search columns" value={find} onChange={(e) => setFind(e.target.value)} /></div>
      {known.length > 0 && <div className="menu-title">Already known · free</div>}
      {known.map((k) => <button key={k.field} className="menu-item" onClick={() => addKnown(k.field, k.label)}><IconPlus size={14} /><span className="ellipsis">{k.label}</span><span className="menu-hint">Show</span></button>)}
      {hiddenCols.length > 0 && <div className="menu-title">Hidden</div>}
      {hiddenCols.map((c) => <button key={c.key} className="menu-item" onClick={() => show(c.key, c.label)}><IconEye size={14} /><span className="ellipsis">{c.label}</span><span className="menu-hint">Show</span></button>)}
      <div className="menu-title">Ideas for this hunt</div>
      {!ideas && !ideasErr && <div className="menu-note"><Spinner size={11} />Your AI is thinking of a few</div>}
      {ideasErr && <div className="menu-note">No ideas right now. {ideasErr.slice(0, 80)}</div>}
      {ideas && freshIdeas.length === 0 && <div className="menu-note">No more ideas. Write your own below.</div>}
      {freshIdeas.map((i) => <button key={i.label} className="menu-item" title={i.question} onClick={() => onNew(i)}><IconSparkles size={14} /><span className="ellipsis">{i.label}</span><span className="menu-hint">Your AI</span></button>)}
      <div className="menu-sep" />
      <button className="menu-item accent" onClick={() => onNew()}><IconPlus size={14} />New column</button>
    </Popover>
  );
}

const TYPE_LABEL: Record<ColumnType, string> = { text: "Text", number: "Number", yes_no: "Yes or no", list: "List" };

/** New column (or edit one): a name, one question, and the kind of answer. Adding starts filling every company. */
export function ColumnForm({ anchor, onClose, draft, edit }: { anchor: DOMRect; onClose: () => void; draft?: { label: string; question: string; type: ColumnType } | null; edit?: Column }) {
  const { hunt, companies, refresh, toast } = useStore();
  const [label, setLabel] = useState(edit?.label ?? draft?.label ?? "");
  const [question, setQuestion] = useState(edit?.question ?? draft?.question ?? "");
  const [type, setType] = useState<ColumnType>(edit?.type ?? draft?.type ?? "text");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!hunt) return null;
  const n = companies.filter((c) => c.status === "passed" || c.status === "unclear").length;
  const known = !!edit?.known;
  const refill = edit && !known && (question.trim() !== edit.question || type !== edit.type);
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = edit
        ? await api<{ runId: string | null; queued: boolean }>(`/hunts/${hunt.id}/columns/${edit.id}`, { method: "PATCH", json: { label, question, type } })
        : await api<{ runId: string | null; queued: boolean }>(`/hunts/${hunt.id}/columns`, { method: "POST", json: { label, question, type } });
      toast(r.runId ? (r.queued ? `${label} saved. Scout fills it when the current run ends.` : `Filling ${label} for ${n} ${n === 1 ? "company" : "companies"}`) : `${label} saved`);
      onClose();
      await refresh();
    } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); setBusy(false); }
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={348} align="right">
      <form className="col-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <span className="col-form-title">{edit ? `Edit ${edit.label}` : "New column"}</span>
        <label className="col-field"><span>Name</span><input className="input" autoFocus value={label} maxLength={40} placeholder="Free plan" onChange={(e) => setLabel(e.target.value)} /></label>
        {!known && (
          <>
            <label className="col-field"><span>What should Scout find out?</span><textarea className="textarea" rows={2} value={question} maxLength={300} placeholder="Can people use it for free, or start a free trial?" onChange={(e) => setQuestion(e.target.value)} /></label>
            <div className="col-field"><span>Answer</span>
              <div className="seg">{(Object.keys(TYPE_LABEL) as ColumnType[]).map((t) => <button type="button" key={t} className={type === t ? "on" : ""} onClick={() => setType(t)}>{TYPE_LABEL[t]}</button>)}</div>
            </div>
            {(!edit || refill) && (
              <div className="col-note">
                <span><b>{edit ? "Scout fills it again" : "Scout fills it now"}</b> for the {n} {n === 1 ? "company" : "companies"} that passed or are unclear.</span>
                <span className="faint">First from the pages it already read: your AI only, no web calls. Where those don't say, it reads one more page from their site (up to 2 Firecrawl calls each).</span>
              </div>
            )}
            {!edit && <span className="faint" style={{ fontSize: 12 }}>Every new company gets this column too.</span>}
          </>
        )}
        {err && <span className="col-err">{err}</span>}
        <div className="col-actions">
          <button type="button" className="btn md" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn md primary" disabled={busy || !label.trim() || (!known && question.trim().length < 6)}>{busy ? <Spinner size={12} /> : null}{edit ? "Save" : "Add column"}</button>
        </div>
      </form>
    </Popover>
  );
}

/** One column's menu. What it offers depends on the column: your own columns can be edited, moved, refilled and deleted. */
export function ColumnMenu({ col, anchor, onClose, onEdit, filters }: {
  col: ColDef; anchor: DOMRect; onClose: () => void; onEdit: () => void;
  filters: { has: string[]; toggleHas: (key: string) => void; vendor: boolean; toggleVendor: () => void; people: boolean; togglePeople: () => void; rulesYes: string[]; toggleRule: (key: string) => void };
}) {
  const { hunt, refresh, toast, sort, setSort, companies } = useStore();
  const [confirm, setConfirm] = useState(false);
  if (!hunt) return null;
  const hidden = new Set(hunt.hidden_cols ?? []);
  const own = col.column;
  const order = hunt.columns.map((c) => c.id);
  const at = own ? order.indexOf(own.id) : -1;
  const empty = own && !own.known ? companies.filter((c) => (c.status === "passed" || c.status === "unclear") && !(c.extras ?? []).some((e) => (e.id === own.id || (!e.id && e.label === own.label)) && e.value)).length : 0;
  const act = async (fn: () => Promise<unknown>, msg?: string) => { try { await fn(); if (msg) toast(msg); onClose(); await refresh(); } catch (e) { toast((e as Error).message); } };
  const move = (d: -1 | 1) => act(() => { const next = [...order]; const [x] = next.splice(at, 1); next.splice(at + d, 0, x!); return saveView(hunt.id, { order: next }); });
  const sortKey = own ? (`col:${own.id}` as const) : col.kind === "fit" ? "fit" : col.kind === "raised" ? "raised" : null;
  return (
    <Popover anchor={anchor} onClose={onClose} width={250}>
      {col.question && <div className="menu-question"><span>{col.kind === "rule" ? "Your rule" : col.kind === "known" ? "Already known" : "Your AI asks"}</span>{col.question}</div>}
      {own && !own.known && <button className="menu-item" onClick={() => { onClose(); onEdit(); }}><IconEdit size={14} />Edit question</button>}
      {own?.known && <button className="menu-item" onClick={() => { onClose(); onEdit(); }}><IconEdit size={14} />Rename</button>}
      {sortKey && <button className="menu-item" onClick={() => { setSort(sortKey); onClose(); }}><IconArrowsSort size={14} />Sort{sort === sortKey && <span className="menu-hint">On</span>}</button>}
      {own && <button className="menu-item" onClick={() => { filters.toggleHas(col.key); onClose(); }}><IconFilter size={14} />Only rows with a value{filters.has.includes(col.key) && <span className="menu-hint">On</span>}</button>}
      {col.kind === "rule" && <button className="menu-item" onClick={() => { filters.toggleRule(col.key); onClose(); }}><IconFilter size={14} />Only "Yes"{filters.rulesYes.includes(col.key) && <span className="menu-hint">On</span>}</button>}
      {col.kind === "provider" && <button className="menu-item" onClick={() => { filters.toggleVendor(); onClose(); }}><IconFilter size={14} />Only named ones{filters.vendor && <span className="menu-hint">On</span>}</button>}
      {col.kind === "people" && <button className="menu-item" onClick={() => { filters.togglePeople(); onClose(); }}><IconFilter size={14} />Only people found{filters.people && <span className="menu-hint">On</span>}</button>}
      {own && at > 0 && <button className="menu-item" onClick={() => move(-1)}><IconArrowLeft size={14} />Move left</button>}
      {own && at >= 0 && at < order.length - 1 && <button className="menu-item" onClick={() => move(1)}><IconArrowRight size={14} />Move right</button>}
      <div className="menu-sep" />
      {own && !own.known && <button className="menu-item" disabled={!empty} onClick={() => act(() => api(`/hunts/${hunt.id}/columns/${own.id}/fill`, { method: "POST" }), `Filling ${empty} empty ${empty === 1 ? "cell" : "cells"}`)}><IconRefresh size={14} />Fill empty cells<span className="menu-hint">{empty || "none"}</span></button>}
      <button className="menu-item" onClick={() => act(() => saveView(hunt.id, { hidden: [...hidden, col.key] }), `${col.label} hidden`)}><IconEyeOff size={14} />Hide<span className="menu-hint">keeps values</span></button>
      {own && (confirm
        ? <button className="menu-item danger" onClick={() => act(() => api(`/hunts/${hunt.id}/columns/${own.id}`, { method: "DELETE" }), `${col.label} deleted`)}><IconTrash size={14} />Delete {own.known ? "it" : "it and its values"}?</button>
        : <button className="menu-item danger" onClick={() => setConfirm(true)}><IconTrash size={14} />Delete column</button>)}
    </Popover>
  );
}

/** Every column with a switch, like Twenty's Fields. Hiding keeps the values. */
export function FieldsMenu({ anchor, onClose, onAdd }: { anchor: DOMRect; onClose: () => void; onAdd: () => void }) {
  const { hunt, refresh } = useStore();
  const [hidden, setHidden] = useState(() => new Set(hunt?.hidden_cols ?? []));
  if (!hunt) return null;
  const flip = async (key: string) => {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key); else next.add(key);
    setHidden(next);
    await saveView(hunt.id, { hidden: [...next] });
    await refresh();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={260} align="right">
      <div className="menu-title">Columns</div>
      <div className="menu-item" style={{ color: "var(--font-tertiary)" }}><IconBuildingSkyscraper size={14} />Company<span className="menu-hint">Always</span></div>
      <div style={{ maxHeight: 360, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
        {tableColumns(hunt).map((c) => (
          <button key={c.key} className="menu-item" onClick={() => flip(c.key)}><Check on={!hidden.has(c.key)} /><span className="ellipsis">{c.label}</span>{(c.kind === "custom" || c.kind === "known") && <span className="menu-hint">Yours</span>}</button>
        ))}
      </div>
      <div className="menu-sep" />
      <button className="menu-item accent" onClick={() => { onClose(); onAdd(); }}><IconPlus size={14} />New column</button>
    </Popover>
  );
}
