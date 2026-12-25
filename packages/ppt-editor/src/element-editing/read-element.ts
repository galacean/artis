import type { PPTElementValue } from '../types';
import { readAttributes } from './svg-attributes';
import { assertSVGElement, readOnlyReason } from './svg-elements';
import { readGeometry } from './geometry/geometry';
import { textGeometryReason } from './text/text-geometry';
import { resizeDisabledReason } from './geometry/native-geometry';
import { readText } from './text/text-elements';

/** Read the editable attributes and content of the target SVG element. */
export function readPPTElement (element: Element): PPTElementValue {
  assertSVGElement(element);
  let geometry: PPTElementValue['geometry'];
  let geometryDisabledReason: string | undefined;

  try {
    const geometryReason = textGeometryReason(element);

    if (geometryReason) {
      throw new TypeError(geometryReason);
    }
    geometry = readGeometry(element);
  } catch (error) {
    geometryDisabledReason = error instanceof Error ? error.message : '当前元素无法读取几何';
  }
  const reason = readOnlyReason(element);

  return {
    tagName: element.localName,
    label: element.id || element.localName,
    ...(reason ? { readOnlyReason: reason } : {}),
    ...(geometry ? { geometry } : { geometryDisabledReason }),
    ...readText(element),
    resizeDisabledReason: resizeDisabledReason(element),
    resizeUniform: element.localName === 'circle',
    attributes: readAttributes(element),
  };
}
