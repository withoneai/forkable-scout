// The dashboard as it really looks, drawn by the app's own components with sample companies.
import { IconActivity, IconAlignLeft, IconBuildingSkyscraper, IconCash, IconCheck, IconChevronDown, IconLayoutKanban, IconMapPin, IconPlayerPlay, IconPlug, IconPlus, IconRobot, IconSparkles, IconStack2, IconTarget, IconUser, IconUsers } from "@tabler/icons-react";
import { Check, CompanyChip, Sk, Spinner, StageTag, YesNo } from "../components/bits";
import { Logo } from "../components/Shell";

const ROWS = [
  { n: "Loomwork", d: "loomwork.ai", s: "Scheduling agent for recruiting teams", st: "Series A", r: "$14M", hq: "San Francisco, US", apps: 14, b: "In-house", fit: 94, p: "Maya Ortiz", why: "Hiring an OAuth engineer; raised 41 days ago" },
  { n: "Fieldnote", d: "fieldnote.io", s: "Meeting notes that update your CRM", st: "Series B", r: "$41M", hq: "New York, US", apps: 9, b: "Merge", fit: 91, p: "Priya Nair", why: "Rents CRM sync from Merge; two CRMs in beta" },
  { n: "Quillstack", d: "quillstack.io", s: "Support agent that acts in your tools", st: "Series A", r: "$18M", hq: "London, UK", apps: 22, b: "Composio", fit: 89, p: "Tom Hale", why: "Job post asks for Composio experience" },
  { n: "Harbor AI", d: "harborai.co", s: "Inbox agent for freight brokers", st: "Seed", r: "$7M", hq: "Toronto, CA", apps: 6, b: "Not seen", fit: 87, p: "Ana Costa", why: "Shipped Outlook and Gmail in 30 days" },
  { n: "Cobalt Desk", d: "cobaltdesk.com", s: "AI helpdesk for IT teams", st: "Series B", r: "$32M", hq: "Austin, US", apps: 11, b: "Paragon", fit: 85, p: "Jordan Blake", why: "Raised $32M 88 days ago" },
  { n: "Tessellate", d: "tessellate.so", s: "Workflow agent for finance teams", st: "Series A", r: "$12M", hq: "Paris, FR", apps: 8, b: "In-house", fit: 84, p: "Camille Roux", why: "Four open roles mention OAuth" },
];

export function Preview({ height = 720, running = true }: { height?: number; running?: boolean }) {
  return (
    <div className="shell" style={{ height, width: "100%", pointerEvents: "none", userSelect: "none" }} aria-hidden>
      <aside className="drawer">
        <div className="ws"><Logo /><span className="ws-name">Scout</span><IconChevronDown size={14} style={{ color: "var(--font-tertiary)" }} /></div>
        <div className="nav-section">
          <div className="nav-title">Hunts</div>
          <div className="nav-item active"><span className="nav-letter" style={{ background: "#447D5D1f", color: "#447D5D" }}>C</span>Connect buyers<span className="nav-count">38</span></div>
          <div className="nav-item"><span className="nav-letter" style={{ background: "#2D5C9B1f", color: "#2D5C9B" }}>A</span><span className="ellipsis">Agent startups, Europe</span><span className="nav-count">12</span></div>
          <div className="nav-item"><IconPlus size={16} stroke={1.8} />New hunt</div>
        </div>
        <div className="nav-section">
          <div className="nav-title">Leads</div>
          <div className="nav-item active"><IconBuildingSkyscraper size={16} stroke={1.8} />Companies<span className="nav-count">38</span></div>
          <div className="nav-item"><IconUser size={16} stroke={1.8} />People<span className="nav-count">61</span></div>
          <div className="nav-item"><IconLayoutKanban size={16} stroke={1.8} />Pipeline<span className="nav-badge">12</span></div>
        </div>
        <div className="nav-section">
          <div className="nav-title">Workspace</div>
          <div className="nav-item"><IconPlug size={16} stroke={1.8} />Sources</div>
          <div className="nav-item"><IconActivity size={16} stroke={1.8} />Activity</div>
        </div>
      </aside>
      <main className="main"><div className="page">
        <div className="topbar">
          <div className="topbar-title"><IconBuildingSkyscraper size={16} /><span>Companies</span><span className="crumb-sep">/</span><span className="muted" style={{ fontWeight: 400 }}>Connect buyers</span></div>
          <span className="spacer" />
          {!running && <span className="last-run"><span className="dot" style={{ background: "var(--accent)" }} />Last run 10:19 · 38 passed</span>}
          <span className="btn"><IconPlayerPlay size={14} />Find more</span>
          <span className="btn primary"><IconUsers size={14} />Find people</span>
        </div>
        <div className="viewbar">
          <span className="view-tab active">Passed<span className="count">38</span></span>
          <span className="view-tab">Unclear<span className="count">6</span></span>
          <span className="view-tab">Left out<span className="count">76</span></span>
          <span className="view-tab">All<span className="count">120</span></span>
        </div>
        {running && (
          <div className="runstrip">
            <span className="step done"><IconCheck size={14} style={{ color: "var(--accent)" }} />Planning the search</span>
            <span className="step done"><IconCheck size={14} style={{ color: "var(--accent)" }} />Finding companies<span className="faint">120 found</span></span>
            <span className="step on"><Spinner />Reading their sites<span className="faint">74 of 120 read · 26 passed</span></span>
            <span className="spacer" /><div className="bar"><div style={{ width: "62%" }} /></div>
          </div>
        )}
        <div className="table-wrap" style={{ overflow: "hidden" }}>
          <div className="table">
            <div className="tr head">
              <div className="th check"><Check on={false} /></div>
              <div className="th sticky" style={{ width: 180 }}><IconBuildingSkyscraper size={16} />Company</div>
              <div className="th" style={{ width: 250 }}><IconAlignLeft size={16} />What they sell</div>
              <div className="th" style={{ width: 104 }}><IconCash size={16} />Stage</div>
              <div className="th" style={{ width: 82 }}><IconCash size={16} />Raised</div>
              <div className="th" style={{ width: 146 }}><IconMapPin size={16} />HQ</div>
              <div className="th" style={{ width: 132 }}><IconPlug size={16} />Users connect</div>
              <div className="th" style={{ width: 116 }}><IconStack2 size={16} />Built with</div>
              <div className="th" style={{ width: 98 }}><IconRobot size={16} />Agent acts</div>
              <div className="th" style={{ width: 120 }}><IconUsers size={16} />People</div>
              <div className="th" style={{ width: 56 }}><IconTarget size={16} />Fit</div>
              <div className="th grow" style={{ width: 300 }}><IconSparkles size={16} />Why them</div>
            </div>
            {ROWS.map((r, i) => (
              <div key={r.n} className={`tr row ${i === 1 ? "selected" : ""}`}>
                <div className="td check"><Check on={i === 1} /></div>
                <div className="td sticky" style={{ width: 180 }}><CompanyChip domain="" name={r.n} /></div>
                <div className="td" style={{ width: 250 }}><span className="ellipsis">{r.s}</span></div>
                <div className="td" style={{ width: 104 }}><StageTag stage={r.st} /></div>
                <div className="td tabular" style={{ width: 82 }}>{r.r}</div>
                <div className="td" style={{ width: 146 }}>{r.hq}</div>
                <div className="td" style={{ width: 132 }}><YesNo v="yes" extra={` · ${r.apps} apps`} /></div>
                <div className="td" style={{ width: 116 }}>{r.b === "Not seen" ? <span className="tag dashed">Not seen</span> : <span className={`tag ${r.b === "In-house" ? "gray" : "outline"}`}>{r.b}</span>}</div>
                <div className="td" style={{ width: 98 }}><YesNo v="yes" /></div>
                <div className="td" style={{ width: 120 }}>{r.p}</div>
                <div className="td tabular" style={{ width: 56, fontWeight: 600 }}>{r.fit}</div>
                <div className="td grow muted" style={{ width: 300 }}><span className="ellipsis">{r.why}</span></div>
              </div>
            ))}
            {running && [0, 1, 2].map((i) => (
              <div key={i} className="tr">
                <div className="td check" />
                <div className="td sticky" style={{ width: 180 }}><span className="status"><Spinner size={11} /><Sk w={80} /></span></div>
                <div className="td" style={{ width: 250 }}><span className="status muted"><Spinner size={11} />{i ? "Reading their site" : "Checking your rules"}</span></div>
                <div className="td" style={{ width: 104 }}><Sk w={56} /></div><div className="td" style={{ width: 82 }}><Sk w={36} /></div>
                <div className="td" style={{ width: 146 }}><Sk w={90} /></div><div className="td" style={{ width: 132 }}><Sk w={70} /></div>
                <div className="td" style={{ width: 116 }}><Sk w={60} /></div><div className="td" style={{ width: 98 }}><Sk w={40} /></div>
                <div className="td" style={{ width: 120 }}><Sk w={70} /></div><div className="td" style={{ width: 56 }}><Sk w={20} /></div>
                <div className="td grow" style={{ width: 300 }}><Sk w={180} /></div>
              </div>
            ))}
          </div>
        </div>
      </div></main>
    </div>
  );
}
