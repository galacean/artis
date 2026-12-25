import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MarkdownCode } from './code-highlight';
import './markdown.css';

type MarkdownTextProps = { children: string; className?: string; muted?: boolean }

const REMARK_PLUGINS = [remarkGfm];
const MARKDOWN_COMPONENTS: Components = {
  a: ({ children, ...props }) => <a {...props} target='_blank' rel='noreferrer'>{children}</a>,
  code: MarkdownCode,
};

// Canvas zoom/selection rerenders the workspace; memo avoids reparsing Markdown and highlighting code in old messages each time.
export const MarkdownText = memo(function MarkdownText ({ children, className = '', muted = false }: MarkdownTextProps): React.JSX.Element {
  const classes = ['markdown-body', muted ? 'is-muted' : '', className].filter(Boolean).join(' ');

  return (
    <div className={classes}>
      <ReactMarkdown skipHtml remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  );
});
