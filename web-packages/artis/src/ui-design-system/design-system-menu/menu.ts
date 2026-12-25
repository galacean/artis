import type { MenuProps } from 'antd';
import { message } from '@/ui';
import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';
import type { Artis } from '@galacean/artis';

import {
  exportSelectedHtmlCard,
  insertDesignSystemPatchCard,
  insertFinalDesignSystemCard,
  insertFinalMeituanHtmlCard,
  insertHtmlStreamDebugCard,
  insertOrdinaryHtmlStreamDebugCard,
  insertRealMeituanHtmlStreamScenario,
  patchSelectedHtmlDesignMode,
  startGoogleStitchHtmlStreamScenario,
  startNaturalHtmlStreamScenario,
} from './design-system-demo-actions';
import type { DesignSystemDemoActionOptions, DesignSystemDemoNotificationType } from './design-system-demo-actions';

function notify (
  type: DesignSystemDemoNotificationType,
  content: string,
): void {
  message[type](content);
}

function runWithArtis (
  artis: Artis | null,
  action: (instance: Artis, options?: DesignSystemDemoActionOptions) => void,
): void {
  if (!artis) {
    message.warning('Artis 初始化中，请稍后再试');

    return;
  }
  action(artis, { notify });
}

export function createDesignSystemMenuItems (
  artis: Artis | null,
  options: {
    language?: DesignSystemUiLanguage;
    onLanguageChange?: (language: DesignSystemUiLanguage) => void;
  } = {},
): MenuProps['items'] {
  const language = options.language ?? 'zh';

  return [
    {
      type: 'group',
      label: language === 'zh' ? '界面语言' : 'Interface language',
      children: [
        {
          key: 'design-system-language-zh',
          label: language === 'zh' ? '中文 ✓' : '中文',
          onClick: () => options.onLanguageChange?.('zh'),
        },
        {
          key: 'design-system-language-en',
          label: language === 'en' ? 'English ✓' : 'English',
          onClick: () => options.onLanguageChange?.('en'),
        },
      ],
    },
    { type: 'divider' },
    {
      key: 'insert-design-system-card',
      label: '插入 DesignSystem 卡片',
      onClick: () => runWithArtis(artis, insertDesignSystemPatchCard),
    },
    {
      key: 'insert-html-stream-debug-card',
      label: '插入 HTML Stream Debug 卡片',
      onClick: () => runWithArtis(artis, insertHtmlStreamDebugCard),
    },
    {
      key: 'insert-ordinary-html-stream-debug-card',
      label: '插入普通 HTML Stream Debug 卡片',
      onClick: () => runWithArtis(artis, insertOrdinaryHtmlStreamDebugCard),
    },
    { type: 'divider' },
    {
      key: 'insert-final-design-system-card',
      label: '直接插入最终 DesignSystem 卡片',
      onClick: () => runWithArtis(artis, insertFinalDesignSystemCard),
    },
    { type: 'divider' },
    {
      type: 'group',
      label: '插入设计',
      children: [
        {
          key: 'insert-design-agent-html-stream-flow',
          label: '模拟完整 Agent 自然 HTML Stream',
          onClick: () => runWithArtis(artis, startNaturalHtmlStreamScenario),
        },
        {
          key: 'google-stitch-html-design-mode-enter',
          label: 'Google Stitch：进入 HTML 编辑',
          onClick: () => runWithArtis(artis, (instance, actionOptions) => patchSelectedHtmlDesignMode(instance, 'enter', actionOptions)),
        },
        {
          key: 'google-stitch-html-design-mode-save',
          label: 'Google Stitch：保存 HTML 编辑',
          onClick: () => runWithArtis(artis, (instance, actionOptions) => patchSelectedHtmlDesignMode(instance, 'save', actionOptions)),
        },
        {
          key: 'google-stitch-html-design-mode-exit',
          label: 'Google Stitch：退出 HTML 编辑',
          onClick: () => runWithArtis(artis, (instance, actionOptions) => patchSelectedHtmlDesignMode(instance, 'exit', actionOptions)),
        },
        {
          key: 'export-selected-html-card',
          label: '导出选中 HTML',
          onClick: () => runWithArtis(artis, exportSelectedHtmlCard),
        },
      ],
    },
    {
      type: 'group',
      label: 'HTML Stream Cases',
      children: [
        {
          key: 'insert-google-stitch-html-stream-debug-card',
          label: 'Google Stitch：Burger King',
          onClick: () => runWithArtis(artis, startGoogleStitchHtmlStreamScenario),
        },
        {
          key: 'insert-real-html-stream-debug-card',
          label: '生产 SSE：美团',
          onClick: () => runWithArtis(artis, insertRealMeituanHtmlStreamScenario),
        },
        {
          key: 'insert-real-meituan-final-html-card',
          label: '美团：直接插入最终 HTML',
          onClick: () => runWithArtis(artis, insertFinalMeituanHtmlCard),
        },
      ],
    },
  ];
}
