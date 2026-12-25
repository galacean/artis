import { Engine, spec } from '@galacean/effects';
import { AnimationComponent, LoaderImpl } from '@galacean/effects-plugin-model';
import type { DocumentContext, DocumentView } from '@galacean/artis-app-client/renderer';
import { modelControls } from './model-controls.js';
import { fov } from './model-framing.js';
import { loadDocumentModel } from './model-resources.js';

async function loadScene(engine: Engine, model: Awaited<ReturnType<typeof loadDocumentModel>>, signal: AbortSignal) {
  // LoaderImpl holds mutable scene data. Never share one between cards.
  const loader = new LoaderImpl();
  const duration = 99999;
  const endBehavior = spec.EndBehavior.restart;

  loader.initial(engine, { compatibleMode: 'gltf' });
  try {
    await loader.loadScene({
      gltf: { resource: model.resource, compatibleMode: 'gltf' },
      effects: { duration, endBehavior, playAllAnimation: true },
    });
    signal.throwIfAborted();
    // Match the vertical field of view and the neutral studio light used by the card.
    Object.assign(loader.composition.camera, { fov, clipMode: spec.CameraClipMode.landscape });
    const light = (name: string, lightType: spec.LightType, intensity: number, rotation: spec.vec3) => {
      loader.addLight({
        name, lightType, intensity, rotation, duration, endBehavior, color: { r: 1, g: 1, b: 1, a: 1 },
        position: [0, 0, 0], scale: [1, 1, 1],
      });
    };

    light('Key', spec.LightType.directional, 3.4, [49, -37, 0]);
    light('Fill', spec.LightType.ambient, 1.5, [0, 0, 0]);

    const composition = await engine.sceneServer.loadScene(loader.getLoadResult().jsonScene);

    composition.play();

    return composition;
  } finally {
    for (const image of loader.images) {
      if (image.url?.startsWith('blob:')) { URL.revokeObjectURL(image.url); }
    }
  }
}

type ModelAction = 'play' | 'pause' | 'next' | 'reset';

export function modelDocumentView(context: DocumentContext): DocumentView {
  const zh = context.locale?.toLowerCase().startsWith('zh') === true;
  const labels = zh ? {
    reset: '重置视角', play: '播放', pause: '暂停', next: '下一段动画', static: '模型无内置动画',
    help: '拖动旋转 · 滚轮缩放', loading: '正在加载模型…', model: '3D 模型',
    failed: '模型预览失败，请下载原文件查看。',
  } : {
    reset: 'Reset view', play: 'Play', pause: 'Pause', next: 'Next animation', static: 'No embedded animation',
    help: 'Drag to orbit · Scroll to zoom', loading: 'Loading model…', model: '3D model',
    failed: 'Model preview failed. Download the original file to view it.',
  };

  return {
    kind: 'dom', mount: async container => {
      const doc = container.ownerDocument;
      const view = doc.defaultView!;
      const root = doc.createElement('section');
      const viewport = doc.createElement('div');
      const toolbar = doc.createElement('div');
      const track = doc.createElement('div');
      const status = doc.createElement('span');
      const counter = doc.createElement('span');
      const hint = doc.createElement('span');

      root.className = 'model-reader';
      viewport.className = 'model-reader-viewport';
      toolbar.className = 'model-reader-toolbar';
      toolbar.role = 'group';
      toolbar.setAttribute('aria-label', labels.model);
      track.className = 'model-reader-track';
      status.role = 'status';
      status.dir = 'auto';
      status.textContent = labels.loading;
      counter.className = 'model-reader-counter';
      counter.dir = 'ltr';
      hint.className = 'model-reader-hint';
      hint.textContent = labels.help;
      track.append(status, counter);
      toolbar.append(track);
      root.append(viewport, toolbar);
      container.append(root);
      let renderer: Engine | undefined;
      let controls: ReturnType<typeof modelControls> | undefined;
      let observer: ResizeObserver | undefined;
      let frame = 0;
      let disposed = false;
      let requestRender = (): void => {};
      let removeRenderListeners = (): void => {};
      const dispose = (): void => {
        if (disposed) { return; }
        disposed = true;
        context.signal.removeEventListener('abort', dispose);
        view.cancelAnimationFrame(frame);
        removeRenderListeners();
        observer?.disconnect();
        controls?.dispose();
        renderer?.dispose();
        root.remove();
      };

      context.signal.addEventListener('abort', dispose, { once: true });
      try {
        context.signal.throwIfAborted();
        const model = await loadDocumentModel(context);

        context.signal.throwIfAborted();
        const canvas = doc.createElement('canvas');

        viewport.append(canvas);
        // Every card has its own engine and clock. Only an active animation
        // needs a continuous frame loop.
        const engine = Engine.create(canvas, {
          interactive: false, manualRender: true, glType: 'webgl2', antialias: true,
          alpha: true, premultipliedAlpha: true, doNotHandleContextLost: false,
          pixelRatio: Math.min(2, view.devicePixelRatio || 1),
        });

        renderer = engine;
        canvas.setAttribute('aria-label', labels.model);
        canvas.setAttribute('aria-description', labels.help);
        canvas.tabIndex = 0;
        const composition = await loadScene(engine, model, context.signal);

        context.signal.throwIfAborted();
        const orbit = modelControls(canvas, composition.camera, model.frame, () => requestRender());

        controls = orbit;
        const resize = (): void => {
          if (disposed || !viewport.clientWidth || !viewport.clientHeight) { return; }
          engine.displayServer.resize();
          orbit.resize(viewport.clientWidth / viewport.clientHeight);
        };
        const setAction = (element: HTMLButtonElement, action: ModelAction): void => {
          element.dataset.action = action;
          element.title = labels[action];
          element.setAttribute('aria-label', labels[action]);
        };
        const button = (action: ModelAction, onClick: () => void): HTMLButtonElement => {
          const element = doc.createElement('button');

          element.type = 'button';
          setAction(element, action);
          element.addEventListener('click', onClick);
          toolbar.append(element);

          return element;
        };

        resize();
        observer = new ResizeObserver(resize);
        observer.observe(viewport);
        toolbar.replaceChildren();
        let playing = false;
        let previous = 0;
        const animation = composition.items.flatMap(item => item.getComponents(AnimationComponent)).at(0);
        const clips = animation?.clips ?? [];

        if (animation && clips.length) {
          // Each clip may animate a different set of nodes. A previous track
          // must not leave those nodes in its last pose.
          const transforms = composition.items.map(item => ({
            transform: item.transform, matrix: item.transform.getMatrix().clone(),
          }));
          let index = 0;
          const select = (): void => {
            const position = (index + 1) + ' / ' + clips.length;
            const name = model.names[index];

            for (const { transform, matrix } of transforms) { transform.cloneFromMatrix(matrix); }
            animation.animation = index;
            animation.elapsedTime = 0;
            previous = 0;
            status.textContent = name || position;
            status.title = status.textContent;
            counter.textContent = name && clips.length > 1 ? position : '';
            requestRender();
          };

          // Respect reduced motion, while retaining an explicit Play action.
          playing = !view.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const toggle = button(playing ? 'pause' : 'play', () => {
            playing = !playing;
            setAction(toggle, playing ? 'pause' : 'play');
            previous = 0;
            requestRender();
          });

          if (clips.length > 1) {
            button('next', () => { index = (index + 1) % clips.length; select(); });
          }
          select();
        } else {
          status.textContent = labels.static;
          status.title = labels.static;
        }
        toolbar.append(track, hint);
        button('reset', orbit.reset);
        const tick = (time: number): void => {
          frame = 0;
          if (disposed) { return; }
          const animate = playing && doc.visibilityState !== 'hidden';
          const delta = animate && previous ? Math.min(100, time - previous) : 0;

          previous = time;
          engine.mainLoop(delta);
          if (animate) { requestRender(); }
        };

        requestRender = (): void => {
          if (!disposed && !frame) { frame = view.requestAnimationFrame(tick); }
        };
        const visibility = (): void => { previous = 0; requestRender(); };

        doc.addEventListener('visibilitychange', visibility);
        removeRenderListeners = () => {
          doc.removeEventListener('visibilitychange', visibility);
        };
        // Static and paused models render on interaction/resize only; no idle GPU loop.
        tick(view.performance.now());

        return dispose;
      } catch (error) {
        dispose();
        if (context.signal.aborted) { throw error; }
        throw new Error(labels.failed, { cause: error });
      }
    },
  };
}
