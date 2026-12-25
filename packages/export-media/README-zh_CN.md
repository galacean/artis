# @galacean/export-media

[English](./README.md) | 简体中文

在浏览器中将 Galacean Effects 的 `JSONScene` 导出为 MP4、GIF、APNG、动画 WebP、WebM、PNG 序列帧 ZIP 和 AlphaMaskVideo。

## 安装

```bash
npm install @galacean/export-media@beta
```

建议锁定经过验证的具体版本。运行环境和外部资源要求见[部署前提](#部署前提)。

## 使用方式

下面的示例以每秒 30 帧导出 640 × 360 的 MP4。传入场景后，可以用返回的 `Blob` 预览或下载视频。

当前版本的 TypeScript 声明缺少 `Exporter.on()` 的类型。示例使用浏览器端 JavaScript。

```js
import { Exporter } from '@galacean/export-media';

// 在浏览器中调用，传入合法的 Galacean Effects JSONScene。
export async function exportMp4(scene) {
  const exporter = new Exporter({ mediaType: 'MP4', isOutputBuffer: true });
  let succeeded = false;
  let outputs;

  exporter.on('progress', value => console.info('progress', value));
  exporter.on('complete', (success, _infos, buffers) => {
    succeeded = success;
    outputs = buffers;
  });

  try {
    await exporter.onExport([{
      scene,
      size: [640, 360],
      name: 'animation',
      folderName: 'exports',
      fps: 30,
      backgroundColor: '#ffffff',
    }]);
    if (!succeeded || !outputs?.[0]) {
      throw new Error('媒体导出失败');
    }
    return new Blob([new Uint8Array(outputs[0])], { type: 'video/mp4' });
  } finally {
    exporter.dispose();
  }
}
```

`onExport()` 的 Promise 表示导出任务已结算；任务失败时通常仍会 resolve，必须检查 `complete` 的 `success`。它不等待自动下载 ZIP 的生成或浏览器保存完成。正在运行、已销毁等误用可能同步抛错。

`isOutputBuffer: true` 用于自行预览、上传或保存原始媒体字节。省略时默认自动下载 `${folderName}.zip`，ZIP 内使用各任务的 `${name}.${格式后缀}`，即使只导出一个 MP4 也会包一层 ZIP；`Images` 的产物本身也是 ZIP，因此自动下载时形成两层 ZIP。`complete` 在自动下载前触发，两种模式都能通过该事件取得 buffers。

同一实例串行导出；不同实例可以独立工作。运行中不能 `setOptions()` 或再次 `onExport()`。取消用 `onCancel()`，彻底结束用 `dispose()`。取消和参数错误后可以重新提交任务；取消会保留此前完成的产物，包括在 `done` 回调中立即取消的情况。不要在 `done`/`complete` 回调中同步开始新任务；应等待上一次 `onExport()` 结算。

## 格式与限制

| `mediaType` | 主产物 | 编码方式 | 特性与当前限制 |
| --- | --- | --- | --- |
| `Images` | ZIP 内 PNG 序列帧 | Canvas + JSZip | 可保留透明度；帧名从 `image-0001.png` 起，目录使用合成名称 |
| `MP4` | H.264 MP4 | FFmpeg WASM | yuv420p；奇数宽高向上补为偶数；支持目标时长、末帧 JPEG；音轨仅为静音 |
| `GIF` | GIF 动图 | FFmpeg WASM | 可调帧率、尺寸、四档质量和循环；GIF 无半透明 alpha |
| `APNG` | APNG 动图 | FFmpeg WASM | 可调帧率、尺寸、压缩等级和循环 |
| `WebP` | WebP 动图 | img2webp WASM | 相邻重复画面可能合帧；每个输入帧的时长取整到毫秒 |
| `WebM` | VP9 WebM | Canvas captureStream + MediaRecorder | 通过 `requestFrame()` 按任务调度逐帧采集；时间戳取墙上时钟，受浏览器调度影响，不能保证离线编码级别的时间精度；不捕获音轨 |
| `AlphaMaskVideo` | H.264 MP4 | Canvas 通道拼接 + FFmpeg | 输出宽度约为输入两倍；左侧 RGB、右侧 alpha 灰度；必须提供 `extraCanvas` |

透明格式必须显式设置 `backgroundColor: ''`；省略时默认合成黑色不透明背景。AlphaMaskVideo 是通道拼接约定，不是原生带透明通道的视频，需要播放端自行还原。`audioEnable` **不保留场景里的原始声音**。

捕获帧数按 `max(1, round(场景时长 × fps))` 计算，从 `t=0` 开始以 `1/fps` 采样；`time` 只调整 MP4/AlphaMaskVideo 的编码时长，不裁掉采样帧。WebP 每帧时长取整到毫秒，因此 12 FPS 的 12 帧时长为 0.996 秒；GIF 时间量化和音频编码填充也可能令文件时长不等于十进制目标值。

## 公共 API

从包入口导入 `Exporter` 和 `loadFFmpegHelper`。

### `loadFFmpegHelper(options?)`

返回 `Promise<FFmpeg>`，其中 `FFmpeg` 来自 `@ffmpeg/ffmpeg`，成功返回时已加载编码内核。唯一选项是 `multiThreading?: boolean`，默认 `false`；每次调用都会创建新的 FFmpeg 实例。需要自行执行 FFmpeg 命令时可使用它，结束后由调用方调用 `terminate()` 释放 Worker 和加载时创建的 Blob URL。多线程资源 URL 会保留到终止时，供后续编码创建线程使用。

`Exporter` 会按导出格式自行加载内核，使用它不需要提前调用此函数。helper 当前没有加载超时、重试或自定义资源 URL 参数。初始化中取消/销毁 Exporter 不会中断已经开始的资源下载；迟到的内核会在初始化返回后释放，不会重新激活实例。

### 初始化选项 `ExportMediaInitOptions`

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `mediaType` | 必填 | 上表七个区分大小写的值 |
| `isOutputBuffer` | `false` | `true` 时不自动下载；完成事件仍提供 buffers |
| `imageQuality` | 捕获时回落为 `1` | Canvas 图片编码质量，0–1；主要影响 MP4 中间 JPEG、WebP 输入帧 |
| `extraCanvas` | 无 | AlphaMaskVideo 使用的辅助 HTMLCanvasElement |
| `loggerInTranscoding` | `false` | 打印捕获及 FFmpeg 日志，供调试使用 |
| `multiThreading` | `false` | 请求 FFmpeg MT；要求跨源隔离和 SharedArrayBuffer，否则明确拒绝加载 |

### 任务 `ExportItemParams`

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `scene` | 必填 | 合法 `JSONScene`，加载场景时会深复制 |
| `size` | 必填 | 完整场景的渲染尺寸 `[width, height]`；调用方应保证为正整数且满足内存预算 |
| `crop` | 无 | `{ x, y, width, height }`；以 `size` 的左上角为原点逐帧裁剪，范围必须在完整画面内；输出为裁剪尺寸（向上取整，MP4 再补齐偶数），不改变相机与布局 |
| `name` / `folderName` | 必填 | 文件名 / 自动下载 ZIP 名；批量 ZIP 使用第一项 folderName |
| `fps` | `30` | 正有限数；决定场景捕获帧数 |
| `time` | 无 | 正有限的目标时长，单位秒；MP4/AlphaMaskVideo 保留全部采样帧，按“帧数 / 目标时长”设置编码帧率；不是裁剪区间，其他格式不使用此选项 |
| `backgroundColor` | `'#000000'` | 空字符串用于保留透明背景 |
| `loop` | `true` | GIF/APNG/WebP 的循环播放设置 |
| `audioEnable` | `false` | 仅 MP4 为当前任务生成匹配时长的静音 WAV，再封装 AAC；AAC 解码可能带少量编码填充 |
| `mp4Config.isExportLastFrameJPEG` | `false` | 末帧 JPEG 放在 `extras` 对应位置 |
| `gifConfig` / `apngConfig` | 可省略 | `{ fps?, scale?, quality? }`；输出 `fps` 默认跟随任务 FPS，`scale` 默认 `'-1:-1'`，`quality` 默认 `'highest'`；质量可选 `highest/high/medium/low` |

任务 `fps` 决定捕获帧数，`gifConfig.fps` / `apngConfig.fps` 只在编码时调整输出帧率。`scale` 使用 FFmpeg 的尺寸表达式，例如 `'320:-1'`；四档 `quality` 与初始化选项 `imageQuality` 是不同参数。

调用导出器前，请校验用户提供的时长、缩放比例、尺寸、质量和资源 URL。

### 方法与事件

| API | 含义 |
| --- | --- |
| `status` | `default` / `exporting` / `success` / `error` |
| `setOptions(partial)` | 空闲时更新选项；改变 mediaType 或 multiThreading 时重新准备相应 helper |
| `onExport(params): Promise<void>` | 串行执行一批任务；结果由事件提供 |
| `onCancel()` | 取消活动任务；没有活动任务时直接返回 |
| `dispose()` | 幂等释放资源；实例随后不再可用 |
| `downloadByMediaBuffers(params, buffers, extras)` | 将主文件与额外 JPEG 打包成 ZIP 并下载；无额外文件时传 `null`；返回 `void`，不能用 await 等待下载完成 |
| `on/off/getListeners` | 注册、移除、查询事件监听器 |
| `progress(value)` | 数值通常为 0–1；取消/失败也可能发出 1，不能将 1 等同成功 |
| `done(item, success, buffer?, extra?)` | 单项结果；部分异常路径没有 done |
| `complete(success, taskInfos, buffers, extras)` | 整批结果；失败的批量结果可能含空缺，取消保留已完成产物 |

`Exporter` 没有公开 `error`/`ready` 事件。可直接导入的类型包括 `ExporterEvent`、`ExportItemParams`、`ExportMediaCrop`、`ExportParams`、`ExportMediaInitOptions`、`ExportMediaItemDownloadInfo`、`FileBuffer`、`Buffers`、`Extras`、`LoadFFmpegHelperOptions`。

## 部署前提

- 浏览器具备 DOM、Canvas、WebGL、WebAssembly、Worker；此包不是 Node.js 服务端转码器。
- WebM 还需要 `canvas.captureStream()`、`CanvasCaptureMediaStreamTrack.requestFrame()` 和 `MediaRecorder` 的 VP9 支持，当前没有能力降级。
- 单线程 FFmpeg 不要求跨源隔离。多线程要求安全上下文、`SharedArrayBuffer` 和正确的 COOP/COEP。
- 浏览器会从 `gw.alipayobjects.com` 和 `mdn.alipayobjects.com` 加载编码资源。部署前请检查网络访问权限，目前无法通过配置替换这些地址。
- CSP 需要允许相关网络请求、Blob Worker，以及 WebP 脚本；根据实际部署策略配置，不建议笼统放开全部源。
- 跨域图片、视频需正确设置 CORS，否则画布编码可能失败；大型项目还需要评估帧缓冲、WASM 和 ZIP 的峰值内存。
- 导出器创建独立的 Player，导入包时会注册 FFD、模型、多媒体、富文本和 Spine 插件。请保持播放器和插件版本一致，并确保应用只打包一份 Effects 引擎。

仓库开发和构建命令见[开发指南](../../docs/developing-zh_CN.md)。
