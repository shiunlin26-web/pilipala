"""後端的進入點：建立 FastAPI app、掛上 middleware 和路由（從 jwt-auth-demo 搬，只留第 2 課用得到的）"""

import logging
import re
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlmodel.ext.asyncio.session import AsyncSession

from config import settings
from database import engine, get_session
from logging_config import setup_logging
from security_headers import API_SECURITY_HEADERS

# log 設定要在最前面做，之後所有 logger 都會用同一個格式
setup_logging(level=settings.log_level, json_output=settings.log_json)
logger = logging.getLogger("app")


# lifespan：yield 之前是啟動時做的事，之後是關機時做的事。
# 關機時把連線池的連線好好關掉：沒有這段，部署換版時連線會被硬切，
# 資料庫那邊留下一堆「對方消失」的連線，免費方案的連線數上限很小，累積幾次就連不上
@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    await engine.dispose()


# 正式環境不提供 /docs、/redoc、/openapi.json：它們列出每個端點和欄位，等於把攻擊面的地圖送出去。
# 本機開發照樣有（http://localhost:8000/docs）
app = FastAPI(
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)


def unhandled_error(request: Request, exc: Exception) -> Response:
    """沒接住的例外（500）也回 JSON 並帶 X-Request-ID

    沒有這個 handler 時，最外層回純文字 "Internal Server Error"，使用者手上沒有 id 可以回報。
    內容只有固定一句，不洩漏例外細節；traceback 由下面的 log_requests 記
    """
    headers = {"Cache-Control": "no-store", **API_SECURITY_HEADERS}
    request_id = getattr(request.state, "request_id", None)
    if request_id:
        headers["X-Request-ID"] = request_id
    return JSONResponse(
        status_code=500, content={"detail": "Internal Server Error"}, headers=headers
    )


app.add_exception_handler(Exception, unhandled_error)

# 用戶端帶來的 X-Request-ID 要符合這個格式才沿用（英數字和 - _ . :，最多 64 字），
# 不然很長的字串、換行都會直接寫進 log；不合格就自己產生一個
_REQUEST_ID_PATTERN = re.compile(r"[A-Za-z0-9._:-]{1,64}")


def _request_id_from(request: Request) -> str:
    incoming = request.headers.get("X-Request-ID", "")
    if _REQUEST_ID_PATTERN.fullmatch(incoming):
        return incoming
    return uuid.uuid4().hex[:12]


# middleware：每個請求進來、回應出去都會經過的一層。這裡做三件事：
# 1. 給每個請求一個 request id，放進回應的 X-Request-ID。使用者回報出錯時，拿這個 id 就能在 log 找到那一筆
# 2. 每個請求記一行 log：方法、路徑、狀態碼、耗時
# 3. 沒被接住的例外在這裡記下 traceback 再往外丟，不會出現「500 但 log 什麼都沒有」
@app.middleware("http")
async def log_requests(request: Request, call_next):
    request_id = _request_id_from(request)
    # 放進 request.state：500 的 handler（unhandled_error）要用它補上 X-Request-ID
    request.state.request_id = request_id
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        extra = {
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "duration_ms": round((time.perf_counter() - start) * 1000, 1),
        }
        logger.exception("request failed", extra=extra)
        raise
    response.headers["X-Request-ID"] = request_id
    # API 的回應一律不准快取：瀏覽器、CDN、公司的 proxy 都可能把 GET 的回應存起來，
    # 之後 /api/me 被存起來就會把 A 的資料給 B
    response.headers.setdefault("Cache-Control", "no-store")
    # API 回應自己帶安全標頭（security_headers.py）。只加在 /api 底下：/docs 是 HTML，套上會變空白頁
    if request.url.path.startswith("/api/"):
        for name, value in API_SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
    extra = {
        "request_id": request_id,
        "method": request.method,
        "path": request.url.path,
        "status": response.status_code,
        "duration_ms": round((time.perf_counter() - start) * 1000, 1),
    }
    logger.info("request", extra=extra)
    return response


# 所有 API 統一掛在 /api 底下。
# 正式環境前端在 Vercel、後端在 Render，是兩個不同的網站。前端只打「自己網域的 /api/...」，
# 由 Vercel 把 /api/* 轉發到 Render（frontend/vercel.json），瀏覽器就以為前後端是同一個網站，
# 之後放在 cookie 裡的換證票才帶得上。本機開發也一樣：Vite 把 /api/* 轉到 localhost:8000。
# 後端所有路徑都加上 /api，轉發時就不用改寫路徑，本機和正式環境長得一模一樣
api = APIRouter(prefix="/api")


@api.get("/ping")
async def ping():
    """liveness：「程式活著嗎」。不碰資料庫，永遠很快。Render 的 health check 打這個"""
    return {"message": "pong"}


@api.get("/health")
async def health(session: AsyncSession = Depends(get_session)):
    """readiness：「能正常服務嗎」。會真的查一次資料庫，給人和監控工具看

    回傳 status（ok / degraded）、db（連得到資料庫嗎）、migration（資料庫目前的遷移版本）、
    version（目前跑的 commit）。
    Render 的 health check 不用這個：資料庫短暫斷線時程式其實沒壞，用它會讓平台以為程式壞了而一直重啟
    """
    db_status = "ok"
    migration = None
    try:
        conn = await session.connection()
        await conn.execute(text("SELECT 1"))
        try:
            result = await conn.execute(text("SELECT version_num FROM alembic_version"))
            migration = result.scalar_one_or_none()
        except Exception:
            # 測試環境用 create_all 建表，沒有 alembic_version 這張表，不算錯
            await session.rollback()
            migration = "unknown"
    except Exception:
        logger.exception("health check: database unreachable")
        db_status = "error"

    body = {
        "status": "ok" if db_status == "ok" else "degraded",
        "db": db_status,
        "migration": migration,
        "version": settings.app_version,
    }
    # 不能服務就回 503：監控工具只看狀態碼，一律回 200 的話資料庫斷了也被當成「能服務」
    if db_status != "ok":
        return JSONResponse(status_code=503, content=body)
    return body


app.include_router(api)
