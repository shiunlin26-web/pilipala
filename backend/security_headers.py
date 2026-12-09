"""【修正 2026-12】API（JSON）回應的安全標頭，OWASP REST Security Cheat Sheet「Security Headers」

原本靠 frontend/vercel.json 的 headers 套上；C5 把 /api 的轉發搬到 routes 之後，Vercel 不再把那些標頭加到 /api 的回應。
後端自己加，不管前面是 Vercel、compose 還是別的代理都有。三個地方用：一般回應（main.py 的 log_requests）、
500（main.py 的 unhandled_error，在最外層，不經過 log_requests）、403（origin_secret.py，也在最外層）。
只給 JSON 用：/docs 這種 HTML 頁面要載 JS、跑 inline script，套上 default-src 'none' 會變空白頁。
"""

API_SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",  # 不准瀏覽器把 JSON 猜成別的型別（例如當成 HTML 執行）
    "X-Frame-Options": "DENY",  # 不准被嵌進別人的網頁（舊瀏覽器看這個，新的看 CSP 的 frame-ancestors）
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",  # JSON 不需要載入任何東西
    "Referrer-Policy": "no-referrer",
}
