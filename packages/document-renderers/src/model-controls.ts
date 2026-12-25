import { math } from '@galacean/effects';
import type { Camera } from '@galacean/effects';
import { fov, frameDistance, initialPitch, initialYaw } from './model-framing.js';
import type { Frame } from './model-framing.js';

type Pointer = { x: number; y: number };

/** Orbit the model in world space. Keep the framing proportional when a card resizes. */
export function modelControls(canvas: HTMLCanvasElement, camera: Camera, frame: Frame, invalidate: () => void) {
  const events = new AbortController();
  const options = { signal: events.signal };
  const pointers = new Map<number, Pointer>();
  const target = new math.Vector3(...frame.center);
  let yaw = initialYaw, pitch = initialPitch, zoom = 1;
  let fit = frame.radius;

  const apply = () => {
    const distance = fit * zoom;
    const horizontal = Math.cos(pitch) * distance;

    camera.position = new math.Vector3(
      target.x + Math.sin(yaw) * horizontal,
      target.y + Math.sin(pitch) * distance,
      target.z + Math.cos(yaw) * horizontal,
    );
    const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
    const sp = Math.sin(pitch / 2), cp = Math.cos(pitch / 2);

    camera.setQuat(new math.Quaternion(-cy * sp, sy * cp, sy * sp, cy * cp));
    invalidate();
  };
  const reset = (): void => {
    target.set(...frame.center);
    yaw = initialYaw;
    pitch = initialPitch;
    zoom = 1;
    apply();
  };
  const resize = (aspect: number): void => {
    camera.aspect = aspect;
    fit = frameDistance(frame, aspect);
    camera.near = frame.radius * 0.01;
    camera.far = fit * 12 + frame.radius;
    apply();
  };
  const scale = (factor: number) => {
    zoom = Math.max(frame.radius * 0.05 / fit, Math.min(10, zoom * factor));
  };
  const pan = (dx: number, dy: number) => {
    const units = 2 * fit * zoom * Math.tan(fov * Math.PI / 360) / Math.max(1, canvas.clientHeight);
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch);

    target.x -= units * (dx * cy + dy * sp * sy);
    target.y += units * dy * Math.cos(pitch);
    target.z += units * (dx * sy - dy * sp * cy);
  };

  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }, options);
  const release = (event: PointerEvent) => pointers.delete(event.pointerId);

  canvas.addEventListener('lostpointercapture', release, options);
  canvas.addEventListener('pointercancel', release, options);
  canvas.addEventListener('pointerup', release, options);
  canvas.addEventListener('pointermove', e => {
    const previous = pointers.get(e.pointerId);

    if (!previous) { return; }
    const dx = e.clientX - previous.x, dy = e.clientY - previous.y;
    const other = [...pointers.values()].find(point => point !== previous);

    if (other) {
      const separation = Math.hypot(e.clientX - other.x, e.clientY - other.y);

      const last = Math.hypot(previous.x - other.x, previous.y - other.y);

      if (separation > 0 && last > 0) { scale(last / separation); }
      pan(dx / 2, dy / 2);
    } else if (e.buttons === 2 || e.ctrlKey || e.shiftKey || e.metaKey) {
      pan(dx, dy);
    } else if (e.buttons === 4) {
      scale(Math.exp(dy * 0.01));
    } else {
      const speed = 2 * Math.PI / Math.max(1, canvas.clientHeight);
      const limit = Math.PI / 2 - 0.001;

      yaw -= dx * speed;
      pitch = Math.max(-limit, Math.min(limit, pitch + dy * speed));
    }
    previous.x = e.clientX;
    previous.y = e.clientY;
    apply();
  }, options);
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;

    scale(Math.exp(event.deltaY * unit * 0.001));
    apply();
  }, { ...options, passive: false });
  canvas.addEventListener('contextmenu', event => event.preventDefault(), options);

  return { reset, resize, dispose: () => events.abort() };
}
