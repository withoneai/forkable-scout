// Scout's own Postgres, on this computer: ~/.scout/db, started on demand.
// Every lead, page and call lives here and nowhere else.

import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import pg from "pg";
import { HOME, PG_PORT } from "./config.js";

const USER = "scout";
const PASSWORD = "scout";
const DB_NAME = "scout";

export type Db = pg.Pool;
export let pool: Db;

type EmbeddedPostgres = { initialise(): Promise<void>; start(): Promise<void>; stop(): Promise<void> };

function pidRunning(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/** A Postgres already running on this data dir (left over from a previous server). */
function liveEmbedded(dataDir: string): number | null {
  const pidFile = resolve(dataDir, "postmaster.pid");
  if (!existsSync(pidFile)) return null;
  const lines = readFileSync(pidFile, "utf8").split("\n").map((l) => l.trim());
  const pid = Number(lines[0]);
  const port = Number(lines[3]);
  if (pid > 0 && pidRunning(pid)) return port > 0 ? port : PG_PORT;
  rmSync(pidFile, { force: true });
  return null;
}

/** pnpm 10 skips embedded-postgres's postinstall, which makes the dylib links. Make them here. */
function hydrateSymlinks(): void {
  try {
    const req = createRequire(import.meta.url);
    const platformReq = createRequire(req.resolve("embedded-postgres"));
    const entry = platformReq.resolve(`@embedded-postgres/${process.platform}-${process.arch}`);
    const root = resolve(dirname(entry), "..");
    const listFile = resolve(root, "native", "pg-symlinks.json");
    if (!existsSync(listFile)) return;
    for (const { source, target } of JSON.parse(readFileSync(listFile, "utf8")) as { source: string; target: string }[]) {
      const linkAbs = resolve(root, target);
      try { lstatSync(linkAbs); continue; } catch { /* missing */ }
      try { symlinkSync(relative(dirname(linkAbs), resolve(root, source)), linkAbs); } catch { /* read-only */ }
    }
  } catch { /* not an embedded install */ }
}

let embedded: EmbeddedPostgres | null = null;

export async function bootDb(log: (l: string) => void): Promise<Db> {
  const external = process.env.SCOUT_DATABASE_URL;
  if (external) {
    pool = new pg.Pool({ connectionString: external, max: 8 });
  } else {
    const dataDir = resolve(HOME, "db");
    mkdirSync(dataDir, { recursive: true });
    let port = liveEmbedded(dataDir);
    if (!port) {
      hydrateSymlinks();
      const { default: Ctor } = (await import("embedded-postgres")) as unknown as { default: new (o: Record<string, unknown>) => EmbeddedPostgres };
      embedded = new Ctor({ databaseDir: dataDir, user: USER, password: PASSWORD, port: PG_PORT, persistent: true, onLog: () => {}, onError: () => {} });
      if (!existsSync(resolve(dataDir, "PG_VERSION"))) {
        log("[scout] creating your local database in ~/.scout/db");
        await embedded.initialise();
      }
      await embedded.start();
      port = PG_PORT;
    }
    const admin = new pg.Client({ host: "127.0.0.1", port, user: USER, password: PASSWORD, database: "postgres" });
    await admin.connect();
    const has = await admin.query("select 1 from pg_database where datname = $1", [DB_NAME]);
    if (!has.rowCount) await admin.query(`create database ${DB_NAME}`);
    await admin.end();
    pool = new pg.Pool({ host: "127.0.0.1", port, user: USER, password: PASSWORD, database: DB_NAME, max: 8 });
  }
  await pool.query(SCHEMA);
  return pool;
}

export async function stopDb(): Promise<void> {
  await pool?.end().catch(() => {});
  await embedded?.stop().catch(() => {});
}

export const q = <T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []) => pool.query<T>(text, params);
export const one = async <T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []) => (await pool.query<T>(text, params)).rows[0] ?? null;

const SCHEMA = `
create table if not exists users (
  id text primary key,
  one_user_id text,
  name text,
  email text,
  avatar_url text,
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  sid text primary key,
  user_id text not null references users(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
create table if not exists connect_users (
  user_id text primary key references users(id) on delete cascade,
  reference text not null,
  connect_user_id text,
  updated_at timestamptz not null default now()
);
create table if not exists hunts (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  name text not null,
  prompt text not null,
  countries text[] not null default '{}',
  stages text[] not null default '{}',
  employees_min int,
  employees_max int,
  must_haves text[] not null default '{}',
  nice_to_haves text[] not null default '{}',
  titles text[] not null default '{}',
  leave_out text[] not null default '{}',
  queries text[] not null default '{}',
  max_companies int not null default 25,
  created_at timestamptz not null default now()
);
create table if not exists runs (
  id text primary key,
  hunt_id text not null references hunts(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  status text not null check (status in ('running','done','failed','stopped')),
  phase text not null check (phase in ('understand','find','read','people','check','done')),
  searched int not null default 0,
  found int not null default 0,
  read int not null default 0,
  passed int not null default 0,
  left_out int not null default 0,
  unclear int not null default 0,
  people int not null default 0,
  emails int not null default 0,
  checked int not null default 0,
  note text,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create table if not exists companies (
  id text primary key,
  hunt_id text not null references hunts(id) on delete cascade,
  run_id text references runs(id) on delete set null,
  user_id text not null references users(id) on delete cascade,
  domain text not null,
  name text not null,
  url text not null,
  description text,
  founded int,
  headcount int,
  city text,
  country text,
  funding_total bigint,
  last_round text,
  last_round_date text,
  status text not null check (status in ('found','reading','judging','passed','left_out','unclear','error')),
  sells text,
  connects_tools text check (connects_tools in ('yes','no','unclear')),
  app_count int,
  apps text[] not null default '{}',
  built_with text,
  built_with_quote text,
  built_with_url text,
  agent_acts text check (agent_acts in ('yes','no','unclear')),
  hiring text,
  why text,
  fit int,
  rules jsonb not null default '[]',
  left_out_reason text,
  people_status text not null default 'none' check (people_status in ('none','finding','found','none_found','error')),
  stage text not null default 'new' check (stage in ('new','kept','with_founder','skipped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hunt_id, domain)
);
create table if not exists people (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  hunt_id text not null references hunts(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  first_name text,
  last_name text,
  title text,
  seniority text,
  department text,
  linkedin text,
  email text,
  email_source text,
  email_confidence int,
  check_status text not null default 'unchecked' check (check_status in ('unchecked','checking','verified_twice','verified','may_bounce','invalid','unknown')),
  check_source text,
  check_detail text,
  created_at timestamptz not null default now(),
  unique (company_id, email)
);
create table if not exists pages (
  url text primary key,
  markdown text not null,
  links jsonb not null default '[]',
  fetched_at timestamptz not null default now()
);
create table if not exists calls (
  id bigserial primary key,
  user_id text not null,
  run_id text,
  platform text not null,
  action text not null,
  status int not null,
  ok boolean not null,
  ms int not null,
  note text,
  at timestamptz not null default now()
);
alter table calls add column if not exists connection_key text;
alter table runs add column if not exists wait_until timestamptz;
alter table runs add column if not exists wait_app text;
alter table hunts add column if not exists must_labels text[] not null default '{}';
alter table hunts add column if not exists provider jsonb;
alter table hunts add column if not exists extract jsonb not null default '[]';
alter table hunts add column if not exists page_hints text[] not null default '{}';
alter table companies add column if not exists extras jsonb not null default '[]';
alter table hunts add column if not exists columns jsonb;
alter table hunts add column if not exists hidden_cols text[] not null default '{}';
alter table hunts add column if not exists column_ideas jsonb;
alter table runs add column if not exists kind text not null default 'find';
alter table runs add column if not exists fill_label text;
alter table runs add column if not exists fill_total int not null default 0;
alter table runs add column if not exists filled int not null default 0;
alter table runs drop constraint if exists runs_phase_check;
alter table runs add constraint runs_phase_check check (phase in ('understand','find','read','people','check','fill','done'));
create table if not exists chats (
  id text primary key,
  hunt_id text not null references hunts(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists chat_messages (
  id text primary key,
  chat_id text not null references chats(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  citations jsonb not null default '[]',
  steps jsonb not null default '[]',
  proposals jsonb not null default '[]',
  followups jsonb not null default '[]',
  error text,
  created_at timestamptz not null default now()
);
create index if not exists companies_hunt on companies(hunt_id, fit desc nulls last);
create index if not exists people_hunt on people(hunt_id);
create index if not exists calls_user on calls(user_id, at desc);
`;
