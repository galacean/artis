import './code-highlight.css';
import hljs from 'highlight.js/lib/common';
import { memo, useMemo } from 'react';
import type { ReactNode } from 'react';

function escapeHTML (value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightCode (code: string, language?: string): string {
  try {
    if (language && hljs.getLanguage(language)) {
      return hljs.highlight(code, { language }).value;
    }

    return hljs.highlightAuto(code).value;
  } catch {
    return escapeHTML(code);
  }
}

export type CodeBlockProps = { code: string; language?: string; className?: string }

// dangerouslySetInnerHTML rewrites innerHTML for every new object; memo avoids repeated highlighting during frequent parent renders.
export const CodeBlock = memo(function CodeBlock ({ code, language, className = 'st-card-raw' }: CodeBlockProps): React.JSX.Element {
  const html = useMemo(() => ({ __html: highlightCode(code, language) }), [code, language]);

  return (
    <pre dir='ltr' className={className}>
      <code className='hljs' dangerouslySetInnerHTML={html} />
    </pre>
  );
});

type MarkdownCodeProps = { className?: string; children?: ReactNode }

export function MarkdownCode ({ className, children }: MarkdownCodeProps): React.JSX.Element {
  const match = /language-([\w+-]+)/.exec(className ?? '');

  if (!match) {
    return <code>{children}</code>;
  }
  const raw = Array.isArray(children) ? children.join('') : children;
  const rawText = typeof raw === 'string' ? raw : typeof raw === 'number' ? raw.toString() : '';

  return <code className={`hljs ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: highlightCode(rawText.replace(/\n$/, ''), match[1]) }} />;
}
