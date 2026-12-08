-- 2026-12-08 BX 圖表 → 作戰卡草稿（docs/superpowers/specs/2026-12-08-chart-card-drafts-design.md）
alter table journal_settings add column if not exists chart_token_hash text;  -- 連結碼 SHA-256 hex；null = 未連結

create table if not exists journal_card_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  symbol text not null,
  direction text not null check (direction in ('long', 'short')),
  entry_price numeric not null check (entry_price > 0),
  planned_stop numeric not null check (planned_stop > 0),
  planned_target numeric check (planned_target > 0),
  timeframe text,
  image_path text,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists journal_card_drafts_user on journal_card_drafts (user_id, created_at desc);
alter table journal_card_drafts enable row level security;
drop policy if exists journal_own on journal_card_drafts;
create policy journal_own on journal_card_drafts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
