# @galacean/artis-app-protocol

[简体中文](./README-zh_CN.md) | English

Use the shared types, parsers and URL helpers to implement an Artis client or backend for projects, tasks, collaboration, files and events. Use [AppClient](../app-client/README.md) to send requests.

Run `pnpm --filter @galacean/artis-app-protocol... build` in the Artis repository root. For example, `serviceURL` preserves a reverse proxy path prefix when building a request URL.

```ts
import { serviceURL } from '@galacean/artis-app-protocol'

const url = serviceURL('https://example.org/artis-api', '/v1/projects')
// https://example.org/artis-api/v1/projects
```

Use the appropriate parser to validate incoming data at runtime. TypeScript checks types only at compile time. For canvas proposals and execution results, see the [Agent SDK](../agent-sdk/README.md).

## Document descriptors

`DocumentDescriptor` describes the entry, name, media type, revision and file list. Use `describeDocument(item)` for an upload or workspace item. It returns `undefined` when the item lacks usable document metadata. Use `contentHash` to detect changes to the set of files and each file's `sha256` for integrity. See [client previews](../app-client/README.md#preview-documents-in-a-browser) for reader selection.
