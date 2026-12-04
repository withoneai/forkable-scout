import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconAlertTriangle, IconAlignLeft, IconArrowsSort, IconBuildingSkyscraper, IconCash, IconFilter, IconListCheck, IconMapPin, IconPlayerPlay, IconPlus, IconSparkles, IconStack2, IconTarget, IconUsers, IconX, IconArrowRight, IconCheck } from "@tabler/icons-react";
import { api, fmtMoney, type Company, type Hunt } from "../lib/api";
import { useStore } from "../lib/store";
import { Check, CompanyChip, Sk, Spinner, StageTag } from "../components/bits";
import { CompanyPanel } from "../components/CompanyPanel";
import { LastRun, RunStrip } from "../components/RunBar";

type Tab = "passed" | "unclear" | "left_out" | "all";

/** The columns a hunt asks for: one per must-have, its provider question, and up to two extra facts. */
function huntColumns(h: Hunt | null) {
  const must = h?.must_haves ?? [];
  return {
    rules: must.map((m, i) => ({ rule: m, label: h?.must_labels?.[i] || m.split(/\s+/).slice(0, 3).join(" ") })),
    provider: h?.provider?.label ?? "Built with",
    extract: (h?.extract ?? []).map((e) => e.label),
  };
}

export function Companies() {
  const { hunt, huntId, companies, run, refresh, toast, loaded } = useStore();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>("passed");
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<{ stages: string[]; countries: string[]; vendor: boolean; people: boolean }>({ stages: [], countries: [], vendor: false, people: false });
  const [sort, setSort] = useState<"fit" | "raised" | "newest" | "name">("fit");
  const [menu, setMenu] = useState<"filter" | "sort" | null>(null);
  const [hideNext, setHideNext] = useState(false);
  const running = run?.status === "running";
  const cols = huntColumns(hunt);
  const working = (c: Company) => c.status === "found" || c.status === "reading" || c.status === "judging";
  const counts = useMemo(() => ({
    passed: companies.filter((c) => c.status === "passed").length,
    unclear: companies.filter((c) => c.status === "unclear" || c.status === "error").length,
    left_out: companies.filter((c) => c.status === "left_out").length,
    all: companies.length,
  }), [companies]);
  const inTab = companies.filter((c) => tab === "all" ? true : tab === "passed" ? c.status === "passed" || (running && working(c)) : tab === "unclear" ? c.status === "unclear" || c.status === "error" : c.status === "left_out");
  const rows = inTab
    .filter((c) => !filters.stages.length || filters.stages.includes(c.stage_name ?? "Unknown"))
    .filter((c) => !filters.countries.length || filters.countries.includes(c.country ?? "Unknown"))
    .filter((c) => !filters.vendor || (c.built_with && c.built_with !== "Not seen"))
    .filter((c) => !filters.people || (c.people?.length ?? 0) > 0)
    .sort((a, b) => sort === "fit" ? (b.fit ?? -1) - (a.fit ?? -1) : sort === "raised" ? Number(b.funding_total ?? 0) - Number(a.funding_total ?? 0) : sort === "name" ? a.name.localeCompare(b.name) : b.created_at.localeCompare(a.created_at));
  const stageOptions = [...new Set(inTab.map((c) => c.stage_name ?? "Unknown"))];
  const countryOptions = [...new Set(inTab.map((c) => c.country ?? "Unknown"))].sort();
  const active = filters.stages.length + filters.countries.length + (filters.vendor ? 1 : 0) + (filters.people ? 1 : 0);
  const flip = (k: "stages" | "countries", v: string) => setFilters((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const needPeople = companies.filter((c) => c.status === "passed" && c.people_status === "none").length;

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

  return (
    <>
      <div className="topbar">
        <div className="topbar-title"><IconBuildingSkyscraper size={16} /><span>Companies</span>{hunt && <><span className="crumb-sep">/</span><span className="muted ellipsis" style={{ fontWeight: 400 }}>{hunt.name}</span></>}</div>
        <span className="spacer" />
        <LastRun run={run} />
        {!running && <button className="btn" onClick={startRun}><IconPlayerPlay size={14} />Find more</button>}
        {!running && (needPeople > 0 || picked.size > 0) && <button className="btn primary" onClick={findPeople}><IconUsers size={14} />Find people{picked.size ? ` at ${picked.size}` : ""}</button>}
      </div>
      <div className="viewbar">
        {([["passed", "Passed"], ["unclear", "Unclear"], ["left_out", "Left out"], ["all", "All"]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} className={`view-tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>{l}<span className="count tabular">{counts[k]}</span></button>
        ))}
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
              <button className="menu-item" onClick={() => setFilters((f) => ({ ...f, vendor: !f.vendor }))}><Check on={filters.vendor} />{cols.provider} named</button>
              <button className="menu-item" onClick={() => setFilters((f) => ({ ...f, people: !f.people }))}><Check on={filters.people} />People found</button>
            </div>
          )}
        </span>
        <span style={{ position: "relative" }}>
          <button className="view-action" onClick={() => setMenu(menu === "sort" ? null : "sort")}><IconArrowsSort size={14} />Sort · {({ fit: "Fit", raised: "Raised", newest: "Newest", name: "Name" })[sort]}</button>
          {menu === "sort" && (
            <div className="menu" style={{ right: 0, top: 30, width: 180 }} onMouseLeave={() => setMenu(null)}>
              {(["fit", "raised", "newest", "name"] as const).map((k) => <button key={k} className="menu-item" onClick={() => { setSort(k); setMenu(null); }}>{({ fit: "Fit, best first", raised: "Raised, most first", newest: "Newest first", name: "Name, A to Z" })[k]}{sort === k && <IconCheck size={14} style={{ marginLeft: "auto", color: "var(--accent)" }} />}</button>)}
            </div>
          )}
        </span>
      </div>
      {active > 0 && (
        <div className="viewbar" style={{ height: 36, gap: 6 }}>
          {filters.stages.length > 0 && <span className="tag outline" style={{ gap: 4 }}>Stage: {filters.stages.join(", ")}<button className="icon-btn" style={{ width: 16, height: 16 }} onClick={() => setFilters((f) => ({ ...f, stages: [] }))}><IconX size={11} /></button></span>}
          {filters.countries.length > 0 && <span className="tag outline" style={{ gap: 4 }}>Country: {filters.countries.join(", ")}<button className="icon-btn" style={{ width: 16, height: 16 }} onClick={() => setFilters((f) => ({ ...f, countries: [] }))}><IconX size={11} /></button></span>}
          {filters.vendor && <span className="tag outline" style={{ gap: 4 }}>{cols.provider} named<button className="icon-btn" style={{ width: 16, height: 16 }} onClick={() => setFilters((f) => ({ ...f, vendor: false }))}><IconX size={11} /></button></span>}
          {filters.people && <span className="tag outline" style={{ gap: 4 }}>People found<button className="icon-btn" style={{ width: 16, height: 16 }} onClick={() => setFilters((f) => ({ ...f, people: false }))}><IconX size={11} /></button></span>}
          <button className="view-action" onClick={() => setFilters({ stages: [], countries: [], vendor: false, people: false })}>Clear</button>
        </div>
      )}
      {running && run && <RunStrip run={run} onStop={refresh} />}
      {!running && run?.status === "failed" && run.error && (
        <div className="runstrip" style={{ background: "var(--red-soft, rgba(220,38,38,0.08))", color: "var(--red)" }}>
          <IconAlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span className="ellipsis" title={run.error}><b style={{ fontWeight: 600 }}>The last run stopped.</b> {run.error}</span>
          <span className="spacer" />
          <button className="btn" onClick={startRun}><IconPlayerPlay size={13} />Try again</button>
        </div>
      )}
      {!running && needPeople > 0 && !hideNext && tab === "passed" && (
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
            {running ? <><Spinner size={18} /><p>{run?.phase === "understand" ? "Your AI is turning your sentence into searches." : "Searching. Companies appear here as each one is read."}</p></>
              : <p>{tab === "passed" ? "No company has passed your rules yet. Look at Unclear, or run again for more." : "Nothing here."}</p>}
          </div>
        ) : (
          <div className="table">
            <div className="tr head">
              <div className="th check" onClick={() => setPicked(allOn ? new Set() : new Set(rows.map((r) => r.id)))}><Check on={allOn} /></div>
              <div className="th sticky" style={{ width: 210 }}><IconBuildingSkyscraper size={16} />Company</div>
              <div className="th" style={{ width: 250 }}><IconAlignLeft size={16} />What they sell</div>
              <div className="th" style={{ width: 112 }}><IconCash size={16} />Stage</div>
              <div className="th" style={{ width: 92 }}><IconCash size={16} />Raised</div>
              <div className="th" style={{ width: 150 }}><IconMapPin size={16} />HQ</div>
              {cols.rules.map((r) => <div key={r.rule} className="th" style={{ width: 132 }} title={r.rule}><IconListCheck size={16} /><span className="ellipsis">{r.label}</span></div>)}
              <div className="th" style={{ width: 150 }} title={hunt?.provider?.question}><IconStack2 size={16} /><span className="ellipsis">{cols.provider}</span></div>
              {cols.extract.map((l) => <div key={l} className="th" style={{ width: 150 }}><IconSparkles size={16} /><span className="ellipsis">{l}</span></div>)}
              <div className="th" style={{ width: 120 }}><IconUsers size={16} />People</div>
              <div className="th" style={{ width: 64 }}><IconTarget size={16} />Fit</div>
              <div className="th grow" style={{ width: 320 }}><IconSparkles size={16} />{tab === "left_out" ? "Why left out" : "Why them"}</div>
            </div>
            {rows.map((c) => <Row key={c.id} c={c} cols={cols} on={picked.has(c.id)} toggle={() => toggle(c.id)} open={() => setOpen(c.id)} selected={open === c.id} leftOut={tab === "left_out"}
              findPeople={async () => { await api(`/hunts/${huntId}/people`, { method: "POST", json: { companyIds: [c.id] } }); toast(`Finding people at ${c.name}`); await refresh(); }} />)}
            <div className="tr table-foot"><div className="td" style={{ paddingLeft: 40 }}>{rows.length} {rows.length === 1 ? "company" : "companies"}{tab === "passed" && counts.unclear ? <span className="faint"> · {counts.unclear} unclear</span> : null}</div></div>
          </div>
        )}
      </div>
      {open && <CompanyPanel id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Verdict({ v }: { v: "pass" | "fail" | "unclear" | undefined }) {
  if (v === "pass") return <span className="status"><IconCheck size={14} style={{ color: "var(--accent)" }} />Yes</span>;
  if (v === "fail") return <span className="muted">No</span>;
  return <span className="status" style={{ color: "var(--amber)" }}>Unclear</span>;
}

function Row({ c, cols, on, toggle, open, selected, leftOut, findPeople }: { c: Company; cols: ReturnType<typeof huntColumns>; on: boolean; toggle: () => void; open: () => void; selected: boolean; leftOut: boolean; findPeople: () => void }) {
  const working = c.status === "found" || c.status === "reading" || c.status === "judging";
  const loc = [c.city, c.country === "United States" ? "US" : c.country === "United Kingdom" ? "UK" : c.country].filter(Boolean).join(", ");
  return (
    <div className={`tr row appear ${selected ? "selected" : ""}`} onClick={open}>
      <div className="td check" onClick={(e) => { e.stopPropagation(); toggle(); }}><Check on={on} /></div>
      <div className="td sticky" style={{ width: 210 }}><CompanyChip domain={c.domain} name={c.name} /></div>
      <div className="td" style={{ width: 250 }}>{working ? <span className="status muted"><Spinner size={11} />{c.status === "judging" ? "Checking your rules" : c.status === "reading" ? "Reading their site" : "In line"}</span> : <span className="ellipsis">{c.sells ?? <span className="faint">-</span>}</span>}</div>
      <div className="td" style={{ width: 112 }}><StageTag stage={c.stage_name} /></div>
      <div className="td tabular" style={{ width: 92 }}>{fmtMoney(c.funding_total) ?? <span className="faint">-</span>}</div>
      <div className="td" style={{ width: 150 }}><span className="ellipsis">{loc || <span className="faint">-</span>}</span></div>
      {cols.rules.map((r, i) => <div key={r.rule} className="td" style={{ width: 132 }}>{working ? <Sk w={50} /> : c.status === "left_out" && !c.rules.length ? <span className="faint">-</span> : <Verdict v={(c.rules.find((x) => x.rule === r.rule) ?? c.rules[i])?.verdict} />}</div>)}
      <div className="td" style={{ width: 150 }}>{working ? <Sk w={60} /> : c.status === "left_out" && !c.rules.length ? <span className="faint">-</span> : c.built_with && c.built_with !== "Not seen" ? <span className={`tag ${c.built_with === "In-house" || c.built_with === "Their own" ? "gray" : "outline"}`} title={c.built_with_quote ?? undefined}>{c.built_with}</span> : <span className="faint" title="Their site does not name one">Not named</span>}</div>
      {cols.extract.map((l) => { const e = (c.extras ?? []).find((x) => x.label === l); return <div key={l} className="td" style={{ width: 150 }}>{working ? <Sk w={60} /> : e?.value ? <span className="ellipsis" title={e.quote ?? undefined}>{e.value}</span> : <span className="faint">-</span>}</div>; })}
      <div className="td" style={{ width: 120 }}>{c.people_status === "finding" ? <span className="status muted"><Spinner size={11} />Finding</span> : c.people?.length ? <span className="ellipsis">{c.people[0]!.name}{c.people.length > 1 && <span className="faint"> +{c.people.length - 1}</span>}</span> : c.people_status === "none_found" ? <span className="faint">None found</span> : c.status === "passed" || c.status === "unclear" ? <><span className="faint row-rest">-</span><button className="hover-action" onClick={(e) => { e.stopPropagation(); findPeople(); }}><IconUsers size={12} />Find people</button></> : <span className="faint">-</span>}</div>
      <div className="td tabular" style={{ width: 64, fontWeight: 600 }}>{working ? <Sk w={20} /> : c.fit ?? <span className="faint">-</span>}</div>
      <div className="td grow" style={{ width: 320 }}>{working ? <Sk w={180} /> : <span className="ellipsis muted">{leftOut ? c.left_out_reason : c.status === "error" ? "Could not read this one" : c.why}</span>}</div>
    </div>
  );
}
