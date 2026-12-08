// BX 圖表 → 作戰卡草稿（docs/superpowers/specs/2026-12-08-chart-card-drafts-design.md）
// ⚠ 被 Vercel 函數 api/chart/draft.ts import：只能有 type import（函數不打包，相對 import 執行期會失敗）
import type { EntryForm } from './forms'
import type { Direction } from './types'

/** 草稿有效期：24 小時 */
export const DRAFT_TTL_MS = 24 * 3_600_000
/** 截圖 base64 上限（解碼後約 3 MB；Vercel 函數 body 上限 4.5 MB） */
const MAX_IMAGE_B64 = 4 * 1024 * 1024

export interface CardDraft {
  id: string
  user_id: string
  symbol: string
  direction: Direction
  entry_price: number
  planned_stop: number
  planned_target: number | null
  timeframe: string | null
  image_path: string | null
  created_at: string
  used_at: string | null
}

export interface DraftInput {
  symbol: string
  direction: Direction
  entry_price: number
  planned_stop: number
  planned_target: number | null
  timeframe: string | null
  /** JPEG base64（不含 data: 前綴） */
  image: string | null
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * 只檢查形狀。止損方向等交易規則由日誌存檔時的 validateEntry 檢查（規則只有一份）。
 */
export function parseDraftBody(body: unknown): { value: DraftInput | null; errors: string[] } {
  if (!body || typeof body !== 'object') return { value: null, errors: ['內容格式錯誤'] }
  const b = body as Record<string, unknown>
  const errors: string[] = []

  const symbol = typeof b.symbol === 'string' ? b.symbol.trim().toUpperCase().replace('-', '') : ''
  if (!/^[A-Z0-9]{2,30}$/.test(symbol)) errors.push('幣種格式錯誤')
  const direction = b.direction
  if (direction !== 'long' && direction !== 'short') errors.push('方向要是 long 或 short')
  const entry = num(b.entry)
  if (entry === null) errors.push('進場價要是大於 0 的數字')
  const stop = num(b.stop)
  if (stop === null) errors.push('止損價要是大於 0 的數字')
  const hasTarget = b.target !== null && b.target !== undefined && b.target !== ''
  const target = hasTarget ? num(b.target) : null
  if (hasTarget && target === null) errors.push('目標價要是大於 0 的數字')
  const tf = typeof b.timeframe === 'string' && b.timeframe.trim() ? b.timeframe.trim() : null
  if (tf !== null && !/^[0-9]{1,3}[a-zA-Z]{1,2}$/.test(tf)) errors.push('週期格式錯誤')
  let image: string | null = null
  if (typeof b.image === 'string' && b.image) {
    if (b.image.length > MAX_IMAGE_B64) errors.push('截圖太大')
    else if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b.image)) errors.push('截圖格式錯誤')
    else image = b.image
  }

  if (errors.length) return { value: null, errors }
  return {
    value: {
      symbol,
      direction: direction as Direction,
      entry_price: entry!,
      planned_stop: stop!,
      planned_target: target,
      timeframe: tf,
      image,
    },
    errors,
  }
}

/** 草稿 → 作戰卡表單（沒有進場時間） */
export function draftToForm(d: CardDraft): EntryForm {
  return {
    symbol: d.symbol,
    direction: d.direction,
    setup_id: '',
    timeframe: d.timeframe ?? '',
    opened_at: '',
    entry_price: String(d.entry_price),
    planned_stop: String(d.planned_stop),
    planned_target: d.planned_target === null ? '' : String(d.planned_target),
    entry_reason: '',
    emotion: '',
  }
}

/** 有效（24 小時內、未使用，新到舊）與過期（未使用但超過 24 小時，要清掉）的草稿 */
export function activeDrafts(list: CardDraft[], now: number): { active: CardDraft[]; expired: CardDraft[] } {
  const unused = list.filter((d) => d.used_at === null)
  const fresh = (d: CardDraft) => now - Date.parse(d.created_at) <= DRAFT_TTL_MS
  return {
    active: unused.filter(fresh).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    expired: unused.filter((d) => !fresh(d)),
  }
}

/** 連結碼：32 bytes 隨機、base64url */
export function newChartToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** SHA-256 hex（瀏覽器與 Node 18+ 都有 crypto.subtle） */
export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** 固定時間比對兩個雜湊；空字串一律不相等 */
export function sameHash(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
