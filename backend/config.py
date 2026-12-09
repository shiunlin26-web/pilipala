"""集中管理所有設定（從 jwt-auth-demo 搬，只留第 2 課用得到的）

好處：
1. 一眼看到這個專案有哪些設定、預設值是什麼
2. 型別自動轉換：.env 裡都是字串，這裡會自動轉成 bool 等型別
3. 啟動時就檢查：必填的沒填、格式不對，後端直接起不來（fail fast），不會等到有人用時才 500

JWT、cookie、限流的設定到那一課再加。
"""

from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # 去讀 backend/.env（用 config.py 所在的資料夾定位，從哪個目錄啟動都找得到）。
    # 欄位名稱不分大小寫：.env 裡寫 DATABASE_URL，這裡用 database_url 就能對上
    model_config = SettingsConfigDict(
        env_file=Path(__file__).parent / ".env",
        extra="ignore",  # .env 裡有這裡沒定義的變數時忽略，不要報錯
        # 設定錯誤時，錯誤訊息不附上輸入值：不然資料庫密碼會跟著錯誤訊息印進 Render 的 Logs
        hide_input_in_errors=True,
    )

    # ---- 必填（沒有預設值，沒設就啟動失敗）----
    database_url: str

    # 跑在哪裡。沒設就當成 production：預設要是安全的那一邊（fail closed）。
    # 本機、CI 明確設 development；正式環境（render.yaml）設 production
    environment: Literal["development", "production"] = "production"

    # ---- 選填（有預設值）----
    # 跑測試用的資料庫。測試會清空資料表，一定要和 DATABASE_URL 不同！只有跑 pytest 才需要
    test_database_url: str | None = None
    # 是否把每一句 SQL 印在終端機。學習時可以打開看，平常關掉
    db_echo: bool = False
    # log 等級：DEBUG / INFO / WARNING / ERROR
    log_level: str = "INFO"
    # log 要不要輸出成 JSON（一行一筆、機器好讀）。本機看文字比較舒服，正式環境用 JSON
    log_json: bool = False
    # 目前跑的是哪個 commit。Render 會自動注入 RENDER_GIT_COMMIT，/api/health 會回傳它，
    # 讓你一眼確認「線上跑的是不是我剛推的那版」
    app_version: str | None = Field(
        default=None, validation_alias=AliasChoices("APP_VERSION", "RENDER_GIT_COMMIT")
    )

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


# 整個專案共用這一個 settings 物件：from config import settings
# 建立的當下就會讀 .env 並驗證，有錯就直接丟例外 → 後端啟動失敗
# pyright 看不懂「必填欄位從環境變數來」，會以為少傳參數，這一行關掉它的檢查
settings = Settings()  # pyright: ignore[reportCallIssue]
