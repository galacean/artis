import { useId, useMemo } from 'react';
import {
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  HomeFilled,
  SearchOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { createThemeFontLoadPlan, parseDesignSystemMarkdown } from '@galacean/design-system';
import type { ParsedDesignMd } from '@galacean/design-system';

import type {
  DesignSystemPreviewProps,
  DesignSystemPreviewTheme,
  DesignSystemTypographyToken,
  DesignSystemUiLanguage,
} from '../types';
import { cx } from '../utils/class-name';
import { createPreviewTheme } from '../utils/theme';
import { useFontStylesheets } from '../hooks/use-font-stylesheets';

function safeCssValue (value: string): string {
  return value.replace(/<\/style/gi, '<\\/style').replace(/[{};]/g, '');
}

const PREVIEW_CHROME_BY_MODE = {
  light: {
    card: 8,
    cardHover: 10,
    cardShadow: '0 2px 10px rgba(76, 77, 81, 0.06)',
    cardShadowHover: '0 8px 22px rgba(15, 23, 42, 0.08)',
    panel: 20,
    soft: 14,
  },
  dark: {
    card: 14,
    cardHover: 16,
    cardShadow: '0 2px 12px rgba(0, 0, 0, 0.28)',
    cardShadowHover: '0 8px 24px rgba(0, 0, 0, 0.36)',
    panel: 6,
    soft: 20,
  },
} as const;

function previewThemeCss (theme: DesignSystemPreviewTheme, scope: string): string {
  const selector = `[data-artis-preview-theme="${scope}"]`;
  const { semantic } = theme;
  const rule = (suffix: string, declarations: string[]) =>
    `${selector}${suffix}{${declarations.join(';')}}`;
  const primary = safeCssValue(semantic.primary);
  const tonalSurface = (amount: number, base: string) =>
    `color-mix(in oklab, ${primary} ${amount}%, ${safeCssValue(base)})`;
  const chrome = PREVIEW_CHROME_BY_MODE[theme.mode];
  const panelSurface = tonalSurface(chrome.panel, semantic.background);
  const cardSurface = tonalSurface(chrome.card, semantic.surface);
  const cardHoverSurface = tonalSurface(chrome.cardHover, semantic.surface);
  const softSurface = tonalSurface(chrome.soft, semantic.surface);
  const tonalOutline = tonalSurface(12, semantic.outlineVariant);
  const focusRing = tonalSurface(28, 'transparent');
  const mainText = safeCssValue(semantic.onSurface);
  const secondaryText = safeCssValue(semantic.onSurfaceVariant);
  const metaText = `color-mix(in oklab, ${secondaryText} 82%, ${safeCssValue(semantic.surface)})`;
  const searchText = `color-mix(in oklab, ${mainText} 65%, ${softSurface})`;
  const searchIcon = `color-mix(in oklab, ${mainText} 50%, ${softSurface})`;

  return [
    rule('', [`font-family:${safeCssValue(theme.font.body)}`, `color:${mainText}`]),
    rule(' .artis-ds-ui-preview-board', [`background:${panelSurface}`, `border-radius:calc(${safeCssValue(semantic.radiusXl)} + 8px)`]),
    rule(' .artis-ds-ui-preview-token-frame', ['background:transparent', `border-radius:${semantic.radiusLg}`]),
    rule(' .artis-ds-ui-preview-palette-card', [`border-radius:calc(${safeCssValue(semantic.radiusLg)} + 8px)`, `box-shadow:${chrome.cardShadow}`]),
    rule(' .artis-ds-ui-preview-palette-card-head', [`font-family:${safeCssValue(theme.font.label)}`]),
    rule(' .artis-ds-ui-preview-demo-card', [`background:${cardSurface}`, `border-radius:calc(${safeCssValue(semantic.radiusLg)} + 8px)`, `box-shadow:${chrome.cardShadow}`]),
    rule(' .artis-ds-ui-preview-demo-card:hover', [`background:${cardHoverSurface}`, `box-shadow:${chrome.cardShadowHover}`]),
    rule(' .artis-ds-ui-preview-type-card header', [`color:${metaText}`, `font-family:${safeCssValue(theme.font.label)}`]),
    rule(' .artis-ds-ui-preview-type-sample', [`color:${mainText}`]),
    rule(' .artis-ds-ui-preview-type-sample-muted', [`color:${secondaryText}`]),
    rule(' .artis-ds-ui-preview-button-grid button', [`color:${safeCssValue(semantic.onPrimary)}`, `background:${primary}`, `border-radius:${semantic.radius}`, `font-family:${safeCssValue(theme.font.label)}`]),
    rule(' .artis-ds-ui-preview-button-grid .secondary', [`color:${secondaryText}`, `background:${softSurface}`]),
    rule(' .artis-ds-ui-preview-button-grid .inverted', [`color:${safeCssValue(semantic.inverseOnSurface)}`, `background:${safeCssValue(semantic.inverseSurface)}`]),
    rule(' .artis-ds-ui-preview-button-grid .outlined', [`color:${secondaryText}`, 'background:transparent', `border-color:${safeCssValue(semantic.outline)}`]),
    rule(' button:focus-visible', [`outline-color:${focusRing}`]),
    rule(' .artis-ds-ui-preview-search-card div', [`color:${secondaryText}`, `background:${softSurface}`, `border-color:${tonalOutline}`, `border-radius:${semantic.radius}`]),
    rule(' .artis-ds-ui-preview-search-card .search-icon', [`color:${searchIcon}`]),
    rule(' .artis-ds-ui-preview-search-card .search-label', [`color:${searchText}`]),
    rule(' .artis-ds-ui-preview-bars-card span', [`border-radius:${semantic.radiusFull}`]),
    rule(' .artis-ds-ui-preview-bars-card span:nth-child(1)', [`background:${primary}`]),
    rule(' .artis-ds-ui-preview-bars-card span:nth-child(2)', [`background:${safeCssValue(semantic.secondary)}`]),
    rule(' .artis-ds-ui-preview-bars-card span:nth-child(3)', [`background:${safeCssValue(semantic.tertiary)}`]),
    rule(' .artis-ds-ui-preview-nav-card > div', [`background:${softSurface}`, `border-radius:${semantic.radiusLg}`]),
    rule(' .artis-ds-ui-preview-nav-card > div > span', [`color:${secondaryText}`, `border-radius:${semantic.radiusFull}`]),
    rule(' .artis-ds-ui-preview-nav-card > div > .active', [`color:${safeCssValue(semantic.onPrimary)}`, `background:${primary}`]),
    rule(' .artis-ds-ui-preview-mini-card button', [`color:${secondaryText}`, `background:${safeCssValue(semantic.surfaceContainerHighest)}`, `border-radius:${semantic.radius}`]),
    rule(' .artis-ds-ui-preview-mini-card b', ['color:inherit', `font-family:${safeCssValue(theme.font.label)}`]),
    rule(' .artis-ds-ui-preview-mini-card.label-button button', [`color:${safeCssValue(semantic.onPrimary)}`, `background:${primary}`]),
    rule(' .artis-ds-ui-preview-icon-row > span', [`color:${safeCssValue(semantic.onPrimary)}`, `background:${primary}`, `border-radius:${semantic.radiusFull}`]),
    rule(' .artis-ds-ui-preview-icon-row > span:nth-of-type(2)', [`color:${safeCssValue(semantic.onSecondary)}`, `background:${safeCssValue(semantic.secondary)}`]),
    rule(' .artis-ds-ui-preview-icon-row > span:nth-of-type(3)', [`color:${safeCssValue(semantic.onTertiary)}`, `background:${safeCssValue(semantic.tertiary)}`]),
    rule(' .artis-ds-ui-preview-icon-row > span:nth-of-type(4)', [`color:${safeCssValue(semantic.onError)}`, `background:${safeCssValue(semantic.error)}`]),
  ].join('\n');
}

function PaletteColumn ({
  palette,
}: {
  palette: DesignSystemPreviewTheme['colorPalette'];
}) {
  return (
    <div className="artis-ds-ui-preview-palette-column">
      {Object.values(palette).map(token => (
        <article
          className="artis-ds-ui-preview-palette-card"
          key={token.label}
          style={{
            backgroundColor: token.value,
            color: token.foreground,
          }}
        >
          <div className="artis-ds-ui-preview-palette-card-head">
            <strong>{token.label}</strong>
            <code>{token.value.toUpperCase()}</code>
          </div>
          <div className="artis-ds-ui-preview-tone-ramp">
            {token.tones.map(step => (
              <span
                key={step.tone}
                title={`T${step.tone} ${step.value}`}
                style={{ backgroundColor: step.value }}
              />
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

function TypeCard ({
  label,
  language,
  token,
  fontFamily,
  muted = false,
}: {
  label: string;
  language: PreviewLanguage;
  token?: DesignSystemTypographyToken;
  fontFamily: string;
  muted?: boolean;
}) {
  return (
    <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-type-card">
      <header>
        <span>{label}</span>
        <b>{fontFamily}</b>
      </header>
      <div
        className={cx('artis-ds-ui-preview-type-sample', muted && 'artis-ds-ui-preview-type-sample-muted')}
        style={{
          fontFamily,
          fontWeight: token?.fontWeight,
          letterSpacing: token?.letterSpacing,
        }}
      >
        {language === 'zh' ? (
          <>
            <span className="artis-ds-ui-preview-type-sample-cjk">漢汉</span>
            <span className="artis-ds-ui-preview-type-sample-latin">Aa</span>
          </>
        ) : (
          <span className="artis-ds-ui-preview-type-sample-latin">Aa</span>
        )}
      </div>
    </article>
  );
}

function ButtonCard ({ language }: { language: PreviewLanguage }) {
  return (
    <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-button-grid">
      <button type="button">
        {language === 'zh' ? '主按钮' : 'Primary'}
      </button>
      <button className="secondary" type="button">
        {language === 'zh' ? '次按钮' : 'Secondary'}
      </button>
      <button className="inverted" type="button">
        {language === 'zh' ? '反色' : 'Inverted'}
      </button>
      <button className="outlined" type="button">
        {language === 'zh' ? '描边' : 'Outlined'}
      </button>
    </article>
  );
}

function SearchCard ({ language }: { language: PreviewLanguage }) {
  return (
    <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-search-card">
      <div>
        <SearchOutlined aria-hidden className="search-icon" />
        <span className="search-label">{language === 'zh' ? '搜索' : 'Search'}</span>
      </div>
    </article>
  );
}

function BarsCard () {
  return (
    <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-bars-card">
      <span style={{ width: '70%' }} />
      <span style={{ width: '85%' }} />
      <span style={{ width: '55%' }} />
    </article>
  );
}

function NavCard () {
  return (
    <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-nav-card">
      <div>
        <span className="active">
          <HomeFilled />
        </span>
        <span>
          <SearchOutlined />
        </span>
        <span>
          <UserOutlined />
        </span>
      </div>
    </article>
  );
}

function MiniComponents ({ language }: { language: PreviewLanguage }) {
  return (
    <div className="artis-ds-ui-preview-mini-pair">
      <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-mini-card">
        <button aria-label={language === 'zh' ? '编辑' : 'Edit'} type="button">
          <EditOutlined />
        </button>
      </article>
      <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-mini-card label-button">
        <button type="button">
          <EditOutlined />
          <b>{language === 'zh' ? '标签' : 'Label'}</b>
        </button>
      </article>
    </div>
  );
}

function IconRow () {
  return (
    <article className="artis-ds-ui-preview-demo-card artis-ds-ui-preview-icon-row">
      <span>
        <EditOutlined />
      </span>
      <span>
        <SearchOutlined />
      </span>
      <span>
        <DownOutlined />
      </span>
      <span>
        <DeleteOutlined />
      </span>
    </article>
  );
}

function PreviewGrid ({
  language,
  parsed,
  theme,
}: {
  language: PreviewLanguage;
  parsed: ParsedDesignMd;
  theme: DesignSystemPreviewTheme;
}) {
  const typography = parsed.tokens.typography;

  return (
    <div className="artis-ds-ui-preview-grid">
      <TypeCard
        fontFamily={theme.font.headline}
        label={language === 'zh' ? '标题' : 'Headline'}
        language={language}
        token={typography['headline-lg'] ?? typography['headline-xl']}
      />
      <ButtonCard language={language} />
      <SearchCard language={language} />
      <TypeCard
        fontFamily={theme.font.body}
        label={language === 'zh' ? '正文' : 'Body'}
        language={language}
        muted
        token={typography['body-md'] ?? typography['body-lg']}
      />
      <BarsCard />
      <NavCard />
      <TypeCard
        fontFamily={theme.font.label}
        label={language === 'zh' ? '标签' : 'Label'}
        language={language}
        muted
        token={typography['label-md']}
      />
      <MiniComponents language={language} />
      <IconRow />
    </div>
  );
}

type PreviewLanguage = DesignSystemUiLanguage

/** Preview the DESIGN.md file after the design has been parsed, showcasing color, font, and component design content. */
export function DesignSystemPreview ({
  className,
  designMd,
  language,
  parsed,
  resolveFontStylesheetUrls,
  style,
  theme: themeProp,
}: DesignSystemPreviewProps) {
  const resolvedParsed = useMemo(
    () => parsed ?? parseDesignSystemMarkdown(designMd),
    [designMd, parsed],
  );
  const theme = themeProp ?? createPreviewTheme(resolvedParsed);
  const themeScope = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const previewLanguage = language ?? (theme.typographyProfile.language === 'zh-CN' ? 'zh' : 'en');
  const stylesheetUrls = resolveFontStylesheetUrls?.(createThemeFontLoadPlan(theme.font)) ?? [];

  useFontStylesheets(stylesheetUrls);

  return (
    <section
      className={cx(
        'artis-ds-ui-preview',
        className,
      )}
      data-artis-preview-theme={themeScope}
      style={style}
    >
      <style data-artis-preview-theme-style={themeScope}>
        {previewThemeCss(theme, themeScope)}
      </style>
      <div className="artis-ds-ui-preview-board" data-artis-preview-language={previewLanguage}>
        <div className="artis-ds-ui-preview-token-frame">
          <PaletteColumn palette={theme.colorPalette} />
          <PreviewGrid
            language={previewLanguage}
            parsed={resolvedParsed}
            theme={theme}
          />
        </div>
      </div>
    </section>
  );
}
