import { useState } from "react";
import { IconAt, IconBrandLinkedin, IconBriefcase, IconBuildingSkyscraper, IconCopy, IconShieldCheck, IconUser, IconUsers } from "@tabler/icons-react";
import { type Person } from "../lib/api";
import { useStore } from "../lib/store";
import { Avatar, CheckStatus, CompanyChip, fullName, Spinner } from "../components/bits";
import { CompanyPanel } from "../components/CompanyPanel";
import { LastRun, RunStrip } from "../components/RunBar";

type Tab = "ready" | "all" | "careful";
const SOURCE: Record<string, string> = { apollo: "Apollo", hunter: "Hunter", "zero-bounce": "ZeroBounce" };

export function People() {
  const { people, run, refresh, toast, hunt } = useStore();
  const [tab, setTab] = useState<Tab>("all");
  const [open, setOpen] = useState<string | null>(null);
  const ready = people.filter((p) => p.email && (p.check_status === "verified_twice" || p.check_status === "verified"));
  const careful = people.filter((p) => p.check_status === "may_bounce" || p.check_status === "invalid" || p.check_status === "unknown");
  const rows = tab === "ready" ? ready : tab === "careful" ? careful : people;
  const running = run?.status === "running" && (run.phase === "people" || run.phase === "check");
  const copy = async (p: Person) => { try { await navigator.clipboard.writeText(p.email!); toast(`Copied ${p.email}`); } catch { toast("Could not copy"); } };
  return (
    <>
      <div className="topbar">
        <div className="topbar-title"><IconUser size={16} /><span>People</span>{hunt && <><span className="crumb-sep">/</span><span className="muted" style={{ fontWeight: 400 }}>{hunt.name}</span></>}</div>
        <span className="spacer" /><LastRun run={run} />
      </div>
      <div className="viewbar">
        {([["all", "Everyone", people.length], ["ready", "Safe to send", ready.length], ["careful", "Send with care", careful.length]] as [Tab, string, number][]).map(([k, l, n]) => (
          <button key={k} className={`view-tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>{l}<span className="count tabular">{n}</span></button>
        ))}
      </div>
      {running && run && <RunStrip run={run} onStop={refresh} />}
      <div className="table-wrap">
        {rows.length === 0 ? (
          <div className="empty" style={{ minHeight: 360 }}>
            {running ? <><Spinner size={18} /><p>Finding the people who own the problem, then their work emails.</p></> : <>
              <IconUsers size={28} style={{ color: "var(--font-light)" }} />
              <h2>No people yet</h2>
              <p>Open Companies and press Find people. Scout looks up the right titles at each company that passed, then checks every email.</p>
            </>}
          </div>
        ) : (
          <div className="table">
            <div className="tr head">
              <div className="th sticky" style={{ width: 220, left: 0 }}><IconUser size={16} />Name</div>
              <div className="th" style={{ width: 230 }}><IconBriefcase size={16} />Title</div>
              <div className="th" style={{ width: 190 }}><IconBuildingSkyscraper size={16} />Company</div>
              <div className="th" style={{ width: 260 }}><IconAt size={16} />Email</div>
              <div className="th" style={{ width: 170 }}><IconShieldCheck size={16} />Check</div>
              <div className="th" style={{ width: 200 }}>Found and checked by</div>
              <div className="th grow" style={{ width: 120 }}><IconBrandLinkedin size={16} />LinkedIn</div>
            </div>
            {rows.map((p) => (
              <div key={p.id} className="tr row appear" onClick={() => setOpen(p.company_id)}>
                <div className="td sticky" style={{ width: 220, left: 0 }}><span className="chip"><Avatar name={fullName(p)} /><span className="chip-text">{fullName(p)}</span></span></div>
                <div className="td" style={{ width: 230 }}><span className="ellipsis">{p.title ?? <span className="faint">-</span>}</span></div>
                <div className="td" style={{ width: 190 }}>{p.company_domain && <CompanyChip domain={p.company_domain} name={p.company_name ?? p.company_domain} />}</div>
                <div className="td" style={{ width: 260 }}>{p.email ? <span className="status" style={{ minWidth: 0 }}><span className="mono ellipsis" style={{ fontSize: 12 }}>{p.email}</span><button className="icon-btn" onClick={(e) => { e.stopPropagation(); void copy(p); }} title="Copy"><IconCopy size={14} /></button></span> : <span className="faint">-</span>}</div>
                <div className="td" style={{ width: 170 }}><CheckStatus p={p} /></div>
                <div className="td" style={{ width: 200 }}><span className="muted ellipsis" title={p.check_detail ?? ""}>{[SOURCE[p.email_source ?? ""] ?? p.email_source, ...(p.check_source ?? "").split(" + ").filter((s) => s && s !== p.email_source).map((s) => SOURCE[s] ?? s)].filter(Boolean).join(" + ")}</span></div>
                <div className="td grow" style={{ width: 120 }}>{p.linkedin ? <a className="link-pill" href={p.linkedin.startsWith("http") ? p.linkedin : `https://${p.linkedin}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Profile</a> : <span className="faint">-</span>}</div>
              </div>
            ))}
            <div className="tr table-foot"><div className="td" style={{ paddingLeft: 12 }}>{rows.length} {rows.length === 1 ? "person" : "people"}</div></div>
          </div>
        )}
      </div>
      {open && <CompanyPanel id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
