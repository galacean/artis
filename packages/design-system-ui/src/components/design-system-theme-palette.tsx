import {
  DownOutlined,
  MoonOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS, generateTypographyProfile } from '@galacean/design-system';
import { splitFontFamilies } from '@galacean/design-system/fonts';
import type {
  DesignMdColorPaletteKey,
  DesignMdGeneratedColorThemeId,
  DesignMdTypographyConstraints,
  DesignMdCornerRadiusThemeId,
  DesignMdEditableCornerRadiusKey,
  DesignMdFontRole,
  DesignMdThemeMode,
  DesignMdPaletteToken,
} from '@galacean/design-system';

import type {
  DesignSystemGeneratedColorThemeOption,
  DesignSystemCornerRadiusThemeOption,
  DesignSystemThemePaletteProps,
  DesignSystemUiLanguage,
} from '../types';
import { useThemePaletteController } from '../hooks/use-theme-palette-controller';
import { cx } from '../utils/class-name';
import {
  PALETTE_ROW_META,
  getCornerRadiusThemeOptions,
  paletteEntries,
  parseRadiusLength,
  splitSwatchColors,
} from '../utils/theme';
import type { EditableRadiusUnit } from '../utils/theme';
import { ColorSwatch, SplitSwatch } from './swatch';
import { FontFamilyPicker } from './font-family-picker';

const UI_COPY = {
  zh: {
    appearance: ['外观', '明暗模式'], colors: ['颜色', '种子色、主题方案与语义色'], typography: ['字体', '排版特征与角色字体'], shape: ['形状', '圆角主题与尺寸等级'],
    mode: '主题模式', light: '浅色', dark: '深色', seed: '种子色', seedColor: '种子颜色', scheme: '主题方案', colorScheme: '颜色主题方案', semanticColors: '语义色',
    advancedTypography: '高级排版设置', dimensions: '5 项维度', roleFonts: '角色字体', searchFont: '搜索字体', searchFontPlaceholder: '搜索字体...',
    fontRoles: { headline: '标题字体', body: '正文字体', label: '标签字体' },
    radiusScheme: '圆角主题方案', radiusLevels: '圆角等级', radiusFields: ['默认', '小', '中', '大', '超大'], custom: '自定义',
    reset: '重置主题', save: '保存', saveAndApply: '保存并应用',
    profileFields: [
      ['tone', '语气', [['neutral', '中性'], ['professional', '专业'], ['warm', '温暖'], ['playful', '活泼'], ['bold', '醒目'], ['vintage', '复古'], ['futuristic', '未来']]],
      ['expression', '表现力', [['restrained', '克制'], ['balanced', '均衡'], ['distinctive', '鲜明']]],
      ['reading', '阅读场景', [['interface', '界面'], ['long-form', '长文'], ['display', '展示']]],
      ['familyPreference', '字体类别', [['auto', '自动'], ['sans', '无衬线'], ['serif', '衬线'], ['display', '展示'], ['mono', '等宽'], ['handwriting', '手写']]],
      ['language', '语言覆盖', [['zh-CN', '简体中文'], ['latin', '拉丁文字']]],
    ],
  },
  en: {
    appearance: ['Appearance', 'Light and dark mode'], colors: ['Colors', 'Seed, preset, and semantic colors'], typography: ['Typography', 'Typography profile and role fonts'], shape: ['Shape', 'Corner preset and size scale'],
    mode: 'Theme mode', light: 'Light', dark: 'Dark', seed: 'Seed color', seedColor: 'Seed color', scheme: 'Preset', colorScheme: 'Color theme preset', semanticColors: 'Semantic colors',
    advancedTypography: 'Advanced typography', dimensions: '5 dimensions', roleFonts: 'Role fonts', searchFont: 'Search fonts', searchFontPlaceholder: 'Search fonts...',
    fontRoles: { headline: 'Headline font', body: 'Body font', label: 'Label font' },
    radiusScheme: 'Corner radius preset', radiusLevels: 'Radius scale', radiusFields: ['Default', 'Small', 'Medium', 'Large', 'Extra large'], custom: 'Custom',
    reset: 'Reset theme', save: 'Save', saveAndApply: 'Save and apply',
    profileFields: [
      ['tone', 'Tone', [['neutral', 'Neutral'], ['professional', 'Professional'], ['warm', 'Warm'], ['playful', 'Playful'], ['bold', 'Bold'], ['vintage', 'Vintage'], ['futuristic', 'Futuristic']]],
      ['expression', 'Expression', [['restrained', 'Restrained'], ['balanced', 'Balanced'], ['distinctive', 'Distinctive']]],
      ['reading', 'Reading', [['interface', 'Interface'], ['long-form', 'Long form'], ['display', 'Display']]],
      ['familyPreference', 'Font category', [['auto', 'Auto'], ['sans', 'Sans serif'], ['serif', 'Serif'], ['display', 'Display'], ['mono', 'Monospace'], ['handwriting', 'Handwriting']]],
      ['language', 'Language coverage', [['zh-CN', 'Simplified Chinese'], ['latin', 'Latin']]],
    ],
  },
} as const;

const ThemeLanguageContext = createContext<DesignSystemUiLanguage>('zh');
const useThemeCopy = () => UI_COPY[useContext(ThemeLanguageContext)];

const COLOR_THEME_NAMES: Record<DesignSystemUiLanguage, Record<string, string>> = {
  zh: { fidelity: '保真', tonalSpot: '色调聚焦', vibrant: '鲜活', expressive: '表现力', content: '内容', custom: '自定义' },
  en: { fidelity: 'Fidelity', tonalSpot: 'Tonal Spot', vibrant: 'Vibrant', expressive: 'Expressive', content: 'Content', custom: 'Custom' },
};

const TYPOGRAPHY_THEME_NAMES: Record<DesignSystemUiLanguage, Record<string, string>> = {
  zh: { neutral: '中性界面', professional: '专业稳健', humanist: '人文亲和', editorial: '编辑叙事', expressive: '鲜明张力', playful: '活泼趣味', futuristic: '未来科技', handwritten: '手写表达', custom: '自定义' },
  en: { neutral: 'Neutral Interface', professional: 'Professional', humanist: 'Humanist', editorial: 'Editorial', expressive: 'Expressive', playful: 'Playful', futuristic: 'Futuristic', handwritten: 'Handwritten', custom: 'Custom' },
};

const CORNER_THEME_NAMES: Record<DesignSystemUiLanguage, Record<string, string>> = {
  zh: { sharp: '锐利', subtle: '轻微', rounded: '圆润', soft: '柔和' },
  en: { sharp: 'Sharp', subtle: 'Subtle', rounded: 'Rounded', soft: 'Soft' },
};

function ThemePanelGroup ({
  children,
  description,
  id,
  title,
}: {
  children: ReactNode;
  description: string;
  id: 'appearance' | 'colors' | 'typography' | 'shape';
  title: string;
}) {
  return (
    <section
      className="artis-ds-ui-theme-group"
      data-design-system-theme-group={id}
    >
      <header className="artis-ds-ui-theme-group-header">
        <strong>{title}</strong>
        <small>{description}</small>
      </header>
      <div className="artis-ds-ui-theme-group-content">
        {children}
      </div>
    </section>
  );
}

function ModeSection ({
  mode,
  onModeChange,
}: {
  mode: DesignMdThemeMode;
  onModeChange: (mode: DesignMdThemeMode) => void;
}) {
  const t = useThemeCopy();

  return (
    <section className="artis-ds-ui-tool-section artis-ds-ui-mode-section">
      <div
        aria-label={t.mode}
        className="artis-ds-ui-mode-switch"
        role="group"
      >
        <button
          aria-pressed={mode === 'light'}
          className={cx(mode === 'light' && 'active')}
          data-artis-html-shell-interactive="true"
          type="button"
          onClick={() => {
            onModeChange('light');
          }}
        >
          <SunOutlined aria-hidden="true" />
          <span>{t.light}</span>
        </button>
        <button
          aria-pressed={mode === 'dark'}
          className={cx(mode === 'dark' && 'active')}
          data-artis-html-shell-interactive="true"
          type="button"
          onClick={() => {
            onModeChange('dark');
          }}
        >
          <MoonOutlined aria-hidden="true" />
          <span>{t.dark}</span>
        </button>
      </div>
    </section>
  );
}

function SeedColorSection ({
  seedColor,
  onSeedColorChange,
}: {
  seedColor: string;
  onSeedColorChange: (color: string) => void;
}) {
  const t = useThemeCopy();

  return (
    <section className="artis-ds-ui-tool-section" data-design-system-subgroup="color-seed">
      <h3 className="artis-ds-ui-tool-section-title">{t.seed}</h3>
      <label className="artis-ds-ui-color-picker-row">
        <span className="artis-ds-ui-color-picker-control">
          <input
            aria-label={t.seedColor}
            data-artis-html-shell-interactive="true"
            type="color"
            value={seedColor}
            onChange={event => {
              onSeedColorChange(event.target.value);
            }}
          />
          <ColorSwatch
            className="artis-ds-ui-seed-color-swatch"
            color={seedColor}
          />
        </span>
        <strong>{seedColor.toUpperCase()}</strong>
      </label>
    </section>
  );
}

function ColorThemeSection ({
  colorThemeId,
  colorThemeName,
  colorThemeOptions,
  isOpen,
  themeColors,
  onOpenChange,
  onThemeSelect,
}: {
  colorThemeId: string;
  colorThemeName: string;
  colorThemeOptions: DesignSystemGeneratedColorThemeOption[];
  isOpen: boolean;
  themeColors: string[];
  onOpenChange: (isOpen: boolean) => void;
  onThemeSelect: (themeId: DesignMdGeneratedColorThemeId) => void;
}) {
  const t = useThemeCopy();

  return (
    <section className="artis-ds-ui-tool-section" data-design-system-subgroup="color-preset">
      <h3 className="artis-ds-ui-tool-section-title">{t.scheme}</h3>
      <div className="artis-ds-ui-color-theme-picker">
        <button
          aria-expanded={isOpen}
          aria-label={t.colorScheme}
          className="artis-ds-ui-theme-summary-button"
          data-design-system-color-theme-trigger="true"
          data-artis-html-shell-interactive="true"
          type="button"
          onClick={() => {
            onOpenChange(!isOpen);
          }}
        >
          <SplitSwatch colors={themeColors} />
          <strong>{colorThemeName}</strong>
          <DownOutlined aria-hidden="true" />
        </button>
        {isOpen ? (
          <div className="artis-ds-ui-color-theme-options" role="listbox">
            {colorThemeOptions.map(option => (
              <button
                key={option.id}
                aria-selected={colorThemeId === option.id}
                className={cx('artis-ds-ui-color-theme-option', colorThemeId === option.id && 'active')}
                data-design-system-color-theme-option={option.id}
                data-artis-html-shell-interactive="true"
                role="option"
                type="button"
                onClick={() => {
                  onThemeSelect(option.id);
                  onOpenChange(false);
                }}
              >
                <SplitSwatch colors={option.colors} />
                <span>{option.name}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function PaletteColorRow ({
  colorKey,
  draft,
  token,
  onDraftChange,
  onPickerChange,
}: {
  colorKey: DesignMdColorPaletteKey;
  draft: string;
  token: DesignMdPaletteToken;
  onDraftChange: (colorKey: DesignMdColorPaletteKey, color: string) => void;
  onPickerChange: (colorKey: DesignMdColorPaletteKey, color: string) => void;
}) {
  const language = useContext(ThemeLanguageContext);
  const meta = language === 'zh'
    ? PALETTE_ROW_META[colorKey]
    : { label: colorKey[0].toUpperCase() + colorKey.slice(1), detail: '' };

  return (
    <label className="artis-ds-ui-palette-row">
      <span className="artis-ds-ui-color-picker-control">
        <input
          aria-label={language === 'zh' ? `${meta.detail}颜色` : `${meta.label} color`}
          data-artis-html-shell-interactive="true"
          type="color"
          value={token.value}
          onChange={event => {
            onPickerChange(colorKey, event.target.value);
          }}
        />
        <ColorSwatch color={token.value} />
      </span>
      <strong>
        {meta.label}
        {meta.detail ? <span>{meta.detail}</span> : null}
        <input
          aria-label={language === 'zh' ? `${meta.detail}十六进制值` : `${meta.label} hex value`}
          className="artis-ds-ui-palette-hex-input"
          data-artis-html-shell-interactive="true"
          value={draft}
          onChange={event => {
            onDraftChange(colorKey, event.target.value);
          }}
        />
      </strong>
    </label>
  );
}

function TypographyProfileSection ({
  profile,
  typographyTheme,
  isThemeOpen,
  onChange,
  onThemeOpenChange,
  onThemeChange,
  themeFont,
}: {
  profile: DesignSystemThemePaletteProps['theme']['typographyProfile'];
  typographyTheme: DesignSystemThemePaletteProps['theme']['typographyTheme'];
  isThemeOpen: boolean;
  onChange: (profile: Partial<DesignMdTypographyConstraints>) => void;
  onThemeOpenChange: (isOpen: boolean) => void;
  onThemeChange: (theme: typeof DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS[number]['id']) => void;
  themeFont: DesignSystemThemePaletteProps['theme']['font'];
}) {
  const language = useContext(ThemeLanguageContext);
  const t = UI_COPY[language];
  const fields = t.profileFields;
  const currentThemeName = TYPOGRAPHY_THEME_NAMES[language][typographyTheme] ?? t.custom;

  return (
    <section className="artis-ds-ui-tool-section" data-design-system-subgroup="typography-preset">
      <h3 className="artis-ds-ui-tool-section-title">{t.scheme}</h3>
      <div className="artis-ds-ui-color-theme-picker">
        <button
          aria-expanded={isThemeOpen}
          aria-label={language === 'zh' ? '字体主题方案' : 'Typography theme preset'}
          className="artis-ds-ui-theme-summary-button"
          data-design-system-typography-theme-trigger="true"
          data-artis-html-shell-interactive="true"
          type="button"
          onClick={() => {
            onThemeOpenChange(!isThemeOpen);
          }}
        >
          <span className="artis-ds-ui-font-theme-sample" style={{ fontFamily: themeFont.headline }}>Aa</span>
          <strong>{currentThemeName}</strong>
          <DownOutlined aria-hidden="true" />
        </button>
        {isThemeOpen ? (
          <div className="artis-ds-ui-color-theme-options artis-ds-ui-font-theme-options" role="listbox">
            {DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS.map(option => {
              const optionFont = generateTypographyProfile(option.profile).font.headline;

              return (
                <button
                  key={option.id}
                  aria-selected={typographyTheme === option.id}
                  className={cx('artis-ds-ui-color-theme-option', typographyTheme === option.id && 'active')}
                  data-design-system-typography-theme-option={option.id}
                  data-artis-html-shell-interactive="true"
                  role="option"
                  type="button"
                  onClick={() => {
                    onThemeChange(option.id);
                    onThemeOpenChange(false);
                  }}
                >
                  <span className="artis-ds-ui-font-theme-sample" style={{ fontFamily: optionFont }}>Aa</span>
                  <span>{TYPOGRAPHY_THEME_NAMES[language][option.id] ?? option.name}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <details className="artis-ds-ui-typography-profile-details" data-design-system-subgroup="typography-profile">
        <summary data-artis-html-shell-interactive="true">
          <span>{t.advancedTypography}</span>
          <small>{t.dimensions}</small>
          <DownOutlined aria-hidden="true" />
        </summary>
        <div className="artis-ds-ui-typography-profile-fields">
          {fields.map(([key, label, options]) => (
            <label key={key}>
              <span>{label}</span>
              <select
                aria-label={label}
                data-design-system-typography-profile={key}
                data-artis-html-shell-interactive="true"
                value={profile[key] ?? 'auto'}
                onChange={event => {
                  onChange({ [key]: event.target.value });
                }}
              >
                {options.map(([value, optionLabel]) => <option key={value} value={value}>{optionLabel}</option>)}
              </select>
            </label>
          ))}
        </div>
      </details>
    </section>
  );
}

function FontRolePicker ({
  font,
  role,
  onSelect,
  resolveFontStylesheetUrls,
}: {
  font: string;
  role: DesignMdFontRole;
  onSelect: (role: DesignMdFontRole, family: string) => void;
  resolveFontStylesheetUrls?: DesignSystemThemePaletteProps['resolveFontStylesheetUrls'];
}) {
  const t = useThemeCopy();
  const language = useContext(ThemeLanguageContext);
  const catalogRole = role === 'headline' ? 'heading' : role;

  return (
    <div data-design-system-font-role={role} data-artis-html-shell-interactive="true">
      <small>{t.fontRoles[role]}</small>
      <FontFamilyPicker value={font} role={catalogRole} label={t.fontRoles[role]} language={language} resolveFontStylesheetUrls={resolveFontStylesheetUrls} onChange={stack => {
        onSelect(role, splitFontFamilies(stack)[0]);
      }} />
    </div>
  );
}

function FontRoleSection ({
  font,
  onSelect,
  resolveFontStylesheetUrls,
}: {
  font: DesignSystemThemePaletteProps['theme']['font'];
  onSelect: (role: DesignMdFontRole, family: string) => void;
  resolveFontStylesheetUrls?: DesignSystemThemePaletteProps['resolveFontStylesheetUrls'];
}) {
  const t = useThemeCopy();

  return (
    <section className="artis-ds-ui-tool-section" data-design-system-subgroup="typography-values">
      <h3 className="artis-ds-ui-tool-section-title">{t.roleFonts}</h3>
      <div className="artis-ds-ui-font-role-list">
        {(['headline', 'body', 'label'] as const).map(role => (
          <FontRolePicker
            font={font[role]}
            key={role}
            resolveFontStylesheetUrls={resolveFontStylesheetUrls}
            role={role}
            onSelect={onSelect}
          />
        ))}
      </div>
    </section>
  );
}

function PaletteSection ({
  colorDrafts,
  entries,
  onDraftChange,
  onPickerChange,
}: {
  colorDrafts: Record<DesignMdColorPaletteKey, string>;
  entries: [DesignMdColorPaletteKey, DesignMdPaletteToken][];
  onDraftChange: (colorKey: DesignMdColorPaletteKey, color: string) => void;
  onPickerChange: (colorKey: DesignMdColorPaletteKey, color: string) => void;
}) {
  const t = useThemeCopy();

  return (
    <section className="artis-ds-ui-tool-section" data-design-system-subgroup="color-values">
      <h3 className="artis-ds-ui-tool-section-title">{t.semanticColors}</h3>
      <div className="artis-ds-ui-palette-rows">
        {entries.map(([key, token]) => (
          <PaletteColorRow
            colorKey={key}
            draft={colorDrafts[key] ?? token.value.toUpperCase()}
            key={key}
            token={token}
            onDraftChange={onDraftChange}
            onPickerChange={onPickerChange}
          />
        ))}
      </div>
    </section>
  );
}

function RadiusSection ({
  cornerRadius,
  options,
  onSelect,
  onValueChange,
}: {
  cornerRadius: DesignSystemThemePaletteProps['theme']['cornerRadius'];
  options: DesignSystemCornerRadiusThemeOption[];
  onSelect: (theme: DesignMdCornerRadiusThemeId) => void;
  onValueChange: (key: DesignMdEditableCornerRadiusKey, value: string) => void;
}) {
  const language = useContext(ThemeLanguageContext);
  const t = UI_COPY[language];
  const currentTheme = options.find(option => (
    Object.entries(option.cornerRadius).every(([key, value]) => (
      cornerRadius[key as keyof typeof cornerRadius] === value
    ))
  ));
  const fields: { key: DesignMdEditableCornerRadiusKey; label: string }[] = (
    ['value', 'sm', 'md', 'lg', 'xl'] as const
  ).map((key, index) => ({ key, label: t.radiusFields[index] }));

  return (
    <div className="artis-ds-ui-radius-section">
      <section className="artis-ds-ui-tool-section" data-design-system-subgroup="shape-preset">
        <h3 className="artis-ds-ui-tool-section-title">
          {t.scheme}
          <span>{currentTheme ? CORNER_THEME_NAMES[language][currentTheme.id] : t.custom}</span>
        </h3>
        <div aria-label={t.radiusScheme} className="artis-ds-ui-radius-options" role="group">
          {options.map(option => (
            <button
              key={option.id}
              aria-label={CORNER_THEME_NAMES[language][option.id] ?? option.name}
              aria-pressed={currentTheme?.id === option.id}
              className={cx(currentTheme?.id === option.id && 'active')}
              data-design-system-radius-option={option.id}
              data-artis-html-shell-interactive="true"
              title={CORNER_THEME_NAMES[language][option.id] ?? option.name}
              type="button"
              onClick={() => {
                onSelect(option.id);
              }}
            >
              <span style={{ borderTopLeftRadius: option.radius }} />
            </button>
          ))}
        </div>
      </section>
      <section className="artis-ds-ui-tool-section" data-design-system-subgroup="shape-values">
        <h3 className="artis-ds-ui-tool-section-title">{t.radiusLevels}</h3>
        <div className="artis-ds-ui-radius-fields">
          {fields.map(field => {
            const radius = parseRadiusLength(cornerRadius[field.key]);
            const updateValue = (value: number, unit: EditableRadiusUnit) => {
              if (Number.isFinite(value)) {
                onValueChange(field.key, `${Math.max(0, value)}${unit}`);
              }
            };

            return (
              <label key={field.key}>
                <span>{field.label}</span>
                <span className="artis-ds-ui-radius-input-wrap">
                  <input
                    aria-label={language === 'zh' ? `${field.label}圆角` : `${field.label} radius`}
                    data-design-system-radius-field={field.key}
                    data-artis-html-shell-interactive="true"
                    min="0"
                    step={radius.unit === 'rem' ? '0.125' : '1'}
                    type="number"
                    value={radius.value}
                    onChange={event => {
                      updateValue(Number.parseFloat(event.target.value), radius.unit);
                    }}
                  />
                  <select
                    aria-label={language === 'zh' ? `${field.label}圆角单位` : `${field.label} radius unit`}
                    data-artis-html-shell-interactive="true"
                    value={radius.unit}
                    onChange={event => {
                      updateValue(radius.value, event.target.value as EditableRadiusUnit);
                    }}
                  >
                    <option value="px">px</option>
                    <option value="rem">rem</option>
                  </select>
                </span>
              </label>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** Display and edit the color, font, and corner radius of the theme. The host receives the changes via a callback. */
export function DesignSystemThemePalette ({
  className,
  language = 'zh',
  onReset,
  onSave,
  onSaveAndApply,
  onThemeChange,
  resolveFontStylesheetUrls,
  theme,
}: DesignSystemThemePaletteProps) {
  const [isTypographyThemeOpen, setIsTypographyThemeOpen] = useState(false);
  const {
    colorDrafts,
    colorThemeOptions,
    handlePaletteDraftChange,
    handlePalettePickerChange,
    isColorThemeOpen,
    setIsColorThemeOpen,
    updateCornerRadiusTheme,
    updateCornerRadiusValue,
    updateFontRole,
    updateGeneratedTheme,
    updateThemeMode,
    updateTypographyProfile,
    updateTypographyTheme,
    updateSeedColor,
  } = useThemePaletteController({ theme, onThemeChange });
  const t = UI_COPY[language];
  const localizedColorThemeOptions = colorThemeOptions.map(option => ({
    ...option,
    name: COLOR_THEME_NAMES[language][option.id] ?? option.name,
  }));
  const localizedColorThemeName = COLOR_THEME_NAMES[language][theme.colorTheme.id] ?? (
    theme.colorTheme.id === 'custom' ? t.custom : theme.colorTheme.name
  );

  return (
    <ThemeLanguageContext.Provider value={language}>
      <div className={cx('artis-ds-ui-theme-palette', `artis-ds-ui-theme-palette-${theme.mode}`, className)}>
        <ThemePanelGroup description={t.appearance[1]} id="appearance" title={t.appearance[0]}>
          <ModeSection mode={theme.mode} onModeChange={updateThemeMode} />
        </ThemePanelGroup>

        <ThemePanelGroup description={t.colors[1]} id="colors" title={t.colors[0]}>
          <SeedColorSection seedColor={theme.seedColor} onSeedColorChange={updateSeedColor} />
          <ColorThemeSection
            colorThemeId={theme.colorTheme.id}
            colorThemeName={localizedColorThemeName}
            colorThemeOptions={localizedColorThemeOptions}
            isOpen={isColorThemeOpen}
            themeColors={splitSwatchColors(theme)}
            onOpenChange={setIsColorThemeOpen}
            onThemeSelect={themeId => {
              updateGeneratedTheme(themeId);
            }}
          />
          <PaletteSection
            colorDrafts={colorDrafts}
            entries={paletteEntries(theme.colorPalette)}
            onDraftChange={handlePaletteDraftChange}
            onPickerChange={handlePalettePickerChange}
          />
        </ThemePanelGroup>

        <ThemePanelGroup description={t.typography[1]} id="typography" title={t.typography[0]}>
          <TypographyProfileSection
            profile={theme.typographyProfile}
            typographyTheme={theme.typographyTheme}
            isThemeOpen={isTypographyThemeOpen}
            onChange={updateTypographyProfile}
            onThemeOpenChange={setIsTypographyThemeOpen}
            onThemeChange={updateTypographyTheme}
            themeFont={theme.font}
          />
          <FontRoleSection
            font={theme.font}
            resolveFontStylesheetUrls={resolveFontStylesheetUrls}
            onSelect={updateFontRole}
          />
        </ThemePanelGroup>

        <ThemePanelGroup description={t.shape[1]} id="shape" title={t.shape[0]}>
          <RadiusSection
            cornerRadius={theme.cornerRadius}
            options={getCornerRadiusThemeOptions()}
            onSelect={updateCornerRadiusTheme}
            onValueChange={updateCornerRadiusValue}
          />
        </ThemePanelGroup>

        <button
          className="artis-ds-ui-tool-reset-button"
          data-artis-html-shell-interactive="true"
          type="button"
          onClick={onReset}
        >
          {t.reset}
        </button>

        {onSave || onSaveAndApply ? (
          <div className="artis-ds-ui-tool-action-bar">
            {onSave ? (
              <button
                className="secondary"
                data-artis-html-shell-interactive="true"
                type="button"
                onClick={() => {
                  onSave(theme);
                }}
              >
                {t.save}
              </button>
            ) : null}
            {onSaveAndApply ? (
              <button
                data-artis-html-shell-interactive="true"
                type="button"
                onClick={() => {
                  onSaveAndApply(theme);
                }}
              >
                {t.saveAndApply}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ThemeLanguageContext.Provider>
  );
}
