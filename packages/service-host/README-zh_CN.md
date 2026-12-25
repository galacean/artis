# 管理本地开发服务

[English](./README.md) | 简体中文

当应用需要同时运行网页、后端和代理时，`@galacean/artis-service-host` 可以按依赖顺序启动进程，复用已运行的实例，并检查哪些进程属于当前项目。已部署的服务可以[直接连接](../../docs/app-services-zh_CN.md#启动和连接)。该工具随源码仓库提供。

## 添加一个服务

使用 Node.js 24+，在 Artis 仓库中运行 `pnpm --filter @galacean/artis-service-host build`。以下示例假定模块位于 `scripts/services.mjs`，项目根目录下的 `server.mjs` 读取 `EXAMPLE_PORT` 并提供 `GET /health`。模块所在项目需能导入该包。

```js
import { ensure, runsFile, startProcess } from '@galacean/artis-service-host';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
/** @type {import('@galacean/artis-service-host').ServiceDefinition[]} */
export const services = [{
  id: 'example',
  resolve({ env }) {
    const port = Number(env.EXAMPLE_PORT ?? 4500);
    return { units: [{
      id: 'example-server', root,
      specs: [{ label: 'Example', port, probe: async port => {
        const response = await fetch(`http://127.0.0.1:${port}/health`, {
          redirect: 'error', signal: AbortSignal.timeout(3000),
        });
        if (!response.ok) throw new Error('Example is unavailable.');
      } }],
      identify: (entry, cwd) => runsFile(entry, cwd, path.join(root, 'server.mjs')) ? 'Example' : undefined,
      start: async () => { await ensure('Example', port, () => startProcess('example', process.execPath, ['server.mjs'], root, { EXAMPLE_PORT: String(port) })); },
    }] };
  },
}];
```

按[注册外部宿主](../../docs/developing-zh_CN.md#注册外部宿主)加载模块，在三个命令中使用相同的模块路径和服务 ID。只加载可信的模块，它们会在本机执行。也可以用 `await serviceCLI({ definitions: services })` 提供独立入口。

## 复用与停止

- 用 `after` 指定启动顺序。多个服务共享的同一个单元只启动一次。用 `prepare` 检查文件或环境，`build` 可合并同组的构建任务。
- 已有进程需要通过 `identify` 和健康检查才会复用。并发启动同一项目时，后发请求等待前一次启动完成后再检查。
- Ctrl+C 和启动失败只会清理本次启动的进程。显式停机前会重新核对进程归属。模块字段见[类型定义](src/index.d.ts)。
