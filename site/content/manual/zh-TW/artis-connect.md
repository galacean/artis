# 用 Artis Connect 連線本機 Agent

配對後，Studio 可以訪問本機專案並啟動任務。只與信任的網站配對。專案和檔案儲存在本機，Agent 可能將提示詞和相關檔案傳送給模型服務，並使用你的賬戶額度。

## 第一次連線

1. 在終端執行 `node -v`，確認版本為 24 或更高。如果你用 nvm 管理 Node.js，可以先執行 `nvm use 24`。確認能在同一個終端使用已登入的 Agent。
2. 開啟 Artis App，點選「複製命令」。官方網站的 npm 正式版使用 `npx @galacean/artis-connect`。若有 `@beta`、`@alpha` 或 `--app-url`，請保留版本標籤、完整網址和引號，才能連上目前的網站。
3. 根據命令開頭選擇執行位置。執行後保持終端開啟，在自動開啟的新標籤頁中核對站點地址，再按瀏覽器提示允許訪問本機網路。

| 命令開頭 | 在哪裡執行 |
| --- | --- |
| `pnpm app:connect` | 在 Artis 原始碼倉庫根目錄執行。需要 pnpm 10+。首次使用先執行 `pnpm install --frozen-lockfile`，缺少構建產物時命令會自動構建，無需全域性連結。 |
| `npx` | 可在任何目錄執行，無需下載原始碼或全域安裝 Artis。首次執行時，npm 可能會詢問是否下載，請核對套件名稱後確認。 |

若目前專案安裝了舊版 Connect，可在空目錄執行，或用 `npx @galacean/artis-connect@latest` 指定正式版。自架網站請保留 `--app-url`。

### 找不到 npx 時如何連線 · `npx: command not found`

若 `node -v` 顯示版本 24 或更新版本，且 `npm -v` 能顯示版本號，只要將複製的命令開頭的 `npx` 換成 `npm exec --`。官方正式版可直接執行下列命令。

```sh
npm exec -- @galacean/artis-connect
```

請保留雙連字號 `--`，讓 npm 將參數傳給 Connect。使用測試版或自架網站時，請保留版本標籤、`--app-url` 和完整網址及引號。

若 Node.js 版本過舊或找不到 npm，請[安裝 Node.js 24 或更新版本](https://nodejs.org/en/download)，重新開啟終端機，執行 `node -v` 和 `npx --version`。

## 用一次真實修改檢查連線

首頁的模擬對話和範例畫布只在首頁顯示。點選「用我的 Agent 試試」會開啟 Studio，由你輸入第一則要求。

在新專案中附上一張圖片，送出「把附件放到畫布上當主圖，再加上綠色標題『春天』」。完成後重新整理頁面，確認主圖和標題還在，並試著分別移動它們。

要驗證[換圖確認](../agent-proposals/)，附上一張圖片並要求“用附件替換主圖，保留位置和角度”。接受後應能看到新圖，圖層數不變。拒絕後應保留原圖。

## 儲存、備份與移轉專案

Connect 首次啟動會自動建立資料目錄。終端機的 `Project data directory` 會顯示實際路徑。`--data-dir` 優先於環境變數 `ARTIS_CONNECT_DATA_DIR`。兩者都未設定時，直接執行 CLI 會使用下列目錄。

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

Linux 未設定 `XDG_DATA_HOME` 時使用 `~/.local/share/artis`。清除 npm 快取不會刪除預設目錄裡的專案。

備份前，在啟動 Connect 的終端機按 Ctrl+C，等待服務停止。將整個資料目錄複製到安全的位置。還原或移轉時，將備份複製到新目錄，在原命令末尾加上 `--data-dir "/path/to/restored-copy"`，並換成新目錄的實際路徑。確認專案及素材都完整前，請保留原目錄。

### Connect 無法開啟資料時

若 Connect 辨識出支援的開發版資料，終端機會顯示目錄和專案數。輸入 `y` 後，舊資料會移至同層的備份目錄並顯示路徑。新工作空間不會匯入舊專案。按 Enter 或 Ctrl+C 可取消並保留原資料。

使用 `--json` 或非互動式終端機時不會自動備份。若想另外試用，請在命令後加上 `--data-dir "./artis-new"`，指定新的空目錄。若無法辨識資料版本，請檢查更新或使用建立資料的版本。備份可能包含認證資訊，請妥善保管。

## 斷開和重連

- **找不到專案**時，核對終端中的 `Project data directory`，重啟時沿用相同的 `--data-dir`。在原終端按 Ctrl+C 停止服務會保留已儲存的專案。
- **沒有自動開啟網頁**時，使用終端中的配對連結。連結僅可用一次，5 分鐘後過期，請勿分享。瀏覽器授權預設持續 8 小時，服務停止後失效。重新執行命令可獲取新連結。
- **找不到 Agent** 時，檢查本機安裝和登入狀態，再到“設定 → 模型與提供商”重新檢測。
