/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// 版本標記：登入頁與設定頁顯示，用來確認手機載入的是不是最新部署（PWA 快取很頑固）
const buildId = `${(process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 7)} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}Z`

export default defineConfig({
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // 註冊改在 src/lib/pwaUpdate.ts：回到前景時檢查新版
      injectRegister: false,
      // manifest 用 public/manifest.webmanifest（交接包提供），不讓外掛另外產生
      manifest: false,
      includeAssets: ['icons/*.png', 'icons/*.svg', 'manifest.webmanifest'],
      workbox: {
        // injectRegister: false 時外掛不會自動開這兩個；沒開的話新版 SW 會一直卡在 waiting（2026-12-08 實測）
        skipWaiting: true,
        clientsClaim: true,
        // 推播與點擊處理（public/push-sw.js）
        importScripts: ['push-sw.js'],
        // Google Fonts 走執行期快取，離線時楷書仍可用
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
  },
})
