import type { ElementEditorFieldHandlers, ElementEditorSchema } from '@galacean/design-system/element-editor';
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { PPT_PAGE_FIELD_HANDLER } from './page-field-handlers';

/** Default field configuration for editing page background and layout properties. */
export const PPT_PAGE_SCHEMA: ElementEditorSchema = {
  id: 'ppt-page',
  selection: {
    namespace: 'svg',
    includeSelector: 'body > svg',
  },
  sections: [
    {
      title: '页面尺寸',
      fields: [
        {
          key: 'pageWidth',
          label: '宽度',
          control: 'number',
          min: 1,
          max: 100000,
          step: 1,
          binding: {
            kind: 'handler',
            name: 'ppt.page',
            property: 'page.width',
          },
        },
        {
          key: 'pageHeight',
          label: '高度',
          control: 'number',
          min: 1,
          max: 100000,
          step: 1,
          binding: {
            kind: 'handler',
            name: 'ppt.page',
            property: 'page.height',
          },
        },
      ],
    },
    {
      title: '页面背景',
      fields: [
        {
          key: 'pageBackgroundKind',
          label: '背景类型',
          control: 'select',
          options: [
            { label: '无', value: 'none' },
            { label: '纯色', value: 'solid' },
            { label: '线性渐变', value: 'linearGradient' },
            { label: '径向渐变', value: 'radialGradient' },
            { label: '图案', value: 'pattern' },
          ],
          binding: {
            kind: 'handler',
            name: 'ppt.page',
            property: 'background.kind',
          },
        },
        {
          key: 'pageBackgroundColor',
          label: '背景颜色',
          control: 'color',
          visibleWhen: values => values.pageBackgroundKind === 'solid',
          binding: {
            kind: 'handler',
            name: 'ppt.page',
            property: 'background.color',
          },
        },
      ],
    },
  ],
};

export const PPT_PAGE_FIELD_HANDLERS: ElementEditorFieldHandlers = {
  'ppt.page': PPT_PAGE_FIELD_HANDLER,
};

type SessionOptions = Omit<NonNullable<Parameters<typeof createElementEditorSession>[2]>, 'handlers'>;

/** Create an edit session that supports undo and redo for the slideshow page. */
export function createPPTPageSession(
  element: Element,
  { schema = PPT_PAGE_SCHEMA, ...options }: SessionOptions & { schema?: ElementEditorSchema } = {},
) {
  return createElementEditorSession(schema, element, { ...options, handlers: PPT_PAGE_FIELD_HANDLERS });
}
