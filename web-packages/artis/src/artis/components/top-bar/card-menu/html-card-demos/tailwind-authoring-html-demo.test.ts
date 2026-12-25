import { describe, expect, it } from 'vitest';
import { TAILWIND_AUTHORING_HTML } from './tailwind-authoring-html-demo';

describe('Tailwind authoring HTML fixture', () => {
  it('覆盖 token、断点、状态、布局和盒模型 utility', () => {
    expect(TAILWIND_AUTHORING_HTML).toContain('cdn.tailwindcss.com');
    expect(TAILWIND_AUTHORING_HTML).toContain('\'on-surface\'');
    expect(TAILWIND_AUTHORING_HTML).toContain('\'space-lg\'');
    expect(TAILWIND_AUTHORING_HTML).toContain('md:flex-row');
    expect(TAILWIND_AUTHORING_HTML).toContain('hover:text-primary');
    expect(TAILWIND_AUTHORING_HTML).toContain('focus:outline-primary');
    expect(TAILWIND_AUTHORING_HTML).toContain('gap-space-lg');
    expect(TAILWIND_AUTHORING_HTML).toContain('p-space-lg');
    expect(TAILWIND_AUTHORING_HTML).toContain('absolute left-space-sm top-space-sm');
  });
});
