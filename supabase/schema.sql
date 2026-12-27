-- Run once in the Supabase SQL editor.
create table if not exists public.probity_cases (id text primary key, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.probity_rules (id bigint primary key, data jsonb not null);
create table if not exists public.probity_files (id text primary key, mime text not null, b64 text not null);
-- No policies on purpose: only the server, using the secret key, can read or write.
alter table public.probity_cases enable row level security;
alter table public.probity_rules enable row level security;
alter table public.probity_files enable row level security;
revoke all on public.probity_cases, public.probity_rules, public.probity_files from anon, authenticated;
grant select, insert, update, delete on public.probity_cases, public.probity_rules, public.probity_files to service_role;
