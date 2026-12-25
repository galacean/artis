# 术语表

- **Artis**：运行于浏览器中的画布编辑运行时。
- **SceneArtis**：以 Galacean Effects 场景为数据源的 Artis 模式，可用于场景和尺寸视图工作流。
- **Galacean Effects**：为 Artis 提供实时渲染和场景运行能力的底层框架。
- **宿主产品**：集成 Artis 的创作应用，负责提供具体界面、功能范围和数据保存方式。
- **Agent Studio**：仓库 `apps` 下的 AI Native 创作工作台，组合了画布、Agent 对话、UI 设计和媒体生成。
- **Canvas Bridge**：Agent SDK 中连接 Agent 与 Artis 画布的受控接口；用户操作流程见[Artis 与 Agent 融合](../agent-collaboration/)，开发接入见[开发者文档](../developer-overview/)。
- **提案（proposal）**：Agent 请求执行的一组画布操作。提案通过校验不代表已经应用，需按产品策略自动执行或等待人工确认。
- **画布版本**：标识提案创建时依据的画布状态。画布版本变化后，旧提案过期，需基于最新状态重新生成。
- **UI 产物**：UI 设计流程生成的交互原型、视觉稿或设计规范。生成、预览和添加到画布是不同步骤。

集成宿主可自定义功能名称和开放范围；本术语表统一使用 Artis 与 Agent Studio 的术语。宿主专属的按钮名称和操作定义见该产品手册。

- **共享画布**：Agent Studio 同一项目在多个窗口间同步的元素与编辑状态；选区和视口仍属于各窗口。操作流程见[多窗口画布协作](../studio-collaboration/)。

- **创作需求（CreativeBrief）**：记录本轮创作目标、约束与来源的结构化信息；开发语义见[架构说明](../developer-ai-native-architecture/)。
- **交互卡（Interaction）**：收集需求或确认计划的产品界面；已提交卡片与当前待处理卡片有不同状态。
- **执行回执（receipt）**：画布执行返回的结果，描述状态、受影响元素和快照；模型文字不能代替回执。
- **挂载版本**：当前实际用于画布的 UI 产物版本，可能不同于正在预览的历史版本。
