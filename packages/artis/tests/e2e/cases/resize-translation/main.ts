import { createViewportProvider, InteractionService, ViewService } from '../../../../src/core/service';
import { Matrix4, Quaternion, Vector2, Vector3, viewSizeToNDC } from '../../../../src/shared/gizmo';

type ContainerResizeVerificationResult = {
  completed: true;
  resized: boolean;
  correct: boolean;
  playerStable: boolean;
  initialSize: [number, number];
  currentSize: [number, number];
  resizeDelta: [number, number];
  resizeTranslation: [number, number];
  logicalTranslation: [number, number];
  contentRatio: number;
  logicalPixel: [number, number];
  initialViewPoint: [number, number];
  playerViewPoint: [number, number];
  actualSyncedPixel: [number, number];
  pixelError: [number, number];
  replayViewPoint: [number, number];
  screenError: [number, number];
}

type ResizeDragState = {
  pointerId: number;
  startPointer: [number, number];
  startSize: [number, number];
}

declare global {
  interface Window {
    __CONTAINER_RESIZE_RESULT__?: ContainerResizeVerificationResult;
  }
}

const PREFERRED_SIZE: [number, number] = [640, 400];
const MIN_SIZE: [number, number] = [280, 220];
const MAX_SIZE: [number, number] = [900, 650];
const LOGICAL_PIXEL: [number, number] = [180, 140];
const INITIAL_TRANSLATION: [number, number] = [40, -25];
const INITIAL_ZOOM = 2;
const EPSILON = 1e-5;
const CAMERA = {
  near: 0.1,
  far: 40,
  fov: 60,
  position: [0, 0, 8] as [number, number, number],
};

function requiredElement<T extends HTMLElement> (id: string, ElementType: new () => T): T {
  const element = document.getElementById(id);

  if (!(element instanceof ElementType)) {
    throw new Error(`Missing #${id}.`);
  }

  return element;
}

const elements = {
  status: requiredElement('status', HTMLOutputElement),
  reset: requiredElement('reset', HTMLButtonElement),
  scroll: requiredElement('stage-scroll', HTMLDivElement),
  stage: requiredElement('stage', HTMLDivElement),
  stageSize: requiredElement('stage-size', HTMLOutputElement),
  resizeHandle: requiredElement('resize-handle', HTMLButtonElement),
  playerMarker: requiredElement('player-marker', HTMLDivElement),
  replayMarker: requiredElement('replay-marker', HTMLDivElement),
  driftLine: requiredElement('drift-line', HTMLDivElement),
  metrics: requiredElement('metrics', HTMLElement),
  initialSize: requiredElement('initial-size', HTMLElement),
  currentSize: requiredElement('current-size', HTMLElement),
  sizeDelta: requiredElement('size-delta', HTMLElement),
  resizeTranslation: requiredElement('resize-translation', HTMLElement),
  logicalTranslation: requiredElement('logical-translation', HTMLElement),
  contentRatio: requiredElement('content-ratio', HTMLElement),
  initialView: requiredElement('initial-view', HTMLElement),
  playerView: requiredElement('player-view', HTMLElement),
  syncedPixel: requiredElement('synced-pixel', HTMLElement),
  pixelError: requiredElement('pixel-error', HTMLElement),
  replayView: requiredElement('replay-view', HTMLElement),
  screenError: requiredElement('screen-error', HTMLElement),
};

function clamp (value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function formatNumber (value: number): string {
  const normalized = Math.abs(value) < EPSILON ? 0 : value;

  return Number.isInteger(normalized)
    ? String(normalized)
    : normalized.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function formatPoint (point: [number, number], signed = false): string {
  const values = point.map(value => {
    const formatted = formatNumber(value);

    return signed && value > 0 ? `+${formatted}` : formatted;
  });

  return `[${values.join(', ')}]`;
}

function vectorLength (point: [number, number]): number {
  return Math.hypot(point[0], point[1]);
}

function setMarkerPosition (marker: HTMLElement, point: [number, number]): void {
  marker.style.left = `${point[0]}px`;
  marker.style.top = `${point[1]}px`;
}

function drawDriftLine (start: [number, number], end: [number, number]): void {
  const deltaX = end[0] - start[0];
  const deltaY = end[1] - start[1];
  const length = Math.hypot(deltaX, deltaY);

  elements.driftLine.hidden = length < 0.5;
  elements.driftLine.style.left = `${start[0]}px`;
  elements.driftLine.style.top = `${start[1]}px`;
  elements.driftLine.style.width = `${length}px`;
  elements.driftLine.style.transform = `rotate(${Math.atan2(deltaY, deltaX)}rad)`;
}

const availableInitialWidth = Math.floor(elements.scroll.getBoundingClientRect().width - 32);
const initialSize: [number, number] = [
  clamp(availableInitialWidth, MIN_SIZE[0], PREFERRED_SIZE[0]),
  PREFERRED_SIZE[1],
];

function resizeStageTo (width: number, height: number): void {
  elements.stage.style.width = `${Math.round(clamp(width, MIN_SIZE[0], MAX_SIZE[0]))}px`;
  elements.stage.style.height = `${Math.round(clamp(height, MIN_SIZE[1], MAX_SIZE[1]))}px`;
}

resizeStageTo(...initialSize);

const viewService = new ViewService(new Vector2(...initialSize), {
  container: elements.stage,
  initialZoom: INITIAL_ZOOM,
  initialTranslation: new Vector2(...INITIAL_TRANSLATION),
});

function getCameraInfo () {
  const size = viewService.size;
  const projectionMatrix = new Matrix4().perspective(
    CAMERA.fov * Math.PI / 180,
    size.x / size.y,
    CAMERA.near,
    CAMERA.far,
    true,
  );
  const viewMatrix = new Matrix4()
    .compose(new Vector3(...CAMERA.position), new Quaternion(), new Vector3(1, 1, 1))
    .invert();
  const pureViewProjection = new Matrix4().multiplyMatrices(projectionMatrix, viewMatrix);
  const ndcTranslation = viewSizeToNDC(viewService.translation, size);
  const effectiveScale = viewService.zoom * viewService.contentRatio;
  const viewportMatrix = new Matrix4().compose(
    new Vector3(ndcTranslation.x, ndcTranslation.y, 0),
    new Quaternion(),
    new Vector3(effectiveScale, effectiveScale, 1),
  );
  const viewProjectionMatrix = viewportMatrix.clone().multiply(pureViewProjection);

  return {
    viewProjectionMatrix,
    inverseViewProjectionMatrix: viewProjectionMatrix.clone().invert(),
    viewMatrix: viewMatrix.clone(),
    viewportMatrix,
  };
}

const interactionService = new InteractionService({
  viewportProvider: createViewportProvider(elements.stage, viewService),
  cameraProvider: { getCameraInfo },
  itemTransformProvider: { getWorldMatrix: () => new Matrix4() },
});

function refreshInteraction (): void {
  interactionService.refreshViewport();
  interactionService.refreshCamera();
  interactionService.initInteractionPlane();
}

refreshInteraction();

const logicalPixel = new Vector2(...LOGICAL_PIXEL);
const initialViewPoint = interactionService.getViewPositionByPixelPoint(logicalPixel);
const initialWorldPoint = (() => {
  const worldPoint = interactionService.getWorldPositionByViewPosition(initialViewPoint);

  if (!worldPoint) {
    throw new Error('Unable to create the demo world point.');
  }

  return worldPoint;
})();

function render (): void {
  refreshInteraction();

  const currentSize = viewService.size.toArray();
  const resizeDelta = new Vector2(...currentSize).subtract(new Vector2(...initialSize)).toArray();
  const resizeTranslation = viewService.resizeTranslation.toArray();
  const logicalTranslation = viewService.translation.toArray();
  const playerViewPoint = interactionService.projectPoint(initialWorldPoint.clone());
  const actualSyncedPixel = interactionService.getPixelPositionByViewPoint(playerViewPoint);
  const pixelError = actualSyncedPixel.clone().subtract(logicalPixel).toArray();
  const replayViewPoint = interactionService.getViewPositionByPixelPoint(actualSyncedPixel);
  const screenError = replayViewPoint.clone().subtract(playerViewPoint).toArray();
  const playerError = playerViewPoint.clone().subtract(initialViewPoint).toArray();
  const resized = vectorLength(resizeDelta) > EPSILON;
  const playerStable = vectorLength(playerError) < EPSILON;
  const correct = playerStable && vectorLength(pixelError) < EPSILON && vectorLength(screenError) < EPSILON;
  const result: ContainerResizeVerificationResult = {
    completed: true,
    resized,
    correct,
    playerStable,
    initialSize,
    currentSize,
    resizeDelta,
    resizeTranslation,
    logicalTranslation,
    contentRatio: viewService.contentRatio,
    logicalPixel: LOGICAL_PIXEL,
    initialViewPoint: initialViewPoint.toArray(),
    playerViewPoint: playerViewPoint.toArray(),
    actualSyncedPixel: actualSyncedPixel.toArray(),
    pixelError,
    replayViewPoint: replayViewPoint.toArray(),
    screenError,
  };

  window.__CONTAINER_RESIZE_RESULT__ = result;
  const state = !resized ? 'ready' : correct ? 'pass' : 'fail';

  elements.status.dataset.state = state;
  elements.status.value = !resized
    ? 'READY · 等待 Resize'
    : correct
      ? 'PASS · Resize 后位置正确'
      : 'FAIL · Resize 后位置偏移';
  elements.stage.dataset.result = state;
  elements.metrics.dataset.result = state;
  elements.stageSize.value = `${currentSize[0]} × ${currentSize[1]}`;
  elements.initialSize.textContent = `${initialSize[0]} × ${initialSize[1]}`;
  elements.currentSize.textContent = `${currentSize[0]} × ${currentSize[1]}`;
  elements.sizeDelta.textContent = formatPoint(resizeDelta, true);
  elements.resizeTranslation.textContent = formatPoint(resizeTranslation, true);
  elements.logicalTranslation.textContent = formatPoint(logicalTranslation, true);
  elements.contentRatio.textContent = formatNumber(viewService.contentRatio);
  elements.initialView.textContent = formatPoint(initialViewPoint.toArray());
  elements.playerView.textContent = formatPoint(playerViewPoint.toArray());
  elements.syncedPixel.textContent = formatPoint(actualSyncedPixel.toArray());
  elements.pixelError.textContent = formatPoint(pixelError, true);
  elements.replayView.textContent = formatPoint(replayViewPoint.toArray());
  elements.screenError.textContent = formatPoint(screenError, true);

  setMarkerPosition(elements.playerMarker, playerViewPoint.toArray());
  setMarkerPosition(elements.replayMarker, replayViewPoint.toArray());
  elements.replayMarker.classList.toggle('is-overlap', vectorLength(screenError) < 0.5);
  drawDriftLine(playerViewPoint.toArray(), replayViewPoint.toArray());
}

let dragState: ResizeDragState | undefined;

elements.resizeHandle.addEventListener('pointerdown', event => {
  if (event.button !== 0) {
    return;
  }
  dragState = {
    pointerId: event.pointerId,
    startPointer: [event.clientX, event.clientY],
    startSize: [elements.stage.offsetWidth, elements.stage.offsetHeight],
  };
  elements.resizeHandle.setPointerCapture(event.pointerId);
  document.body.dataset.dragging = 'true';
  event.preventDefault();
});

elements.resizeHandle.addEventListener('pointermove', event => {
  if (event.pointerId !== dragState?.pointerId) {
    return;
  }
  resizeStageTo(
    dragState.startSize[0] + event.clientX - dragState.startPointer[0],
    dragState.startSize[1] + event.clientY - dragState.startPointer[1],
  );
  event.preventDefault();
});

function endResize (event: PointerEvent): void {
  if (event.pointerId !== dragState?.pointerId) {
    return;
  }
  if (elements.resizeHandle.hasPointerCapture(event.pointerId)) {
    elements.resizeHandle.releasePointerCapture(event.pointerId);
  }
  dragState = undefined;
  delete document.body.dataset.dragging;
}

elements.resizeHandle.addEventListener('pointerup', endResize);
elements.resizeHandle.addEventListener('pointercancel', endResize);

elements.resizeHandle.addEventListener('keydown', event => {
  const step = event.shiftKey ? 20 : 10;
  const deltaByKey: Partial<Record<string, [number, number]>> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  const delta = deltaByKey[event.key];

  if (!delta) {
    return;
  }
  resizeStageTo(elements.stage.offsetWidth + delta[0], elements.stage.offsetHeight + delta[1]);
  event.preventDefault();
});

elements.reset.addEventListener('click', () => resizeStageTo(...initialSize));
viewService.on('change', render);
window.addEventListener('pagehide', () => viewService.dispose(), { once: true });
render();
