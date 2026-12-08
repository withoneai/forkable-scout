import { useEffect, useState } from "react";
import { AppsDialog, AppStack } from "./AppsDialog";
import { AiPicker } from "./AiPicker";
import { ChatDock } from "./ChatDock";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { IconActivity, IconBuildingSkyscraper, IconChevronDown, IconLayoutKanban, IconLogout, IconMoon, IconPlug, IconPlus, IconSun, IconTerminal2, IconUser } from "@tabler/icons-react";
import { api, colorFor, type Sources } from "../lib/api";
import markSvg from "../assets/one-mark.svg?raw";
import { useStore } from "../lib/store";
import { Avatar } from "./bits";

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("scout-theme", next ? "dark" : "light"); } catch { /* private mode */ }
    setDark(next);
  };
  return { dark, toggle };
}

/** The One mark, from One's brand kit. It takes currentColor: ink on light, stone on dark. */
const MARK = markSvg
  .replace(/<\?xml[^>]*>/, "")
  .replace(/fill="(white|#fff|#FFF|#ffffff|#FFFFFF|black|#000|#000000)"/g, 'fill="currentColor"')
  .replace(/width="[^"]*" height="[^"]*"/, 'width="100%" height="100%"');
export function Logo({ size = 16, color = "var(--font-primary)" }: { size?: number; color?: string }) {
  return <span aria-hidden style={{ width: size, height: size, color, display: "inline-flex", flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: MARK }} />;
}

export function Shell() {
  const { me, hunts, huntId, setHuntId, companies, people, chatOpen, setChatOpen } = useStore();
  // ⌘J (Ctrl+J) opens and closes the chat, from any screen.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") { e.preventDefault(); setChatOpen((o) => !o); } };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [setChatOpen]);
  const { dark, toggle } = useTheme();
  const nav = useNavigate();
  const loc = useLocation();
  const [menu, setMenu] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [apps, setApps] = useState<Sources | null>(null);
  useEffect(() => { if (!appsOpen) void api<Sources>("/sources").then(setApps).catch(() => {}); }, [appsOpen]);
  const missingApps = apps?.asked.filter((a) => !a.connected).length ?? 0;
  const pausedApps = apps?.apps.filter((a) => a.paused).length ?? 0;
  const q = huntId ? `?hunt=${huntId}` : "";
  const passed = companies.filter((c) => c.status === "passed").length;
  const review = companies.filter((c) => (c.status === "passed" || c.status === "unclear") && c.stage === "new").length;
  const name = me?.user?.name ?? me?.user?.email ?? "You";
  const item = (to: string, icon: React.ReactNode, label: string, right?: React.ReactNode) => (
    <NavLink to={`${to}${q}`} className={() => `nav-item ${loc.pathname === to ? "active" : ""}`}>{icon}<span className="ellipsis">{label}</span>{right}</NavLink>
  );
  return (
    <div className="shell">
      <aside className="drawer">
        <div className="ws" style={{ position: "relative" }}>
          <Logo />
          <span className="ws-name">Scout</span>
          <IconChevronDown size={14} style={{ color: "var(--font-tertiary)" }} />
          <div className="drawer-top-actions">
            <button className="icon-btn" title={dark ? "Light mode" : "Dark mode"} onClick={toggle}>{dark ? <IconSun size={16} /> : <IconMoon size={16} />}</button>
          </div>
        </div>

        <div className="nav-section">
          <div className="nav-title">Hunts</div>
          {hunts.map((h) => (
            <div key={h.id} className={`nav-item ${h.id === huntId && loc.pathname !== "/app/hunts/new" ? "active" : ""}`} onClick={() => { setHuntId(h.id); if (!/companies|people|board/.test(loc.pathname)) nav(`/app/companies?hunt=${h.id}`); }}>
              <span className="nav-letter" style={{ background: `${colorFor(h.name)}1f`, color: colorFor(h.name) }}>{h.name[0]?.toUpperCase()}</span>
              <span className="ellipsis">{h.name}</span>
              {Number(h.passed) > 0 && <span className="nav-count tabular">{h.passed}</span>}
            </div>
          ))}
          <NavLink to="/app/hunts/new" className={() => `nav-item ${loc.pathname === "/app/hunts/new" ? "active" : ""}`}><IconPlus size={16} stroke={1.8} /><span>New hunt</span></NavLink>
        </div>

        <div className="nav-section">
          <div className="nav-title">Leads</div>
          {item("/app/companies", <IconBuildingSkyscraper size={16} stroke={1.8} />, "Companies", passed ? <span className="nav-count tabular">{passed}</span> : null)}
          {item("/app/people", <IconUser size={16} stroke={1.8} />, "People", people.length ? <span className="nav-count tabular">{people.length}</span> : null)}
          {item("/app/review", <IconLayoutKanban size={16} stroke={1.8} />, "Review", review ? <span className="nav-badge tabular">{review}</span> : null)}
        </div>

        <div className="nav-section">
          <div className="nav-title">Workspace</div>
          {item("/app/sources", <IconPlug size={16} stroke={1.8} />, "Sources")}
          {item("/app/activity", <IconActivity size={16} stroke={1.8} />, "Activity")}
          {item("/app/agents", <IconTerminal2 size={16} stroke={1.8} />, "Agents and CLI")}
        </div>

        <div style={{ marginTop: "auto", paddingBottom: 8 }}>
          <AiPicker />
          <button className="apps-pill" onClick={() => setAppsOpen(true)} title="Your apps and the access you gave Scout">
            <span className="ellipsis">{missingApps ? `Connect ${missingApps} more ${missingApps === 1 ? "app" : "apps"}` : "Your apps"}</span>
            {(missingApps > 0 || pausedApps > 0) && <span className="dot" style={{ background: "var(--amber)" }} />}
            <span className="spacer" />
            <AppStack platforms={apps?.apps.map((a) => a.platform) ?? []} />
          </button>
        </div>
        <div className="drawer-foot" style={{ position: "relative", marginTop: 0 }}>
          <div className="ws" style={{ flex: 1, minWidth: 0, height: 36, cursor: "pointer" }} onClick={() => setMenu((m) => !m)}>
            {me?.user?.avatarUrl ? <img src={me.user.avatarUrl} alt="" style={{ width: 24, height: 24, borderRadius: "50%" }} /> : <Avatar name={name} size={24} />}
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span className="ellipsis" style={{ fontWeight: 500 }}>{name}</span>
              <span className="faint" style={{ fontSize: 11 }}>Signed in with One</span>
            </div>
          </div>
          {menu && (
            <div className="menu" style={{ bottom: 44, left: 0, width: 204 }}>
              <button className="menu-item" onClick={async () => { await api("/signout", { method: "POST" }); location.href = "/start"; }}><IconLogout size={16} />Sign out</button>
            </div>
          )}
        </div>
      </aside>
      <main className="main"><div className="page"><Outlet /></div>{chatOpen && <ChatDock onClose={() => setChatOpen(false)} />}</main>
      {appsOpen && <AppsDialog onClose={() => setAppsOpen(false)} />}
      <nav className="tabbar">
        {[["/app/companies", <IconBuildingSkyscraper size={20} stroke={1.7} key="c" />, "Companies"], ["/app/people", <IconUser size={20} stroke={1.7} key="p" />, "People"], ["/app/review", <IconLayoutKanban size={20} stroke={1.7} key="r" />, "Review"], ["/app/hunts/new", <IconPlus size={20} stroke={1.7} key="n" />, "New hunt"], ["/app/sources", <IconPlug size={20} stroke={1.7} key="s" />, "Sources"]].map(([to, icon, label]) => (
          <NavLink key={to as string} to={`${to}${to === "/app/hunts/new" ? "" : q}`} className={() => `tab ${loc.pathname === to ? "on" : ""}`}>{icon}<span>{label as string}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}
