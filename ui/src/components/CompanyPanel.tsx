import { useEffect, useState } from "react";
import { IconBuilding, IconCalendar, IconCash, IconCheck, IconExternalLink, IconMapPin, IconQuestionMark, IconUsers, IconWorld, IconX } from "@tabler/icons-react";
import { api, extraFor, fmtMoney, type Company, type Person } from "../lib/api";
import { useStore } from "../lib/store";
import { Avatar, CheckStatus, Favicon, fullName, Spinner, StageTag } from "./bits";

export function CompanyPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { refresh, toast, huntId, hunt } = useStore();
  const providerLabel = hunt?.provider?.label ?? "Built with";
  const [data, setData] = useState<{ company: Company; people: Person[] } | null>(null);
  const load = () => api<{ company: Company; people: Person[] }>(`/companies/${id}`).then(setData);
  useEffect(() => { void load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [id]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  if (!data) return <div className="panel"><div className="panel-head"><Spinner /></div></div>;
  const c = data.company;
  const busy = c.status === "reading" || c.status === "judging" || c.status === "found";
  const setStage = async (stage: Company["stage"]) => { await api(`/companies/${c.id}`, { method: "PATCH", json: { stage } }); await refresh(); await load(); toast(stage === "skipped" ? "Moved to Skipped" : stage === "kept" ? "Kept for review" : "Updated"); };
  const findPeople = async () => { await api(`/hunts/${huntId}/people`, { method: "POST", json: { companyIds: [c.id] } }); toast(`Finding people at ${c.name}`); await refresh(); };
  return (
    <div className="panel" role="dialog" aria-label={c.name}>
      <div className="panel-head">
        <Favicon domain={c.domain} name={c.name} size={20} />
        <span style={{ fontWeight: 600, fontSize: 14 }} className="ellipsis">{c.name}</span>
        <a className="link-pill" href={c.url} target="_blank" rel="noreferrer">{c.domain}</a>
        <span className="spacer" />
        {c.fit != null && <span className="tag green" style={{ fontWeight: 600 }}>Fit {c.fit}</span>}
        <button className="icon-btn" onClick={onClose} title="Close (Esc)"><IconX size={16} /></button>
      </div>
      <div className="panel-body">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="serif" style={{ fontSize: 22, lineHeight: "28px", letterSpacing: "-0.01em" }}>{busy ? <span className="status"><Spinner />{c.status === "judging" ? "Claude is checking your rules" : "Reading their site"}</span> : c.sells ?? c.name}</div>
          {c.status === "left_out" && c.left_out_reason && <span className="tag red" style={{ alignSelf: "flex-start" }}>Left out · {c.left_out_reason}</span>}
          {c.status === "unclear" && <span className="tag amber" style={{ alignSelf: "flex-start" }}>Unclear · the site did not say enough</span>}
        </div>

        <div className="field-grid">
          <span className="field-label"><IconCash size={16} />Stage</span><span className="field-value"><StageTag stage={c.stage_name} />{c.last_round_date && <span className="faint">{c.last_round_date.slice(0, 7)}</span>}</span>
          <span className="field-label"><IconBuilding size={16} />Raised</span><span className="field-value">{fmtMoney(c.funding_total) ?? <span className="faint">Not public</span>}</span>
          <span className="field-label"><IconMapPin size={16} />HQ</span><span className="field-value">{[c.city, c.country].filter(Boolean).join(", ") || <span className="faint">-</span>}</span>
          <span className="field-label"><IconUsers size={16} />Team size</span><span className="field-value tabular">{c.headcount?.toLocaleString() ?? <span className="faint">-</span>}</span>
          <span className="field-label"><IconCalendar size={16} />Founded</span><span className="field-value tabular">{c.founded ?? <span className="faint">-</span>}</span>
          <span className="field-label"><IconWorld size={16} />Website</span><span className="field-value"><a href={c.url} target="_blank" rel="noreferrer" className="status" style={{ color: "var(--accent-text)" }}>{c.domain}<IconExternalLink size={12} /></a></span>
        </div>

        {!busy && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 18, borderTop: "1px solid var(--border-light)" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="status">{c.built_with && c.built_with !== "Not seen" ? <><span style={{ fontWeight: 500 }}>{providerLabel}: {c.built_with}</span>{c.built_with_quote ? <span className="tag green">Proof found</span> : null}</> : <><span style={{ fontWeight: 500 }}>{providerLabel}</span><span className="tag dashed">Not named on their site</span></>}</div>
                {c.built_with_quote && <div className="quote">“{c.built_with_quote}”</div>}
                {c.built_with_url && <a className="src ellipsis" href={c.built_with_url} target="_blank" rel="noreferrer">{c.built_with_url.replace(/^https?:\/\//, "")}</a>}
              </div>
              {(hunt?.columns ?? []).filter((col) => !col.known).map((col) => { const e = extraFor(c.extras, col); return (
                <div key={col.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="status"><span style={{ fontWeight: 500 }}>{col.label}</span>{e?.value ? <span className="muted">{e.value}</span> : <span className="tag dashed">{e?.tried === "research" ? "Not on their site" : e?.tried ? "Looking at one more page" : "Not filled yet"}</span>}</div>
                  {e?.quote && <div className="quote">“{e.quote}”</div>}
                  {e?.url && <a className="src ellipsis" href={e.url} target="_blank" rel="noreferrer">{e.url.replace(/^https?:\/\//, "")}</a>}
                </div>
              ); })}
            </div>

            {c.rules.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14, paddingTop: 18, borderTop: "1px solid var(--border-light)" }}>
                <div className="section-title">Your rules</div>
                {c.rules.map((r, i) => (
                  <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div className="status" style={{ alignItems: "flex-start" }}>
                      <span style={{ marginTop: 1 }}>{r.verdict === "pass" ? <IconCheck size={15} style={{ color: "var(--accent)" }} /> : r.verdict === "fail" ? <IconX size={15} style={{ color: "var(--red)" }} /> : <IconQuestionMark size={15} style={{ color: "var(--amber)" }} />}</span>
                      <span style={{ fontWeight: 500 }}>{r.rule.replace(/^\s*(MUST|NICE)\s*:\s*/i, "")}</span>
                    </div>
                    {r.quote && <div className="quote" style={{ marginLeft: 22 }}>“{r.quote}”</div>}
                    {r.url && <a className="src ellipsis" style={{ marginLeft: 22 }} href={r.url} target="_blank" rel="noreferrer">{r.url.replace(/^https?:\/\//, "")}</a>}
                  </div>
                ))}
              </div>
            )}

            {c.why && (
              <div className="soft" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
                <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Why them · written by your AI from the quotes above</span>
                <span style={{ fontSize: 14, lineHeight: 1.5 }}>{c.why}</span>
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 18, borderTop: "1px solid var(--border-light)" }}>
              <div className="section-title"><IconUsers size={16} />People{c.people_status === "finding" && <Spinner />}</div>
              {data.people.length === 0 && <span className="muted">{c.people_status === "none_found" ? "No one with the right title was found." : c.people_status === "finding" ? "Looking for the people who own this…" : "Not looked up yet. Finding people uses your Apollo or Hunter credits."}</span>}
              {data.people.map((p) => (
                <div key={p.id} className="card" style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
                  <Avatar name={fullName(p)} size={28} />
                  <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                    <span style={{ fontWeight: 500 }}>{fullName(p)} <span className="muted" style={{ fontWeight: 400 }}>· {p.title ?? "-"}</span></span>
                    <span className="mono ellipsis" style={{ fontSize: 12, color: "var(--font-secondary)" }}>{p.email ?? "no email"}</span>
                  </div>
                  <CheckStatus p={p} />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="panel-foot">
        <span className="faint" style={{ fontSize: 12 }}>{c.stage === "skipped" ? "Skipped" : c.stage === "kept" ? "Kept" : c.stage === "with_founder" ? "With a founder" : "New"}</span>
        <span className="spacer" />
        <button className="btn md" onClick={() => setStage(c.stage === "skipped" ? "new" : "skipped")}>{c.stage === "skipped" ? "Bring back" : "Skip"}</button>
        {c.status === "passed" && c.people_status === "none" ? <button className="btn md primary" onClick={findPeople}><IconUsers size={14} />Find people here</button>
          : <button className="btn md primary" onClick={() => setStage("kept")} disabled={c.stage === "kept"}>Keep</button>}
      </div>
    </div>
  );
}
