import React from 'react';
import { XMarkdown } from '@ant-design/x-markdown';
import type { ComponentProps } from '@ant-design/x-markdown';
import type { MarkdownDesignPreset } from './markdown-design-presets';

function stripMarkdownFrontmatter (markdown: string): { frontmatter?: string; body: string } {
  const match = /^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/.exec(markdown);

  if (!match) {
    return { body: markdown };
  }

  return {
    frontmatter: match[1],
    body: markdown.slice(match[0].length),
  };
}

function renderFrontmatterRows (frontmatter: string) {
  return frontmatter.split('\n').map((line, index) => {
    const property = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);

    if (!property) {
      return <div key={index} className="frontmatter-line">{line || '\u00a0'}</div>;
    }

    return (
      <div key={index} className="frontmatter-row">
        <span className="frontmatter-key">{property[1]}</span>
        <span className="frontmatter-value">{property[2] || 'empty'}</span>
      </div>
    );
  });
}

function omitMarkdownRuntimeProps (props: ComponentProps) {
  const { domNode: _domNode, streamStatus: _streamStatus, block: _block, lang: _lang, ...rest } = props;

  return rest;
}

export function MarkdownDocumentPreview ({ markdown, preset }: { markdown: string; preset: MarkdownDesignPreset }) {
  const tokens = preset.tokens;
  const { frontmatter, body } = stripMarkdownFrontmatter(markdown);
  const normalizedBody = body.replace(/\r\n?/g, '\n');
  const frontmatterBlock = React.useMemo(() => {
    if (!frontmatter) {
      return null;
    }

    const rows = frontmatter.split('\n').filter(line => line.trim()).length;

    return (
      <details className="frontmatter">
        <summary>
          <span className="frontmatter-title">Frontmatter</span>
          <span className="frontmatter-count">{rows} lines</span>
        </summary>
        <div className="frontmatter-body">
          {renderFrontmatterRows(frontmatter)}
        </div>
      </details>
    );
  }, [frontmatter]);

  const components = React.useMemo(() => ({
    a: (props: ComponentProps) => <a {...omitMarkdownRuntimeProps(props)} target="_blank" rel="noreferrer" />,
    table: (props: ComponentProps) => (
      <div className="table-wrap">
        <table {...omitMarkdownRuntimeProps(props)} />
      </div>
    ),
    code: (props: ComponentProps) => {
      const htmlProps = omitMarkdownRuntimeProps(props);
      const className = props.lang ? `language-${props.lang}` : htmlProps.className;

      return <code {...htmlProps} className={className} />;
    },
  }), []);

  return (
    <article className="markdown-preview">
      <style>{`
        .markdown-preview { box-sizing: border-box; min-height: 100%; padding: 24px; background: ${tokens.canvas}; color: ${tokens.ink}; font: 14px/1.6 ${tokens.fontBody}; }
        .markdown-preview h1 { margin: 0 0 16px; font-family: ${tokens.fontDisplay}; font-size: 30px; line-height: 1.08; font-weight: 500; color: ${tokens.ink}; }
        .markdown-preview h2 { margin: 28px 0 10px; font-family: ${tokens.fontDisplay}; font-size: 22px; line-height: 1.16; font-weight: 500; color: ${tokens.ink}; }
        .markdown-preview h3 { margin: 22px 0 8px; font-size: 16px; font-weight: 700; color: ${tokens.ink}; }
        .markdown-preview p { margin: 0 0 12px; color: ${tokens.body}; }
        .markdown-preview ul { margin: 0 0 14px; padding-left: 20px; color: ${tokens.body}; }
        .markdown-preview li + li { margin-top: 4px; }
        .markdown-preview blockquote { margin: 0 0 14px; padding: 12px 14px; border-left: 4px solid ${tokens.primary}; background: ${tokens.surfaceSoft}; color: ${tokens.ink}; }
        .markdown-preview pre { margin: 0 0 14px; padding: 12px; overflow: auto; border-radius: ${tokens.radiusMd}; background: ${tokens.surfaceDark}; color: ${tokens.canvas}; font: 12px/1.55 "JetBrains Mono", ui-monospace, monospace; }
        .markdown-preview .frontmatter { margin: 0 0 18px; overflow: hidden; border: 1px solid ${tokens.hairline}; border-radius: ${tokens.radiusLg}; background: ${tokens.surfaceCard}; color: ${tokens.body}; }
        .markdown-preview .frontmatter summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; cursor: pointer; user-select: none; background: ${tokens.surfaceSoft}; color: ${tokens.ink}; font-weight: 700; }
        .markdown-preview .frontmatter summary::-webkit-details-marker { display: none; }
        .markdown-preview .frontmatter summary::before { content: "›"; display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: ${tokens.surfaceCard}; color: ${tokens.primaryActive}; font-size: 16px; line-height: 1; transform: rotate(0deg); transition: transform .16s ease; }
        .markdown-preview .frontmatter[open] summary::before { transform: rotate(90deg); }
        .markdown-preview .frontmatter-title { flex: 1; min-width: 0; font-size: 13px; letter-spacing: .02em; }
        .markdown-preview .frontmatter-count { flex: none; color: ${tokens.muted}; font: 11px/1.2 "JetBrains Mono", ui-monospace, monospace; }
        .markdown-preview .frontmatter-body { display: grid; gap: 6px; padding: 12px; border-top: 1px solid ${tokens.hairline}; }
        .markdown-preview .frontmatter-row { display: grid; grid-template-columns: minmax(92px, max-content) minmax(0, 1fr); gap: 10px; align-items: start; }
        .markdown-preview .frontmatter-key { color: ${tokens.primaryActive}; font: 12px/1.55 "JetBrains Mono", ui-monospace, monospace; overflow-wrap: anywhere; }
        .markdown-preview .frontmatter-value { color: ${tokens.body}; font: 12px/1.55 "JetBrains Mono", ui-monospace, monospace; overflow-wrap: anywhere; }
        .markdown-preview .frontmatter-line { color: ${tokens.muted}; font: 12px/1.55 "JetBrains Mono", ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
        .markdown-preview code { border-radius: 4px; padding: 1px 5px; background: ${tokens.surfaceSoft}; color: ${tokens.primaryActive}; font-family: "JetBrains Mono", ui-monospace, monospace; }
        .markdown-preview pre code { padding: 0; background: transparent; color: inherit; }
        .markdown-preview a { color: ${tokens.primaryActive}; }
        .markdown-preview .table-wrap { overflow: auto; margin: 0 0 16px; border: 1px solid ${tokens.hairline}; border-radius: ${tokens.radiusMd}; }
        .markdown-preview table { width: 100%; border-collapse: collapse; background: ${tokens.surfaceCard}; }
        .markdown-preview th, .markdown-preview td { padding: 8px 10px; border-bottom: 1px solid ${tokens.hairline}; text-align: left; vertical-align: top; }
        .markdown-preview th { background: ${tokens.surfaceSoft}; color: ${tokens.ink}; font-weight: 700; }
      `}</style>
      {frontmatterBlock}
      <XMarkdown
        content={normalizedBody}
        components={components}
        openLinksInNewTab
        escapeRawHtml
      />
    </article>
  );
}
