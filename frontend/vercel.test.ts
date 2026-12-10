// @vitest-environment node
// （讀的是設定檔，用不到 DOM；jsdom 環境裡 import.meta.url 不是 file://，讀不到檔案）
/**
 * 【修正 2026-12】vercel.json 的安全標頭不能被改鬆
 *
 * 兩邊各管一半：
 *   e2e 的 security-headers.spec.ts 確認「不會太嚴」：正式的程式在這份 CSP 底下跑得動、沒有東西被擋。
 *   這裡確認「不會太鬆」：加了 'unsafe-inline' 之類的，被擋的東西變少，e2e 反而照樣綠，只有這裡抓得到。
 * 這個檔案每個 PR 都跑（ci.yml 的 npm test）；e2e 只在部分路徑有改動時跑（infra.yml）。
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type VercelConfig = { headers?: { source: string; headers: { key: string; value: string }[] }[] };

const config = JSON.parse(
  readFileSync(new URL("./vercel.json", import.meta.url), "utf8"),
) as VercelConfig;
const headers = Object.fromEntries(
  (config.headers?.find((rule) => rule.source === "/(.*)")?.headers ?? []).map(({ key, value }) => [
    key.toLowerCase(),
    value,
  ]),
);

const directives = (headers["content-security-policy"] ?? "")
  .split(";")
  // CSP 的指令名稱和 'self' 這類關鍵字不分大小寫：'UNSAFE-INLINE' 一樣有效，先全部轉小寫再比
  .map((directive) => directive.trim().toLowerCase().split(/\s+/))
  .filter(([name]) => name);

/**
 * "default-src 'self'; frame-ancestors 'none'" → { "default-src": ["'self'"], "frame-ancestors": ["'none'"] }
 * 同一條寫兩次時留第一次（和瀏覽器一樣）；寫兩次本身另外有測試擋
 */
function parseCsp(): Record<string, string[]> {
  const csp: Record<string, string[]> = {};
  for (const [name, ...sources] of directives) csp[name] ??= sources;
  return csp;
}

describe("vercel.json 的安全標頭", () => {
  const csp = parseCsp();

  it("CSP 預設只准自己網站的資源（JS、CSS、API 都是）", () => {
    expect(csp["default-src"]).toEqual(["'self'"]);
  });

  it("CSP 沒有放寬：不准 inline script、eval、任意網域", () => {
    // 'unsafe-inline' 一加，XSS 塞進頁面的 <script> 就能跑，CSP 等於沒設；'unsafe-eval' 同理（字串當程式跑）。
    // 'unsafe-hashes'、'wasm-unsafe-eval' 是同一類的小口子；http:、https:、data:、blob: 等於「哪裡來的都可以」
    const loose = [
      "'unsafe-inline'",
      "'unsafe-eval'",
      "'unsafe-hashes'",
      "'wasm-unsafe-eval'",
      "http:",
      "https:",
      "data:",
      "blob:",
    ];
    for (const source of Object.values(csp).flat()) {
      expect(loose, `CSP 不該有 ${source}`).not.toContain(source);
      // 萬用字元（*、https://*.example.com）：那個網域底下誰都能放東西進來
      expect(source, `CSP 不該有萬用字元：${source}`).not.toContain("*");
      expect(source, `CSP 不該允許沒加密的網址：${source}`).not.toMatch(/^http:\/\//);
    }
  });

  it("CSP 每條指令只寫一次", () => {
    // 同一條寫兩次時，瀏覽器只看第一次、後面的整條忽略：看起來收緊了，其實沒生效
    const names = directives.map(([name]) => name);
    expect(names).toEqual([...new Set(names)]);
  });

  it("CSP 補上不會從 default-src 繼承的那幾條", () => {
    expect(csp["frame-ancestors"]).toEqual(["'none'"]); // 不准被嵌進別人的網頁（點擊劫持）
    expect(csp["base-uri"]).toEqual(["'none'"]); // 不准用 <base> 把相對網址導去別的網站
    expect(csp["form-action"]).toEqual(["'self'"]); // 表單只能送回自己網站
    expect(csp["object-src"]).toEqual(["'none'"]); // 不准 <object>、<embed> 這類外掛
  });

  it("其他安全標頭", () => {
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY"); // 不支援 frame-ancestors 的舊瀏覽器看這個
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });
});

/**
 * 【修正 2026-12（C5）】轉發 /api 到 Render 時帶秘密標頭，後端沒看到就 403（backend/origin_secret.py）
 *
 * 照 Vercel 官方文件「Restricting your origin to Vercel traffic」：rewrites 加不了請求標頭，要用 routes 的 transforms。
 * set 會蓋掉訪客自己帶的同名標頭（文件原文），訪客偽造不了。值從 Vercel 的環境變數來，不進 repo（repo 是公開的）
 */
type Transform = {
  type: string;
  op: string;
  target: { key: string };
  args: string;
  env?: string[];
};
type RawConfig = {
  rewrites?: { source: string; destination: string }[];
  routes?: { src: string; dest?: string; transforms?: Transform[] }[];
};
const raw = JSON.parse(
  readFileSync(new URL("./vercel.json", import.meta.url), "utf8"),
) as RawConfig;

describe("vercel.json：/api 帶秘密標頭轉發到 Render（C5）", () => {
  const apiRoute = raw.routes?.find((route) => route.src.startsWith("/api/"));

  it("/api 的轉發在 routes 裡，目的地是 Render", () => {
    expect(apiRoute?.dest).toMatch(/^https:\/\/jwt-auth-demo-backend\.onrender\.com\/api\//);
  });

  it("用 set 加 x-origin-secret，值從環境變數 ORIGIN_SECRET 來（不寫死在檔案裡）", () => {
    const transform = apiRoute?.transforms?.find((t) => t.target.key === "x-origin-secret");
    expect(transform).toEqual({
      type: "request.headers",
      op: "set",
      target: { key: "x-origin-secret" },
      args: "$ORIGIN_SECRET",
      env: ["ORIGIN_SECRET"],
    });
  });

  it("rewrites 裡不能再有 /api：兩邊都對得上時誰先生效文件沒寫，留著可能變成不帶秘密的轉發", () => {
    expect(raw.rewrites?.some((rule) => rule.source.startsWith("/api"))).toBe(false);
  });
});
