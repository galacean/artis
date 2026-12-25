import { describe, expect, it } from 'vitest';
import { translate as t } from '../../../shared/i18n';
import { classifyTool, presentTool } from './tool-presentation';

describe('tool presentation', () => {
  it('classifies common tools and extracts safe summaries', () => {
    expect(classifyTool('write_file')).toBe('write');
    expect(presentTool(t, 'write_file', { file_path: '/workspace/src/index.html', content: 'a\nb' }).summary).toBe('写入 index.html · 2 行');
    expect(presentTool(t, 'exec_command', { command: 'pnpm test' }).summary).toBe('运行 pnpm test');
    expect(presentTool(t, 'read', { path: 'C:\\work\\chat-pane.tsx' }).summary).toBe('读取 chat-pane.tsx');
  });

  it('keeps unknown tools safe and bounded', () => {
    const name = `unknown-${'x'.repeat(300)}`;

    expect(presentTool(t, name, { query: 'secret' }).kind).toBe('other');
    expect(presentTool(t, name, { query: 'secret' }).summary).toBe(name.replace(/[\s-]+/g, '_').slice(0, 96));
  });
});
