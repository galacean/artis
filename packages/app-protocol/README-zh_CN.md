# @galacean/artis-app-protocol

[English](./README.md) | 简体中文

为自定义客户端或后端提供项目、任务、协作、文件和事件的数据类型、解析函数与地址工具。需要直接调用服务时，使用 [AppClient](../app-client/README-zh_CN.md)。

在 Artis 仓库根目录运行 `pnpm --filter @galacean/artis-app-protocol... build`。下面的示例在生成请求地址时保留了反向代理的路径前缀。

```ts
import { serviceURL } from '@galacean/artis-app-protocol'

const url = serviceURL('https://example.org/artis-api', '/v1/projects')
// https://example.org/artis-api/v1/projects
```

实现服务接口时，使用对应解析函数校验外部输入。类型声明只能帮助编译器检查代码。画布操作提议和执行结果的格式见 [Agent SDK](../agent-sdk/README-zh_CN.md)。

## 文档描述

`DocumentDescriptor` 描述文件入口、名称、媒体类型、版本和文件清单。用 `describeDocument(item)` 从上传卡片或工作区作品读取它。返回 `undefined` 表示元素没有可用的文档信息。`contentHash` 可用于识别整组文件是否发生变化，单个文件的完整性依据其 `sha256`。预览和阅读器选择见[客户端](../app-client/README-zh_CN.md#在浏览器中预览文档)。
