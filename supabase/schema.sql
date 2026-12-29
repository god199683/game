-- 펀콘 공장 (FUNCORN FACTORY) Supabase Cloud Save Schema
-- Supabase Dashboard > SQL Editor에 붙여넣고 Run을 눌러 실행하세요.

create table if not exists public.factory_saves (
  player_id text primary key,
  player_name text not null default '펀콘사장님',
  save_data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.factory_saves enable row level security;

drop policy if exists "Anyone can read factory saves" on public.factory_saves;
create policy "Anyone can read factory saves"
  on public.factory_saves for select
  using (true);

drop policy if exists "Anyone can insert factory saves" on public.factory_saves;
create policy "Anyone can insert factory saves"
  on public.factory_saves for insert
  with check (true);

drop policy if exists "Anyone can update factory saves" on public.factory_saves;
create policy "Anyone can update factory saves"
  on public.factory_saves for update
  using (true)
  with check (true);
