export interface Me { signedIn: boolean; user: { name: string | null; email: string | null; avatarUrl: string | null } | null; connect: { configured: boolean }; claude: boolean; claudeIssue?: string | null; ai?: { id: "claude" | "codex" | "gemini"; name: string }; mode?: "connect" | "cli" | "hosted" }
export interface Hunt {
  id: string; name: string; prompt: string; countries: string[]; stages: string[]; employees_min: number | null; employees_max: number | null;
  must_haves: string[]; nice_to_haves: string[]; titles: string[]; leave_out: string[]; queries: string[]; max_companies: number;
  must_labels: string[] | null; provider: ProviderSpec | null; extract: ExtractSpec[] | null;
  columns: Column[]; hidden_cols: string[] | null;
  created_at: string; passed: string; emails: string;
}
export type ColumnType = "text" | "number" | "yes_no" | "list";
export type KnownField = "headcount" | "founded" | "last_round" | "last_round_date";
/** A column you added: a name and one question. `known` ones come from data Scout already has. */
export interface Column { id: string; label: string; question: string; type: ColumnType; known?: KnownField }
export const KNOWN_FIELDS: { field: KnownField; label: string }[] = [
  { field: "headcount", label: "Team size" }, { field: "founded", label: "Founded" }, { field: "last_round", label: "Last round" }, { field: "last_round_date", label: "Last round date" },
];
export interface ProviderSpec { label: string; question: string; known: { name: string; domains: string[] }[] }
export interface ExtractSpec { label: string; question: string }
export interface Extra { id?: string; label: string; value: string | null; quote: string | null; url: string | null; tried?: "pages" | "research" }
export const extraFor = (extras: Extra[] | null | undefined, col: Column) => {
  const list = Array.isArray(extras) ? extras : [];
  return list.find((x) => x.id === col.id) ?? list.find((x) => !x.id && x.label?.toLowerCase() === col.label.toLowerCase());
};
export interface Rule { rule: string; verdict: "pass" | "fail" | "unclear"; quote: string | null; url: string | null }
export interface Company {
  id: string; hunt_id: string; domain: string; name: string; url: string; description: string | null; founded: number | null; headcount: number | null;
  city: string | null; country: string | null; funding_total: string | null; last_round: string | null; last_round_date: string | null; stage_name: string | null;
  status: "found" | "reading" | "judging" | "passed" | "left_out" | "unclear" | "error";
  sells: string | null; connects_tools: "yes" | "no" | "unclear" | null; app_count: number | null; apps: string[];
  built_with: string | null; built_with_quote: string | null; built_with_url: string | null; agent_acts: "yes" | "no" | "unclear" | null;
  hiring: string | null; why: string | null; fit: number | null; rules: Rule[]; left_out_reason: string | null; extras: Extra[] | null;
  people_status: "none" | "finding" | "found" | "none_found" | "error"; stage: "new" | "kept" | "with_founder" | "skipped";
  people_count: string; people: { name: string; title: string | null }[] | null; created_at: string; updated_at: string;
}
export interface Person {
  id: string; company_id: string; first_name: string | null; last_name: string | null; title: string | null; seniority: string | null; department: string | null;
  linkedin: string | null; email: string | null; email_source: string | null; email_confidence: number | null;
  check_status: "unchecked" | "checking" | "verified_twice" | "verified" | "may_bounce" | "invalid" | "unknown"; check_source: string | null; check_detail: string | null;
  company_name?: string; company_domain?: string; company_fit?: number | null; created_at: string;
}
export interface Run {
  id: string; hunt_id: string; status: "running" | "done" | "failed" | "stopped"; phase: "understand" | "find" | "read" | "people" | "check" | "fill" | "done";
  kind: "find" | "fill"; fill_label: string | null; fill_total: number; filled: number;
  searched: number; found: number; read: number; passed: number; left_out: number; unclear: number; people: number; emails: number; checked: number;
  note: string | null; error: string | null; started_at: string; finished_at: string | null; wait_until: string | null; wait_app: string | null;
}
export interface Draft { name: string; prompt: string; countries: string[]; stages: string[]; employeesMin: number | null; employeesMax: number | null; mustHaves: string[]; mustLabels?: string[]; niceToHaves: string[]; titles: string[]; queries: string[]; provider?: ProviderSpec | null; extract?: ExtractSpec[]; pageHints?: string[] }
export interface SourceApp { platform: string; title: string; jobs: string[]; calls: number; lastUsed: string | null; paused: string | null; access: string; account: string | null; key4: string }
export interface Sources { asked: { platform: string; title: string; connected: boolean; jobs: string[] }[]; apps: SourceApp[]; jobs: { job: string; label: string; app: string | null; options: string[] }[]; manageUrl: string }
export interface CallRow { id: string; platform: string; action: string; status: number; ok: boolean; ms: number; note: string | null; at: string; run_id: string | null; connection_key: string | null }

export interface AgentsInfo { agents: { id: string; name: string; available: boolean; installed: boolean }[]; mcpUrl: string }

export interface ChatStep { id: string; label: string; state: "running" | "done" }
export interface Citation { n: number; companyId: string; name: string; domain: string }
export type Proposal = { id: string; done?: string } & (
  | { kind: "add_column"; label: string; question: string; type: ColumnType }
  | { kind: "show"; label: string; ids: string[] }
  | { kind: "sort"; by: "fit" | "raised" | "newest" | "name" }
  | { kind: "find_people" | "keep" | "skip"; ids: string[] }
  | { kind: "run_again" });
export interface ChatMessage { id: string; role: "user" | "assistant"; content: string; citations: Citation[]; steps: ChatStep[]; proposals: Proposal[]; followups: string[]; error: string | null; created_at: string }
export interface ChatSummary { id: string; title: string; updated_at: string }

export class ApiError extends Error { constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); } }

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init, credentials: "include",
    headers: { ...(init?.json !== undefined ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? `Request failed (${res.status})`, data?.error?.fields);
  return data as T;
}

export const faviconOf = (domain: string) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
export const fmtMoney = (n: string | number | null) => {
  const v = typeof n === "string" ? Number(n) : n;
  if (!v) return null;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (v >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${v}`;
};
export const ago = (iso: string | null) => {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const PALETTE = ["#447D5D", "#2D5C9B", "#9A5B13", "#6A4A8A", "#2B6E6A", "#B33A2A", "#57564F", "#1F2F4A"];
export const colorFor = (s: string) => PALETTE[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length]!;
export const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
