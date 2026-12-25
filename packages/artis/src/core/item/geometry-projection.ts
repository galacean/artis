import { ShapeComponent, spec } from '../../shared';
import type { VFXItem } from '../../shared';
import { deepClone } from '../../utils/common-utils';
import { isShapeItem } from './shape-item';
import type { ShapeItem } from './shape-item';
import { isPenItem } from './pen-item';
import type { PenItem } from './pen-item';
import type { ArtisItem } from './index';
import type { PenPath, GeometryStyle, ShapeDefinition } from '../types/item-property';

export type GeometryItem = ShapeItem | PenItem;
const fitScales = new WeakMap<VFXItem, [number, number]>();

export const STROKE_KEYS = ['strokeCap', 'strokeJoin', 'strokeAlignment', 'strokeMiterLimit'] as const;

export const GEOMETRY_KEYS = ['shape', 'path', 'fill', 'stroke', 'strokeWidth', ...STROKE_KEYS] as const;
type GeometryPatch = Partial<GeometryStyle> & { shape?: ShapeDefinition; path?: PenPath };

/** Read only specified geometry fields, preserving explicit null and 0 so the original scene's stroke settings are not overwritten. */
function pickDefined<T extends object, K extends keyof T> (source: T, keys: readonly K[]): Partial<Pick<T, K>> {
  const result: Partial<Pick<T, K>> = {};

  for (const key of keys) {
    if (source[key] !== undefined) { result[key] = source[key]; }
  }

  return result;
}

/** Only optional stroke properties support explicit clearing; ignore undefined for other fields. */
export function hasGeometryKey (source: GeometryPatch, key: typeof GEOMETRY_KEYS[number]): boolean {
  return source[key] !== undefined || (Object.hasOwn(source, key) && STROKE_KEYS.some(stroke => stroke === key));
}

export function geometryPatch (property: GeometryPatch): GeometryPatch {
  const patch: GeometryPatch = {};

  for (const key of GEOMETRY_KEYS) {
    if (hasGeometryKey(property, key)) { Reflect.set(patch, key, property[key]); }
  }

  return patch;
}

function fitFactor (item: GeometryItem, size: { x: number; y: number } | undefined, unit: number): [number, number] {
  return isShapeItem(item) && size !== undefined && size.x > 0 && size.y > 0
    ? [item.property.width * unit / size.x, item.property.height * unit / size.y] : [1, 1];
}

export function isGeometryItem (item: ArtisItem | undefined): item is GeometryItem {
  return isShapeItem(item) || isPenItem(item);
}

export function scalePenPath (path: PenPath, x: number, y = x): PenPath {
  const scale = (points: PenPath['points']) => points.map(point => ({ x: point.x * x, y: point.y * y }));

  return { points: scale(path.points), easingIns: scale(path.easingIns), easingOuts: scale(path.easingOuts), shapes: deepClone(path.shapes) };
}

/** All lengths are converted from design pixels to local world units. */
export function geometryComponentData (item: GeometryItem, unit: number): spec.ShapeComponentData {
  const property = item.property;
  const paint = (color: GeometryStyle['fill']) => color === null ? [] : [{
    type: spec.FillType.Solid, color: { r: color[0] / 255, g: color[1] / 255, b: color[2] / 255, a: color[3] },
  }];
  const style = { ...pickDefined(property, STROKE_KEYS), fills: paint(property.fill), strokes: paint(property.stroke), strokeWidth: property.strokeWidth * unit,
    renderer: { renderMode: spec.RenderMode.MESH } };
  let geometry: { type: spec.ShapePrimitiveType; [key: string]: unknown };

  if (isPenItem(item)) {
    geometry = { type: spec.ShapePrimitiveType.Custom, ...scalePenPath(item.property.path, unit) };
  } else {
    const shape = item.property.shape;
    const widthPx = Math.max(0.001, property.width);
    const heightPx = Math.max(0.001, property.height);
    const width = widthPx * unit;
    const height = heightPx * unit;

    switch (shape.type) {
      case 'ellipse': geometry = { type: spec.ShapePrimitiveType.Ellipse, xRadius: width / 2, yRadius: height / 2 };

        break;
      case 'polygon': geometry = { type: spec.ShapePrimitiveType.Polygon, radius: width / 2,
        pointCount: Math.max(3, Math.round(shape.pointCount)), roundness: shape.roundness ?? 0 };

        break;
      case 'star': geometry = { type: spec.ShapePrimitiveType.Star, outerRadius: width / 2,
        innerRadius: width / 2 * Math.max(0.01, Math.min(1, shape.innerRadiusRatio)), pointCount: Math.max(3, Math.round(shape.pointCount)),
        innerRoundness: shape.innerRoundness ?? 0, outerRoundness: shape.outerRoundness ?? 0 };

        break;
      default: {
        // The effect is 100% of the shorter side of the rectangle.
        const maxRadiusPx = Math.min(widthPx, heightPx) / 2;
        const roundness = Math.max(0, Math.min(100, (shape.roundness ?? 0) / maxRadiusPx * 100));

        geometry = { type: spec.ShapePrimitiveType.Rectangle, width, height, roundness };
      }
    }
  }

  return { ...geometry, ...style, id: `${item.vfxItemId}-shape`, item: { id: item.vfxItemId }, dataType: spec.DataType.ShapeComponent } as spec.ShapeComponentData;
}

/** Import the primitive's non-ratios of the adaptive proportions from the persisted dimensions and the current geometry when restoring. */
export function geometryFitScale (item: GeometryItem, playerItem: VFXItem, unit: number): [number, number] {
  const cached = fitScales.get(playerItem);

  if (cached) { return cached; }
  const bounds = playerItem.getComponent(ShapeComponent)?.getBoundingBox();
  const size = bounds?.getSize();
  const factor = fitFactor(item, size, unit);

  fitScales.set(playerItem, factor);

  return factor;
}

/** Update the component to separate the aspect ratio adjustment from user zoom, ensuring that `transform.size` remains a unit value. */
export function applyGeometry (item: GeometryItem, playerItem: VFXItem, unit: number, initial = false, changed: readonly string[] = GEOMETRY_KEYS): void {
  const component = playerItem.getComponent(ShapeComponent);
  const previous = initial ? [1, 1] : geometryFitScale(item, playerItem, unit);
  const fills = !initial && !changed.includes('fill') ? component.fills.slice() : undefined;
  const strokes = !initial && !changed.includes('stroke') ? component.strokes.slice() : undefined;

  const data = geometryComponentData(item, unit);
  const original = component.definition as Partial<spec.ShapeComponentData> | undefined;

  // When loading the scene, the definition ID of the track mask is parsed into a runtime object.
  // Edit geometry outside of the serialization context, replaying these references will lose the existing mask.
  const next = { ...original, ...data, renderer: original?.renderer ?? data.renderer, trackMatte: undefined };

  for (const key of STROKE_KEYS) {
    if (changed.includes(key) && item.property[key] === undefined) { delete next[key]; }
  }
  component.fromData(next);
  if (fills) { component.fills = fills; }
  if (strokes) { component.strokes = strokes; }
  const size = component.getBoundingBox().getSize();
  const factor = fitFactor(item, size, unit);

  playerItem.transform.scaleBy(factor[0] / previous[0], factor[1] / previous[1], 1);
  playerItem.transform.setSize(1, 1);
  fitScales.set(playerItem, factor);
}

/** Gizmo already changed runtime geometry; write back data without reapplying the changes. */
export function syncGeometry (item: GeometryItem, playerItem: VFXItem, unit: number): void {
  const component = playerItem.getComponent(ShapeComponent);
  const factor = geometryFitScale(item, playerItem, unit);
  const size = component.getBoundingBox().getSize();

  item.property.width = Math.round(size.x / unit * factor[0] * 1e6) / 1e6;
  item.property.height = Math.round(size.y / unit * factor[1] * 1e6) / 1e6;
  item.property.scale = [item.property.scale[0] / factor[0], item.property.scale[1] / factor[1]];
  if (isPenItem(item)) {
    item.property.path = scalePenPath(component.shape as unknown as PenPath, 1 / unit);
  }
}

/** Local exports to maintain basic shape while adjusting pixel ratios. */
export function geometryExportFit (item: GeometryItem, playerItem: VFXItem): [number, number] {
  const cached = fitScales.get(playerItem);

  if (cached) { return cached; }
  if (isPenItem(item)) { return [1, 1]; }
  const shape = playerItem.getComponent(ShapeComponent).shape as unknown as {
    width?: number; xRadius?: number; radius?: number; outerRadius?: number;
  };
  const intrinsicWidth = shape.width ?? (shape.xRadius ?? shape.radius ?? shape.outerRadius ?? 0) * 2;

  return geometryFitScale(item, playerItem, intrinsicWidth / Math.max(item.property.width, 0.001));
}

/** Only fields that are editable are synchronized; the rest are preserved from the original scene. */
export function snapshotGeometryComponent (component: ShapeComponent): spec.ShapeComponentData;
export function snapshotGeometryComponent (component: ShapeComponent | undefined): spec.ShapeComponentData | undefined;
export function snapshotGeometryComponent (component: ShapeComponent | undefined): spec.ShapeComponentData | undefined {
  if (!component) { return; }
  const paints = (values: ShapeComponent['fills']) => values.filter(paint => paint.type === spec.FillType.Solid).map(paint => ({
    type: spec.FillType.Solid, color: { r: paint.color.r, g: paint.color.g, b: paint.color.b, a: paint.color.a },
  }));

  return { ...deepClone(component.definition), id: component.getInstanceId(), item: { id: component.item.getInstanceId() }, dataType: spec.DataType.ShapeComponent, ...deepClone(component.shape),
    ...component.fills.every(paint => paint.type === spec.FillType.Solid) ? { fills: paints(component.fills) } : {},
    ...component.strokes.every(paint => paint.type === spec.FillType.Solid) ? { strokes: paints(component.strokes) } : {},
    ...pickDefined(component, STROKE_KEYS), strokeWidth: component.strokeWidth } as spec.ShapeComponentData;
}

/** Convert a raw ShapeComponent without Artis metadata into an editable element. */
export function readGeometryProperty (component: ShapeComponent, unit: number): {
  width: number; height: number; style: GeometryStyle; shape?: ShapeItem['property']['shape']; path?: PenPath;
} {
  const geometry = component.shape as typeof component.shape & {
    points?: PenPath['points']; easingIns?: PenPath['easingIns']; easingOuts?: PenPath['easingOuts']; shapes?: PenPath['shapes'];
    roundness?: number; pointCount?: number; innerRadius?: number; outerRadius?: number; innerRoundness?: number; outerRoundness?: number;
  };
  const color = (paint: ShapeComponent['fills'][number] | undefined): GeometryStyle['fill'] => paint?.type === spec.FillType.Solid
    ? [paint.color.r * 255, paint.color.g * 255, paint.color.b * 255, paint.color.a] : null;
  const size = component.getBoundingBox().getSize();
  const base = { width: size.x / unit, height: size.y / unit,
    style: { ...pickDefined(component, STROKE_KEYS), fill: color(component.fills[0]), stroke: color(component.strokes[0]), strokeWidth: component.strokeWidth / unit } };

  switch (geometry.type) {
    case spec.ShapePrimitiveType.Custom:
      return { ...base, path: scalePenPath(geometry as unknown as PenPath, 1 / unit) };
    case spec.ShapePrimitiveType.Ellipse: return { ...base, shape: { type: 'ellipse' } };
    case spec.ShapePrimitiveType.Polygon: return { ...base, shape: { type: 'polygon', pointCount: geometry.pointCount ?? 6, roundness: geometry.roundness } };
    case spec.ShapePrimitiveType.Star: return { ...base, shape: { type: 'star', pointCount: geometry.pointCount ?? 5,
      innerRadiusRatio: (geometry.innerRadius ?? 0.5) / (geometry.outerRadius === undefined || geometry.outerRadius === 0 ? 1 : geometry.outerRadius), innerRoundness: geometry.innerRoundness, outerRoundness: geometry.outerRoundness } };
    default: {
      const maxRadiusPx = Math.min(base.width, base.height) / 2;
      const percentage = Math.max(0, Math.min(100, geometry.roundness ?? 0));

      return { ...base, shape: { type: 'rect', roundness: percentage / 100 * maxRadiusPx } };
    }
  }
}
