import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * 【修正 2026-12】vercel.json 裡套在所有頁面的安全標頭（CSP 等），轉成 Vite 要的 { 名稱: 值 }。
 * 正式環境由 Vercel 加；本機的 vite preview（跑的是 npm run build 的產物）也加同一份，
 * e2e 的 security-headers.spec.ts 就能在真的瀏覽器、真的 CSP 底下走一遍登入，不用等部署才知道有沒有被擋。
 * 只讀這一個檔案，不在這裡重抄一份：兩邊抄的話遲早不一樣。
 */
function vercelSecurityHeaders(): Record<string, string> {
  type VercelConfig = { headers?: { source: string; headers: { key: string; value: string }[] }[] };
  const config = JSON.parse(
    readFileSync(new URL("./vercel.json", import.meta.url), "utf8"),
  ) as VercelConfig;
  const rule = config.headers?.find((entry) => entry.source === "/(.*)");
  if (!rule) throw new Error("vercel.json 找不到 source 為 /(.*) 的 headers");
  return Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]));
}

// https://vite.dev/config/
export default defineConfig({
  // 【關卡 15】Tailwind v4 用 Vite 外掛接進來，不需要 tailwind.config.js 和 PostCSS 設定
  plugins: [react(), tailwindcss()],
  build: {
    // 【關卡 15】把 node_modules 裡的套件切成獨立的 chunk（vendor）。
    // 理由有二：(1) 套件很少變，切開後使用者的瀏覽器可以一直用快取，只重新下載你改過的那一小塊；
    // (2) 所有東西包成一個檔案超過 500 kB 時 Vite 會警告，專業的 repo 不留警告。
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
            { name: "vendor", test: /node_modules/ },
          ],
        },
      },
    },
  },
  server: {
    // 【關卡 10】本機的「反向代理」：瀏覽器打 http://localhost:5173/api/...，
    // Vite 收到後轉發給 http://localhost:8000/api/...，再把回應（含 Set-Cookie）原封不動送回瀏覽器。
    // 對瀏覽器來說前後端是同一個網站，所以：不需要 CORS、cookie 直接帶上、localhost 和 127.0.0.1 都能用。
    // 正式環境由 Vercel 的 routes 做同一件事（vercel.json；關卡 10 用 rewrites，C5 起改用 routes）。
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  preview: {
    // 【修正 2026-12】只有 preview 加，dev 不加：dev server 會插入 inline script（React 的熱更新），
    // 在這份 CSP 底下會被擋，開發時存檔就不會自動更新畫面。/api 的代理 preview 沿用上面 server.proxy 的設定
    headers: vercelSecurityHeaders(),
  },
});
