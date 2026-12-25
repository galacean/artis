import type { ElementEditorHandlerBinding, ElementEditorValue } from '@galacean/design-system/element-editor';
import { PPT_FIELD_HANDLERS } from '../field-handlers';
import { readPPTNativeObject } from '../native-object';
import { rootSVG } from '../svg-elements';
import { clipPathContractReason } from './clipping/clips';
import { filterContractReason } from './filters';
import { markerContractReason } from './markers';
import { gradientContractReason } from './paint/gradients';
import { validPPTUseReferenceIds } from './use-reference';

const selectors = {
  marker: 'marker[id]',
  filter: 'filter[id]',
  clipPath: 'clipPath[id]',
  paint: 'linearGradient[id],radialGradient[id],pattern[id]',
  gradient: 'linearGradient[id],radialGradient[id]',
  use: 'symbol[id],g[id],use[id],rect[id],circle[id],ellipse[id],line[id],path[id],polygon[id],polyline[id],text[id],image[id]',
} as const;

function resourceError(kind: keyof typeof selectors, definition: SVGElement) {
  switch (kind) {
    case 'marker': return markerContractReason(definition);
    case 'filter': return filterContractReason(definition);
    case 'clipPath': return clipPathContractReason(definition);
    case 'paint': return definition.localName === 'pattern' ? undefined : gradientContractReason(definition);
    case 'gradient': return gradientContractReason(definition);
    case 'use': return undefined;
  }
}

/** List resources that are available for current field to reference in SVG definition. */
export function getPPTResourceOptions(
  element: Element,
  kind: keyof typeof selectors,
  { selectedId, binding }: { selectedId?: string; binding?: ElementEditorHandlerBinding } = {},
) {
  const canSelect = (value: ElementEditorValue) => {
    if (!binding) {return true;}
    try {
      return (PPT_FIELD_HANDLERS[binding.name]?.validate?.(element, value, binding)) == null;
    } catch {
      return false;
    }
  };
  const root = rootSVG(element);

  if (!root) {
    return { definitions: [], canSelect };
  }

  const idCounts = new Map<string, number>();

  for (const node of [root, ...root.querySelectorAll('[id]')]) {
    if (node.id) {
      idCounts.set(node.id, (idCounts.get(node.id) ?? 0) + 1);
    }
  }
  const candidates = Array.from(root.querySelectorAll<SVGElement>(selectors[kind])).filter(
    definition => definition !== element && idCounts.get(definition.id) === 1,
  );

  if (kind === 'use') {
    const valid = new Set(validPPTUseReferenceIds(element, candidates.map(candidate => candidate.id)));
    const definitions = candidates.filter(definition => valid.has(definition.id) || (
      definition.id === selectedId &&
      ((definition.ownerDocument.getElementById(definition.id)?.isSameNode(definition)) ?? false) &&
      !readPPTNativeObject(definition)
    ));

    return { definitions, canSelect };
  }

  const definitions = candidates.filter(definition => (
    ((!root.isConnected || root.ownerDocument.getElementById(definition.id)?.isSameNode(definition)) ?? false) &&
    (definition.id === selectedId || ((resourceError(kind, definition) == null) && canSelect(definition.id)))
  ));

  return { definitions, canSelect };
}
