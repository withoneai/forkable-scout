import { Link, useSearchParams } from "react-router-dom";
import { IconArrowRight, IconCheck } from "@tabler/icons-react";
import type { Me } from "../lib/api";
import { Logo } from "../components/Shell";
import { OneLink, OneMark } from "./Setup";
import { Preview } from "../landing/Preview";

export function Start({ me }: { me: Me }) {
  const [params] = useSearchParams();
  const err = params.get("one_connect");
  const ready = me.connect.configured;
  return (
    <div style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "minmax(380px, 520px) 1fr", background: "var(--bg-primary)" }} className="start">
      <div style={{ display: "flex", flexDirection: "column", padding: "40px 48px", gap: 28 }}>
        <Link to="/" className="status" style={{ fontWeight: 600, fontSize: 15 }}><Logo size={22} />Scout</Link>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 22, maxWidth: 400 }}>
          <h1 className="serif" style={{ fontWeight: 400, fontSize: 38, lineHeight: "44px", letterSpacing: "-0.02em", margin: 0 }}>Leads you can check<br /><span style={{ color: "var(--accent-text)" }}>in ten seconds</span></h1>
          <p className="muted" style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>Scout finds companies that fit, reads their sites, and shows a quote for every rule they pass. Then the people who own the problem, with emails checked twice.</p>
          {params.get("cli") && <div className="tag blue" style={{ height: "auto", padding: "8px 10px", whiteSpace: "normal" }}>The Scout CLI asked to sign in. Continue with One here first, then run scout login again in your terminal.</div>}
          {err && err !== "success" && <div className="tag red" style={{ height: "auto", padding: "8px 10px", whiteSpace: "normal" }}>Sign in with One did not finish{err === "denied" ? ": you said no on One's page" : ""}. Try again.</div>}
          {ready ? (
            <OneLink className="btn lg ink" href="/api/one/authorize" style={{ justifyContent: "center", height: 44 }}><OneMark size={16} />Continue with One</OneLink>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Link className="btn lg ink" to="/setup/connect" style={{ justifyContent: "center", height: 44 }}>Set up Sign in with One<IconArrowRight size={16} /></Link>
              <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                {["Create your Connect app, approved in your browser", "Paste its secret and Connect key", "Continue with One and pick your apps"].map((t, i) => (
                  <li key={t} className="status muted"><span className="tag gray tabular" style={{ width: 20, justifyContent: "center", padding: 0 }}>{i + 1}</span>{t}</li>
                ))}
              </ol>
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {["Runs on your computer. Leads stay in ~/.scout", "Your own Exa, Firecrawl, Apollo, Hunter, ZeroBounce", "Your own Claude Code, Codex or Gemini does the reading"].map((t) => <span key={t} className="status faint"><IconCheck size={14} style={{ color: "var(--accent)" }} />{t}</span>)}
          </div>
        </div>
        <span className="faint" style={{ fontSize: 12 }}>Free and open source · a Forkable app on One Connect</span>
      </div>
      <div className="start-art" style={{ position: "relative", overflow: "hidden", background: "var(--bg-app)", borderLeft: "1px solid var(--border-medium)" }}>
        <div className="horizon" style={{ top: 640 }} />
        <div style={{ position: "absolute", left: 56, top: 72, width: 1180, transformOrigin: "top left", transform: "scale(0.82)" }}>
          <div style={{ borderRadius: 14, overflow: "hidden", border: "1px solid var(--border-medium)", boxShadow: "var(--shadow-strong)" }}><Preview height={760} /></div>
        </div>
      </div>
    </div>
  );
}
