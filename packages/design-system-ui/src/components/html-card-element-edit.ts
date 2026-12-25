import type { HtmlElementPatchOperation } from '@galacean/design-system/html-element-patch';

export const HTML_CARD_ELEMENT_EDIT_PATCH_KIND = 'html-element-edit';

export type HtmlCardElementEditPatch =
  | {
    action: 'begin';
    kind: typeof HTML_CARD_ELEMENT_EDIT_PATCH_KIND;
  }
  | {
    action: 'apply';
    baseRevision: number;
    kind: typeof HTML_CARD_ELEMENT_EDIT_PATCH_KIND;
    operations: readonly HtmlElementPatchOperation[];
    selector: string;
  }
  | {
    action: 'cancel';
    kind: typeof HTML_CARD_ELEMENT_EDIT_PATCH_KIND;
  }
  | {
    action: 'commit';
    kind: typeof HTML_CARD_ELEMENT_EDIT_PATCH_KIND;
  }
  | {
    action: 'complete';
    kind: typeof HTML_CARD_ELEMENT_EDIT_PATCH_KIND;
  }
  | {
    action: 'rollback';
    kind: typeof HTML_CARD_ELEMENT_EDIT_PATCH_KIND;
  }
  | {
    action: 'save';
    kind: typeof HTML_CARD_ELEMENT_EDIT_PATCH_KIND;
  }

export function isHtmlCardElementEditPatch (
  value: unknown,
): value is HtmlCardElementEditPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const patch = value as Record<string, unknown>;

  if (patch.kind !== HTML_CARD_ELEMENT_EDIT_PATCH_KIND) {
    return false;
  }
  if (patch.action === 'begin' || patch.action === 'cancel' ||
      patch.action === 'commit' || patch.action === 'complete' ||
      patch.action === 'rollback' || patch.action === 'save') {
    return true;
  }

  return patch.action === 'apply' &&
    Number.isInteger(patch.baseRevision) &&
    typeof patch.selector === 'string' &&
    Array.isArray(patch.operations);
}
