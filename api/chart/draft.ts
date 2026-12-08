// POST /api/chart/draft — BX 圖表送作戰卡草稿（Authorization: Bearer <連結碼>）
// 規格：docs/superpowers/specs/2026-12-08-chart-card-drafts-design.md
// service role（api/_lib/admin.ts）只寫 journal_card_drafts 與 <owner>/drafts/ 截圖；交易由使用者在日誌用自己的 JWT 建立。
import { parseDraftBody, sameHash, sha256Hex } from '../../src/lib/chartDraft.js'
import { adminClient } from '../_lib/admin.js'

const ORIGIN = 'https://bingx-chart.vercel.app'
const BUCKET = 'journal-screenshots'

function reply(body: unknown, status = 200): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    },
  })
}

export function OPTIONS(): Response {
  return reply(null, 204)
}

export async function POST(req: Request): Promise<Response> {
  const admin = adminClient()
  if (admin instanceof Response) return reply({ error: '日誌伺服器還沒設定好' }, 500)
  const { supa, ownerId } = admin

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? ''
  if (!token) return reply({ error: '還沒設定連結碼' }, 401)
  const { data: settings, error: se } = await supa.from('journal_settings').select('chart_token_hash').eq('user_id', ownerId).maybeSingle()
  if (se) return reply({ error: se.message }, 500)
  if (!sameHash(await sha256Hex(token), settings?.chart_token_hash ?? '')) return reply({ error: '連結碼錯誤或已失效，請在日誌重新產生' }, 401)

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return reply({ error: '內容格式錯誤' }, 400)
  }
  const { value, errors } = parseDraftBody(body)
  if (!value) return reply({ error: errors.join('、') }, 400)

  const id = crypto.randomUUID()
  // 多週期截圖：<owner>/drafts/<id>-<週期>.jpg（單張：<id>.jpg）
  const images: { timeframe: string; path: string }[] = []
  const cleanup = () => (images.length ? supa.storage.from(BUCKET).remove(images.map((i) => i.path)) : Promise.resolve())
  for (const img of value.images) {
    const path = `${ownerId}/drafts/${id}${img.timeframe ? `-${img.timeframe}` : ''}.jpg`
    const { error } = await supa.storage.from(BUCKET).upload(path, Buffer.from(img.image, 'base64'), { contentType: 'image/jpeg' })
    if (error) {
      await cleanup()
      return reply({ error: `截圖上傳失敗：${error.message}` }, 500)
    }
    images.push({ timeframe: img.timeframe, path })
  }
  const { images: _images, ...row } = value
  const { error } = await supa.from('journal_card_drafts').insert({ ...row, id, user_id: ownerId, images })
  if (error) {
    await cleanup()
    return reply({ error: error.message }, 500)
  }
  return reply({ ok: true, id })
}
