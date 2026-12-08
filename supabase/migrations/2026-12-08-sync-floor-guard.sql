-- 2026-12-08 資料庫層擋住「平倉早於 bingx_sync_floor」的 BingX 匯入，不管是哪個版本的伺服器送來的
-- （清空後連續被匯回，線上最新版實測會擋，懷疑有舊部署在寫）。被擋的寫入記到 journal_sync_blocked，含請求標頭。
create table if not exists journal_sync_blocked (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  external_id text,
  symbol text,
  closed_at timestamptz,
  headers jsonb,
  at timestamptz not null default now()
);
alter table journal_sync_blocked enable row level security;
drop policy if exists journal_read_own on journal_sync_blocked;
create policy journal_read_own on journal_sync_blocked for select using (user_id = auth.uid());

create or replace function journal_guard_sync_floor() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  floor_at timestamptz;
begin
  if new.source <> 'bingx' or new.closed_at is null then
    return new;
  end if;
  select bingx_sync_floor into floor_at from journal_settings where user_id = new.user_id;
  if floor_at is not null and new.closed_at < floor_at then
    insert into journal_sync_blocked (user_id, external_id, symbol, closed_at, headers)
    values (new.user_id, new.external_id, new.symbol, new.closed_at, nullif(current_setting('request.headers', true), '')::jsonb);
    return null;  -- 靜默略過這一筆
  end if;
  return new;
end $$;

drop trigger if exists journal_guard_sync_floor on journal_trades;
create trigger journal_guard_sync_floor before insert on journal_trades
  for each row execute function journal_guard_sync_floor();
