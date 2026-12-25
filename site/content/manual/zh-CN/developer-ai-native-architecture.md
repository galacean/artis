# AI Native 创作基础设施架构

Artis + Agent 将自然语言创作和直接编辑连接到同一份作品：Agent 读取画布上下文，提出受控操作或启动生成工作流；创作者检查结果后继续编辑，并将新的状态交给下一轮创作。它适合成为 AI Native 创意产品的基础设施，承载从需求、生成到可编辑交付的持续过程。

这里的基础设施由多个可组合层次构成。公开 Artis 和 Agent SDK 可以独立接入；`apps` 中的 Studio 是这些层次组成完整产品的参考实现。

## 分层与职责

![Artis、宿主产品、Agent 服务、Canvas Bridge 与画布的职责和连接](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/V0I9RqLsNqcAAAAAQEAAAAgADuimAQFr/original)

> Artis、宿主产品、Agent 服务、Canvas Bridge 与画布的职责和连接

宿主产品连接创作者、Agent 服务和 Canvas Bridge；项目状态由宿主管理。画布通过 Bridge 暴露受限能力，模型和媒体服务由 Agent 工作流按任务调用。

| 层次 | 提供的能力 | 接入边界 |
| --- | --- | --- |
| Galacean Effects | 实时渲染、场景和资源运行 | 不承担宿主业务授权或项目管理 |
| `@galacean/artis` | 元素、交互、命令、选区、历史和截图 | 不依赖 Agent，不保存模型凭据或 Agent 权限策略 |
| `@galacean/artis-agent-sdk` | JSON-safe Canvas 协议、快照、变化订阅、校验和命令执行 | 不包含 Studio REST/SSE、数据库或媒体 API |
| 宿主产品与 Agent 服务 | 模型通信、确认策略、结果展示、任务与数据持久化 | 可使用自有后端；需要自行接好用户决策和执行回执 |
| Agent Studio | Web、本机 daemon、咨询、UI/媒体、项目与多窗口协作 | 仓库内应用参考实现，其内部协议不属于公开 SDK |

## 让作品成为持续创作的上下文

单次生成通常只交付一份输出。Artis 保留画布上的元素、层级、文字、资源和选区，让后续需求可以指向作品中的对象，例如“只修改选中的标题，保留背景”。

Bridge 将画布转换为版本化快照，暴露实际可调用命令、只读状态和操作限制。变化订阅用于通知宿主更新上下文；发送任务前仍应读取最新快照。模型得到的是宿主提供的受限数据，不是浏览器和项目的任意访问权。

编辑粒度由产物决定：独立文字与业务元素可分别修改，HTML 原型有自己的版本和编辑路径；位图内部对象不会仅因加入画布就变成结构化元素。

## 从模型意图到可检查的执行

![画布快照、Agent 提案、校验、用户决策、执行与回执的闭环](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/qTSgQ40vcH0AAAAAQDAAAAgADuimAQFr/original)

> 画布快照、Agent 提案、校验、用户决策、执行与回执的闭环

典型闭环如下：

1. 宿主取得当前快照和用户目标，调用自有 Agent。
2. Agent 返回结构化 `CanvasCommandProposal`。
3. 宿主解析响应，Bridge 检查命令、参数、目标、资源策略和画布版本。
4. 宿主按校验结果展示必要的确认；无需确认的操作可按产品策略自动执行。
5. Bridge 执行后返回 `CanvasCommandResult`，宿主记录结果并交回 Agent。
6. 新的画布状态进入下一轮对话；执行失败、过期或部分恢复也有明确处理路径。

`valid` 表示当前校验通过，不代表用户已授权、不代表执行成功，也不代表项目已持久化。Bridge 不会替宿主弹出确认界面；调用 `execute()` 前，宿主必须完成需要的决策。

命令权限来自 SDK/宿主 metadata 与 Artis 已注册命令的交集。只注册命令工厂不会开放 Agent 权限；模型生成的 `risk` 或确认字段不能降低宿主策略。见[Canvas Bridge](../canvas-agent/)。

## 把需求确认与生成分开

Studio 用 CreativeBrief 记录需求及其来源，用交互卡收集信息和确认计划。当前结构化场景为 UI 设计与图片；通用字段或媒体类型的存在不意味着每种媒体都有相同的咨询适配。

提问后运行进入 `suspended`，等待持久化的用户答案。用户答案与当前 brief/interaction 版本关联，需求保存内容 hash 和事实来源；服务侧据此判断执行就绪状态并传递对应创作上下文。模型声明的“已确认”不能代替真实用户答案或直接操作。UI 快捷任务和画布扩图按宿主接收到的明确操作进入直接执行路径。当前交互请求为 collect，用户提交答案后可能继续收集或执行，并非固定 collect→confirm 两种卡片。

提交使用版本条件更新，continuation outbox 将已提交答案衔接到后续运行。它解决应用内部交互与续跑的一致性，不保证所有外部 Provider 都支持幂等、退款或取消。详见[完整 Studio 接入](../developer-studio-integration/)。

## 几种版本各自保护什么

| 标识 | 作用范围 | 宿主处理 |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Bridge 快照与提案 | 过期后基于新快照重新生成提案 |
| Studio `canvasVersion` / content hash | 项目共享画布提交 | 检查共享状态，处理条件提交冲突 |
| interaction/brief version 与 hash | 问题、需求与生成授权 | 旧卡片不能确认新计划，重复提交需去重 |
| artifact revision | UI 生成产物历史 | 区分当前预览与画布挂载版本 |

Bridge 的 proposal 回执缓存是有界的实例内机制。跨页面、跨进程和跨重启的业务去重、执行记录与持久化由宿主实现，不应声称 SDK 自动提供永久 exactly-once 执行。

## 人工编辑与协作如何共存

Studio 使用 Yjs 同步同一项目的画布编辑，视口和选区保持本地状态，撤销按发起窗口记录。Agent 修改还需经过版本和内容检查，不能因为协作文档可合并就忽略提案的基准。

部分同步命令可以合并为 2–4 步的可撤销原子计划，但这不是跨模型、媒体、数据库的全局事务。执行失败时须检查回执中的 snapshot、持久变化和恢复状态，不能一律假设零副作用。

当前 Studio 演示的是同一本机服务下的多窗口协作。公网多人产品仍需身份、权限、租户隔离、资源存储和部署设计。

## 组合与扩展

| 产品目标 | 接入内容 | 可继续扩展 |
| --- | --- | --- |
| 加入可编辑画布 | Artis 与宿主工具 UI | 元素编辑器、场景、资源和导出 |
| 让现有 Agent 操作画布 | 公开协议、Bridge、自有通信和确认 UI | 命令 metadata、上下文裁剪、宿主工作流 |
| 构建完整创意工作台 | 参考 Web/daemon、项目与领域服务 | runtime、Provider、咨询场景、产物和持久化 |

这套组合的价值在于把生成、编辑、决策和状态衔接做成可以分别接入的机制。模型、产品界面和业务工作流可以演进，画布执行仍保有明确的对象、策略和回执边界。开始实践请看[开发者导览](../developer-overview/)和[自有 Agent 接入教程](../developer-agent-integration/)。
