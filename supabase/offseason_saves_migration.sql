-- ================================================================
-- Saved off-season simulator seasons — migration
-- Run in Supabase SQL Editor
-- ================================================================

create table if not exists public.offseason_saves (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  team_id    text not null,
  season     integer not null,
  report     jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_offseason_saves_user
  on public.offseason_saves(user_id, created_at desc);

alter table public.offseason_saves enable row level security;

drop policy if exists "offseason_saves_all_own" on public.offseason_saves;
create policy "offseason_saves_all_own" on public.offseason_saves
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
