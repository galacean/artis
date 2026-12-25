# Media contract

Choose a provider, model and surface from the current `media_generate` tool definition. Check that the combination supports the requested operation.

## Generation

Supply `surface`, `providerId`, `model`, `prompt` and a concise `assetName` of up to 128 characters. Optional fields include `options`, `inputAssetPaths` and `maskAssetPath`. Pass up to four exact project references for supported image or video generation. A masked edit requires one source PNG and a same-size RGBA PNG mask. Transparent regions mark the editable area.

## Results and recovery

Both `media_generate` and `media_repoll` return a `task` object. Read its `id`, `status` and `request.assetName`. The host manages request identity. Never create a second task to recover a missing response.

| Task status | Next step |
| --- | --- |
| `queued`, `running` | Wait for progress on the same task. |
| `done` | Use `task.file.path` as the exact resource reference for host tools. |
| `interrupted` | If available, call `media_repoll` with `taskId` set to `task.id`. The host checks whether the original job can be resumed. |
| `failed` | Report `task.error.code` and the sanitized message. Only `MEDIA_TIMEOUT` may be eligible for the same recovery operation. |
| `cancelled` | Stop. Avoid claiming an output without a confirmed file. |

Keep upstream provider identifiers private. Use the optional top-level `workspacePath` for file processing. A top-level `workspaceError` indicates a delivery issue. Preserve the completed asset and avoid paying for another generation.
