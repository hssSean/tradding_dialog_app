import { registerSW } from 'virtual:pwa-register'

/**
 * Service worker 註冊與更新。
 * iPhone 主畫面 PWA 多半是從背景叫回來、不會重新載入頁面，只在載入時註冊的話，舊版前端會一直跑
 * （2026-12-08：iPhone 用舊版開卡，四張週期圖沒帶過去）。所以每次回到前景都檢查新版；
 * 新版接管（autoUpdate）時 registerSW 會自動重新載入，剛好發生在叫回 App 的那一刻。
 */
export function setupPwaUpdate(): void {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, r) {
      if (!r) return
      const check = () => {
        if (document.visibilityState === 'visible') r.update().catch(() => undefined)
      }
      document.addEventListener('visibilitychange', check)
      // 一直開在前景時，每 30 分鐘也檢查一次
      setInterval(check, 30 * 60_000)
    },
  })
}
