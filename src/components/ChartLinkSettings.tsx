import { useState } from 'react'
import { resetChartToken, revokeChartToken } from '../lib/db'
import { Button, Errors } from './ui'

/** 「我」頁：連結 BX 圖表（產生連結碼，只顯示一次） */
export default function ChartLinkSettings({ linked, onChange }: { linked: boolean; onChange: () => void }) {
  const [token, setToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErrors([])
    try {
      await fn()
      onChange()
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)])
    }
    setBusy(false)
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-paper-dim">BX 圖表：{linked ? '已連結（在圖表選倉位 → 送到日誌）' : '未連結'}</p>
      {token && (
        <div className="space-y-2 rounded-md border border-moon/40 p-3 text-sm">
          <p className="text-paper-dim">連結碼只顯示這一次，貼到 BX 圖表「設定 → 交易日誌」：</p>
          <p className="data break-all select-all text-paper">{token}</p>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              void navigator.clipboard?.writeText(token).then(() => setCopied(true))
            }}
          >
            {copied ? '已複製' : '複製連結碼'}
          </Button>
        </div>
      )}
      <Errors errors={errors} />
      <Button
        variant="secondary"
        className="w-full"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            setCopied(false)
            setConfirmRevoke(false)
            setToken(await resetChartToken())
          })
        }
      >
        {linked ? '重新產生連結碼（舊的失效）' : '連結 BX 圖表'}
      </Button>
      {linked && !confirmRevoke && (
        <Button variant="secondary" className="w-full" disabled={busy} onClick={() => setConfirmRevoke(true)}>
          取消連結
        </Button>
      )}
      {linked && confirmRevoke && (
        <div className="space-y-2 rounded-md border border-ochre/50 bg-ochre/10 p-3 text-sm">
          <p className="text-paper">取消後圖表就不能再送作戰卡過來，要重新產生連結碼。</p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmRevoke(false)}>
              不要
            </Button>
            <Button
              className="flex-1"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await revokeChartToken()
                  setToken(null)
                  setConfirmRevoke(false)
                })
              }
            >
              確定取消連結
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
