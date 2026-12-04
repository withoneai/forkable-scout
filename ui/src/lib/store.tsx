import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type Company, type Hunt, type Me, type Person, type Run } from "./api";

interface Store {
  me: Me | null; hunts: Hunt[]; hunt: Hunt | null; huntId: string | null; setHuntId: (id: string) => void;
  companies: Company[]; people: Person[]; run: Run | null; loaded: boolean; refresh: () => Promise<void>;
  toast: (msg: string) => void;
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
  const value = useMemo(() => ({ me, hunts, hunt, huntId, setHuntId, companies, people, run, loaded, refresh, toast }), [me, hunts, hunt, huntId, setHuntId, companies, people, run, loaded, refresh, toast]);
  return <Ctx.Provider value={value}>{children}{toastMsg && <div className="toast">{toastMsg}</div>}</Ctx.Provider>;
}
