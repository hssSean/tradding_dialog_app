-- 2026-12-08 同步硬下限：平倉早於這個時間的 BingX 倉位永不匯入（清空日誌時設定）
alter table journal_settings add column if not exists bingx_sync_floor timestamptz;
