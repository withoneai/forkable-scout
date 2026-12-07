import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconAlertTriangle, IconArrowsSort, IconBuildingSkyscraper, IconColumns3, IconFilter, IconMessageCircle, IconPlayerPlay, IconPlus, IconTarget, IconUsers, IconX, IconArrowRight, IconCheck } from "@tabler/icons-react";
import { api, extraFor, fmtMoney, type Column, type ColumnType, type Company } from "../lib/api";
import { useStore, type SortKey } from "../lib/store";
import { Check, CompanyChip, Sk, Spinner, StageTag } from "../components/bits";
import { CompanyPanel } from "../components/CompanyPanel";
import { LastRun, RunStrip } from "../components/RunBar";
import { ColumnForm, ColumnMenu, FieldsMenu, PlusMenu, tableColumns, type ColDef } from "../components/Columns";

type Tab = "passed" | "unclear" | "left_out" | "all";
const TAB_LABEL: Record<Tab, string> = { passed: "Passed", unclear: "Unclear", left_out: "Left out", all: "All" };
type Pop = { kind: "plus" | "fields"; anchor: DOMRect } | { kind: "form"; anchor: DOMRect; edit?: Column; draft?: { label: string; question: string; type: ColumnType } | null } | { kind: "col"; anchor: DOMRect; col: ColDef };

/** The value a column sorts on: numbers as numbers, an answer before no answer. */
function sortValue(c: Company, col: Column): number | string | null {
  if (col.known) { const v = c[col.known]; return v == null ? null : typeof v === "number" ? v : String(v); }
  const v = extraFor(c.extras, col)?.value;
  if (!v) return null;
  if (col.type === "number") { const n = parseFloat(v.replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n * (/k/i.test(v) ? 1e3 : /m/i.test(v) ? 1e6 : 1) : null; }
  if (col.type === "yes_no") return /^yes/i.test(v) ? 1 : 0;
  return v.toLowerCase();
}
const hasValue = (c: Company, col: Column) => sortValue(c, col) != null;

export function Companies() {
  const { hunt, huntId, companies, run, refresh, toast, loaded, chatFilter, setChatFilter, sort, setSort, openId: open, setOpenId: setOpen, setView, columnDraft, setColumnDraft, chatOpen, setChatOpen } = useStore();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>("passed");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<{ stages: string[]; countries: string[]; vendor: boolean; people: boolean; has: string[]; rulesYes: string[] }>({ stages: [], countries: [], vendor: false, people: false, has: [], rulesYes: [] });
  const [menu, setMenu] = useState<"filter" | "sort" | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const [hideNext, setHideNext] = useState(false);
  const plusRef = useRef<HTMLDivElement>(null);
  const running = run?.status === "running";
  const allCols = tableColumns(hunt);
  const hidden = new Set(hunt?.hidden_cols ?? []);
  const cols = allCols.filter((c) => !hidden.has(c.key));
  const providerLabel = hunt?.provider?.label ?? "Built with";
  const working = (c: Company) => c.status === "found" || c.status === "reading" || c.status === "judging";
  const counts = useMemo(() => ({
    passed: companies.filter((c) => c.status === "passed").length,
    unclear: companies.filter((c) => c.status === "unclear" || c.status === "error").length,
    left_out: companies.filter((c) => c.status === "left_out").length,
    all: companies.length,
  }), [companies]);

  // A card in the chat can show a set of companies: switch to All so every one of them is there.
  useEffect(() => { if (chatFilter) setTab("all"); }, [chatFilter]);
  // A column the chat proposed opens in the form, to edit before adding.
  useEffect(() => {
    if (!columnDraft) return;
    const anchor = plusRef.current?.getBoundingClientRect() ?? new DOMRect(window.innerWidth - (chatOpen ? 420 : 40), 120, 0, 0);
    setPop({ kind: "form", anchor, draft: columnDraft });
    setColumnDraft(null);
  }, [columnDraft]);

  const colOf = (key: string) => allCols.find((c) => c.key === key);
  const inTab = companies.filter((c) => chatFilter ? chatFilter.ids.includes(c.id) : tab === "all" ? true : tab === "passed" ? c.status === "passed" || (running && run?.phase !== "fill" && working(c)) : tab === "unclear" ? c.status === "unclear" || c.status === "error" : c.status === "left_out");
  const rows = inTab
    .filter((c) => !filters.stages.length || filters.stages.includes(c.stage_name ?? "Unknown"))
    .filter((c) => !filters.countries.length || filters.countries.includes(c.country ?? "Unknown"))
    .filter((c) => !filters.vendor || (c.built_with && c.built_with !== "Not seen"))
    .filter((c) => !filters.people || (c.people?.length ?? 0) > 0)
    .filter((c) => filters.has.every((k) => { const col = colOf(k)?.column; return !col || hasValue(c, col); }))
    .filter((c) => filters.rulesYes.every((k) => { const i = colOf(k)?.ruleIndex ?? -1; return i < 0 || (c.rules.find((x) => x.rule === colOf(k)?.rule) ?? c.rules[i])?.verdict === "pass"; }))
    .sort((a, b) => {
      if (sort.startsWith("col:")) {
        const col = hunt?.columns.find((x) => `col:${x.id}` === sort);
        if (col) {
          const va = sortValue(a, col), vb = sortValue(b, col);
          if (va == null || vb == null) return va == null && vb == null ? (b.fit ?? -1) - (a.fit ?? -1) : va == null ? 1 : -1;
          return typeof va === "number" && typeof vb === "number" ? vb - va : String(va).localeCompare(String(vb));
        }
      }
      return sort === "raised" ? Number(b.funding_total ?? 0) - Number(a.funding_total ?? 0) : sort === "name" ? a.name.localeCompare(b.name) : sort === "newest" ? b.created_at.localeCompare(a.created_at) : (b.fit ?? -1) - (a.fit ?? -1);
    });
  const stageOptions = [...new Set(inTab.map((c) => c.stage_name ?? "Unknown"))];
  const countryOptions = [...new Set(inTab.map((c) => c.country ?? "Unknown"))].sort();
  const active = filters.stages.length + filters.countries.length + (filters.vendor ? 1 : 0) + (filters.people ? 1 : 0) + filters.has.length + filters.rulesYes.length;
  const flip = (k: "stages" | "countries" | "has" | "rulesYes", v: string) => setFilters((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const needPeople = companies.filter((c) => c.status === "passed" && c.people_status === "none").length;

  // Tell the chat which companies are on screen.
  const idsKey = rows.map((r) => r.id).join(",");
  const viewLabel = chatFilter ? `"${chatFilter.label}"` : `the ${TAB_LABEL[tab]} tab`;
  useEffect(() => { setView({ tab, label: viewLabel, ids: rows.map((r) => r.id) }); }, [idsKey, viewLabel]);
  useEffect(() => () => setView(null), []);

  if (!loaded) return <div className="empty"><Spinner size={18} /><p>Loading your hunts and leads…</p></div>;
  if (!huntId) return (
    <div className="empty">
      <IconTarget size={28} style={{ color: "var(--font-light)" }} />
      <h2>Who do you want to find?</h2>
      <p>Describe the companies you sell to in one sentence. Scout finds them, reads their sites, and checks each one against your rules with a quote you can verify.</p>
      <button className="btn lg primary" onClick={() => nav("/app/hunts/new")}><IconPlus size={16} />New hunt</button>
    </div>
  );

  const startRun = async () => { await api(`/hunts/${huntId}/run`, { method: "POST" }); toast("Looking for new companies"); await refresh(); };
  const findPeople = async () => {
    const ids = [...picked];
    await api(`/hunts/${huntId}/people`, { method: "POST", json: ids.length ? { companyIds: ids } : {} });
    toast(ids.length ? `Finding people at ${ids.length} ${ids.length === 1 ? "company" : "companies"}` : `Finding people at ${needPeople} companies`);
    setPicked(new Set()); await refresh();
  };
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const fillingLabels = running && run?.phase === "fill" ? (run.fill_label ?? "").split(", ") : [];
  const whyShown = cols.some((c) => c.kind === "why");
  const sortName = sort.startsWith("col:") ? hunt?.columns.find((x) => `col:${x.id}` === sort)?.label ?? "Fit" : ({ fit: "Fit", raised: "Raised", newest: "Newest", name: "Name" } as Record<string, string>)[sort];
  const openPlus = (e: React.MouseEvent) => setPop({ kind: "plus", anchor: e.currentTarget.getBoundingClientRect() });
  const filterApi = {
    has: filters.has, toggleHas: (k: string) => flip("has", k), vendor: filters.vendor, toggleVendor: () => setFilters((f) => ({ ...f, vendor: !f.vendor })),
    people: filters.people, togglePeople: () => setFilters((f) => ({ ...f, people: !f.people })), rulesYes: filters.rulesYes, toggleRule: (k: string) => flip("rulesYes", k),
  };

  return (
    <>
      <div className="topbar">
        <div className="topbar-title"><IconBuildingSkyscraper size={16} /><span>Companies</span>{hunt && <><span className="crumb-sep">/</span><span className="muted ellipsis" style={{ fontWeight: 400 }}>{hunt.name}</span></>}</div>
        <span className="spacer" />
        <LastRun run={run} />
        {!running && <button className="btn" onClick={startRun}><IconPlayerPlay size={14} />Find more</button>}
        {!running && (needPeople > 0 || picked.size > 0) && <button className="btn primary" onClick={findPeople}><IconUsers size={14} />Find people{picked.size ? ` at ${picked.size}` : ""}</button>}
        <button className={`btn ${chatOpen ? "pressed" : ""}`} onClick={() => setChatOpen((o) => !o)} title="Ask about these leads (⌘J)"><IconMessageCircle size={14} />Ask<span className="kbd hide-sm">⌘J</span></button>
      </div>
      <div className="viewbar">
        {chatFilter ? (
          <span className="tag green" style={{ gap: 4 }} title="Shown from the chat">{chatFilter.label} · {chatFilter.ids.length}<button className="icon-btn" style={{ width: 16, height: 16, color: "inherit" }} onClick={() => setChatFilter(null)} title="Show every company again"><IconX size={11} /></button></span>
        ) : (([["passed", "Passed"], ["unclear", "Unclear"], ["left_out", "Left out"], ["all", "All"]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} className={`view-tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>{l}<span className="count tabular">{counts[k]}</span></button>
        )))}
        <span className="spacer" />
        <span style={{ position: "relative" }}>
          <button className="view-action" onClick={() => setMenu(menu === "filter" ? null : "filter")} style={active ? { color: "var(--accent-text)" } : undefined}><IconFilter size={14} />Filter{active ? ` · ${active}` : ""}</button>
          {menu === "filter" && (
            <div className="menu" style={{ right: 0, top: 30, width: 260, maxHeight: 420, overflowY: "auto" }} onMouseLeave={() => setMenu(null)}>
              <div className="nav-title" style={{ padding: "4px 8px" }}>Stage</div>
              {stageOptions.map((v) => <button key={v} className="menu-item" onClick={() => flip("stages", v)}><Check on={filters.stages.includes(v)} />{v}</button>)}
              <div className="nav-title" style={{ padding: "8px 8px 4px" }}>Country</div>
              {countryOptions.map((v) => <button key={v} className="menu-item" onClick={() => flip("countries", v)}><Check on={filters.countries.includes(v)} /><span className="ellipsis">{v}</span></button>)}
              <div className="nav-title" style={{ padding: "8px 8px 4px" }}>Proof</div>
              <button className="menu-item" onClick={() => setFilters((f) => ({ ...f, vendor: !f.vendor }))}><Check on={filters.vendor} />{providerLabel} named</button>
              <button className="menu-item" onClick={() => setFilters((f) => ({ ...f, people: !f.people }))}><Check on={filters.people} />People found</button>
              {(hunt?.columns.length ?? 0) > 0 && <div className="nav-title" style={{ padding: "8px 8px 4px" }}>Your columns have a value</div>}
              {hunt?.columns.map((c) => <button key={c.id} className="menu-item" onClick={() => flip("has", `col:${c.id}`)}><Check on={filters.has.includes(`col:${c.id}`)} /><span className="ellipsis">{c.label}</span></button>)}
            </div>
          )}
        </span>
        <span style={{ position: "relative" }}>
          <button className="view-action" onClick={() => setMenu(menu === "sort" ? null : "sort")}><IconArrowsSort size={14} />Sort · {sortName}</button>
          {menu === "sort" && (
            <div className="menu" style={{ right: 0, top: 30, width: 200 }} onMouseLeave={() => setMenu(null)}>
              {(["fit", "raised", "newest", "name"] as const).map((k) => <button key={k} className="menu-item" onClick={() => { setSort(k); setMenu(null); }}>{({ fit: "Fit, best first", raised: "Raised, most first", newest: "Newest first", name: "Name, A to Z" })[k]}{sort === k && <IconCheck size={14} style={{ marginLeft: "auto", color: "var(--accent)" }} />}</button>)}
              {hunt?.columns.map((c) => { const k = `col:${c.id}` as SortKey; return <button key={c.id} className="menu-item" onClick={() => { setSort(k); setMenu(null); }}><span className="ellipsis">{c.label}</span>{sort === k && <IconCheck size={14} style={{ marginLeft: "auto", color: "var(--accent)" }} />}</button>; })}
            </div>
          )}
        </span>
        <button className="view-action" onClick={(e) => setPop({ kind: "fields", anchor: e.currentTarget.getBoundingClientRect() })}><IconColumns3 size={14} />Fields</button>
      </div>
      {active > 0 && (
        <div className="viewbar" style={{ height: 36, gap: 6 }}>
          {filters.stages.length > 0 && <Chip label={`Stage: ${filters.stages.join(", ")}`} clear={() => setFilters((f) => ({ ...f, stages: [] }))} />}
          {filters.countries.length > 0 && <Chip label={`Country: ${filters.countries.join(", ")}`} clear={() => setFilters((f) => ({ ...f, countries: [] }))} />}
          {filters.vendor && <Chip label={`${providerLabel} named`} clear={() => setFilters((f) => ({ ...f, vendor: false }))} />}
          {filters.people && <Chip label="People found" clear={() => setFilters((f) => ({ ...f, people: false }))} />}
          {filters.has.map((k) => <Chip key={k} label={`${colOf(k)?.label ?? "Column"}: has a value`} clear={() => flip("has", k)} />)}
          {filters.rulesYes.map((k) => <Chip key={k} label={`${colOf(k)?.label ?? "Rule"}: Yes`} clear={() => flip("rulesYes", k)} />)}
          <button className="view-action" onClick={() => setFilters({ stages: [], countries: [], vendor: false, people: false, has: [], rulesYes: [] })}>Clear</button>
        </div>
      )}
      {running && run && <RunStrip run={run} onStop={refresh} />}
      {!running && run?.status === "failed" && run.error && (
        <div className="runstrip" style={{ background: "var(--red-soft, rgba(220,38,38,0.08))", color: "var(--red)" }}>
          <IconAlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span className="ellipsis" title={run.error}><b style={{ fontWeight: 600 }}>{run.kind === "fill" ? "Filling your column stopped." : "The last run stopped."}</b> {run.error}</span>
          <span className="spacer" />
          {run.kind !== "fill" && <button className="btn" onClick={startRun}><IconPlayerPlay size={13} />Try again</button>}
        </div>
      )}
      {!running && needPeople > 0 && !hideNext && tab === "passed" && !chatFilter && (
        <div className="runstrip" style={{ background: "var(--accent-soft)", color: "var(--accent-text)" }}>
          <IconUsers size={15} />
          <span><b style={{ fontWeight: 600 }}>{needPeople} {needPeople === 1 ? "company" : "companies"} passed.</b> Next, find the people who own the problem there, with work emails checked.</span>
          <span className="spacer" />
          <span className="faint hide-sm" style={{ fontSize: 12 }}>Uses your Apollo or Hunter credits</span>
          <button className="btn primary" onClick={findPeople}>Find people<IconArrowRight size={13} /></button>
          <button className="icon-btn" onClick={() => setHideNext(true)} title="Hide"><IconX size={14} /></button>
        </div>
      )}
      <div className="table-wrap">
        {rows.length === 0 ? (
          <div className="empty" style={{ minHeight: 360 }}>
            {running && run?.phase !== "fill" ? <><Spinner size={18} /><p>{run?.phase === "understand" ? "Your AI is turning your sentence into searches." : "Searching. Companies appear here as each one is read."}</p></>
              : <p>{active ? "No company matches these filters." : tab === "passed" ? "No company has passed your rules yet. Look at Unclear, or run again for more." : "Nothing here."}</p>}
          </div>
        ) : (
          <div className="table">
            <div className="tr head">
              <div className="th check" onClick={() => setPicked(allOn ? new Set() : new Set(rows.map((r) => r.id)))}><Check on={allOn} /></div>
              <div className="th sticky" style={{ width: 210 }}><IconBuildingSkyscraper size={16} />Company</div>
              {cols.map((col) => {
                const head = (
                  <div key={col.key} className={`th click ${col.kind === "why" ? "grow" : ""} ${fillingLabels.includes(col.label) && col.kind === "custom" ? "filling" : ""}`} style={{ width: col.width }} title={col.question}
                    onClick={(e) => setPop({ kind: "col", anchor: e.currentTarget.getBoundingClientRect(), col })}>
                    {col.icon}<span className="ellipsis">{col.kind === "why" && tab === "left_out" ? "Why left out" : col.label}</span>
                  </div>
                );
                return col.kind === "why" ? [<div key="plus" ref={plusRef} className="th plus" title="Add a column" onClick={openPlus}><IconPlus size={15} /></div>, head] : head;
              })}
              {!whyShown && <div ref={plusRef} className="th plus" title="Add a column" onClick={openPlus}><IconPlus size={15} /></div>}
              {!whyShown && <div className="th grow" />}
            </div>
            {rows.map((c) => <Row key={c.id} c={c} cols={cols} whyShown={whyShown} on={picked.has(c.id)} toggle={() => toggle(c.id)} open={() => setOpen(c.id)} selected={open === c.id} leftOut={tab === "left_out"} filling={fillingLabels}
              findPeople={async () => { await api(`/hunts/${huntId}/people`, { method: "POST", json: { companyIds: [c.id] } }); toast(`Finding people at ${c.name}`); await refresh(); }} />)}
            <div className="tr table-foot"><div className="td" style={{ paddingLeft: 40 }}>{rows.length} {rows.length === 1 ? "company" : "companies"}{tab === "passed" && counts.unclear && !chatFilter ? <span className="faint"> · {counts.unclear} unclear</span> : null}</div></div>
          </div>
        )}
      </div>
      {open && <CompanyPanel id={open} onClose={() => setOpen(null)} />}
      {pop?.kind === "plus" && <PlusMenu anchor={pop.anchor} onClose={() => setPop(null)} onNew={(draft) => setPop({ kind: "form", anchor: pop.anchor, draft })} />}
      {pop?.kind === "fields" && <FieldsMenu anchor={pop.anchor} onClose={() => setPop(null)} onAdd={() => setPop({ kind: "form", anchor: plusRef.current?.getBoundingClientRect() ?? pop.anchor })} />}
      {pop?.kind === "form" && <ColumnForm anchor={pop.anchor} onClose={() => setPop(null)} edit={pop.edit} draft={pop.draft} />}
      {pop?.kind === "col" && <ColumnMenu col={pop.col} anchor={pop.anchor} onClose={() => setPop(null)} filters={filterApi} onEdit={() => pop.col.column && setPop({ kind: "form", anchor: pop.anchor, edit: pop.col.column })} />}
    </>
  );
}

function Chip({ label, clear }: { label: string; clear: () => void }) {
  return <span className="tag outline" style={{ gap: 4 }}>{label}<button className="icon-btn" style={{ width: 16, height: 16 }} onClick={clear}><IconX size={11} /></button></span>;
}

function Verdict({ v }: { v: "pass" | "fail" | "unclear" | undefined }) {
  if (v === "pass") return <span className="status"><IconCheck size={14} style={{ color: "var(--accent)" }} />Yes</span>;
  if (v === "fail") return <span className="muted">No</span>;
  return <span className="status" style={{ color: "var(--amber)" }}>Unclear</span>;
}

/** A cell of a column you added. Empty cells say whether Scout is still on it or looked and found nothing. */
function OwnCell({ c, col, filling }: { c: Company; col: Column; filling: boolean }) {
  if (col.known) {
    const v = c[col.known];
    if (v == null || v === "") return <span className="faint">-</span>;
    if (col.known === "headcount") return <span className="tabular">{Number(v).toLocaleString()}</span>;
    if (col.known === "last_round_date") return <span className="tabular">{String(v).slice(0, 10)}</span>;
    return <span className="ellipsis tabular">{String(v)}</span>;
  }
  const e = extraFor(c.extras, col);
  if (e?.value) {
    if (col.type === "yes_no") {
      const [yn, ...rest] = e.value.split(" · ");
      return yn === "Yes"
        ? <span className="status ellipsis" title={e.quote ?? undefined}><IconCheck size={14} style={{ color: "var(--accent)", flexShrink: 0 }} />Yes{rest.length > 0 && <span className="faint ellipsis">{rest.join(" · ")}</span>}</span>
        : <span className="muted ellipsis" title={e.quote ?? undefined}>No{rest.length > 0 && <span className="faint"> · {rest.join(" · ")}</span>}</span>;
    }
    return <span className={`ellipsis ${col.type === "number" ? "tabular" : ""}`} title={e.quote ?? undefined}>{e.value}</span>;
  }
  if (filling && (c.status === "passed" || c.status === "unclear") && e?.tried !== "research") return <Sk w={56} />;
  if (e?.tried === "research") return <span className="faint" title="Not on the pages Scout read, nor on the one more page it looked at">Not found</span>;
  return <span className="faint">-</span>;
}

function Row({ c, cols, whyShown, on, toggle, open, selected, leftOut, filling, findPeople }: { c: Company; cols: ColDef[]; whyShown: boolean; on: boolean; toggle: () => void; open: () => void; selected: boolean; leftOut: boolean; filling: string[]; findPeople: () => void }) {
  const working = c.status === "found" || c.status === "reading" || c.status === "judging";
  const loc = [c.city, c.country === "United States" ? "US" : c.country === "United Kingdom" ? "UK" : c.country].filter(Boolean).join(", ");
  const unread = c.status === "left_out" && !c.rules.length;
  const cell = (col: ColDef) => {
    switch (col.kind) {
      case "sells": return working ? <span className="status muted"><Spinner size={11} />{c.status === "judging" ? "Checking your rules" : c.status === "reading" ? "Reading their site" : "In line"}</span> : <span className="ellipsis">{c.sells ?? <span className="faint">-</span>}</span>;
      case "stage": return <StageTag stage={c.stage_name} />;
      case "raised": return <span className="tabular">{fmtMoney(c.funding_total) ?? <span className="faint">-</span>}</span>;
      case "hq": return <span className="ellipsis">{loc || <span className="faint">-</span>}</span>;
      case "rule": return working ? <Sk w={50} /> : unread ? <span className="faint">-</span> : <Verdict v={(c.rules.find((x) => x.rule === col.rule) ?? c.rules[col.ruleIndex!])?.verdict} />;
      case "provider": return working ? <Sk w={60} /> : unread ? <span className="faint">-</span> : c.built_with && c.built_with !== "Not seen" ? <span className={`tag ${c.built_with === "In-house" || c.built_with === "Their own" ? "gray" : "outline"}`} title={c.built_with_quote ?? undefined}>{c.built_with}</span> : <span className="faint" title="Their site does not name one">Not named</span>;
      case "custom": case "known": return working ? <Sk w={60} /> : <OwnCell c={c} col={col.column!} filling={filling.includes(col.label)} />;
      case "people": return c.people_status === "finding" ? <span className="status muted"><Spinner size={11} />Finding</span> : c.people?.length ? <span className="ellipsis">{c.people[0]!.name}{c.people.length > 1 && <span className="faint"> +{c.people.length - 1}</span>}</span> : c.people_status === "none_found" ? <span className="faint">None found</span> : c.status === "passed" || c.status === "unclear" ? <><span className="faint row-rest">-</span><button className="hover-action" onClick={(e) => { e.stopPropagation(); findPeople(); }}><IconUsers size={12} />Find people</button></> : <span className="faint">-</span>;
      case "fit": return working ? <Sk w={20} /> : <span style={{ fontWeight: 600 }} className="tabular">{c.fit ?? <span className="faint">-</span>}</span>;
      case "why": return working ? <Sk w={180} /> : <span className="ellipsis muted">{leftOut ? c.left_out_reason : c.status === "error" ? "Could not read this one" : c.why}</span>;
    }
  };
  return (
    <div className={`tr row appear ${selected ? "selected" : ""}`} onClick={open}>
      <div className="td check" onClick={(e) => { e.stopPropagation(); toggle(); }}><Check on={on} /></div>
      <div className="td sticky" style={{ width: 210 }}><CompanyChip domain={c.domain} name={c.name} /></div>
      {cols.map((col) => col.kind === "why"
        ? [<div key="plus" className="td plus" />, <div key={col.key} className="td grow" style={{ width: col.width }}>{cell(col)}</div>]
        : <div key={col.key} className="td" style={{ width: col.width }}>{cell(col)}</div>)}
      {!whyShown && <div className="td plus" />}
      {!whyShown && <div className="td grow" />}
    </div>
  );
}
