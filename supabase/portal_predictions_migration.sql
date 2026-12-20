-- ================================================================
-- Transfer Portal Predictor picks — migration
-- Run in Supabase SQL Editor
-- ================================================================

create table if not exists public.portal_predictions (
  user_id    uuid not null references auth.users(id) on delete cascade,
  season     integer not null,
  player_key text not null,
  team_id    text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, season, player_key)
);

-- Users can read their own picks. There is deliberately no insert/update policy:
-- picks are written by the server, which refuses players who have already signed.
alter table public.portal_predictions enable row level security;

drop policy if exists "portal_predictions_read_own" on public.portal_predictions;
create policy "portal_predictions_read_own" on public.portal_predictions
  for select using (auth.uid() = user_id);
