import { renderToStaticMarkup } from 'react-dom/server';
import { ConfigProvider } from 'antd';
import { describe, expect, it, vi } from 'vitest';

import { HtmlElementQuickEditPanel } from './html-element-quick-edit';
import type { HtmlElementQuickEditPanelProps } from './html-element-quick-edit';
import type { HtmlQuickEditValues, HtmlTargetKind } from './html-element-quick-edit-types';
import { DEFAULT_HTML_QUICK_EDIT_SCHEMA } from './html-dom-editor-schema';

const values: HtmlQuickEditValues = {
  alt: '海报',
  alignItems: '',
  aspectRatio: '',
  backgroundColor: '',
  borderColor: '',
  borderRadius: '',
  borderStyle: '',
  borderWidth: '',
  boxShadow: '',
  bottom: '',
  color: '',
  display: '',
  flexDirection: '',
  flexWrap: '',
  fontFamily: '',
  fontSize: '',
  fontWeight: '',
  gap: '',
  gridTemplateColumns: '',
  height: '',
  imageSrc: 'https://example.com/poster.png',
  justifyContent: '',
  left: '',
  letterSpacing: '',
  lineHeight: '',
  margin: '',
  marginBottom: '',
  marginLeft: '',
  marginRight: '',
  marginTop: '',
  maxHeight: '',
  maxWidth: '',
  minHeight: '',
  minWidth: '',
  objectFit: '',
  objectPosition: '',
  opacity: 1,
  outlineColor: '',
  outlineStyle: '',
  outlineWidth: '',
  overflow: '',
  padding: '',
  paddingBottom: '',
  paddingLeft: '',
  paddingRight: '',
  paddingTop: '',
  position: '',
  right: '',
  text: '可编辑文本',
  textAlign: '',
  top: '',
  width: '',
  zIndex: '',
};

function renderPanel(kind: HtmlTargetKind) {
  return renderToStaticMarkup(
    <ConfigProvider prefixCls="host-ui">
      <HtmlElementQuickEditPanel
        imageUploading={false}
        getStyleSource={property =>
          property === 'color' ? 'tailwind' : property === 'background-color' ? 'computed' : undefined
        }
        isCompositeStyleModified={() => false}
        isStyleModified={() => false}
        kind={kind}
        values={values}
        onAttributeChange={vi.fn()}
        onCompositeStyleChange={vi.fn()}
        onCompositeStyleReset={vi.fn()}
        onImageFileChange={vi.fn()}
        onInteractionEnd={vi.fn()}
        onStyleBatchChange={vi.fn()}
        onStyleBatchReset={vi.fn()}
        onStyleChange={vi.fn()}
        onStyleReset={vi.fn()}
        onTextChange={vi.fn()}
      />
    </ConfigProvider>,
  );
}

function renderPanelWithValues(
  kind: HtmlTargetKind,
  nextValues: HtmlQuickEditValues,
  renderIcon?: HtmlElementQuickEditPanelProps['renderIcon'],
) {
  return renderToStaticMarkup(
    <HtmlElementQuickEditPanel
      schema={{
        ...DEFAULT_HTML_QUICK_EDIT_SCHEMA,
        extraSections: DEFAULT_HTML_QUICK_EDIT_SCHEMA.extraSections.map(section => ({
          ...section,
          defaultCollapsed: false,
        })),
      }}
      renderIcon={renderIcon}
      imageUploading={false}
      isCompositeStyleModified={() => false}
      isStyleModified={() => false}
      kind={kind}
      values={nextValues}
      onAttributeChange={vi.fn()}
      onCompositeStyleChange={vi.fn()}
      onCompositeStyleReset={vi.fn()}
      onImageFileChange={vi.fn()}
      onInteractionEnd={vi.fn()}
      onStyleBatchChange={vi.fn()}
      onStyleBatchReset={vi.fn()}
      onStyleChange={vi.fn()}
      onStyleReset={vi.fn()}
      onTextChange={vi.fn()}
    />,
  );
}

describe('HtmlElementQuickEditPanel', () => {
  it('renders a business field inside the same row and theme without adding unsupported actions', () => {
    const renderField = vi.fn((field, control) =>
      field.key === 'width' ? (
        <fieldset disabled data-business-field>
          {control}
        </fieldset>
      ) : (
        control
      ),
    );
    const html = renderToStaticMarkup(
      <HtmlElementQuickEditPanel
        renderField={renderField}
        kind="generic"
        values={values}
        imageUploading={false}
        schema={{
          id: 'business',
          textSections: [],
          commonSections: [
            { title: '尺寸', fields: [{ key: 'width', property: 'width', label: '宽度', accessibleLabel: '画布宽度', control: 'number' }] },
          ],
          extraSections: [],
        }}
        isStyleModified={() => false}
        isCompositeStyleModified={() => false}
        onAttributeChange={vi.fn()}
        onCompositeStyleChange={vi.fn()}
        onCompositeStyleReset={vi.fn()}
        onImageFileChange={vi.fn()}
        onInteractionEnd={vi.fn()}
        onStyleBatchChange={vi.fn()}
        onStyleBatchReset={vi.fn()}
        onStyleChange={vi.fn()}
        onStyleReset={vi.fn()}
        onTextChange={vi.fn()}
      />,
    );

    expect(html).toContain('artis-ds-ui-html-field-control');
    expect(html).toContain('data-business-field="true"');
    expect(html).toContain('aria-label="画布宽度"');
    expect(html).toContain('aria-label="还原画布宽度的本次调整"');
    expect(renderField).toHaveBeenCalledOnce();
  });
  it('passes mixed color placeholders through the shared field options', () => {
    const html = renderToStaticMarkup(
      <HtmlElementQuickEditPanel
        getFieldOptions={() => ({ placeholder: '混合值', opacityInputReadOnly: true })}
        kind="generic"
        values={{ ...values, backgroundColor: '' }}
        imageUploading={false}
        schema={{
          id: 'mixed-color',
          textSections: [],
          commonSections: [
            {
              title: '样式',
              fields: [
                {
                  key: 'backgroundColor',
                  property: 'background-color',
                  label: '填充',
                  control: 'color',
                },
              ],
            },
          ],
          extraSections: [],
        }}
        isStyleModified={() => false}
        isCompositeStyleModified={() => false}
        onAttributeChange={vi.fn()}
        onCompositeStyleChange={vi.fn()}
        onCompositeStyleReset={vi.fn()}
        onImageFileChange={vi.fn()}
        onInteractionEnd={vi.fn()}
        onStyleBatchChange={vi.fn()}
        onStyleBatchReset={vi.fn()}
        onStyleChange={vi.fn()}
        onStyleReset={vi.fn()}
        onTextChange={vi.fn()}
      />,
    );

    expect(html).toContain('placeholder="混合值"');
    const opacity = html.match(/<input[^>]*aria-label="填充不透明度"[^>]*>/)?.[0];

    expect(opacity).toContain('placeholder="—"');
    expect(opacity).toContain('readOnly=""');
  });
  it('keeps dimensions as text labels and puts spacing and corner icons inside inputs', () => {
    const html = renderPanelWithValues(
      'generic',
      {
        ...values,
        paddingTop: '8px',
        paddingBottom: '8px',
        paddingLeft: '16px',
        paddingRight: '16px',
        borderRadius: '4px 8px 12px 16px',
      },
      name => <span data-host-icon={name} />,
    );

    expect(html).toContain('>宽度<');
    expect(html).toContain('>高度<');
    for (const name of [
      'width',
      'height',
      'corners',
      'cornerTopLeft',
      'cornerTopRight',
      'cornerBottomRight',
      'cornerBottomLeft',
    ]) {
      expect(html).toContain(`data-host-icon="${name}"`);
    }
    expect(html).toMatch(/class="ant-input-prefix"[^]*?data-host-icon="height"/);
    expect(html).toMatch(/class="ant-input-prefix"[^]*?data-host-icon="cornerTopLeft"/);
    expect(html).toContain('aria-label="上"');
    expect(html).toContain('aria-label="统一修改圆角"');
  });
  it('starts unequal spacing in individual side mode and mixed radii in individual corner mode', () => {
    const html = renderPanelWithValues('generic', {
      ...values,
      paddingTop: '8px',
      paddingBottom: '8px',
      paddingLeft: '16px',
      paddingRight: '16px',
      borderRadius: '4px 8px 12px 16px',
    });

    expect(html).toContain('data-spacing-sides="true"');
    expect(html).toContain('aria-label="上"');
    expect(html).toContain('aria-label="右"');
    expect(html).not.toContain('水平／垂直');
    expect(html).toContain('aria-label="左上圆角"');
    expect(html).toContain('aria-label="右下圆角"');
    expect(html).toContain('value="12"');
    expect(html).toContain('aria-label="统一修改圆角"');
  });
  it('presents normal letter spacing as an explicit default preset', () => {
    const html = renderPanelWithValues('text', { ...values, letterSpacing: 'normal' });

    expect(html).toContain('aria-label="字间距模式"');
    expect(html).toContain('title="默认"');
    expect(html).not.toContain('value="normal"');
    expect(html).not.toContain('aria-label="字间距单位"');
  });
  it('preserves Tailwind relative letter spacing without converting its unit', () => {
    const html = renderPanelWithValues('text', { ...values, letterSpacing: '-0.025em' });

    expect(html).toContain('value="-0.025"');
    expect(html).not.toContain('value="-0.025em"');
    expect(html).toContain('title="em"');
  });
  it('renders text alignment as labelled icon choices with the current selection', () => {
    const html = renderPanelWithValues('text', { ...values, display: 'block', textAlign: 'center' });

    expect(html).toContain('role="radiogroup" aria-label="对齐"');
    expect(html).toMatch(/<input(?=[^>]*aria-label="居中")(?=[^>]*checked="")[^>]*>/);
    expect(html).toMatch(/<input(?=[^>]*aria-label="左对齐")[^>]*>/);
    expect(html).toContain('aria-label="右对齐"');
    expect(html).toContain('aria-label="两端对齐"');
  });
  it('keeps styled form controls on the panel prefix inside a custom-prefix host', () => {
    const markup = renderPanel('text');

    expect(markup).toContain('ant-input');
    expect(markup).toContain('ant-select');
    expect(markup).not.toContain('host-ui-input');
    expect(markup).not.toContain('host-ui-select');
  });
  it('initializes padding and margin modes independently from their four values', () => {
    const html = renderPanelWithValues('generic', {
      ...values,
      paddingTop: '16px',
      paddingRight: '16px',
      paddingBottom: '16px',
      paddingLeft: '16px',
      marginTop: '1px',
      marginRight: '2px',
      marginBottom: '3px',
      marginLeft: '4px',
    });

    expect(html).toContain('aria-label="内边距编辑模式"');
    expect(html).toContain('aria-label="外边距编辑模式"');
  });
  it('renders text content and shared style sections for text elements', () => {
    const html = renderPanel('text');

    expect(html).toContain('可编辑文本');
    expect(html).toContain('>颜色<');
    expect(html).not.toContain('>t</em>');
    expect(html).not.toContain('>c</em>');
    expect(html).toContain('填充');
    expect(html).not.toContain('样式上下文');
    expect(html).not.toContain('segmented control');
    expect(html).not.toContain('>Hover<');
    expect(html).not.toContain('>Focus<');
    expect(html).not.toContain('aria-label="样式分区"');
    expect(html.indexOf('data-artis-style-section="尺寸"')).toBeLessThan(html.indexOf('data-artis-style-section="容器"'));
    expect(html.indexOf('data-artis-style-section="文字"')).toBeLessThan(html.indexOf('data-artis-style-section="尺寸"'));
    expect(html).toContain('描边色');
    expect(html).toContain('布局与定位');
    expect(html).toMatch(
      /<details(?=[^>]*data-artis-style-section="尺寸")(?=[^>]*open="")[^>]*><summary>尺寸<\/summary>/,
    );
    expect(html).toMatch(/<details(?=[^>]*data-artis-style-section="布局与定位")(?![^>]*\sopen=)[^>]*><summary>/);
    expect(html).toContain('<summary>布局与定位</summary>');
    expect(html).toMatch(/value="100(?:\.0)?"/);
    expect(html).toContain('ant-input-suffix');
    expect(html).toContain('%');
  });

  it('renders image replacement controls and shared styles for images', () => {
    const html = renderPanel('image');

    expect(html).toContain('替换图片');
    expect(html).toContain('替代文本');
    expect(html).toContain('填充方式');
    expect(html).toContain('裁切焦点');
    expect(html).toContain('画面比例');
    expect(html).toContain('填充');
  });

  it('renders only shared styles for generic elements', () => {
    const html = renderPanel('generic');

    expect(html).toContain('填充');
    expect(html).toContain('placeholder="未设置"');
    expect(html).toContain('px');
    expect(html).toContain('>最小宽度<');
    expect(html).toContain('>最大宽度<');
    expect(html).toContain('>最小高度<');
    expect(html).toContain('>最大高度<');
    expect(html).toContain('>阴影<');
    expect(html).not.toContain('calc(100% - 24px)');
    expect(html).not.toContain('替换图片');
    expect(html).not.toContain('可编辑文本');
  });

  it('hides box sizing and ineffective layout fields for inline elements', () => {
    const html = renderPanelWithValues('text', {
      ...values,
      display: 'inline',
      height: '24px',
      margin: '8px',
      overflow: 'hidden',
      padding: '8px',
      textAlign: 'center',
      width: '120px',
    });

    expect(html).not.toContain('data-style-property="width"');
    expect(html).not.toContain('data-style-property="height"');
    expect(html).not.toContain('>最小宽度<');
    expect(html).not.toContain('>最大宽度<');
    expect(html).not.toContain('>最小高度<');
    expect(html).not.toContain('>最大高度<');
    expect(html).not.toContain('>内边距<');
    expect(html).not.toContain('>外边距<');
    expect(html).not.toContain('>溢出<');
    expect(html).not.toContain('>对齐<');
    expect(html).toContain('>显示<');
    expect(html).toContain('>颜色<');
  });

  it('uses unit-aware keyboard steps for authored lengths', () => {
    const remHtml = renderPanelWithValues('text', {
      ...values,
      fontSize: '2.25rem',
    });
    const pixelHtml = renderPanelWithValues('generic', {
      ...values,
      width: '320px',
    });

    expect(remHtml).toContain('step="0.125"');
    expect(remHtml).toContain('value="2.25"');
    expect(pixelHtml).toContain('step="1"');
  });

  it('renders font family as a searchable catalog select', () => {
    const html = renderPanelWithValues('text', {
      ...values,
      fontFamily: 'Noto Sans SC, PingFang SC, system-ui, sans-serif',
    });

    expect(html).toContain('role="combobox"');
    expect(html).toContain('Noto Sans SC');
    expect(html).toContain('ant-select-selection-item');
  });

  it('formats modern CSS rgb colors for display', () => {
    const html = renderPanelWithValues('text', {
      ...values,
      color: 'rgb(60 64 67 / 1)',
    });

    expect(html).toContain('#3C4043');
    expect(html).toContain('aria-label="颜色不透明度"');
  });

  it('shows color alpha separately without changing the supplied CSS values', () => {
    const html = renderPanelWithValues('text', {
      ...values,
      backgroundColor: 'rgba(99, 51, 255, 0.18)',
      color: '#ffffff80',
    });

    expect(html).toContain('#6333FF');
    expect(html).toMatch(/aria-label="填充不透明度"[^>]*value="18"/);
    expect(html).toContain('#FFFFFF');
    expect(html).toMatch(/aria-label="颜色不透明度"[^>]*value="50.2"/);
    expect(html).toContain('data-style-composite="border-color"');
  });

  it.each([false, true])(
    'leaves the modification summary to the host list and only exposes class details in authoring mode: %s',
    debug => {
      const html = renderToStaticMarkup(
        <HtmlElementQuickEditPanel
          showAuthoringControls={debug}
          authoringContext={{ breakpoint: 'md', state: 'hover' }}
          classDiff={{
            added: ['px-space-sm', 'md:hover:px-space-lg'],
            removed: ['px-2', 'md:hover:px-4'],
            before: 'px-2 md:hover:px-4',
            after: 'px-space-sm md:hover:px-space-lg',
          }}
          tailwindConfig={{ theme: { spacing: { 'space-sm': '12px', 'space-lg': '24px' } } }}
          getStyleTokenOptions={property =>
            property === 'padding-top' ? [{ classToken: 'md:hover:pt-space-lg', token: 'space-lg', value: '24px' }] : []
          }
          getStyleBinding={property =>
            property === 'color' ? { classToken: 'md:hover:text-on-surface', source: 'tailwind' } : undefined
          }
          getStyleSource={property => (property === 'color' ? 'tailwind' : undefined)}
          imageUploading={false}
          isCompositeStyleModified={() => false}
          isStyleModified={() => false}
          kind="text"
          values={{ ...values, display: 'block', paddingTop: '16px' }}
          onAttributeChange={vi.fn()}
          onAuthoringContextChange={vi.fn()}
          onCompositeStyleChange={vi.fn()}
          onCompositeStyleReset={vi.fn()}
          onImageFileChange={vi.fn()}
          onInteractionEnd={vi.fn()}
          onStyleBatchChange={vi.fn()}
          onStyleBatchReset={vi.fn()}
          onStyleChange={vi.fn()}
          onStyleReset={vi.fn()}
          onStyleTokenChange={vi.fn()}
          onTextChange={vi.fn()}
        />,
      );

      expect(html).toContain('内边距');
      expect(html).toContain('aria-label="选择设计规范"');
      expect(html).not.toContain('aria-label="本次修改"');
      expect(html.includes('Tailwind class 变更')).toBe(debug);
      expect(html.includes('Base · 默认')).toBe(debug);
      expect(html.includes('− md:hover:px-4')).toBe(debug);
    },
  );

  it('shows Tailwind layout controls for flex and grid containers', () => {
    const flexHtml = renderPanelWithValues('generic', {
      ...values,
      alignItems: 'center',
      display: 'flex',
      flexDirection: 'column',
      flexWrap: 'wrap',
      gap: '1rem',
      justifyContent: 'space-between',
    });
    const blockHtml = renderPanelWithValues('generic', {
      ...values,
      display: 'block',
    });
    const gridHtml = renderPanelWithValues('generic', {
      ...values,
      display: 'grid',
      gap: '1rem',
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    });
    const inlineFlexHtml = renderPanelWithValues('generic', {
      ...values,
      display: 'inline-flex',
      flexDirection: 'row',
      flexWrap: 'nowrap',
    });
    const inlineGridHtml = renderPanelWithValues('generic', {
      ...values,
      display: 'inline-grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    });

    expect(flexHtml).toContain('排列方向');
    expect(flexHtml).toContain('内容分布');
    expect(flexHtml).toContain('子项对齐');
    expect(flexHtml).toContain('间距');
    expect(flexHtml).toContain('换行');
    expect(flexHtml).not.toContain('网格列数');
    expect(gridHtml).toContain('网格列数');
    expect(gridHtml).toContain('3 列');
    expect(gridHtml).not.toContain('>排列方向<');
    expect(inlineFlexHtml).toContain('排列方向');
    expect(inlineFlexHtml).toContain('换行');
    expect(inlineGridHtml).toContain('网格列数');
    expect(inlineGridHtml).not.toContain('>排列方向<');
    expect(blockHtml).not.toContain('>排列方向<');
    expect(blockHtml).not.toContain('内容分布');
    expect(blockHtml).not.toContain('网格列数');
  });
});
