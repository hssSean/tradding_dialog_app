import { describe, expect, it } from 'vitest'
import { activeDrafts, DRAFT_TTL_MS, draftToForm, newChartToken, parseDraftBody, sameHash, sha256Hex, sortByTimeframe, tfLabel, type CardDraft } from '../src/lib/chartDraft'

const ok = { symbol: 'btc-usdt', direction: 'long', entry: 100, stop: 95, target: 110, timeframe: '15m' }

describe('parseDraftBody', () => {
  it('正常：幣種去掉 - 並轉大寫', () => {
    const { value, errors } = parseDraftBody(ok)
    expect(errors).toEqual([])
    expect(value).toEqual({ symbol: 'BTCUSDT', direction: 'long', entry_price: 100, planned_stop: 95, planned_target: 110, timeframe: '15m', images: [] })
  })
  it('目標可省略、價格可以是字串', () => {
    const { value, errors } = parseDraftBody({ ...ok, target: null, entry: '100.5', timeframe: undefined })
    expect(errors).toEqual([])
    expect(value?.planned_target).toBeNull()
    expect(value?.entry_price).toBe(100.5)
    expect(value?.timeframe).toBeNull()
  })
  it('形狀錯誤一律擋', () => {
    expect(parseDraftBody(null).errors.length).toBeGreaterThan(0)
    expect(parseDraftBody({ ...ok, direction: 'up' }).errors).toContain('方向要是 long 或 short')
    expect(parseDraftBody({ ...ok, entry: 0 }).errors).toContain('進場價要是大於 0 的數字')
    expect(parseDraftBody({ ...ok, stop: 'x' }).errors).toContain('止損價要是大於 0 的數字')
    expect(parseDraftBody({ ...ok, target: -1 }).errors).toContain('目標價要是大於 0 的數字')
    expect(parseDraftBody({ ...ok, symbol: '' }).errors).toContain('幣種格式錯誤')
    expect(parseDraftBody({ ...ok, symbol: 'BTC;drop' }).errors).toContain('幣種格式錯誤')
    expect(parseDraftBody({ ...ok, timeframe: 'x'.repeat(20) }).errors).toContain('週期格式錯誤')
  })
  it('單張截圖（舊版圖表）→ timeframe 空字串', () => {
    expect(parseDraftBody({ ...ok, image: 'QUJD' }).value?.images).toEqual([{ timeframe: '', image: 'QUJD' }])
    expect(parseDraftBody({ ...ok, image: 'not base64!' }).errors).toContain('截圖格式錯誤')
  })
  it('多週期截圖：最多 4 張、週期不重複、總量上限 4 MB', () => {
    const imgs = ['4h', '1h', '15m', '5m'].map((timeframe) => ({ timeframe, image: 'QUJD' }))
    expect(parseDraftBody({ ...ok, images: imgs }).value?.images).toEqual(imgs)
    expect(parseDraftBody({ ...ok, images: [...imgs, { timeframe: '1d', image: 'QUJD' }] }).errors).toContain('截圖最多 4 張')
    expect(parseDraftBody({ ...ok, images: [imgs[0], imgs[0]] }).errors).toContain('截圖週期重複')
    expect(parseDraftBody({ ...ok, images: [{ timeframe: 'x;', image: 'QUJD' }] }).errors).toContain('週期格式錯誤')
    expect(parseDraftBody({ ...ok, images: [{ timeframe: '4h', image: '!!' }] }).errors).toContain('截圖格式錯誤')
    expect(parseDraftBody({ ...ok, images: 'x' }).errors).toContain('截圖格式錯誤')
    const big = 'A'.repeat(1024 * 1024 + 4)
    expect(parseDraftBody({ ...ok, images: ['4h', '1h', '15m', '5m'].map((timeframe) => ({ timeframe, image: big })) }).errors).toContain('截圖太大')
  })
})

const draft = (o: Partial<CardDraft> = {}): CardDraft => ({
  id: 'd1',
  user_id: 'u',
  symbol: 'ETHUSDT',
  direction: 'short',
  entry_price: 3000,
  planned_stop: 3100,
  planned_target: null,
  timeframe: '1H',
  image_path: null,
  images: [],
  created_at: '2026-12-08T00:00:00.000Z',
  used_at: null,
  ...o,
})

describe('draftToForm', () => {
  it('作戰卡表單：沒有進場時間，價格轉字串', () => {
    expect(draftToForm(draft())).toEqual({
      symbol: 'ETHUSDT',
      direction: 'short',
      setup_id: '',
      timeframe: '1H',
      opened_at: '',
      entry_price: '3000',
      planned_stop: '3100',
      planned_target: '',
      entry_reason: '',
      emotion: '',
    })
  })
})

describe('activeDrafts', () => {
  it('只留 24 小時內、還沒用過的，新到舊', () => {
    const now = Date.parse('2026-12-08T12:00:00Z')
    const list = [
      draft({ id: 'old', created_at: new Date(now - DRAFT_TTL_MS - 1).toISOString() }),
      draft({ id: 'used', used_at: '2026-12-08T11:00:00Z', created_at: '2026-12-08T10:00:00Z' }),
      draft({ id: 'a', created_at: '2026-12-08T09:00:00Z' }),
      draft({ id: 'b', created_at: '2026-12-08T11:00:00Z' }),
    ]
    const r = activeDrafts(list, now)
    expect(r.active.map((d) => d.id)).toEqual(['b', 'a'])
    expect(r.expired.map((d) => d.id)).toEqual(['old'])
  })
})

describe('連結碼', () => {
  it('sha256Hex 已知向量', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('newChartToken 每次不同、base64url 43 字', () => {
    const a = newChartToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newChartToken()).not.toBe(a)
  })
  it('sameHash', () => {
    expect(sameHash('abcd', 'abcd')).toBe(true)
    expect(sameHash('abcd', 'abce')).toBe(false)
    expect(sameHash('abc', 'abcd')).toBe(false)
    expect(sameHash('', '')).toBe(false)
  })
})

describe('sortByTimeframe', () => {
  it('長週期在前，空字串（單張）最後', () => {
    const r = sortByTimeframe([{ timeframe: '5m' }, { timeframe: '' }, { timeframe: '4h' }, { timeframe: '15m' }, { timeframe: '1h' }])
    expect(r.map((x) => x.timeframe)).toEqual(['4h', '1h', '15m', '5m', ''])
  })
})

describe('tfLabel', () => {
  it('小時、天、週大寫，分鐘不變', () => {
    expect(['4h', '1h', '15m', '5m', '1d', '1w'].map(tfLabel)).toEqual(['4H', '1H', '15m', '5m', '1D', '1W'])
  })
})
