import { clipPathContractReason, clipRectRadiusScale, clipShape } from './clips';
import { rootSVG } from '../../svg-elements';
import { imageCropWrapper } from '../../image/image-crop';
import { ensureEditableLocalDefinition, localDefinition } from '../resource-definitions';
import { replaceRoundedClipRect, roundedClipGeometry, roundedClipPathData } from './rounded-clip-path';

export function roundedClipImages(element: Element): Element[] {
  const images = element.localName === 'image' ? [element] : Array.from(element.querySelectorAll('image'));

  return images.filter(image => {
    if (image.closest('defs,clipPath,mask,pattern,symbol')) {return false;}
    const clip = localDefinition(image, 'clip-path', ['clipPath']);
    const shape = clip && clipShape(clip);

    if (!clip || !shape || shape.localName !== 'rect' || clipPathContractReason(clip, image) !== undefined) {return false;}
    const geometry = roundedClipGeometry(shape);

    if (!geometry || geometry.rx <= 0 || geometry.ry <= 0) {return false;}
    try {
      roundedClipPathData(geometry);

      return true;
    } catch {
      return false;
    }
  });
}

export function convertRoundedClipImages(images: readonly Element[]): void {
  for (const image of images) {
    const current = localDefinition(image, 'clip-path', ['clipPath']);

    if (!current || !roundedClipNeedsPath(image, current)) {continue;}
    const clip = ensureEditableLocalDefinition(image, 'clip-path', ['clipPath'])?.definition;
    const shape = clip && clipShape(clip);

    if (shape) {replaceRoundedClipRect(shape);}
  }
}

export function roundedClipNeedsPath(image: Element, clip: Element): boolean {
  const shape = clipShape(clip);
  const geometry = shape && roundedClipGeometry(shape);

  if (!shape || shape.localName !== 'rect' || !geometry || geometry.rx <= 0 || geometry.ry <= 0) {return false;}
  const root = rootSVG(image);
  const screenMatrix = (image as SVGGraphicsElement).getScreenCTM?.();
  const rootScreenMatrix = root?.getScreenCTM?.();
  const matrix = screenMatrix && rootScreenMatrix ? screenMatrix : (image as SVGGraphicsElement).getCTM?.();
  const rootMatrix = screenMatrix && rootScreenMatrix ? rootScreenMatrix : root?.getCTM?.();
  const determinant = rootMatrix ? rootMatrix.a * rootMatrix.d - rootMatrix.b * rootMatrix.c : 0;

  if (!matrix || !rootMatrix || Math.abs(determinant) < 1e-12) {
    for (let current: Element | null = image; current && current !== root; current = current.parentElement) {
      if (current.hasAttribute('transform') || (current as SVGElement).style?.getPropertyValue('transform')) {return true;}
    }

    return false;
  }
  const a = (rootMatrix.d * matrix.a - rootMatrix.c * matrix.b) / determinant;
  const b = (-rootMatrix.b * matrix.a + rootMatrix.a * matrix.b) / determinant;
  const c = (rootMatrix.d * matrix.c - rootMatrix.c * matrix.d) / determinant;
  const d = (-rootMatrix.b * matrix.c + rootMatrix.a * matrix.d) / determinant;
  const scale = imageCropWrapper(image) ? { x: 1, y: 1 } : clipRectRadiusScale(clip, image);

  if (!scale || ![a, b, c, d].every(Number.isFinite)) {return true;}
  const radiusX = Math.min(geometry.rx, geometry.width / 2) * scale.x * Math.hypot(a, b);
  const radiusY = Math.min(geometry.ry, geometry.height / 2) * scale.y * Math.hypot(c, d);
  const magnitude = Math.max(radiusX, radiusY, 1);
  const shear = Math.abs(a * c + b * d);
  const axes = Math.max(Math.hypot(a, b) * Math.hypot(c, d), 1);

  return Math.abs(radiusX - radiusY) > 1e-6 * magnitude || shear > 1e-6 * axes;
}
