# 實戰：從創意到可交付作品

為 Luma 創作工作坊製作一張可編輯的海報和一個報名原型。若要交付能繼續修改的網頁原始碼，參閱[檔案作品實戰](../studio-file-works/)。

## 1. 準備工作臺

[工作臺](../studio-workspace/)的對話模型和圖片服務分開配置。沒有圖片服務時，可用一張本地圖片完成練習。API key 只填在設定裡。

## 2. 建立專案並討論方向

先讓 Agent 確認設計方向。

```text
為 Luma 創作工作坊設計一張豎版活動海報。
主題是“把靈感變成作品”，面向初次嘗試 AI 創作的人。
先討論視覺方向，用問題卡確認缺少的關鍵需求，再生成素材。
標題和說明文字需要在畫布上單獨編輯。
```

主视觉、标题和说明应是三个独立元素。文字一旦画进位图，就无法作为文字图层单独编辑。

## 3. 补充并确认创作需求

例如，要求一张明亮的竖版主图，上方留出标题空间，图片内不含文字。生成前核对数量和必须保留的文案。需求明确时 Agent 可直接执行，若要先[审阅方案](../studio-creative/)，请在请求里说明。

![海报创作问题卡中的视觉方向、自定义答案、文案和数量字段](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/6tJBToldlOcAAAAAQSAAAAgADuimAQFr/original)

> 海报创作问题卡中的视觉方向、自定义答案、文案和数量字段

## 4. 将结果变成可编辑画面

生成后先检查素材卡和画布。主视觉已出现在画布时无需再次添加；尚未添加时，将图片拖到画布。生成成功、添加到画布和保存成功是三个不同状态。

把标题和说明放在主图上方。若文字被图片挡住，先检查[图层顺序](../canvas-editing/)。

![对话中的主视觉素材卡和生成结果](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PcpvSYmDfR4AAAAAQUAAAAgADuimAQFr/original)

> 对话中的主视觉素材卡和生成结果

![画布中选中的独立标题、主视觉和底部说明文字](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/Y1E8R6sPbcEAAAAAQlAAAAgADuimAQFr/original)

> 画布中选中的独立标题、主视觉和底部说明文字

标题出现独立选框和文字工具栏，说明它是可单独编辑的文字元素；主视觉仍是一张图片。

把标题作为引用发给 Agent，限定修改范围。

```text
把引用的標題向上移動一點，並提高字號。
保持主圖、背景和說明文字不變。
```

无需确认的修改会自动生效。需要[审阅](../agent-proposals/)时，核对提案是否只涉及标题。

![选中标题后出现的添加到对话工具栏](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/dsbhTaEBJ-0AAAAAQKAAAAgADuimAQFr/original)

> 选中标题后出现的添加到对话工具栏

![输入框中的文字元素引用标签](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/6N_SQ5afpKQAAAAAQDAAAAgADuimAQFr/original)

> 输入框中的文字元素引用标签

图片可通过选中后的工具栏裁剪；扩图需要支持该能力的图片服务，操作前检查设置和扩展区域。撤销画布操作不会撤销已经发出的媒体生成请求。详见[媒体生成与素材复用](../studio-media/)。

## 5. 检查同步与导出海报

多个窗口共享画布内容，选区、缩放和撤销记录各自独立。

关闭或刷新前，检查标题栏保存状态。若显示重连或保存失败，保持页面打开并处理提示；未同步的编辑不能靠刷新保留。

选择要交付的内容，打开“导出选区”。选择图片格式与尺寸，多张图片按需要分别或合并导出；下载后打开文件检查清晰度和构图。项目保存保留可继续编辑的状态，图片导出生成交付文件。详见[保存、恢复与导出](../studio-delivery/)。

![海报图片选区显示 PNG、JPEG、WEBP 和尺寸设置](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/dEi1TqJKYGIAAAAAQIAAAAgADuimAQFr/original)

> 海报图片选区显示 PNG、JPEG、WEBP 和尺寸设置

![同一项目在两个画布窗口中打开，视口缩放各自独立](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tatbTLACbYMAAAAAQMAAAAgADuimAQFr/original)

> 同一项目在两个画布窗口中打开，视口缩放各自独立

## 6. 为同一活动制作报名原型

在同一项目中新建对话，先用通用 Agent 讨论需求：

```text
為 Luma 創作工作坊製作桌面端報名頁面，包含活動介紹、課程安排和報名表單。
先確認設計方向與圖片策略，再生成互動原型。
表單僅用於演示，不連線真實報名服務。
```

UI 設計偏好可指定目標裝置和設計規範。桌面預設視口為 1440×900，手機為 390×844。

生成後先預覽佈局與互動，檢查產物卡是否已新增到畫布。需要另一個方案時，引用原型並說明改動，例如“簡化報名表單，保留活動介紹”，同時明確更新原作品還是建立獨立方案。用卡片名稱和版本選單確認結果；預覽歷史版本不會自動切換畫布中的版本。

![已生成的報名原型畫布](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/JYxBQZPGSk0AAAAAQMAAAAgADuimAQFr/original)

> 已生成的報名原型畫布

![報名原型產物卡上的版本號和已新增到畫布狀態](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PxNuSLR38E8AAAAAQJAAAAgADuimAQFr/original)

> 報名原型產物卡上的版本號和已新增到畫布狀態

匯出 HTML 或 ZIP 後，檢查解包後的頁面和資源。原型的示例互動不代表已經連線業務後端。視覺稿和設計規範的不同用途見[UI 原型、視覺稿與設計規範](../studio-ui-design/)。

![原型選區匯出的 HTML 與 ZIP 格式](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TrcxQp3-musAAAAAQGAAAAgADuimAQFr/original)

> 原型選區匯出的 HTML 與 ZIP 格式

後續可繼續[創作諮詢](../studio-creative/)、[多視窗協作](../studio-collaboration/)；遇到問題檢視[常見問題](../faq/)。
