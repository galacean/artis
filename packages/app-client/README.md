# @galacean/artis-app-client

[简体中文](./README-zh_CN.md) | English

Connect a TypeScript application to a running Artis service to list projects, upload files, start tasks and receive events. For an editable canvas, see the [canvas SDK](../artis/README.md).

## List projects for the signed-in user

Run `pnpm --filter @galacean/artis-app-client... build` in the Artis repository root. In an application that depends on this package, supply the service URL and a callback that reads the user's access token.

```ts
import { AppClient } from '@galacean/artis-app-client'

export async function listProjects(baseURL: string, getAccessToken: () => Promise<string>) {
  const client = new AppClient({ baseURL, getAccessToken })
  const { projects } = await client.getProjects()
  return projects
}
```

- Keep any deployment prefix in `baseURL`, for example `https://example.org/artis-api`. The client appends the route.
- Return the raw token from `getAccessToken`. The client adds `Bearer` and reads the token again on subsequent requests. For browser sessions use `{ baseURL, credentials: 'include' }`.
- Inspect the HTTP status and service code on `AppRequestError` when a request fails. See the [service protocol](../app-protocol/README.md) for request and response types and [connection and authentication](../../docs/app-services.md#start-and-connect).

## Preview documents in a browser

Call `await client.getDocument(projectId, itemId)` for a saved document. If you already have a canvas item, `describeDocument(item)` from `@galacean/artis-app-protocol` provides the same description without a request per card. The current connection still handles file access.

Import `createProjectDocumentResources`, `DocumentRendererRegistry` and `mountDocument` from `@galacean/artis-app-client/renderer`. Call `createProjectDocumentResources(client, projectId, descriptor)` to access resources with the current connection. Register [ready-made readers](../document-renderers/README.md) or supply your own. Importing the root API client leaves the rendering code unloaded.

## Add a JSON reader

After installing the Artis repository dependencies, run `pnpm --filter @galacean/artis-app-client... build` from the root. In a browser app that depends on this package, pass a container, a [document descriptor](../app-protocol/src/document.ts) and a function that returns authorized file URLs to `previewJSON`. Use `application/json` and include the `entry` path in `files`. Call the returned cleanup function when closing the preview.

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

## Selection and fallback

- Readers match by MIME type and fall back to the file extension for missing or generic binary types. An explicit compatible reader takes precedence over format preferences set by `registry.setDefaults()`, then automatic selection by priority. Readers marked `manualOnly` require explicit selection.
- For example, `registry.setDefaults(new Map([['application/pdf', { mode: 'attachment' }]]))` shows PDFs as attachments by default. Changing readers leaves the original file intact.
- If loading or rendering fails, the registry tries a compatible built-in or official reader when available, then offers the original file for download. Readers can report errors after mounting with `context.reportError(error)`.

## Files and permissions

`DocumentDescriptor` includes the ID, revision, content hash, title, media type, entry and file list. Use `fileName` to preserve the original download name. `DocumentResources` resolves declared paths only. The server still needs to authorize access. HTML packages can use `previewURL` for a fixed version of the document.

Register only trusted code in the application. Use `DocumentEditHost` to check permissions and versions when saving edits. Studio runs [single-file readers](../../docs/document-viewers.md) in isolated frames.

## Plugins and published works

Use `getPlugins()` for the current service catalog. `installPlugin(pkg)` stores the entire package in the disabled state. Enable them for future runs with `setPluginEnabled(id, true)`. Disable and let active runs finish before calling `removePlugin(id)`. Use `getPublishedView` and `getPublishedFile` to read saved revisions without the original plugin.
