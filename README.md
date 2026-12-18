# 手勢相簿

用攝影機手勢瀏覽照片，或切換到表情偵測。桌面左側為鏡像攝影機預覽，右側為相簿。窄螢幕會改為上下排列。Flask 提供網頁和圖片，手勢與表情模型都在瀏覽器內執行，攝影機影像保留在裝置上。即使未開啟攝影機，仍可使用按鈕和縮圖選擇照片。

## 規劃流程

1. 用 Flask 建立相簿首頁和健康檢查，載入四張範例圖片。
2. 建立攝影機與相簿介面，讓首尾、左右切換按鈕和手勢共用換圖邏輯。
3. 取得攝影機權限後載入目前模式的模型。MediaPipe 偵測手部關鍵點及臉部動作，Human 提供開心的分類結果。
4. 從鏡像畫面判斷手掌滑動方向，對食指與小指手勢加入短暫停留判斷，避免連續觸發。
5. 在本機檢查換圖、攝影機開關和權限提示，再用 `render.yaml` 建立 Render Web Service，透過 HTTPS 驗證實機手勢。

## 安裝套件

建議使用 Python 3.12，與 Render 的 `.python-version` 相同。專案支援 Python 3.12 以上版本。

| 套件 | 版本 | 用途 |
| --- | --- | --- |
| Flask | `3.1.3` | 提供網頁、圖片與健康檢查 |
| Gunicorn | `27.0.1` | 在 Render 上啟動 Flask，Windows 會略過此套件 |
| `@mediapipe/tasks-vision` | `0.10.32` | 由瀏覽器從 jsDelivr 載入 JavaScript 與 WASM。手部與臉部模型由 Google 取得 |
| `@vladmandic/human` | `3.3.6` | 由瀏覽器從 jsDelivr 載入套件及人臉、表情模型 |

Python 清單見 [requirements.txt](requirements.txt)。相簿不需安裝 Node.js。首次啟用各偵測模式時，瀏覽器會下載對應套件和模型。

### Windows PowerShell 本機啟動

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe main.py
```

在瀏覽器開啟 `http://localhost:5000`，按「開啟攝影機」，並允許網站使用攝影機。部署後請用 Render 提供的 HTTPS 網址。瀏覽器對攝影機有安全來源限制，可參考 [MDN 攝影機權限文件](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)。

## 手勢操作

| 手勢 | 動作 |
| --- | --- |
| 張開手掌，往預覽畫面左側滑 | 上一張 |
| 張開手掌，往預覽畫面右側滑 | 下一張 |
| 伸出食指，其餘三指彎曲，停留約 0.3 秒 | 第一張 |
| 伸出小指，其餘三指彎曲，停留約 0.3 秒 | 最後一張 |
| 握拳，停留約 0.3 秒 | 照片變為半透明，鬆開手或移出鏡頭後恢復 |
| 拇指和食指指尖相碰，其餘三指伸直，停留約 0.3 秒 | 上下翻轉目前照片，放開手勢後可再做一次翻回。換圖時會恢復正常方向 |

讓單手完整出現在畫面內。持續維持同一指勢只會觸發一次，放下後可以再做一次。相簿支援循環切換，最後一張再往下一張會回到第一張，第一張再往上一張會回到最後一張。若權限遭拒，請在瀏覽器的網站設定中允許攝影機。若模型載入失敗，確認網路可連到 jsDelivr 和 Google 後重新整理頁面。

## 表情偵測

按「表情偵測」，讓一張臉正面朝向鏡頭。選「全部」可查看三種判定，也可只查看其中一項。

| 表情項目 | 操作 |
| --- | --- |
| 開心 | 對鏡頭微笑 |
| 難過 | 把嘴唇往前嘟起 |
| 生氣 | 把兩邊眉毛一起往下皺 |

嘟嘴和皺眉同時達到門檻時，採用特徵分數較高的一項。若兩者皆未達門檻，則查看 Human 的開心分類結果。按「手勢偵測」可繼續用手勢操作相簿，切換模式時會沿用已開啟的攝影機。 [MediaPipe Face Landmarker 文件](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)

## 規劃部署到 Render

1. 將專案推送到 Render 可連線的 Git 儲存庫，包含 `src/` 內的模板、程式及圖片。
2. 在 Render 選擇 **New → Blueprint** 並連接儲存庫。根目錄的 [`render.yaml`](render.yaml) 設定了一個 Python Web Service。
3. 若手動建立 **Web Service**，使用下列設定。 [Render Flask 部署指南](https://render.com/docs/deploy-flask)

   | 設定 | 值 |
   | --- | --- |
   | Runtime | Python |
   | Build Command | `pip install -r requirements.txt` |
   | Start Command | `gunicorn --bind 0.0.0.0:$PORT main:app` |
   | Health Check Path | `/healthz` |

4. 部署完成後，透過 HTTPS 開啟首頁，測試按鈕、相機授權、手勢與表情模式。`/healthz` 會回傳 `{"status":"ok"}`。

## 檔案與範例圖片

- [`main.py`](main.py) 提供本機及 Render 啟動入口。
- [`src/_20261218_pro/__init__.py`](src/_20261218_pro/__init__.py) 定義 Flask 路由與圖片清單。更換圖片時，將檔案放入 `src/_20261218_pro/static/images/`，再依播放順序更新 `PHOTOS`。
- [`index.html`](src/_20261218_pro/templates/index.html) 和 [`styles.css`](src/_20261218_pro/static/styles.css) 定義繁體中文介面。
- [`app.mjs`](src/_20261218_pro/static/app.mjs) 處理攝影機、MediaPipe 與圖片切換。[`gestures.mjs`](src/_20261218_pro/static/gestures.mjs) 判斷手勢。 [MediaPipe Hand Landmarker 網頁文件](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web)
- [`expressions.mjs`](src/_20261218_pro/static/expressions.mjs) 載入臉部特徵和表情模型，判斷嘟嘴、皺眉與開心。

範例照片依 [Unsplash 授權](https://unsplash.com/license)使用。

- `aurora.jpg` 由 [Olivier Bergeron](https://unsplash.com/photos/green-aurora-borealis-over-gray-and-black-mountain-lECpNlHEy4U) 拍攝。
- `lake.jpg` 由 [Micah & Sammie Chaffin](https://unsplash.com/photos/a-beautiful-mountain-lake-with-dock-zWTmywY3nyg) 拍攝。
- `desert.jpg` 由 [Line W](https://unsplash.com/photos/a-desert-landscape-with-sand-dunes-and-trees-q131pxQY8uI) 拍攝。
- `coast.jpg` 由 [Ars M](https://unsplash.com/photos/misty-coastal-cliffs-overlooking-the-ocean-waves-AoNkf6YKYXs) 拍攝。
