-- 交易日誌 schema。在 Supabase 後台 SQL Editor 整份貼上執行一次。
-- 與 tradding_app 共用同一個 Supabase 專案：所有物件一律加 journal_ 前綴，
-- 不可以碰 tradding_app 的 trades、profiles、watchlist、push_subscriptions。

-- ── 共用：updated_at 自動更新 ───────────────────────────
create or replace function journal_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ── 資料表 ──────────────────────────────────────────────
create table journal_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  standard_risk_usdt numeric not null default 10 check (standard_risk_usdt > 0),
  updated_at timestamptz not null default now()
);

create table journal_setups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  archived boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table journal_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- 進場（計畫）
  symbol text not null,
  direction text not null check (direction in ('long', 'short')),
  setup_id uuid references journal_setups on delete set null,
  timeframe text,
  opened_at timestamptz not null,
  entry_price numeric not null check (entry_price > 0),
  planned_stop numeric not null check (planned_stop > 0),
  planned_target numeric check (planned_target > 0),
  risk_usdt numeric check (risk_usdt > 0),                -- 2026-10-11 起不再使用，舊資料保留
  entry_reason text,
  -- 出場（結果），未平倉時為 null
  closed_at timestamptz,
  exit_price numeric check (exit_price > 0),
  final_stop numeric check (final_stop > 0),
  exit_reason text check (exit_reason in ('target', 'stop', 'manual_plan', 'manual_early', 'other')),
  pnl_usdt numeric,
  mistake_tags text[] not null default '{}',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((closed_at is null) = (exit_price is null)),
  check (closed_at is null or exit_reason is not null)
);
create index journal_trades_user_closed on journal_trades (user_id, closed_at desc);
create index journal_trades_user_opened on journal_trades (user_id, opened_at desc);

create table journal_trade_images (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references journal_trades on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('entry', 'exit')),
  path text not null,
  size_bytes int not null,
  created_at timestamptz not null default now(),
  unique (trade_id, kind)
);

create table journal_weekly_reviews (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  week_start date not null,
  note text,
  next_week_focus text,
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);

create trigger journal_settings_updated before update on journal_settings for each row execute function journal_set_updated_at();
create trigger journal_trades_updated before update on journal_trades for each row execute function journal_set_updated_at();
create trigger journal_weekly_reviews_updated before update on journal_weekly_reviews for each row execute function journal_set_updated_at();

-- ── RLS：只能存取自己的資料 ─────────────────────────────
alter table journal_settings enable row level security;
alter table journal_setups enable row level security;
alter table journal_trades enable row level security;
alter table journal_trade_images enable row level security;
alter table journal_weekly_reviews enable row level security;

create policy journal_own on journal_settings for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy journal_own on journal_setups for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy journal_own on journal_trades for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy journal_own on journal_trade_images for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy journal_own on journal_weekly_reviews for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── Storage：私有 bucket，路徑第一段必須是自己的 user id ──
insert into storage.buckets (id, name, public) values ('journal-screenshots', 'journal-screenshots', false);

create policy journal_screenshots_select on storage.objects for select
  using (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy journal_screenshots_insert on storage.objects for insert
  with check (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy journal_screenshots_update on storage.objects for update
  using (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy journal_screenshots_delete on storage.objects for delete
  using (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- ── v2（2026-10-04，見 migrations/2026-10-04-v2.sql）────────

-- 交易：作戰卡＝opened_at 為 null 的交易
alter table journal_trades alter column opened_at drop not null;
alter table journal_trades
  add column card_at timestamptz,                         -- 作戰卡存檔時間；早於 opened_at 才算「進場前」
  add column emotion smallint check (emotion between 1 and 5),
  add column equity_at_entry numeric check (equity_at_entry > 0),
  add column stop_edits jsonb not null default '[]',      -- [{at, from, to}]
  add column reviewed_at timestamptz,                     -- 第一次寫復盤（note）的時間
  add column abandoned_at timestamptz,                    -- 作戰卡放棄、沒有進場
  add column gamified boolean not null default true;      -- false = v2 之前的舊資料，評分顯示「資料不足」


-- 平倉的交易一定要有進場時間
alter table journal_trades add constraint journal_trades_closed_needs_open check (closed_at is null or opened_at is not null);

-- 截圖標註：有文字才算「標註」
alter table journal_trade_images
  add column caption text,
  add column captioned_at timestamptz;

-- 設定：起始權益（之後自動加上每筆損益）、顯示中的稱號
alter table journal_settings
  add column starting_equity numeric check (starting_equity > 0),
  add column display_title text;

-- 圖鑑卡的每月檢查（保留或淘汰）
alter table journal_setups add column reviewed_at timestamptz;

-- 每日筆記：市場觀察、本週最大的錯誤
create table journal_daily_notes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,                                     -- 台北日期
  market_view text,
  weekly_mistake text,
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);
create trigger journal_daily_notes_updated before update on journal_daily_notes
  for each row execute function journal_set_updated_at();
alter table journal_daily_notes enable row level security;
create policy journal_own on journal_daily_notes for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── 2026-10-12 BingX 自動匯入（見 migrations/2026-10-12-bingx.sql）────────
alter table journal_trades
  add column source text not null default 'manual' check (source in ('manual', 'bingx')),
  add column external_id text,                -- BingX positionId
  alter column planned_stop drop not null;    -- 匯入時沒有止損單 → 待補止損
create unique index journal_trades_external on journal_trades (user_id, external_id) where external_id is not null;
alter table journal_settings add column bingx_synced_at timestamptz;

-- ── 2026-11-13 推播快速標記（見 migrations/2026-11-13-push.sql）────────
create table journal_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table journal_push_subscriptions enable row level security;
create policy journal_own on journal_push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- event_key：'open:<positionId>' | 'close:<positionId>' | 'daily:<台北日期>' | 'tick'（最後一次排程執行時間）
create table journal_push_log (
  user_id uuid not null references auth.users on delete cascade,
  event_key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, event_key)
);
alter table journal_push_log enable row level security;
create policy journal_read_own on journal_push_log for select using (user_id = auth.uid());

-- ── 2026-12-08 BX 圖表 → 作戰卡草稿（見 migrations/2026-12-08-chart-drafts.sql）────────
alter table journal_settings add column chart_token_hash text;  -- 連結碼 SHA-256 hex；null = 未連結
create table journal_card_drafts (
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
create index journal_card_drafts_user on journal_card_drafts (user_id, created_at desc);
alter table journal_card_drafts enable row level security;
create policy journal_own on journal_card_drafts for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── 2026-12-08 同步硬下限（見 migrations/2026-12-08-sync-floor.sql）────────
alter table journal_settings add column bingx_sync_floor timestamptz;  -- 平倉早於此時間的倉位永不匯入（清空日誌時設定）

-- ── 2026-12-08 多週期截圖（見 migrations/2026-12-08-multi-tf-shots.sql）────────
-- timeframe = '' 是原本的單張圖；圖表送來的四張是 '4h'／'1h'／'15m'／'5m'
alter table journal_trade_images add column timeframe text not null default '';
alter table journal_trade_images drop constraint journal_trade_images_trade_id_kind_key;
alter table journal_trade_images add constraint journal_trade_images_slot unique (trade_id, kind, timeframe);
alter table journal_card_drafts add column images jsonb not null default '[]';  -- [{timeframe, path}]

-- ── 2026-12-08 資料庫層下限保護（見 migrations/2026-12-08-sync-floor-guard.sql）────────
-- journal_trades BEFORE INSERT trigger journal_guard_sync_floor：source='bingx' 且 closed_at < bingx_sync_floor 的列靜默略過，
-- 記到 journal_sync_blocked（含 request.headers），用來追是哪個部署在寫。
