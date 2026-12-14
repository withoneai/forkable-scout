import { useEffect, useState, type ReactNode } from "react";
import { IconArrowUpRight, IconBuilding, IconCalendar, IconCash, IconCheck, IconExternalLink, IconMail, IconMapPin, IconNote, IconQuestionMark, IconSparkles, IconStack2, IconUsers, IconWorld, IconX, IconCopy, IconBrandLinkedin, IconBan, IconThumbUp } from "@tabler/icons-react";
import { api, extraFor, fmtMoney, LEGACY_STAGES, STAGES, stageLabel, type Company, type Person } from "../lib/api";
import { appLogo } from "./AppsDialog";
import { Conversation } from "../screens/People";
import { useStore } from "../lib/store";
import { Avatar, CheckStatus, Favicon, fullName, Spinner, StageTag } from "./bits";
import { shortLinkedin, TYPE_ICON } from "./Columns";
import { CompetitorDialog } from "./Competitors";
import { PhoneCell } from "./Phone";
import { SampleNote } from "./Sample";

type Rating = "strong" | "maybe" | "no";
const RATINGS: { key: Rating; label: string }[] = [{ key: "strong", label: "Strong fit" }, { key: "maybe", label: "Maybe" }, { key: "no", label: "Not a fit" }];
const VERDICT = { pass: "Holds", fail: "Does not hold", unclear: "Unclear: the site did not say" } as const;

/** Quotes compared loosely, so "Text Lindy anytime" and "text lindy anytime." count as the same quote. */
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** A source as a short inline label: "lindy.ai/pricing", or "photon.codes/…/introduction" for a deep page. */
const srcLabel = (url: string) => {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    return u.hostname.replace(/^www\./, "") + (parts.length > 2 ? `/…/${parts[parts.length - 1]}` : parts.length ? `/${parts.join("/")}` : "");
  } catch { return url.replace(/^https?:\/\/(www\.)?/, ""); }
};
/** Long quotes are cut at a word until the row is opened, so the source link always shows. */
const clip = (s: string, open: boolean, n = 180) => (open || s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, "")}…`);

function Src({ url, title }: { url: string; title?: string }) {
  return <a className="cp-src" href={url} target="_blank" rel="noreferrer" title={title ?? url}><span className="ellipsis">{srcLabel(url)}</span><IconArrowUpRight size={12} /></a>;
}
/** One quote style for the whole panel: body text, muted, in quotes, with its source inline. */
function Evidence({ quote, url, open }: { quote: string | null; url: string | null; open?: boolean }) {
  return <div className="cp-quote">{quote && <span>“{clip(quote, !!open)}” </span>}{url && <Src url={url} />}</div>;
}
/**
 * A found value with its source as a small link. The quote is the link's tooltip, and a click on the value
 * shows it, unless the rules above already quote it (then only the value shows, so no quote is ever repeated).
 */
function FoundValue({ value, quote, url, dup, open, onToggle }: { value: string; quote: string | null; url: string | null; dup: boolean; open: boolean; onToggle: () => void }) {
  if (dup) return <span title="Quoted in the rules above">{value}</span>;
  if (open && quote) return <><span className="cp-found" onClick={onToggle}>{value}</span><Evidence quote={quote} url={url} open /></>;
  return <><span className={quote ? "cp-found" : undefined} title={quote ? `“${quote}”` : undefined} onClick={quote ? onToggle : undefined}>{value} </span>{url && <Src url={url} title={quote ? `“${quote}”` : url} />}</>;
}
function Field({ icon, label, hint, stack, children }: { icon: ReactNode; label: string; hint?: string; stack?: boolean; children: ReactNode }) {
  return <>
    <span className="cp-label" title={hint ?? label}><span className="cp-icon">{icon}</span><span className="cp-label-text">{label}</span></span>
    <div className={`cp-value${stack ? " stack" : ""}`}>{children}</div>
  </>;
}

export function CompanyPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { me, refresh, toast, huntId, hunt, setCompose, setThreadId, setHuntId } = useStore();
  const sample = !!me?.sample?.active;
  const [notes, setNotes] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [np, setNp] = useState({ first_name: "", last_name: "", title: "", email: "" });
  const [marking, setMarking] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [rating, setRating] = useState<Rating | null | undefined>(undefined);
  const [open, setOpen] = useState<Set<string>>(new Set());
  useEffect(() => { setWhy(null); setRating(undefined); setMarking(false); setOpen(new Set()); }, [id]);
  const toggle = (i: string) => setOpen((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const providerLabel = hunt?.provider?.label ?? "Built with";
  const [data, setData] = useState<{ company: Company; people: Person[] } | null>(null);
  const load = () => api<{ company: Company; people: Person[] }>(`/companies/${id}`).then(setData);
  useEffect(() => { void load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [id]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  if (!data) return <div className="panel"><div className="panel-head"><Spinner /></div></div>;
  const c = data.company;
  const busy = c.status === "reading" || c.status === "judging" || c.status === "found";
  const setStage = async (stage: Company["stage"]) => { await api(`/companies/${c.id}`, { method: "PATCH", json: { stage } }); await refresh(); await load(); toast(stage === "skipped" ? "Moved to Skipped" : stage === "kept" ? "Kept for review" : `Moved to ${stageLabel(stage)}`); };
  const saveNotes = async () => { if (notes === null || notes === (c.notes ?? "")) return; await api(`/companies/${c.id}`, { method: "PATCH", json: { notes } }); await load(); await refresh(); toast("Notes saved"); };
  const crm = (["hubspot", "attio"] as const).filter((k) => c.crm?.[k]?.id);
  const myRating = rating === undefined ? c.rating : rating;
  const rate = async (r: Rating, w = why ?? c.rating_why ?? "") => {
    const was = myRating;
    setRating(r);
    try { await api(`/companies/${c.id}/rating`, { method: "POST", json: { rating: r, why: w.trim() || undefined } }); await load(); setRating(undefined); setWhy(null); toast(w.trim() && r === was ? "Saved your why" : `Rated ${RATINGS.find((x) => x.key === r)!.label.toLowerCase()}. Teach fit uses it.`); }
    catch (e) { setRating(undefined); toast((e as Error).message); }
  };
  const undoCompetitor = async () => {
    try { await api(`/companies/${c.id}/competitor/undo`, { method: "POST" }); window.dispatchEvent(new Event("scout-playbook")); await refresh(); await load(); toast(`${c.name} is no longer a competitor`); }
    catch (e) { toast((e as Error).message); }
  };
  // Each quote shows once in the panel: the rules show theirs, a field whose quote they already show shows only its value.
  const shownQuotes = new Set<string>();
  const firstTime = (q: string | null | undefined) => {
    const k = norm(q);
    if (!k || shownQuotes.has(k)) return false;
    shownQuotes.add(k);
    return true;
  };
  const quotedAbove = (q: string | null | undefined) => !!norm(q) && shownQuotes.has(norm(q));
  const found = (key: string, value: string, quote: string | null, url: string | null) =>
    <FoundValue value={value} quote={quote} url={url} dup={quotedAbove(quote)} open={open.has(key)} onToggle={() => toggle(key)} />;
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
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="serif cp-sells">{busy ? <span className="status"><Spinner />{c.status === "judging" ? "Claude is checking your rules" : "Reading their site"}</span> : c.sells ?? c.name}</div>
          {c.competitor ? (
            <div className="comp-line"><IconBan size={14} /><span>Marked as a competitor{c.left_out_reason ? <span className="faint"> · {c.left_out_reason}</span> : null}</span><button className="btn" onClick={undoCompetitor}>Undo</button></div>
          ) : c.status === "left_out" && c.left_out_reason && <span className="tag red cp-tag-wrap">Left out · {c.left_out_reason}</span>}
          {c.status === "unclear" && <span className="tag amber cp-tag-wrap">Unclear · the site did not say enough</span>}
        </div>
        {(c.also?.length ?? 0) > 0 && (
          <div className="also-box"><b>Also in {c.also!.length === 1 ? "another hunt" : `${c.also!.length} other hunts`}:</b> {c.also!.map((a, i) => <span key={a.huntId}>{i ? ", " : ""}<button className="link-btn" onClick={() => setHuntId(a.huntId)}>{a.hunt}</button> <span className="faint">({a.stage !== "new" ? stageLabel(a.stage) : a.status.replace("_", " ")})</span></span>)}. Check before you email them twice.</div>
        )}

        {!busy && (c.rules.length > 0 || c.why) && (
          <section className="cp-section">
            <div className="cp-title">Why they fit{c.rules.length > 0 && <span className="faint">{c.rules.filter((r) => r.verdict === "pass").length} of {c.rules.length} hold</span>}</div>
            {c.rules.length > 0 && (
              <ul className="cp-rules">
                {c.rules.map((r, i) => {
                  const text = r.rule.replace(/^\s*(MUST|NICE)\s*:\s*/i, "");
                  const quote = firstTime(r.quote) ? r.quote : null;
                  const isOpen = open.has(`r${i}`);
                  return (
                    <li key={i} className={`cp-rule ${r.verdict}${isOpen ? " open" : ""}`}>
                      <span className="cp-mark" title={VERDICT[r.verdict]}>{r.verdict === "pass" ? <IconCheck size={14} stroke={2.25} /> : r.verdict === "fail" ? <IconX size={14} stroke={2.25} /> : <IconQuestionMark size={14} stroke={2.25} />}</span>
                      <div className="cp-rule-body">
                        <div className="cp-rule-text" title={text} onClick={() => toggle(`r${i}`)}>{text}</div>
                        {(quote || r.url) && <Evidence quote={quote} url={r.url} open={isOpen} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {c.why && (
              <div className="cp-why">
                <span className="faint">Why them · written by your AI from the quotes above</span>
                <p>{c.why}</p>
              </div>
            )}
          </section>
        )}

        <section className="cp-section">
          <div className="cp-title">What Scout found</div>
          <div className="cp-fields">
            {!busy && <>
              <Field icon={<IconStack2 size={16} />} label={providerLabel}>
                {c.built_with && c.built_with !== "Not seen" ? found("provider", c.built_with, c.built_with_quote, c.built_with_url) : <span className="faint">Not named on their site</span>}
              </Field>
              {(hunt?.columns ?? []).filter((col) => !col.known).map((col) => { const e = extraFor(c.extras, col); return (
                <Field key={col.id} icon={TYPE_ICON[col.type] ?? <IconSparkles size={16} />} label={col.label} hint={col.question}>
                  {e?.value ? found(col.id, e.value, e.quote, e.url) : <span className="faint">{e?.tried === "research" ? "Not on their site" : e?.tried ? "Looking at one more page" : col.manual ? "Empty" : "Not filled yet"}</span>}
                </Field>
              ); })}
              <span className="cp-sep" />
            </>}
            <Field icon={<IconCash size={16} />} label="Stage"><span className="status"><StageTag stage={c.stage_name} />{c.last_round_date && <span className="faint">{c.last_round_date.slice(0, 7)}</span>}</span></Field>
            <Field icon={<IconBuilding size={16} />} label="Raised">{fmtMoney(c.funding_total) ?? <span className="faint">Not public</span>}</Field>
            <Field icon={<IconMapPin size={16} />} label="HQ">{[c.city, c.country].filter(Boolean).join(", ") || <span className="faint">-</span>}</Field>
            <Field icon={<IconUsers size={16} />} label="Team size"><span className="tabular">{c.headcount?.toLocaleString() ?? <span className="faint">-</span>}</span></Field>
            <Field icon={<IconCalendar size={16} />} label="Founded"><span className="tabular">{c.founded ?? <span className="faint">-</span>}</span></Field>
            <Field icon={<IconWorld size={16} />} label="Website"><a href={c.url} target="_blank" rel="noreferrer" className="cp-link">{c.domain}<IconExternalLink size={12} /></a></Field>
            <Field icon={<IconBrandLinkedin size={16} />} label="LinkedIn">{c.linkedin ? <a href={c.linkedin} target="_blank" rel="noreferrer" className="cp-link"><span className="ellipsis">{shortLinkedin(c.linkedin)}</span><IconExternalLink size={12} /></a> : <span className="faint">-</span>}</Field>
          </div>
        </section>

        <section className="cp-section">
          <div className="cp-title">Your review</div>
          <div className="cp-fields">
            {(c.status === "passed" || c.status === "unclear" || c.rating) && <>
              <Field icon={<IconThumbUp size={16} />} label="Your rating" stack>
                <span className="status rate-row">{RATINGS.map((r) => <button key={r.key} className={`rate-btn ${r.key} ${myRating === r.key ? "on" : ""}`} onClick={() => void rate(r.key)}>{r.label}</button>)}</span>
                {myRating && <input className="input rate-why" maxLength={200} placeholder="Why? One line helps Scout most" value={why ?? c.rating_why ?? ""} onChange={(e) => setWhy(e.target.value)}
                  onBlur={() => { if (why !== null && why !== (c.rating_why ?? "")) void rate(myRating, why); }}
                  onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />}
              </Field>
            </>}
            <Field icon={<IconStack2 size={16} />} label="CRM">{crm.length ? <span className="status">{crm.map((k) => <a key={k} className="crm-tag" href={c.crm?.[k]?.url ?? undefined} target="_blank" rel="noreferrer"><img src={appLogo(k)} alt="" width={12} height={12} />{k === "hubspot" ? "HubSpot" : "Attio"}<IconExternalLink size={11} /></a>)}</span> : <span className="faint">Not pushed yet</span>}</Field>
          </div>
        </section>

        {!busy && (
          <section className="cp-section">
            <div className="cp-title">People{c.people_status === "finding" && <Spinner />}</div>
            <SampleNote me={me} inline then="to find them for your own hunt.">{data.people.length ? "Emails, checks and phones are left empty on purpose, and nothing has been sent." : "The sample names people at some companies only, with no emails or phones."}</SampleNote>
            {data.people.length === 0 && !sample && <span className="muted">{c.people_status === "none_found" ? "No one with the right title was found." : c.people_status === "finding" ? "Looking for the people who own this…" : "Not looked up yet. Finding people uses your Apollo or Hunter credits."}</span>}
            {data.people.map((p) => (
              <div key={p.id} className="card" style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
                <Avatar name={fullName(p)} size={28} />
                <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1, gap: 2 }}>
                  <span style={{ fontWeight: 500 }}>{fullName(p)} <span className="muted" style={{ fontWeight: 400 }}>· {p.title ?? "-"}</span></span>
                  {(p.email || !sample) && <span className="status" style={{ minWidth: 0 }}><span className="mono ellipsis" style={{ fontSize: 12, color: "var(--font-secondary)" }}>{p.email ?? "no email"}</span>{p.email && <button className="icon-btn" title="Copy" onClick={async () => { try { await navigator.clipboard.writeText(p.email!); toast(`Copied ${p.email}`); } catch { /* blocked */ } }}><IconCopy size={12} /></button>}</span>}
                  {(p.email || !sample) && <span style={{ fontSize: 12 }}><CheckStatus p={p} /></span>}
                  {!sample && <span style={{ fontSize: 12 }}><PhoneCell p={p} /></span>}
                </div>
                {p.thread_id ? <button className="btn" onClick={() => setThreadId(p.thread_id!)}><Conversation p={p} /></button>
                  : p.email ? <button className="btn" onClick={() => setCompose({ personIds: [p.id] })}><IconMail size={13} />Email</button> : null}
              </div>
            ))}
            {adding ? (
              <form className="card add-person" onSubmit={async (e) => { e.preventDefault(); try { await api(`/companies/${c.id}/people`, { method: "POST", json: np }); setAdding(false); setNp({ first_name: "", last_name: "", title: "", email: "" }); await load(); await refresh(); toast(`Added ${np.first_name}`); } catch (err) { toast((err as Error).message); } }}>
                <div className="two"><input className="input" autoFocus placeholder="First name" value={np.first_name} onChange={(e) => setNp({ ...np, first_name: e.target.value })} /><input className="input" placeholder="Last name" value={np.last_name} onChange={(e) => setNp({ ...np, last_name: e.target.value })} /></div>
                <div className="two"><input className="input" placeholder="Title, like Founder" value={np.title} onChange={(e) => setNp({ ...np, title: e.target.value })} /><input className="input" type="email" placeholder="Work email" value={np.email} onChange={(e) => setNp({ ...np, email: e.target.value })} /></div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn primary" disabled={!np.first_name.trim() || !np.email.includes("@")}>Add person</button></div>
              </form>
            ) : <button className="link-btn" style={{ alignSelf: "flex-start" }} onClick={() => setAdding(true)}>+ Add a person you know</button>}
          </section>
        )}
      </div>
      {!busy && (
        <div className="panel-notes">
          <span className="section-title" style={{ fontSize: 12 }}><IconNote size={14} />Notes</span>
          <textarea className="textarea" rows={2} placeholder="What happened, who owns it, what's next. Only for you." value={notes ?? c.notes ?? ""} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} />
        </div>
      )}
      <div className="panel-foot">
        <select className="plain-select" value={c.stage} onChange={(e) => setStage(e.target.value as Company["stage"])} title="Where it is in your review">
          {[...STAGES, ...LEGACY_STAGES.filter((s) => s.key === c.stage)].map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <span className="spacer" />
        {!c.competitor && !busy && <button className="btn md" onClick={() => setMarking(true)} title="Leave it out of every hunt"><IconBan size={14} />Mark as competitor</button>}
        <button className="btn md" onClick={() => setStage(c.stage === "skipped" ? "new" : "skipped")}>{c.stage === "skipped" ? "Bring back" : "Skip"}</button>
        {c.status === "passed" && c.people_status === "none" ? <button className="btn md primary" onClick={findPeople}><IconUsers size={14} />Find people here</button>
          : <button className="btn md primary" onClick={() => setStage("kept")} disabled={c.stage === "kept"}>Keep</button>}
      </div>
      {marking && <CompetitorDialog companies={[c]} onClose={() => setMarking(false)} onDone={() => void load()} />}
    </div>
  );
}
