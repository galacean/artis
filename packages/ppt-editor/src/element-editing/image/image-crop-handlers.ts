import type {
  ElementEditorFieldHandler,
  ElementEditorTransaction,
  ElementEditorValue,
  ElementMutationOptions,
} from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../types';
import { clipPathContractReason, clipRectRadii, clipShape, clipShapeType, fitClipPathToImage, setClipRectPhysicalRadius } from '../resources/clipping/clips';
import { assertEditable, rootSVG } from '../svg-elements';
import {
  imageCropWrapper,
  planImageCropFitRebase,
  readImageCrop,
  readImageCropControl,
  requiresPPTImageCropFitRebase,
  setImageCrop,
} from './image-crop';
import type { ImageCropRect } from './image-crop';
import { ensureEditableLocalDefinition, localDefinition } from '../resources/resource-definitions';
import { transformCustomClip } from '../resources/clipping/clip-transform';
import { capturePPTImageMutation } from './image-mutation';
import { replaceRoundedClipRect } from '../resources/clipping/rounded-clip-path';
import { roundedClipNeedsPath } from '../resources/clipping/rounded-clip-resize';

export { requiresPPTImageCropFitRebase } from './image-crop';

/** Replace the image and its cropping area so that both adjustments can be undone together. */
export function replacePPTImageSource(
  image: Element,
  href: string,
  source: { width: number; height: number } | undefined,
  options: ElementMutationOptions = {},
): ElementEditorTransaction {
  assertEditable(image);
  const root = rootSVG(image);

  if (!root || image.localName !== 'image' || !href) {throw new PPTElementEditError('TARGET', '当前图片无法替换');}
  const transaction = capturePPTImageMutation(image, options);

  try {
    if (requiresPPTImageCropFitRebase(image)) {
      if (!source) {throw new PPTElementEditError('VALUE', '无法读取替换图片尺寸');}
      const plan = planImageCropFitRebase(image, source);
      const changed = (['x', 'y', 'width', 'height'] as const).some(key => plan.before[key] !== plan.after[key]);
      const wrapper = imageCropWrapper(image)!;

      if (changed && wrapper.hasAttribute('clip-path')) {throw new PPTElementEditError('VALUE', '当前图片的外层裁剪路径无法随替换同步调整');}
      const original = changed ? localDefinition(image, 'clip-path', ['clipPath']) : undefined;
      const reference = changed ? image.style?.getPropertyValue('clip-path') || image.getAttribute('clip-path') : undefined;

      if (reference !== null && reference !== undefined && reference !== '' && reference !== 'none' && !original) {throw new PPTElementEditError('VALUE', '图片裁剪路径无法解析');}
      const reason = original && clipPathContractReason(original, image);

      if (reason !== undefined) {throw new PPTElementEditError('VALUE', reason);}
      const kind = original && clipShapeType(original);
      const radii = original && clipRectRadii(original, image);
      const physicalRadius = radii ? radii.x * radii.scaleX : undefined;
      const clip = original ? ensureEditableLocalDefinition(image, 'clip-path', ['clipPath'])?.definition : undefined;

      plan.apply();
      if (clip) {
        if (kind === 'path' || kind === 'polygon') {transformCustomClip(clip, plan.before, plan.after);} else {fitClipPathToImage(clip, image);}
        if (physicalRadius !== undefined) {setClipRectPhysicalRadius(clip, image, physicalRadius);}
        if (roundedClipNeedsPath(image, clip)) {
          const shape = clipShape(clip);

          if (shape) {replaceRoundedClipRect(shape);}
        }
        const nextReason = clipPathContractReason(clip, image);

        if (nextReason !== undefined) {throw new PPTElementEditError('VALUE', nextReason);}
      }
    }
    image.setAttribute('href', href);
    image.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');

    return transaction.finish();
  } catch (error) {
    transaction.rollback();
    throw error;
  }
}

function getCropField(property: string | undefined): keyof ImageCropRect {
  const key = (property ?? '').replace(/^crop\./, '');

  if (['x', 'y', 'width', 'height'].includes(key)) {return key as keyof ImageCropRect;}

  return 'width';
}

function parseCropNumber(value: ElementEditorValue, label: string, positive = false): number {
  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed) || (positive && parsed <= 0)) {throw new PPTElementEditError('VALUE', `${label}必须是有效${positive ? '正' : ''}数值`);}

  return parsed;
}

export const PPT_IMAGE_CROP_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: element => {
    const wrapper = imageCropWrapper(element);
    const root = rootSVG(element);

    return [element, ...(wrapper ? [wrapper] : []), ...(root ? [root] : [])];
  },
  read: (element, binding) => {
    try {
      if (element.localName !== 'image') {return { value: null, disabledReason: '只有图片可以裁剪' };}

      return { value: readImageCropControl(element)[getCropField(binding.property)] };
    } catch (error) {
      return {
        value: null,
        disabledReason: error instanceof Error ? error.message : '图片裁剪不可编辑',
      };
    }
  },
  validate: (element, value, binding) => {
    try {
      assertEditable(element);
      if (element.localName !== 'image') {return '只有图片可以裁剪';}
      const key = getCropField(binding.property);

      parseCropNumber(value, '裁剪数值', key === 'width' || key === 'height');

      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : '图片裁剪值无效';
    }
  },
  apply: (element, value, binding, context) => {
    assertEditable(element);
    const root = rootSVG(element);

    if (!root) {throw new PPTElementEditError('TARGET', '当前页面没有 SVG 根节点');}
    const transaction = capturePPTImageMutation(element, context);

    try {
      const key = getCropField(binding.property);
      const crop = { ...readImageCropControl(element) };

      crop[key] = parseCropNumber(value, '裁剪数值', key === 'width' || key === 'height');
      const wrapper = imageCropWrapper(element);

      if (wrapper?.hasAttribute('clip-path') === true) {throw new PPTElementEditError('VALUE', '当前图片的外层裁剪路径不能随裁剪范围调整');}
      const originalClip = localDefinition(element, 'clip-path', ['clipPath']);
      const reference = (element).style?.getPropertyValue('clip-path') || element.getAttribute('clip-path');

      if (reference !== null && reference !== undefined && reference !== '' && reference !== 'none' && !originalClip) {throw new PPTElementEditError('VALUE', '图片裁剪路径无法解析');}
      let clip: Element | undefined;
      let physicalRadius: number | undefined;
      let shapeType: ReturnType<typeof clipShapeType>;
      let customBefore: ImageCropRect | undefined;

      if (originalClip) {
        shapeType = clipShapeType(originalClip);
        const reason = clipPathContractReason(originalClip, element);

        if (reason !== undefined) {throw new PPTElementEditError('VALUE', reason);}
        if (!shapeType) {throw new PPTElementEditError('VALUE', '当前裁剪轮廓无法识别');}
        if (shapeType === 'path' || shapeType === 'polygon') {
          customBefore = wrapper
            ? readImageCrop(element)
            : originalClip.getAttribute('clipPathUnits') === 'objectBoundingBox'
              ? { x: 0, y: 0, width: 1, height: 1 }
              : {
                  x: Number(element.getAttribute('x') ?? 0),
                  y: Number(element.getAttribute('y') ?? 0),
                  width: Number(element.getAttribute('width')),
                  height: Number(element.getAttribute('height')),
                };
        }
        const radii = clipRectRadii(originalClip, element);

        if (radii) {physicalRadius = radii.x * radii.scaleX;}
        clip = ensureEditableLocalDefinition(element, 'clip-path', ['clipPath'])?.definition;
      }
      const full = Math.abs(crop.x) < 1e-9 && Math.abs(crop.y) < 1e-9 &&
        Math.abs(crop.width - 1) < 1e-9 && Math.abs(crop.height - 1) < 1e-9;

      if (clip && wrapper && full) {
        if (customBefore) {
          transformCustomClip(clip, customBefore, { x: 0, y: 0, width: 1, height: 1 });
        } else {
          wrapper.setAttribute('viewBox', '0 0 1 1');
          fitClipPathToImage(clip, element);
        }
        clip.setAttribute('clipPathUnits', 'objectBoundingBox');
      }
      setImageCrop(element, crop);
      const nextWrapper = imageCropWrapper(element);

      if (clip && nextWrapper) {
        if (customBefore) {
          transformCustomClip(clip, customBefore, readImageCrop(element));
          clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
          nextWrapper.setAttribute('data-pptx-crop', '1');
        } else {
          fitClipPathToImage(clip, element);
        }
      }
      if (clip && physicalRadius !== undefined) {setClipRectPhysicalRadius(clip, element, physicalRadius);}
      if (clip && roundedClipNeedsPath(element, clip)) {
        const shape = clipShape(clip);

        if (shape) {replaceRoundedClipRect(shape);}
      }
      if (clip) {
        const reason = clipPathContractReason(clip, element);

        if (reason !== undefined) {throw new PPTElementEditError('VALUE', reason);}
      }

      return transaction.finish();
    } catch (error) {
      transaction.rollback();
      throw error;
    }
  },
};
