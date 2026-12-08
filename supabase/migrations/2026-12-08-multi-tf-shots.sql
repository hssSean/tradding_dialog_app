-- 2026-12-08 多週期截圖：BX 圖表送作戰卡時附 4H／1H／15m／5m 四張進場圖
-- timeframe = '' 是原本的單張圖（自動 K 線圖或使用者上傳）
alter table journal_trade_images add column if not exists timeframe text not null default '';
alter table journal_trade_images drop constraint if exists journal_trade_images_trade_id_kind_key;
alter table journal_trade_images drop constraint if exists journal_trade_images_slot;
alter table journal_trade_images add constraint journal_trade_images_slot unique (trade_id, kind, timeframe);
-- 草稿的多張截圖：[{ "timeframe": "4h", "path": "<owner>/drafts/<id>-4h.jpg" }, …]
alter table journal_card_drafts add column if not exists images jsonb not null default '[]';
