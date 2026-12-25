/** @internal */
export const HELPER_CONFIG = {
  WEBP: {
    SCRIPT: 'https://gw.alipayobjects.com/os/gltf-asset/99531561844014/img2webp.js',
    WASM: 'https://mdn.alipayobjects.com/mars/uri/file/as/0.0.4/wasm/img2webp/img2webp.wasm',
  },
  FFMPEG:{
    CLASSWORKER:'https://mdn.alipayobjects.com/rms/uri/file/as/ffmpeg/core/0.12.10/dist/worker.js',
    DEFAULT: {
      CORE: 'https://gw.alipayobjects.com/os/lib/ffmpeg/core/0.12.10/dist/esm/ffmpeg-core.js',
      WASM: 'https://gw.alipayobjects.com/os/lib/ffmpeg/core/0.12.10/dist/esm/ffmpeg-core.wasm',
    },
    MT:{
      CORE: 'https://gw.alipayobjects.com/os/lib/ffmpeg/core-mt/0.12.10/dist/esm/ffmpeg-core.js',
      WASM: 'https://gw.alipayobjects.com/os/lib/ffmpeg/core-mt/0.12.10/dist/esm/ffmpeg-core.wasm',
      WORKER: 'https://gw.alipayobjects.com/os/lib/ffmpeg/core-mt/0.12.10/dist/esm/ffmpeg-core.worker.js',
    },
  },
};
