# BX 圖表 → 作戰卡草稿（2026-12-08）

使用者主要在 iPhone 上用 BX 圖表（`https://bingx-chart.vercel.app`，原始碼在 `OneDrive - 長庚大學/桌面/PROBLEM/bingx-chart`）畫多頭／空頭倉位，
想把進場、止損、目標直接變成日誌的作戰卡。iPhone 主畫面 PWA 之間不能用連結互開（外部連結會開 Safari，儲存空間分開），
所以走後端：圖表送草稿 → 日誌收到 → 使用者補完存成作戰卡。

## 配對

- 日誌「我」頁「連結 BX 圖表」：前端產生 32 bytes 隨機連結碼（base64url），只顯示一次；`journal_settings.chart_token_hash` 存 SHA-256 hex。可重新產生（舊碼失效）或撤銷（清空）。
- 圖表「設定 → 交易日誌」貼上連結碼，存在 localStorage `journalToken`，**不進**圖表的 Upstash 跨裝置同步。

## 圖表端

- 選取多頭／空頭倉位時，選取工具列多「送到日誌」鈕（有連結碼才出現；沒有時按了提示去設定）。
- 面板：幣種、方向、進場、止損、目標、週期，「附上截圖」預設勾選；送出結果顯示在面板內，不用 `alert`。
- 截圖：`chart.takeScreenshot` → JPEG、最長邊 2000px、品質 0.8。
- `POST https://tradding-dialog-app.vercel.app/api/chart/draft`，`Authorization: Bearer <連結碼>`，body `{ symbol, direction, entry, stop, target, timeframe, image? }`（image 為 JPEG base64，不含 data: 前綴）。

## 日誌後端

- 表 `journal_card_drafts`：id、user_id、symbol、direction、entry_price、planned_stop、planned_target、timeframe、image_path、created_at、used_at；RLS 只能存取自己的。
- `api/chart/draft.ts`：
  - CORS 只允許 `https://bingx-chart.vercel.app`（OPTIONS 預檢也回）。
  - 連結碼 SHA-256 與 `JOURNAL_OWNER_USER_ID` 那列的 `chart_token_hash` 以 `timingSafeEqual` 比對。
  - service role 寫入：只寫 `journal_card_drafts` 與 `journal-screenshots/<owner>/drafts/<id>.jpg`，一律限 owner。**交易仍由使用者在日誌用自己的 JWT 建立。**
  - body 驗證只檢查形狀（`src/lib/chartDraft.ts` 的 `parseDraftBody`）：幣種、方向、價格 > 0、截圖 ≤ 3 MB。止損方向等交易規則仍由日誌存檔時的 `validateEntry` 檢查（規則只有一份）。

## 日誌前端

- `ChartDrafts` 元件放首頁與收件匣：列出 24 小時內未使用的草稿，「開卡」或「丟掉」。過期草稿在列出時刪除（含截圖）。
- 「開卡」→ `/card/new?draft=<id>`：表單以草稿預填（蓋過 localStorage 草稿），截圖帶入為進場截圖；存檔成功後草稿標記 `used_at` 並刪除草稿截圖。
- 作戰卡規則不變（+20、情緒／精神力二次確認）。

## 測試

vitest：`parseDraftBody`、`draftToForm`、`activeDrafts`、`sha256Hex`（已知向量）。上線後 iPhone 實測：畫倉位 → 送出 → 收件匣 → 開卡 → 存檔。
