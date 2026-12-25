# 实战：从创意到可交付作品

为 Luma 创作工作坊制作一张可编辑的海报和一个报名原型。若要交付能继续修改的网页源码，参阅[文件作品实战](../studio-file-works/)。

## 1. 准备工作台

[工作台](../studio-workspace/)的对话模型和图片服务分开配置。没有图片服务时，可用一张本地图片完成练习。API key 只填在设置里。

## 2. 建立项目并讨论方向

先让 Agent 确认设计方向。

```text
为 Luma 创作工作坊设计一张竖版活动海报。
主题是“把灵感变成作品”，面向初次尝试 AI 创作的人。
先讨论视觉方向，用问题卡确认缺少的关键需求，再生成素材。
标题和说明文字需要在画布上单独编辑。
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
把引用的标题向上移动一点，并提高字号。
保持主图、背景和说明文字不变。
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
为 Luma 创作工作坊制作桌面端报名页面，包含活动介绍、课程安排和报名表单。
先确认设计方向与图片策略，再生成交互原型。
表单仅用于演示，不连接真实报名服务。
```

UI 设计偏好可指定目标设备和设计规范。桌面默认视口为 1440×900，手机为 390×844。

生成后先预览布局与交互，检查产物卡是否已添加到画布。需要另一个方案时，引用原型并说明改动，例如“简化报名表单，保留活动介绍”，同时明确更新原作品还是创建独立方案。用卡片名称和版本菜单确认结果；预览历史版本不会自动切换画布中的版本。

![已生成的报名原型画布](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/JYxBQZPGSk0AAAAAQMAAAAgADuimAQFr/original)

> 已生成的报名原型画布

![报名原型产物卡上的版本号和已添加到画布状态](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PxNuSLR38E8AAAAAQJAAAAgADuimAQFr/original)

> 报名原型产物卡上的版本号和已添加到画布状态

导出 HTML 或 ZIP 后，检查解包后的页面和资源。原型的示例交互不代表已经连接业务后端。视觉稿和设计规范的不同用途见[UI 原型、视觉稿与设计规范](../studio-ui-design/)。

![原型选区导出的 HTML 与 ZIP 格式](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TrcxQp3-musAAAAAQGAAAAgADuimAQFr/original)

> 原型选区导出的 HTML 与 ZIP 格式

后续可继续[创作咨询](../studio-creative/)、[多窗口协作](../studio-collaboration/)；遇到问题查看[常见问题](../faq/)。
