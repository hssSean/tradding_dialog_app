// service role：只給兩個沒有使用者 JWT 的函數用，且一律限 JOURNAL_OWNER_USER_ID。
// 1. /api/notify/tick（cron）：只寫 journal_push_subscriptions／journal_push_log，只「讀」journal_trades（待標記計數、已標過的不重推）。
// 2. /api/chart/draft（BX 圖表，連結碼驗證）：只讀 journal_settings.chart_token_hash，只寫 journal_card_drafts 與 <owner>/drafts/ 截圖。
// 交易寫入一律走使用者 JWT（api/_lib/auth.ts），不要在這裡加。
import crypto from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { json } from './auth.js'

export function cronAuthorized(req: Request): boolean {
  const secret = process.env.NOTIFY_CRON_SECRET
  // header 優先；?key= 給不能自訂 header 的 cron 服務（UptimeRobot 免費版）
  const got = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? new URL(req.url).searchParams.get('key') ?? ''
  if (!secret || got.length !== secret.length) return false
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(secret))
}

export function adminClient(): { supa: SupabaseClient; ownerId: string } | Response {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const ownerId = process.env.JOURNAL_OWNER_USER_ID
  if (!url || !key || !ownerId) return json({ error: '伺服器還沒設定 SUPABASE_SERVICE_ROLE_KEY 或 JOURNAL_OWNER_USER_ID' }, 500)
  return { supa: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), ownerId }
}
