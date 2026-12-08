import { describe, expect, it } from 'vitest'
import { clampToFloor, syncStartMs } from '../src/sync/bingx'

const DAY = 86_400_000
const now = Date.parse('2026-12-08T07:00:00Z')

describe('syncStartMs', () => {
  it('上次同步往前重疊一天', () => {
    expect(syncStartMs({ syncedAt: '2026-12-08T06:00:00Z', floor: null, firstTradeAt: null }, now)).toBe(Date.parse('2026-12-07T06:00:00Z'))
  })
  it('有下限（清空日誌的時間）就不早於下限：2026-12-08 清空後又匯回 12/7 的倉位', () => {
    expect(syncStartMs({ syncedAt: '2026-12-08T06:26:14Z', floor: '2026-12-08T06:26:14Z', firstTradeAt: null }, now)).toBe(Date.parse('2026-12-08T06:26:14Z'))
  })
  it('第一次同步：從第一筆交易前一天，沒有交易抓 30 天，也受下限限制', () => {
    expect(syncStartMs({ syncedAt: null, floor: null, firstTradeAt: '2026-12-05T00:00:00Z' }, now)).toBe(Date.parse('2026-12-04T00:00:00Z'))
    expect(syncStartMs({ syncedAt: null, floor: null, firstTradeAt: null }, now)).toBe(now - 30 * DAY)
    expect(syncStartMs({ syncedAt: null, floor: '2026-12-01T00:00:00Z', firstTradeAt: null }, now)).toBe(Date.parse('2026-12-01T00:00:00Z'))
  })
  it('最多回溯 89 天', () => {
    expect(syncStartMs({ syncedAt: '2026-01-01T00:00:00Z', floor: null, firstTradeAt: null }, now)).toBe(now - 89 * DAY)
  })
})

describe('clampToFloor', () => {
  it('前端傳來的起點早於下限，以下限為準；沒有下限照用', () => {
    const floor = '2026-12-08T07:01:31.815Z'
    expect(clampToFloor(Date.parse('2026-12-07T07:01:31Z'), floor)).toBe(Date.parse(floor))
    expect(clampToFloor(Date.parse('2026-12-09T00:00:00Z'), floor)).toBe(Date.parse('2026-12-09T00:00:00Z'))
    expect(clampToFloor(123, null)).toBe(123)
  })
})
