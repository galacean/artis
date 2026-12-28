import type { AnnotationControlValue, AnnotationPoint, AnnotationSubject } from '@galacean/artis-app-protocol';

type Field = { id: string; label: string; reference?: string };
export type AnnotationControlSpec = Field & (
  | { type: 'range'; currentValue: number; min: number; max: number; step: number }
  | { type: 'color'; currentValue: string }
  | { type: 'select'; currentValue: string; options: { label: string; value: string }[] }
  | { type: 'toggle'; currentValue: boolean }
);
export type AnnotationSurfaceHit = Omit<AnnotationSubject, 'surfaceId'> & {
  controls?: AnnotationControlSpec[];
  applyControl?(id: string, value: AnnotationControlValue, phase: 'preview' | 'preview-original' | 'reset'): void;
};
export type AnnotationSurface = {
  id: string;
  /** Coordinates are normalized to the owning item's visible content. */
  hitTest(point: AnnotationPoint, signal: AbortSignal): AnnotationSurfaceHit | undefined | Promise<AnnotationSurfaceHit | undefined>;
};
export type AnnotationRequest = {
  target: AnnotationSurfaceHit;
  initialComment?: string;
  point?: AnnotationPoint;
};
export type AnnotationRegistration = {
  request(request: AnnotationRequest): boolean;
  dispose(): void;
};
/** Scoped to one mounted viewer. Requests open an editor and never send messages. */
export type ViewerAnnotations = {
  label: string;
  registerSurface(surface: AnnotationSurface): AnnotationRegistration;
};
