import {
  AppstoreOutlined,
  BellOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FolderOutlined,
  HeartOutlined,
  HomeOutlined,
  MenuOutlined,
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type { CSSProperties, ReactNode } from 'react';
import type {
  DesignMdTheme,
  DesignMdTypographyToken,
  ParsedDesignMd,
} from '@galacean/design-system';

const ICONS = [
  ['全部', AppstoreOutlined],
  ['首页', HomeOutlined],
  ['搜索', SearchOutlined],
  ['用户', UserOutlined],
  ['编辑', EditOutlined],
  ['新增', PlusOutlined],
  ['菜单', MenuOutlined],
  ['设置', SettingOutlined],
  ['通知', BellOutlined],
  ['日历', CalendarOutlined],
  ['文件', FolderOutlined],
  ['收藏', HeartOutlined],
  ['完成', CheckCircleOutlined],
  ['删除', DeleteOutlined],
] as const;

const COLOR_USAGE: Record<string, string> = {
  primary: 'Brand primary, primary CTA, selected state.',
  secondary: 'Secondary action, supporting emphasis.',
  tertiary: 'Accent, data highlight, decorative detail.',
  error: 'Destructive action, validation and alert.',
  background: 'Page canvas and application background.',
  surface: 'Primary content and component surface.',
  'surface-container': 'Grouped content and quiet controls.',
  'surface-container-high': 'Raised content and hover surface.',
  'on-primary': 'Content rendered over the primary color.',
  'on-surface': 'Primary text and icons on surfaces.',
  outline: 'Strong borders and component boundaries.',
  'outline-variant': 'Subtle dividers and low-emphasis borders.',
};

export type DesignSystemGuidelinePreviewProps = {
  parsed: ParsedDesignMd;
  theme: DesignMdTheme;
}

export function DesignSystemGuidelinePreview ({
  parsed,
  theme,
}: DesignSystemGuidelinePreviewProps) {
  const colors = resolvePaletteEntries(parsed, theme);
  const typography = parsed.tokens.typography;
  const headlineToken = typography['headline-lg'] ?? typography['headline-xl'];
  const bodyToken = typography['body-md'] ?? typography['body-lg'];
  const spacingScale = resolveSpacingScale(parsed);

  return (
    <section
      className="design-guideline-preview"
      style={{
        '--guideline-background': theme.semantic.background,
        '--guideline-foreground': theme.semantic.foreground,
        '--guideline-surface': theme.semantic.surface,
        '--guideline-muted': theme.semantic.onSurfaceVariant,
        '--guideline-outline': theme.semantic.outlineVariant,
        '--guideline-primary': theme.semantic.primary,
        '--guideline-radius': theme.cornerRadius.value,
        '--guideline-radius-lg': theme.cornerRadius.lg,
        '--guideline-headline': theme.font.headline,
        '--guideline-body': theme.font.body,
        '--guideline-label': theme.font.label,
      } as CSSProperties}
    >
      <header className="design-guideline-hero">
        <span>DESIGN SYSTEM / SPECIMEN</span>
        <h2>{parsed.tokens.name ?? parsed.title}</h2>
        <p>{parsed.subtitle || 'A living visual reference generated directly from DESIGN.md tokens.'}</p>
      </header>

      <GuidelineSection title="字体排版" index="01">
        <div className="design-guideline-font-cards">
          <FontSpecimen family={theme.font.headline} role="DISPLAY" />
          <FontSpecimen family={theme.font.body} role="BODY" />
        </div>
        <div className="design-guideline-type-scale">
          <TypeScaleRow
            family={theme.font.headline}
            label="DISPLAY"
            sample={parsed.tokens.name ?? parsed.title}
            token={headlineToken}
          />
          <TypeScaleRow
            family={theme.font.body}
            label="BODY"
            sample="Interfaces stay legible, calm, and consistent."
            token={bodyToken}
          />
        </div>
      </GuidelineSection>

      <GuidelineSection title="调色板" index="02">
        <div className="design-guideline-color-grid">
          {colors.map(color => (
            <article className="design-guideline-color-card" key={color.name}>
              <div
                className="design-guideline-color-swatch"
                style={{ backgroundColor: color.value }}
              />
              <div className="design-guideline-color-meta">
                <strong>{humanizeToken(color.name)}</strong>
                <code>{color.name}</code>
                <p>{COLOR_USAGE[color.name] ?? 'Semantic design token for consistent product surfaces.'}</p>
                <span>{color.value.toUpperCase()}</span>
              </div>
            </article>
          ))}
        </div>
      </GuidelineSection>

      <GuidelineSection title="网格与布局" index="03">
        <div className="design-guideline-layout">
          <div className="design-guideline-ruler" aria-hidden="true">
            {[4, 8, 12, 16, 24, 32, 48, 64].map(value => (
              <span key={value} style={{ height: `${Math.max(value, 8)}px` }} />
            ))}
          </div>
          <ul>
            <li>Base unit: {parsed.tokens.spacing.unit ?? '4px'}.</li>
            <li>Scale: {spacingScale.length ? spacingScale.join(', ') : '4, 8, 12, 16, 24, 32, 48, 64'}.</li>
            <li>Container: fluid grid with responsive gutters.</li>
            <li>Corner radius: {theme.cornerRadius.value} default.</li>
          </ul>
        </div>
      </GuidelineSection>

      <GuidelineSection title="图标" index="04">
        <div className="design-guideline-icon-grid">
          {ICONS.map(([label, Icon]) => (
            <article className="design-guideline-icon" key={label}>
              <Icon aria-hidden />
              <span>{label}</span>
            </article>
          ))}
        </div>
      </GuidelineSection>
    </section>
  );
}

function GuidelineSection ({
  children,
  index,
  title,
}: {
  children: ReactNode;
  index: string;
  title: string;
}) {
  return (
    <section className="design-guideline-section">
      <header>
        <span>{index}</span>
        <h3>{title}</h3>
      </header>
      {children}
    </section>
  );
}

function FontSpecimen ({ family, role }: { family: string; role: string }) {
  return (
    <article className="design-guideline-font-card">
      <strong style={{ fontFamily: family }}>Ag</strong>
      <div>
        <b>{family}</b>
        <span>{role}</span>
      </div>
    </article>
  );
}

function TypeScaleRow ({
  family,
  label,
  sample,
  token,
}: {
  family: string;
  label: string;
  sample: string;
  token?: DesignMdTypographyToken;
}) {
  return (
    <div className="design-guideline-type-row">
      <div>
        <span>{label}</span>
        <b>{family}</b>
      </div>
      <p
        style={{
          fontFamily: family,
          fontWeight: token?.fontWeight,
          letterSpacing: token?.letterSpacing,
        }}
      >
        {sample}
      </p>
    </div>
  );
}

function resolvePaletteEntries (parsed: ParsedDesignMd, theme: DesignMdTheme) {
  const preferredNames = [
    'primary',
    'secondary',
    'tertiary',
    'error',
    'background',
    'surface',
    'surface-container',
    'surface-container-high',
    'on-primary',
    'on-surface',
    'outline',
    'outline-variant',
  ];
  const fallback = {
    primary: theme.semantic.primary,
    secondary: theme.semantic.secondary,
    tertiary: theme.semantic.tertiary,
    error: theme.semantic.error,
    background: theme.semantic.background,
    surface: theme.semantic.surface,
    'surface-container': theme.semantic.surfaceContainer,
    'surface-container-high': theme.semantic.surfaceContainerHigh,
    'on-primary': theme.semantic.onPrimary,
    'on-surface': theme.semantic.onSurface,
    outline: theme.semantic.outline,
    'outline-variant': theme.semantic.outlineVariant,
  };

  return preferredNames.map(name => ({
    name,
    value: parsed.tokens.colors[name] ?? fallback[name as keyof typeof fallback],
  }));
}

function humanizeToken (name: string) {
  return name
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function resolveSpacingScale (parsed: ParsedDesignMd) {
  return Array.from(new Set(Object.values(parsed.tokens.spacing)))
    .filter(value => {
      const numericValue = Number.parseFloat(value);

      return Number.isFinite(numericValue) && numericValue <= 128;
    })
    .sort((left, right) => Number.parseFloat(left) - Number.parseFloat(right))
    .slice(0, 8);
}
