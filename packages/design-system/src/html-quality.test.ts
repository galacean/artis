import { describe, expect, it } from 'vitest';
import { inspectHtmlQuality, validateHtmlDocument } from './html-quality';

const tokenCSS = ':root { --ui-color-primary: #6366f1; --ui-font-heading: "Arial", sans-serif; } h1 { font-family: var(--ui-font-heading); }';
const inspect = (body: string, knownCopy?: string) => inspectHtmlQuality({ html: `<!doctype html><html><body>${body}</body></html>`, tokenCSS, knownCopy });
const rules = (body: string, knownCopy?: string) => inspect(body, knownCopy).map(finding => finding.ruleId);

describe('HTML quality source inspection', () => {
  it('respects intentional indigo, gradients, sans headings and familiar card shapes', () => {
    expect(inspect('<style>h1 { font-family: "Arial", sans-serif; } .card { border-radius: 12px; border-left: 4px solid #6366f1; background: linear-gradient(90deg, purple, blue); }</style><main><h1>Inventory</h1><p>Review stock before ordering.</p></main>')).toEqual([]);
  });

  it('finds Chinese and English filler while ignoring code, scripts and hidden ancestors', () => {
    const result = inspect('<main><h1>功能一</h1><p>Lorem <em>ipsum</em></p><pre><span>占位文本</span></pre><script>"sample content"</script><div hidden><span>placeholder text</span><input></div></main>');

    expect(result.filter(finding => finding.ruleId === 'filler-copy')).toHaveLength(2);
    expect(result.map(finding => finding.evidence.snippet)).toEqual(['功能一', 'Lorem ipsum']);
  });

  it('suggests source attribution without claiming that a number was invented', () => {
    const findings = inspect('<main><p>99.9% uptime</p><p>效率提升 80%</p></main>');

    expect(findings.filter(finding => finding.ruleId === 'metric-source')).toHaveLength(2);
    expect(findings.every(finding => finding.severity === 'suggestion')).toBe(true);
  });

  it.each([
    '<main><p>99.9% uptime — <a href="/sla">our SLA</a></p></main>',
    '<main><p><span>99.9% uptime</span> — <a href="https://example.org/report">Source report</a></p></main>',
    '<main><p>Illustrative data: 99.9% uptime</p></main>',
    '<main><p>示例：效率提升 80%</p></main>',
  ])('recognizes local attribution and explicit samples: %s', body => {
    expect(rules(body)).not.toContain('metric-source');
  });

  it('does not treat arbitrary navigation or empty source links as evidence', () => {
    expect(rules('<main><nav><a href="/sla">SLA</a></nav><p>99.9% uptime <a href="#">Source</a></p></main>')).toContain('metric-source');
  });

  it('recognizes user-supplied copy even when the page adds surrounding text', () => {
    expect(rules('<main><p>Our contract guarantees 99.9% uptime</p></main>', 'Use the SLA promise: 99.9% uptime')).not.toContain('metric-source');
  });

  it('checks actual controls including explicit button types and label relationships', () => {
    const html = '<main><button type="button"></button><button><svg><title>Search</title></svg></button><label for="email">Email</label><input id="email"><label>Name <input></label><span id="country-label">Country</span><select aria-labelledby="country-label"></select><input type="hidden"><input type="button" value="Continue"><img alt="" src="decoration.png"><img src="product.png"></main>';

    expect(rules(html)).toEqual(['control-label', 'image-alt']);
  });

  it('reports heading overrides and CJK line height independent of declaration order', () => {
    for (const style of ['font-family: Georgia; line-height: 1.05;', 'line-height: 1.05; font-family: Georgia;']) {
      expect(rules(`<main><h1 style="${style}">中文标题<br>第二行</h1></main>`).sort()).toEqual(['cjk-leading', 'heading-font']);
    }
  });

  it('uses token CSS as the authority and allows token-referenced typography', () => {
    expect(rules('<main><h1 style="font-family: var(--ui-font-heading); line-height: 1.4">中文标题</h1></main>')).not.toContain('heading-font');
    expect(rules('<main><h1 style="line-height: 1.05">Latin title</h1></main>')).not.toContain('cjk-leading');
  });

  it('flags many extra authored colors including component variables', () => {
    const colors = Array.from({ length: 13 }, (_, index) => `--extra-${index}: #${(index + 100).toString(16).padStart(6, '0')};`).join('');

    expect(rules(`<style>:root { ${colors} }</style><main></main>`)).toContain('token-colors');
  });

  it('reports invalid CSS as an advisory finding and bounds repeated excerpts', () => {
    const result = inspect(`<style>h1 { color: </style><main>${'<img src="product.png">'.repeat(10)}</main>`);

    expect(result.map(finding => finding.ruleId)).toEqual(['css-syntax', 'image-alt']);
    expect(result.every(finding => finding.evidence.snippet.length <= 240)).toBe(true);
  });

  it('checks all matches in a paragraph, rejects pseudo-protocol sources, handles mixed selectors and hidden aria-labelledby targets', () => {
    expect(rules('<main><p>99% uptime and 95% uptime</p></main>', '99% uptime')).toContain('metric-source');
    expect(rules('<main><p>99% uptime <a href="javascript:alert(1)">Source</a></p></main>')).toContain('metric-source');
    expect(rules('<style>h1, h1::before { font-family: Georgia; }</style><main><h1>Heading</h1></main>')).toContain('heading-font');
    expect(rules('<main><span id="hidden-label" hidden>Account</span><input aria-labelledby="hidden-label"></main>')).not.toContain('control-label');
  });
});

describe('HTML pre-publish validation gate', () => {
  it('accepts valid HTML documents with clean CSS', () => {
    const html = '<!doctype html><html><body><style>.hero { color: #111; }</style><main><h1>Title</h1></main></body></html>';

    expect(validateHtmlDocument({ html })).toEqual([]);
  });

  it('blocks unclosed style tags, malformed CSS, truncated tags, and empty visible body', () => {
    expect(validateHtmlDocument({
      html: '<!doctype html><html><body><style>.hero { color: #111; }<main><h1>Swallowed</h1></main></body></html>',
    }).map(issue => issue.code)).toEqual(expect.arrayContaining(['unclosed-raw-tag', 'empty-document']));

    expect(validateHtmlDocument({
      html: '<!doctype html><html><body><style>.hero { color: </style><main><h1>Broken CSS</h1></main></body></html>',
    }).map(issue => issue.code)).toContain('css-syntax');

    expect(validateHtmlDocument({
      html: '<!doctype html><html><body><main><div class="card"</main></body></html>',
    }).map(issue => issue.code)).toContain('html-syntax');
  });
});
