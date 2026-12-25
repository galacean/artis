import { DownOutlined } from '@ant-design/icons';
import { Button, Input, Popover } from 'antd';
import { useState } from 'react';
import {
  createFontStack,
  createWebFontLoadPlan,
  getFontFamily,
  queryFontFamilies,
  splitFontFamilies,
} from '@galacean/design-system/fonts';
import type { FontRole, WebFontLoadPlan } from '@galacean/design-system/fonts';
import { useFontStylesheets } from '../hooks/use-font-stylesheets';
import { getTargetingPopupContainer } from './element-editor-popup';

const SYSTEM_FONTS = [
  { name: '系统默认', value: 'system-ui, sans-serif' },
  { name: '苹方', value: 'PingFang SC, system-ui, sans-serif' },
  { name: '微软雅黑', value: 'Microsoft YaHei, system-ui, sans-serif' },
  { name: '宋体', value: 'Songti SC, SimSun, serif' },
  { name: 'Arial', value: 'Arial, sans-serif' },
  { name: 'Georgia', value: 'Georgia, serif' },
  { name: '等宽字体', value: 'ui-monospace, monospace' },
];

/** Shared by design-system role fonts and the DOM inspector; preview resources stay in the panel document. */
export function FontFamilyPicker ({ value, previewValue, onChange, onInteractionEnd, resolveFontStylesheetUrls, role, includeSystem = false, language = 'zh', label = '字体' }: {
  value: string;
  previewValue?: string;
  onChange: (value: string) => void;
  onInteractionEnd?: () => void;
  resolveFontStylesheetUrls?: (plan: WebFontLoadPlan) => readonly string[];
  role?: FontRole;
  includeSystem?: boolean;
  language?: 'zh' | 'en';
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  // Use the authored value for the selected font; the old computed value during Tailwind's asynchronous compilation.
  // Do not overwrite the selector. Only CSS variables need resolved font stacks for display and preview.
  const current = value.includes('var(') ? previewValue || value : value || previewValue || '';
  const currentName = splitFontFamilies(current)[0] || value;
  const system = includeSystem ? SYSTEM_FONTS.filter(option => `${option.name} ${option.value}`.toLowerCase().includes(search.toLowerCase())) : [];
  const options = [
    ...system,
    ...queryFontFamilies({ search, role, limit: 30 }).map(({ font }) => ({ name: font.family, value: createFontStack({ family: font.family, language: 'zh-CN' }).join(', ') })),
  ].filter((option, index, entries) => entries.findIndex(other => other.value === option.value) === index);
  const previewStacks = [current, ...(open ? options.map(option => option.value) : [])];
  const plan = createWebFontLoadPlan(previewStacks.flatMap(stack => splitFontFamilies(stack).map(family => ({ family, role: role ?? 'body', weights: [400, 700] }))));

  useFontStylesheets(resolveFontStylesheetUrls?.(plan) ?? []);
  const choose = (next: string) => {
    setOpen(false);
    setSearch('');
    onChange(next);
    onInteractionEnd?.();
  };

  return <Popover open={open} onOpenChange={setOpen} trigger="click" placement="bottomLeft" getPopupContainer={getTargetingPopupContainer} destroyOnHidden content={
    <div className="artis-ds-ui-font-picker-menu" data-font-picker-menu>
      <Input autoFocus aria-label={language === 'zh' ? '搜索字体' : 'Search fonts'} placeholder={language === 'zh' ? '搜索字体名称' : 'Search font name'} value={search} onChange={event => {
        setSearch(event.currentTarget.value);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          setOpen(false);
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          event.currentTarget.closest('[data-font-picker-menu]')?.querySelector<HTMLButtonElement>('[role="option"]')?.focus();
        }
      }} />
      <div className="artis-font-picker-options" role="listbox" aria-label={language === 'zh' ? '可选字体' : 'Fonts'}>
        {options.map(option => {
          const primary = splitFontFamilies(option.value)[0];
          const font = getFontFamily(primary);
          const cjk = font?.subsets.some(subset => subset.includes('chinese'));

          return <button key={option.value} role="option" type="button" aria-selected={primary === currentName} style={{ fontFamily: option.value }} onClick={() => {
            choose(option.value);
          }} onKeyDown={event => {
            if (event.key === 'Escape') {
              setOpen(false);
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const next = event.key === 'ArrowDown' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling

              ;(next as HTMLElement | null)?.focus();
            }
          }}>
            <span>{option.name}<small>{font ? language === 'zh' ? cjk ? '中文及西文' : '不含中文 · 中文使用替代字体' : cjk ? 'Chinese and Latin' : 'Chinese uses a fallback font' : language === 'zh' ? '本机字体 · 实际效果取决于设备' : 'System font · depends on device'}</small></span>
            <span aria-hidden="true" className="artis-font-sample">{cjk ? '汉 Aa' : 'Aa'}</span>
          </button>;
        })}
      </div>
      {!options.length ? <p>{language === 'zh' ? '未找到匹配字体' : 'No matching fonts'}</p> : null}
      <p>{language === 'zh' ? '选项展示字体样式；选择后在页面中查看效果。' : 'Options preview the typeface. Select to view it on the page.'}</p>
    </div>
  }>
    <Button className="artis-ds-ui-font-picker-trigger" aria-label={`${language === 'zh' ? '选择' : 'Choose '}${label}`} aria-expanded={open} title={current === value ? current : `${value}\n${current}`} onBlur={onInteractionEnd}>
      <span style={{ fontFamily: current }}>{value.includes('var(') ? `${language === 'zh' ? '页面字体' : 'Page font'} · ` : ''}{SYSTEM_FONTS.find(option => option.value === current)?.name ?? (currentName || (language === 'zh' ? '选择字体' : 'Choose font'))}</span><DownOutlined />
    </Button>
  </Popover>;
}
