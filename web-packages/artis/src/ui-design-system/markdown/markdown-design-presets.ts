import claudeMarkdown from '../resources/markdown-designs/claude.md?raw';
import linearMarkdown from '../resources/markdown-designs/linear.md?raw';
import vercelMarkdown from '../resources/markdown-designs/vercel.md?raw';
import stripeMarkdown from '../resources/markdown-designs/stripe.md?raw';
import notionMarkdown from '../resources/markdown-designs/notion.md?raw';
import appleMarkdown from '../resources/markdown-designs/apple.md?raw';

export type MarkdownDesignPreset = {
  key: string;
  label: string;
  description: string;
  markdown: string;
  tokens: {
    primary: string;
    primaryActive: string;
    ink: string;
    body: string;
    muted: string;
    hairline: string;
    canvas: string;
    surfaceSoft: string;
    surfaceCard: string;
    surfaceDark: string;
    fontDisplay: string;
    fontBody: string;
    radiusMd: string;
    radiusLg: string;
  };
}

export const MARKDOWN_DESIGN_PRESETS: MarkdownDesignPreset[] = [
  {
    key: 'claude',
    label: 'Claude',
    description: '暖色编辑感 AI 界面',
    markdown: claudeMarkdown,
    tokens: {
      primary: '#cc785c',
      primaryActive: '#a9583e',
      ink: '#141413',
      body: '#3d3d3a',
      muted: '#6c6a64',
      hairline: '#e6dfd8',
      canvas: '#faf9f5',
      surfaceSoft: '#f5f0e8',
      surfaceCard: '#efe9de',
      surfaceDark: '#181715',
      fontDisplay: 'Georgia, "Times New Roman", serif',
      fontBody: 'Inter, system-ui, sans-serif',
      radiusMd: '8px',
      radiusLg: '12px',
    },
  },
  {
    key: 'linear',
    label: 'Linear',
    description: '高密度产品工作台',
    markdown: linearMarkdown,
    tokens: {
      primary: '#6e56cf',
      primaryActive: '#5b46b3',
      ink: '#f7f8f8',
      body: '#c6c8cc',
      muted: '#8a8f98',
      hairline: '#2b2f36',
      canvas: '#0f1115',
      surfaceSoft: '#171a21',
      surfaceCard: '#1f232b',
      surfaceDark: '#09090b',
      fontDisplay: 'Inter, system-ui, sans-serif',
      fontBody: 'Inter, system-ui, sans-serif',
      radiusMd: '8px',
      radiusLg: '10px',
    },
  },
  {
    key: 'vercel',
    label: 'Vercel',
    description: '极简开发者产品界面',
    markdown: vercelMarkdown,
    tokens: {
      primary: '#000000',
      primaryActive: '#333333',
      ink: '#111111',
      body: '#3f3f46',
      muted: '#71717a',
      hairline: '#e4e4e7',
      canvas: '#ffffff',
      surfaceSoft: '#fafafa',
      surfaceCard: '#ffffff',
      surfaceDark: '#09090b',
      fontDisplay: 'Geist, Inter, system-ui, sans-serif',
      fontBody: 'Geist, Inter, system-ui, sans-serif',
      radiusMd: '8px',
      radiusLg: '10px',
    },
  },
  {
    key: 'stripe',
    label: 'Stripe',
    description: '金融与开发者数据界面',
    markdown: stripeMarkdown,
    tokens: {
      primary: '#635bff',
      primaryActive: '#4f46e5',
      ink: '#0a2540',
      body: '#425466',
      muted: '#6b7c93',
      hairline: '#e6ebf1',
      canvas: '#f6f9fc',
      surfaceSoft: '#edf2f7',
      surfaceCard: '#ffffff',
      surfaceDark: '#0a2540',
      fontDisplay: 'Inter, system-ui, sans-serif',
      fontBody: 'Inter, system-ui, sans-serif',
      radiusMd: '8px',
      radiusLg: '12px',
    },
  },
  {
    key: 'notion',
    label: 'Notion',
    description: '文档优先工作区',
    markdown: notionMarkdown,
    tokens: {
      primary: '#2f3437',
      primaryActive: '#111315',
      ink: '#191919',
      body: '#37352f',
      muted: '#787774',
      hairline: '#e9e9e7',
      canvas: '#ffffff',
      surfaceSoft: '#f7f6f3',
      surfaceCard: '#ffffff',
      surfaceDark: '#191919',
      fontDisplay: 'Inter, system-ui, sans-serif',
      fontBody: 'Inter, system-ui, sans-serif',
      radiusMd: '6px',
      radiusLg: '8px',
    },
  },
  {
    key: 'apple',
    label: 'Apple',
    description: '产品主导的精致展示',
    markdown: appleMarkdown,
    tokens: {
      primary: '#0071e3',
      primaryActive: '#005bb5',
      ink: '#1d1d1f',
      body: '#424245',
      muted: '#6e6e73',
      hairline: '#d2d2d7',
      canvas: '#f5f5f7',
      surfaceSoft: '#fbfbfd',
      surfaceCard: '#ffffff',
      surfaceDark: '#000000',
      fontDisplay: 'Inter, system-ui, sans-serif',
      fontBody: 'Inter, system-ui, sans-serif',
      radiusMd: '12px',
      radiusLg: '18px',
    },
  },
];
