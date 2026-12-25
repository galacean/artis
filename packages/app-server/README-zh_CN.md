# @galacean/artis-app-server

[English](./README.md) | 简体中文

为自己的 Node.js 应用提供项目、对话、任务、协作和文件服务。已有的两种实现可直接参考[本机服务](../../apps/daemon/README-zh_CN.md)和 [OpenSandbox 后端](../../apps/backend/README-zh_CN.md)。

## 启动并检查服务

使用 Node.js 24+，在仓库根目录运行 `pnpm --filter @galacean/artis-app-server... build`。下面的示例在可导入该包的 Node.js 模块中执行，创建专用数据目录，检查本机服务后关闭监听。目录中的数据会保留。

```ts
import { randomBytes } from 'node:crypto'
import { createTokenAccessPolicy, startAppServer } from '@galacean/artis-app-server'

const token = randomBytes(32).toString('hex')
const server = await startAppServer({
  host: '127.0.0.1',
  port: 0,
  dataDirectory: './artis-example-data',
  accessPolicy: createTokenAccessPolicy(token, []),
})

try {
  const response = await fetch(server.url + '/health', {
    headers: { Authorization: 'Bearer ' + token },
  })
  if (!response.ok) throw new Error(String(response.status))
  console.log(await response.json())
} finally {
  await server.close()
}
```

示例只验证 HTTP 服务。要执行任务，在 `configure` 中注册 Agent 和[工作区](../workspace/README-zh_CN.md)，在 `configureHostTools` 中提供所需工具。将数据目录放在持久存储中，同一时间只允许一个实例写入。

临时令牌适用于本机测试。面向多用户提供服务时，通过 `accessPolicy` 校验身份和项目访问权限。详见[服务接入指南](../../docs/app-services-zh_CN.md)。

## 扩展入口

- 从 `@galacean/artis-app-server/runtime` 引入执行器接口、会话管理和上下文工具。
- 从 `@galacean/artis-app-server/tools` 引入宿主工具注册与任务授权。
- 从 `@galacean/artis-app-server/plugin` 引入插件宿主接口，使用 `plugins` 传入已部署的可信实现。
- 从 `@galacean/artis-app-server/workspace` 引入工作区接口和本机路径解析。
- 测试中可从 `@galacean/artis-app-server/testing` 引入内存会话存储和内置 Skill 加载函数。

文档查询 `GET /v1/projects/:projectId/items/:itemId/document` 返回当前项目中已保存的文档描述。服务会核对资源归属。HTML 预览仍单独签发限时地址。

官方插件通过 `@galacean/artis-plugins/server` 提供。用户上传的 Skill 只接受文字指令，安装后默认停用。服务的访问策略应限制谁可以安装、启用和卸载插件。多用户场景请在宿主侧校验管理权限。详见[业务插件](../plugins/README-zh_CN.md)。
