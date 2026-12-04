import { useState } from "react";
import { IconBuildingSkyscraper, IconCash, IconLayoutKanban, IconPlug, IconTarget, IconUser } from "@tabler/icons-react";
import { api, type Company } from "../lib/api";
import { useStore } from "../lib/store";
import { CompanyChip, StageTag } from "../components/bits";
import { CompanyPanel } from "../components/CompanyPanel";

const LANES: { key: Company["stage"]; label: string; tone: string }[] = [
  { key: "new", label: "New", tone: "gray" }, { key: "kept", label: "Kept", tone: "green" },
  { key: "with_founder", label: "With a founder", tone: "blue" }, { key: "skipped", label: "Skipped", tone: "red" },
];

export function Review() {
  const { companies, refresh, hunt } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const items = companies.filter((c) => c.status === "passed" || c.status === "unclear");
  const move = async (id: string, stage: Company["stage"]) => { await api(`/companies/${id}`, { method: "PATCH", json: { stage } }); await refresh(); };
  return (
    <>
      <div className="topbar">
        <div className="topbar-title"><IconLayoutKanban size={16} /><span>Review</span>{hunt && <><span className="crumb-sep">/</span><span className="muted" style={{ fontWeight: 400 }}>{hunt.name}</span></>}</div>
        <span className="spacer" /><span className="faint hide-sm">Drag a card to move it. Nothing is ever sent from Scout.</span>
      </div>
      <div className="board">
        {LANES.map((l) => {
          const cards = items.filter((c) => c.stage === l.key);
          return (
            <div key={l.key} className={`lane ${over === l.key ? "drop" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(l.key); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) void move(id, l.key); }}>
              <div className="lane-head"><span className={`tag ${l.tone}`}>{l.label}</span><span className="faint tabular">{cards.length}</span></div>
              <div className="lane-body">
                {cards.map((c) => (
                  <div key={c.id} className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)} onClick={() => setOpen(c.id)}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, height: 26 }}><CompanyChip domain={c.domain} name={c.name} /><span className="spacer" />{c.fit != null && <span className="tabular" style={{ fontWeight: 600 }}>{c.fit}</span>}</div>
                    <div className="kfield"><IconBuildingSkyscraper size={14} /><span className="ellipsis">{c.sells ?? "-"}</span></div>
                    <div className="kfield"><IconCash size={14} /><StageTag stage={c.stage_name} /></div>
                    <div className="kfield"><IconPlug size={14} /><span className="ellipsis">{c.connects_tools === "yes" ? `${c.app_count ?? c.apps.length} apps · ${c.built_with ?? "Not seen"}` : c.connects_tools === "no" ? "No integrations" : "Unclear"}</span></div>
                    <div className="kfield"><IconUser size={14} /><span className="ellipsis">{c.people?.[0]?.name ?? <span className="faint">No people yet</span>}</span></div>
                    {c.why && <div className="kfield" style={{ height: "auto", alignItems: "flex-start", paddingTop: 2 }}><IconTarget size={14} style={{ marginTop: 2 }} /><span className="faint" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", lineHeight: 1.4 }}>{c.why}</span></div>}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {open && <CompanyPanel id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
