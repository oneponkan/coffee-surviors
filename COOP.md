# 私人合作連線：第一階段（獨立房間）
## 目標與範圍
目標為自己架設、2～4 名信任的玩家共同遊玩。沿用 Python／aiohttp WebSocket、Docker Compose、PostgreSQL 帳號與 session；不新增執行期相依套件、不開放公開配對、跨服交易或大型多人系統。此階段是**原創的私人房間連線基礎與測試畫面**，不是原版遊戲副本，也不修改原版客戶端或素材、不重現其專有伺服器協定。若要整合既有第三方遊戲程式或素材，須先確認適用授權。
 
## 已實作
- `/coop`：使用既有本機帳號登入（請使用隔離測試帳號）、建立房間、取得隨機邀請碼、加入／離開、準備狀態、點擊畫面同步位置；房間最多 4 人，一帳號同時一條連線。
- `/ws-coop`：同源、使用既有未過期 session 驗證；帳號 ID／token 不發給其他玩家。服務端核定房間成員、隊長和座標範圍，只向同房成員廣播完整狀態。斷線或離開自動清除成員，隊長離開移交給下一人；空房自動刪除。
- 房間及測試座標僅存在記憶體，重啟後消失；沒有戰鬥、裝備、掉落或經驗值寫入。登入／登出仍使用原本 API，遵守原本 session 生命週期；WebSocket 僅在建立時驗證 session，不能視為公開服務的完整撤銷／防作弊機制。
- 正常遊戲服務仍綁 loopback，原 `/ws`、`/ws-run`、遊戲結算及資料庫 schema 均未改動。`coop-test` 是明確啟用的獨立測試服務，不提供遊戲 client／素材、存檔或註冊 API；登入回覆僅保留 token。兩個服務的房間各自獨立，不可跨 port 混用房間代碼。

## 驗收
在專案根目錄執行：
```sh
python scripts/test-coop.py
node --check coop-lobby.js
python -m py_compile coop.py standalone.py scripts/test-coop-ui.py
```
本次 Python 3.12／aiohttp 3.14：6 組真實 HTTP / WebSocket 測試通過（2–4 人房間、拒絕第 5 人、準備／座標同步、兩房隔離、離開／斷線／隊長移交、重新加入、錯誤 origin／token／重複帳號／非法操作拒絕、頁面／腳本、隔離服務不提供原遊戲與存檔 API）。測試以獨立測試身分替代資料庫查詢。第一次測試發現重複連線關閉握手在全域鎖內阻塞其他人；另發現 request cancellation 可中斷斷線清理，現兩者皆有回歸案例。Python／JS 語法與 Compose YAML 結構檢查通過。**這個環境沒有 Docker/PostgreSQL/Tailscale，也沒有能啟動的 Chromium**，故實際資料庫查詢、Compose 啟動、瀏覽器畫面、實體跨網路尚未驗證。可重跑 `python scripts/test-coop-ui.py`，需另備測試端 Playwright 及 Chromium（選填 `COOP_CHROMIUM` 指向可執行檔；不屬玩家執行期需求）。

## 手動測試（先在自己的電腦）
1. 保留原資料夾的 `.env` 與 Docker 的 `coffee-data` volume，正常啟動遊戲一次。只使用另外建立的測試帳號。
2. 在本分支的專案目錄執行 `docker compose --profile coop-test up -d --build --no-deps coop-test`（依賴既有已初始化的 db；不重啟 web 或 db）。
3. 開啟 `http://127.0.0.1:8791/coop`（若有設定 COFFEE_COOP_PORT 則用該值）。兩個不同測試帳號分別登入、建立／加入房間，測試準備、移動、離開。邀請碼只私下傳給朋友。
4. 驗證 `http://127.0.0.1:8791/`、`/api/save` 與原版遊戲路徑無法存取；主遊戲網址仍可運作。

## Tailscale 私人跨網路驗收（尚待實機）
只在確認 Tailnet 存取規則限定測試好友、端口未使用且上述本機驗收成功後：
```powershell
tailscale serve status
tailscale ip -4
tailscale serve --tcp=8791 tcp://127.0.0.1:8791
```
參考 [Tailscale Serve 官方 CLI 文件](https://tailscale.com/docs/reference/tailscale-cli/serve#use-a-tcp-forwarder)。保持這個視窗開啟。請獲准存取該 port 的另一台裝置，使用另一個測試帳號進 `http://<主機的 Tailscale IP>:8791/coop`。主機也進同一個測試服務，建立房間、加入、移動、準備、離線、重連；記錄網路延遲和錯誤。所有流量都限 Tailnet，不使用 Funnel，不開路由器或公開資料庫 port。原始 TCP 轉送保留 HTTP Host/Origin，不需要信任外部轉送 header。這只是短期私人網路測試，不是公開服務安全設計。
結束時 Ctrl+C 關閉前景 Serve，確認 `tailscale serve status`；若設定仍在，僅關閉本次 port：`tailscale serve --tcp=8791 off`，不要 reset 其他服務。再 `docker compose --profile coop-test stop coop-test`。不執行 `docker compose down -v`。

## 後續切片與不變條件
1. **先確認本機 Docker 真帳號路徑和跨網路 2–4 人房間**：全部登入、同步、隔離、斷線清理；原遊戲正常，不會發放物品。
2. 在有授權的遊戲程式／素材（或自行設計的原創遊戲）接上獨立的合作副本；先做兩玩家共同進場與時間、怪物和技能一致，再擴大到四人。先採隊長協調／簡化同步作為信任好友測試，獎勵與持久化必須由伺服器核定。
3. 完成共同結算、不重複發獎、斷線重試與戰鬥隊長移交，再宣稱可實際合作刷副本。公開配對、交易、大型服務不在範圍。
 
回復：停止 `coop-test` 並關閉其 Tailscale Serve，切回原本 master 和重建 web；此功能無 DB schema 遷移，不需還原或清除玩家存檔。此階段尚未合併、實際部署或接通遊戲戰鬥。
