import { Link } from 'react-router-dom'
import ChartDrafts from '../components/ChartDrafts'
import QuickTagCard from '../components/QuickTagCard'
import { LoadError, Loading, PageHeader } from '../components/ui'
import { tagTrade } from '../lib/db'
import { needsTag } from '../lib/quickTag'
import { useJournal } from '../lib/useJournal'
import type { RawTrade } from '../lib/types'

/**
 * 收件匣：BX 圖表草稿＋最近 7 天沒標完的交易，一張一張標，標完自動下一張。
 * BingX 持倉中的倉位不列（2026-12-08 使用者決定）：開倉改由 BX 圖表送草稿，在這裡標會多建一筆紀錄。
 */
export default function Inbox() {
  const journal = useJournal()

  if (journal.error) return <main className="page"><LoadError error={journal.error} onRetry={journal.reload} /></main>
  if (!journal.data) return <main className="page"><Loading /></main>
  const { raw, setups } = journal.data

  const now = Date.now()
  const items: RawTrade[] = raw
    .filter((t) => needsTag(t, now))
    .sort((a, b) => Date.parse(b.closed_at ?? b.opened_at!) - Date.parse(a.closed_at ?? a.opened_at!))

  const item = items[0]
  return (
    <main className="page px-[18px] pt-[calc(env(safe-area-inset-top)+1.5rem)]">
      <PageHeader title="待標記" right={<span className="text-sm text-paper-dim">{items.length} 筆</span>} />
      <ChartDrafts />
      {!item ? (
        <div className="space-y-3 py-10 text-center">
          <p className="font-brush text-xl text-jade">都標完了</p>
          <Link to="/" className="text-moon">
            回首頁 →
          </Link>
        </div>
      ) : (
        <QuickTagCard
          key={item.id}
          trade={item}
          setups={setups}
          showOpen={item.card_at === null}
          showClose={item.closed_at !== null}
          onSubmit={async (o, c) => {
            await tagTrade(item, c, o)
            journal.reload()
          }}
        />
      )}
    </main>
  )
}
