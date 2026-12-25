import type { SupportedLocale } from '@galacean/artis-app-protocol';

export const locales = {
  'zh-CN': {
    description: '在画布上逐页查看 SVG 演示文稿。',
  },
  'zh-TW': {
    description: '在畫布上逐頁查看 SVG 簡報。',
  },
  en: {
    description: 'Browse SVG presentations on the canvas.',
  },
  de: {
    description: 'SVG-Präsentationen auf der Leinwand durchblättern.',
  },
  ja: {
    description: 'キャンバスで SVG スライドをめくって閲覧できます。',
  },
  ko: {
    description: '캔버스에서 SVG 슬라이드를 한 장씩 봅니다.',
  },
  fr: {
    description: 'Parcourez les diapositives SVG sur le canevas.',
  },
  pt: {
    description: 'Veja slides SVG na tela.',
  },
  es: {
    description: 'Recorre diapositivas SVG en el lienzo.',
  },
  tr: {
    description: 'Tuvalde SVG slaytlarına göz atın.',
  },
  ar: {
    description: 'تصفّح شرائح SVG على اللوحة.',
  },
  ru: {
    description: 'Просмотр слайдов SVG на холсте.',
  },
  uk: {
    description: 'Переглядайте слайди SVG на полотні.',
  },
  th: {
    description: 'ดูสไลด์ SVG ทีละหน้าบนแคนวาส',
  },
} satisfies Record<SupportedLocale, Record<string, string>>;
