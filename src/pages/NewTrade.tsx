import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import DraftBanner from '../components/DraftBanner'
import EntryFields from '../components/EntryFields'
import { EmotionPicker } from '../components/game'
import ImagePicker from '../components/ImagePicker'
import { Button, Errors, LoadError, Loading, PageHeader } from '../components/ui'
import { DEBUFF_NAMES } from '../game/rules'
import { type CardDraft, draftToForm, tfLabel } from '../lib/chartDraft'
import { cardDraftImages, createTrade, getCardDraft, markCardDraftUsed, uploadImage } from '../lib/db'
import { toLocalInput } from '../lib/format'
import { type EntryForm, emptyEntryForm, parseEntry } from '../lib/forms'
import { recentSymbols } from '../lib/trade'
import { useDraftForm } from '../lib/useDraft'
import { useAsync } from '../lib/useAsync'
import { type Journal, useJournal } from '../lib/useJournal'

/**
 * card：立作戰卡（進場前，+20 經驗值），存檔後到詳情頁按「已進場」。
 * late：補記交易（已經進場、沒有作戰卡，會記為 FOMO）。
 */
type Mode = 'card' | 'late'

/** BX 圖表草稿：images 是多週期圖（長週期在前）；單張舊版的 timeframe 為 '' */
type FromChart = { draft: CardDraft; images: { timeframe: string; blob: Blob }[] } | null

export default function NewTrade({ mode }: { mode: Mode }) {
  const { data, error, reload } = useJournal()
  // ?draft=<id>：BX 圖表送來的作戰卡草稿
  const draftId = useSearchParams()[0].get('draft')
  const chart = useAsync<FromChart>(async () => {
    if (mode !== 'card' || !draftId) return null
    const d = await getCardDraft(draftId)
    if (!d) throw new Error('這張草稿已經用過或過期了')
    return { draft: d, images: await cardDraftImages(d).catch(() => []) }
  }, [draftId, mode])
  if (error) return <LoadError error={error} onRetry={reload} />
  if (chart.error) return <LoadError error={chart.error} />
  if (!data || chart.loading) return <Loading />
  return <EntryPage key={draftId ?? ''} journal={data} mode={mode} fromChart={chart.data ?? null} />
}

function EntryPage({ journal, mode, fromChart }: { journal: Journal; mode: Mode; fromChart: FromChart }) {
  const navigate = useNavigate()
  const { daily, debuffs } = journal.game
  const draft = useDraftForm<EntryForm>(
    fromChart ? `draft:card:${fromChart.draft.id}` : mode === 'card' ? 'draft:card' : 'draft:new',
    fromChart ? draftToForm(fromChart.draft) : emptyEntryForm(mode === 'card' ? '' : toLocalInput(new Date().toISOString())),
  )
  // 多週期圖直接帶過去（不能換）；單張圖照舊放進截圖欄，可以換
  const multi = fromChart?.images.filter((i) => i.timeframe) ?? []
  const [image, setImage] = useState<Blob | null>(fromChart?.images.find((i) => !i.timeframe)?.blob ?? null)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const f = draft.form
  const emotion = f.emotion ? Number(f.emotion) : null

  // 二次確認的理由（SPEC §4.1、§4.4）：情緒 ≥ 4、精神力低於 60
  const reasons: string[] = []
  if (emotion !== null && emotion >= 4) reasons.push(`情緒 ${emotion}：現在的判斷可能被情緒推著走。`)
  if (daily.hp < 60) reasons.push(`精神力 ${daily.hp}（${daily.hpLabel}）：${daily.hp < 30 ? '建議今天到此為止。' : '已經有點累了。'}`)
  const cooldown = debuffs.find((d) => d.kind === 'cooldown' && Date.parse(d.endsAt) > Date.now())

  function setForm(next: EntryForm) {
    draft.setForm(next)
    setConfirming(false)
  }

  async function submit() {
    const { value, errors } = parseEntry(f)
    setErrors(errors)
    if (errors.length) return
    if (reasons.length && !confirming) {
      setConfirming(true)
      return
    }
    setBusy(true)
    try {
      const trade = await createTrade(value)
      draft.clear()
      if (image) await uploadImage(trade.id, 'entry', image).catch(() => undefined)
      for (const m of multi) await uploadImage(trade.id, 'entry', m.blob, { timeframe: m.timeframe }).catch(() => undefined)
      if (fromChart) await markCardDraftUsed(fromChart.draft).catch(() => undefined)
      navigate(mode === 'card' ? `/trade/${trade.id}` : '/log', { replace: true })
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)])
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={mode === 'card' ? '立作戰卡' : '補記交易'}
        right={
          <Button variant="secondary" onClick={() => navigate(-1)}>
            取消
          </Button>
        }
      />
      {draft.pending && <DraftBanner onRestore={draft.restore} onDiscard={draft.discard} />}

      {mode === 'late' && (
        <p className="mb-4 rounded-md border border-ochre/40 p-3 text-sm text-ochre">
          沒有作戰卡就進場會記為 FOMO，評分少 25 分。存檔後可以在詳情頁補卡（+10 經驗值）。
          <Link to="/card/new" className="ml-1 underline">
            還沒進場？改立作戰卡
          </Link>
        </p>
      )}
      {fromChart && (
        <p className="mb-4 rounded-md border border-moon/40 p-3 text-sm text-paper-dim">
          從 BX 圖表帶入進場、止損、目標
          {multi.length ? `和 ${multi.map((m) => tfLabel(m.timeframe)).join('／')} 截圖` : image ? '和截圖' : ''}
          。補上 setup、理由和情緒再存。
        </p>
      )}
      {mode === 'card' && cooldown && (
        <p className="mb-4 rounded-md border border-ochre/40 p-3 text-sm text-ochre">
          {DEBUFF_NAMES.cooldown}冷卻中：冷卻結束前按「已進場」會記為上頭違規（評分上限 B）。
        </p>
      )}

      <div className="space-y-4">
        <EntryFields
          value={f}
          onChange={setForm}
          setups={journal.setups}
          recentSymbols={recentSymbols(journal.trades)}
          withOpenTime={mode === 'late'}
        />
        <EmotionPicker value={f.emotion} onChange={(v) => setForm({ ...f, emotion: v })} />
        {multi.length ? (
          <div className="grid grid-cols-2 gap-2">
            {multi.map((m) => (
              <BlobThumb key={m.timeframe} blob={m.blob} label={tfLabel(m.timeframe)} />
            ))}
          </div>
        ) : (
          <ImagePicker label="進場截圖" value={image} onChange={setImage} />
        )}
        <Errors errors={errors} />

        {confirming && (
          <div className="space-y-2 rounded-md border border-ochre/50 bg-ochre/10 p-3 text-sm">
            <p className="font-brush text-lg text-ochre">再想一下</p>
            {reasons.map((r) => (
              <p key={r} className="text-paper">
                {r}
              </p>
            ))}
            <p className="text-paper-dim">確定還是要存檔，再按一次下面的按鈕。</p>
          </div>
        )}

        <Button className="w-full" onClick={submit} disabled={busy}>
          {busy ? '儲存中…' : confirming ? '確定存檔' : mode === 'card' ? '存作戰卡 +20' : '儲存交易'}
        </Button>
      </div>
    </>
  )
}

/** 草稿截圖縮圖 */
function BlobThumb({ blob, label }: { blob: Blob; label: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return (
    <figure className="space-y-1">
      {url && <img src={url} alt={`${label} 截圖`} className="aspect-video w-full rounded-md bg-ink object-cover" />}
      <figcaption className="text-center text-xs text-paper-dim">{label}</figcaption>
    </figure>
  )
}
