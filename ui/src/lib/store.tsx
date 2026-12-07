import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type ColumnType, type Company, type Hunt, type Me, type Person, type Run } from "./api";

/** What the table shows right now, so the chat answers about the same companies. */
export interface TableView { tab: string; label: string; ids: string[] }
export type SortKey = "fit" | "raised" | "newest" | "name" | `col:${string}`;

interface Store {
  me: Me | null; hunts: Hunt[]; hunt: Hunt | null; huntId: string | null; setHuntId: (id: string) => void;
  companies: Company[]; people: Person[]; run: Run | null; loaded: boolean; refresh: () => Promise<void>;
  toast: (msg: string) => void;
  chatOpen: boolean; setChatOpen: (v: boolean | ((o: boolean) => boolean)) => void;
  view: TableView | null; setView: (v: TableView | null) => void;
  /** "Show only these" from a chat card; a chip on the table clears it. */
  chatFilter: { label: string; ids: string[] } | null; setChatFilter: (v: { label: string; ids: string[] } | null) => void;
  sort: SortKey; setSort: (s: SortKey) => void;
  openId: string | null; setOpenId: (id: string | null) => void;
  /** A column the chat proposed, opened in the new-column form to edit before adding. */
  columnDraft: { label: string; question: string; type: ColumnType } | null; setColumnDraft: (d: { label: string; question: string; type: ColumnType } | null) => void;
}
const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ me, children }: { me: Me; children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const [hunts, setHunts] = useState<Hunt[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const stored = (() => { try { return localStorage.getItem("scout-hunt"); } catch { return null; } })();
  const huntId = params.get("hunt") ?? (hunts.some((h) => h.id === stored) ? stored : hunts[0]?.id ?? null);
  const setHuntId = useCallback((id: string) => {
    try { localStorage.setItem("scout-hunt", id); } catch { /* private mode */ }
    setParams((p) => { p.set("hunt", id); return p; }, { replace: true });
  }, [setParams]);

  const refresh = useCallback(async () => {
    const { hunts: hs } = await api<{ hunts: Hunt[] }>("/hunts");
    setHunts(hs);
    const id = params.get("hunt") ?? (hs.some((h) => h.id === stored) ? stored : hs[0]?.id ?? null);
    if (id) {
      const [c, p, r] = await Promise.all([
        api<{ companies: Company[] }>(`/companies?hunt=${id}`), api<{ people: Person[] }>(`/people?hunt=${id}`), api<{ run: Run | null }>(`/runs/latest?hunt=${id}`),
      ]);
      setCompanies(c.companies); setPeople(p.people); setRun(r.run);
    } else { setCompanies([]); setPeople([]); setRun(null); }
    setLoaded(true);
  }, [params, stored]);

  useEffect(() => { void refresh(); }, [refresh]);
  const runningRef = useRef(false);
  runningRef.current = run?.status === "running";
  useEffect(() => {
    const t = setInterval(() => { if (runningRef.current) void refresh(); }, 1500);
    const slow = setInterval(() => { if (!runningRef.current) void refresh(); }, 20000);
    return () => { clearInterval(t); clearInterval(slow); };
  }, [refresh]);

  const toast = useCallback((m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(null), 3200); }, []);
  const hunt = hunts.find((h) => h.id === huntId) ?? null;
  const [chatOpen, setChatOpenRaw] = useState(() => { try { return localStorage.getItem("scout-chat") !== "closed" && window.innerWidth > 1100; } catch { return false; } });
  const setChatOpen = useCallback((v: boolean | ((o: boolean) => boolean)) => setChatOpenRaw((o) => {
    const next = typeof v === "function" ? v(o) : v;
    try { localStorage.setItem("scout-chat", next ? "open" : "closed"); } catch { /* private mode */ }
    return next;
  }), []);
  const [view, setView] = useState<TableView | null>(null);
  const [chatFilter, setChatFilter] = useState<{ label: string; ids: string[] } | null>(null);
  const [sort, setSort] = useState<SortKey>("fit");
  const [openId, setOpenId] = useState<string | null>(null);
  const [columnDraft, setColumnDraft] = useState<{ label: string; question: string; type: ColumnType } | null>(null);
  useEffect(() => { setChatFilter(null); setOpenId(null); }, [huntId]);
  const value = useMemo(() => ({ me, hunts, hunt, huntId, setHuntId, companies, people, run, loaded, refresh, toast, chatOpen, setChatOpen, view, setView, chatFilter, setChatFilter, sort, setSort, openId, setOpenId, columnDraft, setColumnDraft }),
    [me, hunts, hunt, huntId, setHuntId, companies, people, run, loaded, refresh, toast, chatOpen, setChatOpen, view, chatFilter, sort, openId, columnDraft]);
  return <Ctx.Provider value={value}>{children}{toastMsg && <div className="toast">{toastMsg}</div>}</Ctx.Provider>;
}
