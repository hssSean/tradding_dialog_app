import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { CardDraft } from '../lib/chartDraft'
import { discardCardDraft, listCardDrafts } from '../lib/db'
import { fmtDateTime } from '../lib/format'
import { DIRECTION_LABELS } from '../lib/trade'
import { useAsync } from '../lib/useAsync'

/** 首頁／收件匣：BX 圖表送來的作戰卡草稿（24 小時內、未使用） */
export default function ChartDrafts() {
  const drafts = useAsync(listCardDrafts, [])
  const [busy, setBusy] = useState<string | null>(null)
  const list = drafts.data ?? []
  if (!list.length) return null

  async function discard(d: CardDraft) {
    setBusy(d.id)
    await discardCardDraft(d).catch(() => undefined)
    setBusy(null)
    drafts.reload()
  }

  return (
    <section className="sec space-y-2">
      <p className="font-brush text-xl text-moon">圖表送來的作戰卡 {list.length} 張</p>
      {list.map((d) => (
        <div key={d.id} className="flex items-center justify-between gap-2 rounded-md border border-ink-line p-3 text-sm">
          <div className="min-w-0">
            <p className="text-paper">
              {d.symbol} · {DIRECTION_LABELS[d.direction]}
              {d.timeframe ? ` · ${d.timeframe}` : ''}
              {d.images?.length ? ` · ${d.images.length} 張圖` : d.image_path ? ' · 附截圖' : ''}
            </p>
            <p className="data text-xs text-paper-dim">
              進 {d.entry_price} · 損 {d.planned_stop}
              {d.planned_target !== null ? ` · 標 ${d.planned_target}` : ''} · {fmtDateTime(d.created_at)}
            </p>
          </div>
          <div className="flex shrink-0 gap-3">
            <button type="button" className="text-paper-dim" disabled={busy === d.id} onClick={() => void discard(d)}>
              丟掉
            </button>
            <Link to={`/card/new?draft=${d.id}`} className="text-moon">
              開卡 →
            </Link>
          </div>
        </div>
      ))}
    </section>
  )
}
