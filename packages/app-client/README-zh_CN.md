# @galacean/artis-app-client

[English](./README.md) | 简体中文

用 TypeScript 连接正在运行的 Artis 服务，查询项目、上传文件、创建任务或订阅事件。要在现有网页中嵌入画布，请看[画布 SDK](../artis/README-zh_CN.md)。

## 列出当前账号的项目

在 Artis 仓库根目录运行 `pnpm --filter @galacean/artis-app-client... build`。在依赖该包的应用中，将服务的完整地址和读取登录令牌的函数传入示例。

```ts
import { AppClient } from '@galacean/artis-app-client'

export async function listProjects(baseURL: string, getAccessToken: () => Promise<string>) {
  const client = new AppClient({ baseURL, getAccessToken })
  const { projects } = await client.getProjects()
  return projects
}
```

- 服务部署在子路径时，保留地址前缀，例如 `https://example.org/artis-api`。客户端会追加接口路径。
- `getAccessToken` 返回令牌本身。客户端会添加 `Bearer`，也会在后续请求时重新读取令牌。使用浏览器会话时可传入 `{ baseURL, credentials: 'include' }`。
- 处理失败请求时，可从 `AppRequestError` 读取 HTTP 状态码和服务错误码。请求和响应类型见[服务协议](../app-protocol/README-zh_CN.md)，接入规则见[连接与鉴权](../../docs/app-services-zh_CN.md#启动和连接)。

## 在浏览器中预览文档

服务端保存的文件可以用 `await client.getDocument(projectId, itemId)` 获取文档描述。已持有画布元素时，也可用 `@galacean/artis-app-protocol` 的 `describeDocument(item)` 直接读取同一份信息，无需逐张卡片请求服务。文件内容仍通过当前连接读取。

浏览器应用从 `@galacean/artis-app-client/renderer` 导入 `createProjectDocumentResources`、`DocumentRendererRegistry` 和 `mountDocument`。调用 `createProjectDocumentResources(client, projectId, descriptor)` 可创建支持鉴权的资源访问接口。可注册[现成的阅读器](../document-renderers/README-zh_CN.md)或自定义阅读器。仅使用根入口的 API 客户端无需加载阅读器。

## 添加 JSON 阅读器

在 Artis 仓库根目录安装依赖后运行 `pnpm --filter @galacean/artis-app-client... build`。在依赖该包的浏览器应用中，为 `previewJSON` 提供容器、[文档描述](../app-protocol/src/document.ts)和将文件路径转换成授权 URL 的函数。`entry` 必须出现在 `files` 中，媒体类型使用 `application/json`。关闭预览时调用函数返回的清理回调。

```ts
import { createDocumentResources, DocumentRendererRegistry, mountDocument } from '@galacean/artis-app-client/renderer'
import type { DocumentDescriptor } from '@galacean/artis-app-client/renderer'

export function previewJSON(
  container: HTMLElement,
  descriptor: DocumentDescriptor,
  fileURL: (path: string) => string,
) {
  const registry = new DocumentRendererRegistry()
  registry.register({
    id: 'example.json',
    label: 'JSON',
    target: 'document',
    source: 'third-party',
    mediaTypes: ['application/json'],
    extensions: ['.json'],
    priority: 200,
    capabilities: { read: true, edit: false },
    load: async () => ({
      async render({ document, resources, signal }) {
        const text = await resources.readText(document.entry, signal)
        const formatted = JSON.stringify(JSON.parse(text), null, 2)
        return {
          kind: 'dom',
          mount(element) {
            const pre = element.ownerDocument.createElement('pre')
            pre.textContent = formatted
            element.append(pre)
            return () => pre.remove()
          },
        }
      },
    }),
  })

  const resources = createDocumentResources(descriptor, fileURL)
  return mountDocument(container, registry, { document: descriptor, resources })
}
```

## 选择和回退

- 阅读器按 MIME 类型匹配。类型缺失或为通用二进制时再参考扩展名。显式指定的兼容阅读器优先，其次是 `registry.setDefaults()` 设置的格式偏好，最后按优先级自动匹配。标记为 `manualOnly` 的阅读器只能手动选择。
- 例如，`registry.setDefaults(new Map([['application/pdf', { mode: 'attachment' }]]))` 让 PDF 默认显示为附件。更改阅读器不会改写原文件。
- 加载或渲染失败时会尝试兼容的内置或官方阅读器。仍无法预览时可下载原文件。挂载后才发生的错误可由阅读器调用 `context.reportError(error)` 报告。

## 文件和权限

`DocumentDescriptor` 包含文档 ID、版本、内容哈希、标题、媒体类型、入口和文件清单。`fileName` 可保留原始下载名称。`DocumentResources` 只解析清单内的路径，服务端仍需检查访问权限。HTML 文件包可以通过 `previewURL` 提供固定版本的预览地址。

只在应用中注册可信代码。要支持编辑，使用 `DocumentEditHost` 在保存时校验权限和版本。Studio 的[单文件阅读器](../../docs/document-viewers-zh_CN.md)由应用放入隔离的 iframe 中运行。

## 插件与已发布作品

用 `getPlugins()` 获取当前服务的已安装和已启用目录。调用 `installPlugin(pkg)` 保存整包并保持关闭，调用 `setPluginEnabled(id, true)` 后新任务才可使用。停用并等正在使用它的任务结束后，可用 `removePlugin(id)` 卸载。通过 `getPublishedView` 和 `getPublishedFile` 可在缺少专用插件时读取正式版本。
