import type { DesignMdLintArtifact } from '@galacean/design-system';

export const DESIGN_SYSTEM_SAMPLE_MARKDOWN = `---
name: Aurora Console
colors:
  primary: "#1457ff"
  on-primary: "#ffffff"
  primary-container: "#dfe7ff"
  on-primary-container: "#071f63"
  secondary: "#12a88a"
  on-secondary: "#ffffff"
  secondary-container: "#d8fff4"
  on-secondary-container: "#00382f"
  tertiary: "#ffb02e"
  on-tertiary: "#261700"
  tertiary-container: "#fff0c9"
  on-tertiary-container: "#4c2d00"
  error: "#b3261e"
  on-error: "#ffffff"
  surface: "#fbfcff"
  surface-dim: "#dbe1ec"
  surface-container: "#eef3fb"
  surface-container-high: "#e5ebf5"
  surface-container-highest: "#dbe3ef"
  on-surface: "#172033"
  on-surface-variant: "#5a6577"
  outline: "#7b8495"
  outline-variant: "#c1c8d4"
  inverse-surface: "#172033"
  inverse-on-surface: "#eef3fb"
  background: "#f7f9fd"
  on-background: "#172033"
typography:
  headline-lg:
    fontFamily: Alibaba PuHuiTi
    fontSize: 64px
    fontWeight: "700"
    lineHeight: 72px
  body-md:
    fontFamily: Alibaba PuHuiTi
    fontSize: 17px
    fontWeight: "400"
    lineHeight: 28px
  label-md:
    fontFamily: Alibaba PuHuiTi
    fontSize: 14px
    fontWeight: "700"
    lineHeight: 20px
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 22px
  full: 999px
spacing:
  unit: 8px
  gutter: 24px
  margin-desktop: 56px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.DEFAULT}"
    height: 44px
---

# Design System for Aurora Console

> Category: AI design operation
> Surface: web editor
> A crisp production console palette for inspecting generated interfaces, fast patch streams, and theme application states.
`;

export const DESIGN_SYSTEM_SAMPLE_LINT: DesignMdLintArtifact = {
  summary: { errors: 0, warnings: 0, infos: 1 },
  sections: ['Overview'],
  documentSections: [
    {
      heading: '',
      content: DESIGN_SYSTEM_SAMPLE_MARKDOWN,
    },
  ],
  tokens: {
    name: 'Aurora Console',
    colors: {
      primary: '#1457ff',
      'on-primary': '#ffffff',
      'primary-container': '#dfe7ff',
      'on-primary-container': '#071f63',
      secondary: '#12a88a',
      'on-secondary': '#ffffff',
      'secondary-container': '#d8fff4',
      'on-secondary-container': '#00382f',
      tertiary: '#ffb02e',
      'on-tertiary': '#261700',
      'tertiary-container': '#fff0c9',
      'on-tertiary-container': '#4c2d00',
      error: '#b3261e',
      'on-error': '#ffffff',
      surface: '#fbfcff',
      'surface-dim': '#dbe1ec',
      'surface-container': '#eef3fb',
      'surface-container-high': '#e5ebf5',
      'surface-container-highest': '#dbe3ef',
      'on-surface': '#172033',
      'on-surface-variant': '#5a6577',
      outline: '#7b8495',
      'outline-variant': '#c1c8d4',
      'inverse-surface': '#172033',
      'inverse-on-surface': '#eef3fb',
      background: '#f7f9fd',
      'on-background': '#172033',
    },
    typography: {
      'headline-lg': {
        fontFamily: 'Alibaba PuHuiTi',
        fontSize: '64px',
        fontWeight: '700',
        lineHeight: '72px',
      },
      'body-md': {
        fontFamily: 'Alibaba PuHuiTi',
        fontSize: '17px',
        fontWeight: '400',
        lineHeight: '28px',
      },
      'label-md': {
        fontFamily: 'Alibaba PuHuiTi',
        fontSize: '14px',
        fontWeight: '700',
        lineHeight: '20px',
      },
    },
    rounded: {
      sm: '6px',
      DEFAULT: '10px',
      md: '12px',
      lg: '16px',
      xl: '22px',
      full: '999px',
    },
    spacing: {
      unit: '8px',
      gutter: '24px',
      'margin-desktop': '56px',
    },
    components: {
      'button-primary': {
        backgroundColor: '{colors.primary}',
        textColor: '{colors.on-primary}',
        typography: '{typography.label-md}',
        rounded: '{rounded.DEFAULT}',
        height: '44px',
      },
    },
  },
  tailwindConfig: { theme: { extend: {} } },
};
