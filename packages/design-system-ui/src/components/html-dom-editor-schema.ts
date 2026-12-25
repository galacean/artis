import { COMMON_STYLE_SECTIONS, TEXT_STYLE_SECTIONS } from './html-element-quick-edit-schema';
import type { HtmlStyleSectionSchema } from './html-element-quick-edit-types';

// Keep the public schemas intact; the inspector groups the same editable fields
// by the visual structure of the selected element.
const PANEL_SIZE_SECTIONS: HtmlStyleSectionSchema[] = [{
  title: '尺寸',
  fields: COMMON_STYLE_SECTIONS[0].fields.filter(field => field.key === 'width' || field.key === 'height'),
}];
const PANEL_CONTAINER_SECTIONS: HtmlStyleSectionSchema[] = [{
  title: '容器',
  boxModels: ['padding', 'margin'],
  composites: ['border'],
  fields: ['backgroundColor', 'borderRadius'].flatMap(key =>
    COMMON_STYLE_SECTIONS[1].fields.filter(field => field.key === key).map(field => ({
      ...field,
      label: key === 'backgroundColor' ? '填充' : field.label,
    }))),
}];
const PANEL_EXTRA_SECTIONS: HtmlStyleSectionSchema[] = [{
  title: '更多外观',
  composites: ['outline'],
  fields: COMMON_STYLE_SECTIONS[1].fields.filter(field => field.key === 'opacity' || field.key === 'boxShadow'),
}, {
  title: '尺寸限制',
  fields: COMMON_STYLE_SECTIONS[0].fields.filter(field => field.key !== 'width' && field.key !== 'height'),
}];
const PANEL_TEXT_SECTIONS = TEXT_STYLE_SECTIONS.map(section => ({
  ...section,
  fields: ['fontFamily', 'fontWeight', 'fontSize', 'color', 'lineHeight', 'letterSpacing', 'textAlign'].flatMap(key =>
    section.fields.filter(field => field.key === key).map(field => ({
      ...field,
      label: key === 'color' ? '颜色' : field.label,
    }))),
}));

/** Determine the configuration for quickly editing the fields to display and how to group them. */
export type HtmlQuickEditSchema = {
  id: string;
  textSections: HtmlStyleSectionSchema[];
  commonSections: HtmlStyleSectionSchema[];
  extraSections: HtmlStyleSectionSchema[];
}

/** The HTML field group editor is built-in. The host can limit the selection area and field group. */
export const DEFAULT_HTML_QUICK_EDIT_SCHEMA: HtmlQuickEditSchema = {
  id: 'html-dom',
  textSections: PANEL_TEXT_SECTIONS,
  commonSections: [...PANEL_SIZE_SECTIONS, ...PANEL_CONTAINER_SECTIONS],
  extraSections: [...PANEL_EXTRA_SECTIONS, ...COMMON_STYLE_SECTIONS.slice(2)],
};
