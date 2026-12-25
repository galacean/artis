# @galacean/export-media

[简体中文](./README-zh_CN.md) | English

Export a Galacean Effects `JSONScene` in the browser as MP4, GIF, APNG, animated WebP, WebM, PNG-sequence ZIPs, and AlphaMaskVideo.

## Install

```bash
npm install @galacean/export-media@beta
```

Pin the version you have tested. For browser and external asset requirements, see [Deployment Requirements](#deployment-requirements).

## Usage

The example exports a 640 × 360 MP4 at 30 frames per second. Pass in a scene and use the returned `Blob` for a preview or download.

The current TypeScript declarations omit the type for `Exporter.on()`. This example uses browser JavaScript.

```js
import { Exporter } from '@galacean/export-media'

export async function exportMp4(scene) {
  const exporter = new Exporter({ mediaType: 'MP4', isOutputBuffer: true })
  let succeeded = false
  let outputs

  exporter.on('progress', value => console.info('progress', value))
  exporter.on('complete', (success, _infos, buffers) => {
    succeeded = success
    outputs = buffers
  })

  try {
    await exporter.onExport([{
      scene,
      size: [640, 360],
      name: 'animation',
      folderName: 'exports',
      fps: 30,
      backgroundColor: '#ffffff',
    }])
    if (!succeeded || !outputs?.[0]) throw new Error('Media export failed')
    return new Blob([new Uint8Array(outputs[0])], { type: 'video/mp4' })
  } finally {
    exporter.dispose()
  }
}
```

The `onExport()` promise means that the task has settled; it usually still resolves when a task fails, so check the `success` value from `complete`. It does not wait for an automatic ZIP download or for the browser to finish saving it. Misuse while running or after disposal can throw synchronously.

Set `isOutputBuffer: true` to preview, upload, or save the raw media bytes yourself. By default, the exporter downloads `${folderName}.zip`; entries use `${name}.<format extension>`. Even a single MP4 is wrapped in a ZIP. `Images` already produces a ZIP, so automatic download creates a nested ZIP. The `complete` event fires before automatic download and provides buffers in both modes.

Exports are serialized per instance; separate instances can run independently. While running, do not call `setOptions()` or start another `onExport()`. Cancel with `onCancel()` and release the instance with `dispose()`. A new task can be submitted after cancellation or invalid parameters. Cancellation preserves completed artifacts, including when called synchronously from a `done` callback. Do not start a new task synchronously inside `done` or `complete`; wait for the previous `onExport()` to settle.

## Formats and Limitations

| `mediaType` | Output | Encoder | Notes |
| --- | --- | --- | --- |
| `Images` | PNG-frame ZIP | Canvas + JSZip | Supports transparency; frames start at `image-0001.png`; directories use generated names. |
| `MP4` | H.264 MP4 | FFmpeg WASM | yuv420p; odd dimensions are rounded up to even; supports target duration and final-frame JPEG; audio is silent. |
| `GIF` | Animated GIF | FFmpeg WASM | Configurable frame rate, dimensions, four quality levels, and looping; GIF has no semi-transparent alpha. |
| `APNG` | Animated PNG | FFmpeg WASM | Configurable frame rate, dimensions, compression level, and looping. |
| `WebP` | Animated WebP | img2webp WASM | Adjacent duplicate frames may be merged; frame durations are rounded to milliseconds. |
| `WebM` | VP9 WebM | Canvas captureStream + MediaRecorder | Uses `requestFrame()` for task-scheduled capture; wall-clock timestamps depend on browser scheduling and are not offline-encoder precise; no audio capture. |
| `AlphaMaskVideo` | H.264 MP4 | Canvas channel packing + FFmpeg | Output is about twice the input width: RGB on the left and grayscale alpha on the right; requires `extraCanvas`. |

Set `backgroundColor: ''` explicitly for transparent formats; otherwise the background is opaque black. AlphaMaskVideo is a channel-packing convention, not a native alpha video; the playback side must reconstruct transparency. `audioEnable` does **not** preserve original scene audio.

Captured frame count is `max(1, round(scene duration × fps))`, sampled from `t=0` at `1/fps`. `time` changes encoding duration for MP4/AlphaMaskVideo without trimming sampled frames. WebP frame durations are rounded to milliseconds, so 12 frames at 12 FPS total 0.996 seconds. GIF time quantization and audio encoding padding can also make file duration differ from a decimal target.

## Public API

Import `Exporter` and `loadFFmpegHelper` from the package root.

### `loadFFmpegHelper(options?)`

Returns `Promise<FFmpeg>` from `@ffmpeg/ffmpeg`; on success, the encoding core is loaded. The only option is `multiThreading?: boolean`, defaulting to `false`. Each call creates a new FFmpeg instance. If you run FFmpeg commands directly, call `terminate()` when finished to release Workers and the Blob URL created during loading. Multithreaded resource URLs remain available until termination for later worker creation.

`Exporter` loads the required core for each format, so this helper is not needed for normal export. It currently has no load timeout, retry, or custom resource URL options. Cancelling or disposing an Exporter during initialization does not stop a resource download already in progress; a late core is released after initialization returns and does not reactivate the instance.

### Initialization: `ExportMediaInitOptions`

| Field | Default | Description |
| --- | --- | --- |
| `mediaType` | Required | One of the seven case-sensitive values in the table above. |
| `isOutputBuffer` | `false` | When `true`, automatic download is disabled; completion events still provide buffers. |
| `imageQuality` | `1` at capture fallback | Canvas image encoding quality from 0 to 1; primarily affects intermediate JPEGs for MP4 and WebP input frames. |
| `extraCanvas` | None | Auxiliary HTMLCanvasElement for AlphaMaskVideo. |
| `loggerInTranscoding` | `false` | Prints capture and FFmpeg logs for debugging. |
| `multiThreading` | `false` | Requests FFmpeg MT; requires cross-origin isolation and SharedArrayBuffer, otherwise loading is rejected explicitly. |

### Tasks: `ExportItemParams`

| Field | Default | Description |
| --- | --- | --- |
| `scene` | Required | A valid `JSONScene`; the scene is deep-copied when loaded. |
| `size` | Required | Render size `[width, height]` for the full scene; use positive integers and account for memory limits. |
| `crop` | None | `{ x, y, width, height }` crop per frame, relative to the full-frame origin; must stay inside the frame. Output uses the rounded-up crop size (MP4 then pads to even dimensions) without changing camera or layout. |
| `name` / `folderName` | Required | File name / automatic ZIP name; batch ZIPs use the first item’s `folderName`. |
| `fps` | `30` | Positive finite value that determines the number of captured frames. |
| `time` | None | Positive finite target duration in seconds. MP4/AlphaMaskVideo keep all sampled frames and derive encoding frame rate from frame count / target duration; it is not a trim range and is ignored by other formats. |
| `backgroundColor` | `'#000000'` | Use an empty string to preserve transparency. |
| `loop` | `true` | Loop setting for GIF/APNG/WebP. |
| `audioEnable` | `false` | For MP4 only, creates a silent WAV matching the task duration and packages it as AAC; AAC decoding may include small encoder padding. |
| `mp4Config.isExportLastFrameJPEG` | `false` | Places the final-frame JPEG at the corresponding `extras` position. |
| `gifConfig` / `apngConfig` | Optional | `{ fps?, scale?, quality? }`; output `fps` defaults to the task FPS, `scale` to `'-1:-1'`, and `quality` to `'highest'`; quality is `highest`, `high`, `medium`, or `low`. |

Task `fps` determines capture count; `gifConfig.fps` / `apngConfig.fps` adjust only the encoded output rate. `scale` uses an FFmpeg size expression such as `'320:-1'`. The four `quality` values are distinct from the initialization option `imageQuality`.

Validate user-supplied durations, scale, dimensions, quality and resource URLs before calling the exporter.

### Methods and Events

| API | Description |
| --- | --- |
| `status` | `default`, `exporting`, `success`, or `error`. |
| `setOptions(partial)` | Updates options while idle; changing `mediaType` or `multiThreading` prepares the corresponding helper again. |
| `onExport(params): Promise<void>` | Runs a batch serially; results are delivered through events. |
| `onCancel()` | Cancels the active task; returns immediately when idle. |
| `dispose()` | Idempotently releases resources; the instance is unusable afterward. |
| `downloadByMediaBuffers(params, buffers, extras)` | Zips the main file and extra JPEGs and downloads them; pass `null` when there are no extras. Returns `void` and cannot be awaited for download completion. |
| `on/off/getListeners` | Register, remove, and inspect event listeners. |
| `progress(value)` | Usually 0–1; cancellation or failure may also emit 1, so 1 does not mean success. |
| `done(item, success, buffer?, extra?)` | Per-item result; some exception paths do not emit `done`. |
| `complete(success, taskInfos, buffers, extras)` | Batch result; failed batches may contain missing entries, and cancellation preserves completed output. |

`Exporter` does not expose `error` or `ready` events. Public importable types include `ExporterEvent`, `ExportItemParams`, `ExportMediaCrop`, `ExportParams`, `ExportMediaInitOptions`, `ExportMediaItemDownloadInfo`, `FileBuffer`, `Buffers`, `Extras`, and `LoadFFmpegHelperOptions`.

## Deployment Requirements

- A browser with DOM, Canvas, WebGL, WebAssembly, and Worker support; this is not a Node.js server-side transcoder.
- WebM additionally requires `canvas.captureStream()`, `CanvasCaptureMediaStreamTrack.requestFrame()`, and VP9 support in `MediaRecorder`; there is currently no fallback.
- Single-threaded FFmpeg does not require cross-origin isolation. Multithreading requires a secure context, `SharedArrayBuffer`, and correct COOP/COEP headers.
- The browser loads export dependencies from `gw.alipayobjects.com` / `mdn.alipayobjects.com`. There is no public self-hosted URL option, download progress, timeout, or retry option.
- Configure CSP for required network requests, Blob Workers, and the WebP script according to your deployment policy; avoid broadly allowing all origins.
- Cross-origin images and videos need correct CORS headers or Canvas encoding may fail. Large projects should budget peak memory for frame buffers, WASM, and ZIP creation.
- The exporter creates a separate Player and registers FFD, model, multimedia, rich text and Spine when you import the package. Keep the player and plugins on the same version and use one copy of Effects in your bundle.

See the [repository development guide](../../docs/developing.md) for development and build commands.
