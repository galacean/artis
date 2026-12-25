/** @hidden */
export const HTML_VIEWPORT_FREEZE_ATTRIBUTE = 'data-artis-html-vh-freeze';

const RAW_TEXT_TAG_NAMES = new Set(['script', 'style', 'textarea', 'title']);
const VIEWPORT_FREEZE_CSS_RECORD = 'artis-vh';

export type HtmlViewportFreezeBasis = {
  height: number;
  width: number;
}

export function buildHtmlViewportFreezeRuntimeSource (): string {
  return `
  var viewportStyleClones = new WeakMap();
  var viewportStyleOriginals = new Set();
  var viewportHeadObserver = null;

  function viewportUnitBasis(unit) {
    if (unit === 'vmin') return Math.min(VIEWPORT_WIDTH_BASIS, VIEWPORT_HEIGHT_BASIS);
    if (unit === 'vmax') return Math.max(VIEWPORT_WIDTH_BASIS, VIEWPORT_HEIGHT_BASIS);
    return VIEWPORT_HEIGHT_BASIS;
  }

  function viewportUnitToPx(value, unit) {
    var numericValue = Number.parseFloat(value);
    if (!Number.isFinite(numericValue)) return undefined;
    return Math.round(viewportUnitBasis(unit) * numericValue / 100) + 'px';
  }

  function appendViewportFreezeRecord(element, frozenValue, originalValue) {
    if (!frozenValue || frozenValue === originalValue) return;
    var nextRecord = frozenValue + '===' + originalValue;
    var existing = element.getAttribute(VIEWPORT_FREEZE_ATTRIBUTE);
    if (existing && existing.split(';').indexOf(nextRecord) >= 0) return;
    element.setAttribute(VIEWPORT_FREEZE_ATTRIBUTE, existing ? existing + ';' + nextRecord : nextRecord);
  }

  function freezeViewportClassAttribute(element) {
    var className = element.getAttribute('class');
    if (!className) return;
    var changed = false;
    var tokens = className.split(/\\s+/).filter(Boolean).map(function (token) {
      var arbitrary = /^((?:(?:[\\w-]+|\\[[^\\]]+\\]):)*!?)(h|min-h|max-h)-\\[(.+)\\]$/i.exec(token);
      var named = /^((?:[\\w-]+:)*!?)(h|min-h|max-h)-(screen|dvh|svh|lvh|vh)$/i.exec(token);
      var variant = arbitrary ? arbitrary[1] : named ? named[1] : '';
      var property = arbitrary ? arbitrary[2] : named ? named[2] : '';
      var frozenValue = arbitrary
        ? scanViewportCssText(arbitrary[3], false)
        : named
          ? viewportUnitToPx('100', named[3].toLowerCase() === 'screen' ? 'vh' : named[3].toLowerCase())
          : undefined;
      if (!property || !frozenValue || (arbitrary && frozenValue === arbitrary[3])) return token;
      var frozen = variant + property + '-[' + frozenValue + ']';
      appendViewportFreezeRecord(element, frozen, token);
      changed = true;
      return frozen;
    });
    if (changed) element.setAttribute('class', tokens.join(' '));
  }

  function scanViewportCssText(css, includeRestoreRecord) {
    var output = '';
    var index = 0;
    while (index < css.length) {
      if (css.startsWith('/*', index)) {
        var commentEnd = css.indexOf('*/', index + 2);
        var commentBoundary = commentEnd < 0 ? css.length : commentEnd + 2;
        output += css.slice(index, commentBoundary);
        index = commentBoundary;
        continue;
      }
      var character = css[index];
      if (character === '"' || character === "'") {
        var quote = character;
        var stringEnd = index + 1;
        while (stringEnd < css.length) {
          if (css[stringEnd] === '\\\\') {
            stringEnd += 2;
            continue;
          }
          stringEnd += 1;
          if (css[stringEnd - 1] === quote) break;
        }
        output += css.slice(index, stringEnd);
        index = stringEnd;
        continue;
      }
      var match = /^-?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(dvh|svh|lvh|vh|vb|vmax|vmin)\\b/i.exec(css.slice(index));
      var previous = index > 0 ? css[index - 1] : '';
      if (match && !/[\\w.-]/.test(previous)) {
        var unit = match[1].toLowerCase();
        var value = match[0].slice(0, -unit.length);
        var px = viewportUnitToPx(value, unit);
        if (px) {
          output += includeRestoreRecord === false ? px : px + '/*artis-vh:' + match[0] + '*/';
          index += match[0].length;
          continue;
        }
      }
      output += character;
      index += 1;
    }
    return output;
  }

  function freezeViewportStyleAttribute(element) {
    var styleText = element.getAttribute('style');
    if (!styleText) return;
    var frozen = scanViewportCssText(styleText);
    if (frozen !== styleText) element.setAttribute('style', frozen.trim());
  }

  function removeViewportStyleClone(styleElement) {
    var frozenStyle = viewportStyleClones.get(styleElement);
    if (frozenStyle) frozenStyle.remove();
    viewportStyleClones.delete(styleElement);
    viewportStyleOriginals.delete(styleElement);
    styleElement.disabled = false;
  }

  function syncViewportStyleClone(styleElement) {
    if (!styleElement || styleElement.hasAttribute('data-hm-stream-runtime')) return;
    var styleText = styleElement.textContent || '';
    var frozenStyleText = scanViewportCssText(styleText);
    var frozenStyle = viewportStyleClones.get(styleElement);
    if (frozenStyleText === styleText) {
      removeViewportStyleClone(styleElement);
      return;
    }
    if (!frozenStyle || !frozenStyle.isConnected) {
      frozenStyle = styleElement.cloneNode(false);
      frozenStyle.removeAttribute('id');
      frozenStyle.setAttribute('data-hm-stream-runtime', 'true');
      styleElement.insertAdjacentElement('afterend', frozenStyle);
      viewportStyleClones.set(styleElement, frozenStyle);
      viewportStyleOriginals.add(styleElement);
    }
    frozenStyle.textContent = frozenStyleText;
    styleElement.disabled = true;
  }

  function freezeViewportHeightUnits(root) {
    if (!root || root.nodeType !== 1 || isRuntimeElement(root)) return;
    freezeViewportClassAttribute(root);
    freezeViewportStyleAttribute(root);
    Array.from(root.querySelectorAll('*')).forEach(function (element) {
      if (isRuntimeElement(element)) return;
      freezeViewportClassAttribute(element);
      freezeViewportStyleAttribute(element);
    });
  }

  function observeViewportHeadStyles() {
    if (!document.head || viewportHeadObserver) return;
    viewportHeadObserver = new MutationObserver(function (mutations) {
      var styles = new Set();
      mutations.forEach(function (mutation) {
        var targetStyle = mutation.target && mutation.target.nodeType === 1
          ? mutation.target.closest && mutation.target.closest('style')
          : mutation.target && mutation.target.parentElement && mutation.target.parentElement.closest('style');
        if (targetStyle) styles.add(targetStyle);
        Array.from(mutation.addedNodes || []).forEach(function (node) {
          if (node && node.nodeType === 1 && node.tagName === 'STYLE') styles.add(node);
          if (node && node.nodeType === 1 && node.querySelectorAll) {
            Array.from(node.querySelectorAll('style')).forEach(function (style) { styles.add(style); });
          }
        });
        Array.from(mutation.removedNodes || []).forEach(function (node) {
          if (node && node.nodeType === 1 && node.tagName === 'STYLE') removeViewportStyleClone(node);
          if (node && node.nodeType === 1 && node.querySelectorAll) {
            Array.from(node.querySelectorAll('style')).forEach(removeViewportStyleClone);
          }
        });
      });
      styles.forEach(syncViewportStyleClone);
    });
    viewportHeadObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
    if (document.body) {
      viewportHeadObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  function installViewportFreeze() {
    Array.from(document.querySelectorAll('style:not([data-hm-stream-runtime])')).forEach(syncViewportStyleClone);
    freezeViewportHeightUnits(document.documentElement);
    observeViewportHeadStyles();
  }

  function restoreViewportStyles() {
    if (viewportHeadObserver) viewportHeadObserver.disconnect();
    viewportHeadObserver = null;
    viewportStyleOriginals.forEach(function (styleElement) {
      styleElement.disabled = false;
      var frozenStyle = viewportStyleClones.get(styleElement);
      if (frozenStyle) frozenStyle.remove();
    });
    viewportStyleOriginals.clear();
    viewportStyleClones = new WeakMap();
  }
`;
}

function escapeRegExp (value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function viewportUnitToPx (value: string, unit: string, basis: HtmlViewportFreezeBasis): string | undefined {
  const numericValue = Number.parseFloat(value);

  if (!Number.isFinite(numericValue)) {
    return undefined;
  }

  const { height, width } = basis;
  const normalizedUnit = unit.toLowerCase();
  const unitBasis = normalizedUnit === 'vmin'
    ? Math.min(width, height)
    : normalizedUnit === 'vmax'
      ? Math.max(width, height)
      : height;

  return `${Math.round(unitBasis * numericValue / 100)}px`;
}

function appendViewportFreezeRecord (records: string[], frozenValue: string, originalValue: string) {
  if (!frozenValue || !originalValue || frozenValue === originalValue) {
    return;
  }

  const record = `${frozenValue}===${originalValue}`;

  if (!records.includes(record)) {
    records.push(record);
  }
}

function freezeViewportClassToken (token: string, records: string[], basis: HtmlViewportFreezeBasis): string {
  const arbitraryMatch = /^((?:(?:[\w-]+|\[[^\]]+\]):)*!?)(h|min-h|max-h)-\[(.+)\]$/i.exec(token);

  if (arbitraryMatch) {
    const variantPrefix = arbitraryMatch[1] || '';
    const prefix = arbitraryMatch[2];
    const frozenValue = freezeViewportUnitsInCss(arbitraryMatch[3], basis, false);

    if (frozenValue === arbitraryMatch[3]) {
      return token;
    }

    const frozenToken = `${variantPrefix}${prefix}-[${frozenValue}]`;

    appendViewportFreezeRecord(records, frozenToken, token);

    return frozenToken;
  }

  const namedViewportMatch = /^((?:[\w-]+:)*!?)(h|min-h|max-h)-(screen|dvh|svh|lvh|vh)$/i.exec(token);

  if (namedViewportMatch) {
    const variantPrefix = namedViewportMatch[1] || '';
    const prefix = namedViewportMatch[2];
    const unit = namedViewportMatch[3].toLowerCase() === 'screen'
      ? 'vh'
      : namedViewportMatch[3];
    const pxValue = viewportUnitToPx('100', unit, basis);

    if (!pxValue) {
      return token;
    }

    const frozenToken = `${variantPrefix}${prefix}-[${pxValue}]`;

    appendViewportFreezeRecord(records, frozenToken, token);

    return frozenToken;
  }

  return token;
}

function freezeViewportClassValue (classValue: string, records: string[], basis: HtmlViewportFreezeBasis): string {
  let changed = false;
  const frozenTokens = classValue
    .split(/\s+/)
    .filter(Boolean)
    .map(token => {
      const frozenToken = freezeViewportClassToken(token, records, basis);

      if (frozenToken !== token) {
        changed = true;
      }

      return frozenToken;
    });

  return changed ? frozenTokens.join(' ') : classValue;
}

function freezeViewportStyleValue (styleValue: string, basis: HtmlViewportFreezeBasis): string {
  const frozenStyleValue = freezeViewportUnitsInCss(styleValue, basis);

  return frozenStyleValue === styleValue ? styleValue : frozenStyleValue.trim();
}

function appendViewportFreezeAttribute (tag: string, records: string[]): string {
  if (!records.length) {
    return tag;
  }

  const nextRecord = records.join(';');
  const existingPattern = new RegExp(
    `\\s${HTML_VIEWPORT_FREEZE_ATTRIBUTE}=(["'])([\\s\\S]*?)\\1`,
    'i',
  );

  if (existingPattern.test(tag)) {
    return tag.replace(existingPattern, (match, quote, existingRecord) => {
      const mergedRecords = String(existingRecord)
        .split(';')
        .concat(records)
        .filter(Boolean)
        .filter((record, index, allRecords) => allRecords.indexOf(record) === index)
        .join(';');

      return ` ${HTML_VIEWPORT_FREEZE_ATTRIBUTE}=${quote}${mergedRecords}${quote}`;
    });
  }

  return tag.replace(/\s*\/?>$/, end => {
    const close = end.trimStart();
    const separator = tag.endsWith(' ') ? '' : ' ';

    return `${separator}${HTML_VIEWPORT_FREEZE_ATTRIBUTE}="${nextRecord}"${close}`;
  });
}

function freezeViewportOpeningTag (tag: string, basis: HtmlViewportFreezeBasis): string {
  if (/^<\/|^<!|^<\?/i.test(tag)) {
    return tag;
  }

  const records: string[] = [];
  let nextTag = tag.replace(/\sclass=(["'])([\s\S]*?)\1/i, (match: string, quote: string, classValue: string) => {
    const frozenClassValue = freezeViewportClassValue(classValue, records, basis);

    return ` class=${quote}${frozenClassValue}${quote}`;
  });

  nextTag = nextTag.replace(/\sstyle=(["'])([\s\S]*?)\1/i, (match: string, quote: string, styleValue: string) => {
    const frozenStyleValue = freezeViewportStyleValue(styleValue, basis);

    return ` style=${quote}${frozenStyleValue}${quote}`;
  });

  return appendViewportFreezeAttribute(nextTag, records);
}

function findTagEnd (html: string, startIndex: number): number {
  let quote: string | undefined;

  for (let index = startIndex + 1; index < html.length; index += 1) {
    const character = html[index];

    if (quote) {
      if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === '"' || character === '\'') {
      quote = character;
      continue;
    }

    if (character === '>') {
      return index;
    }
  }

  return -1;
}

function getTagInfo (tag: string): { name: string; isClosing: boolean; isSelfClosing: boolean } | undefined {
  const match = /^<\s*(\/?)\s*([a-z][\w:-]*)\b/i.exec(tag);

  if (!match) {
    return undefined;
  }

  return {
    name: match[2].toLowerCase(),
    isClosing: Boolean(match[1]),
    isSelfClosing: /\/\s*>$/.test(tag),
  };
}

function transformHtmlOpeningTags (
  html: string,
  transformTag: (tag: string) => string,
  transformRawText?: (text: string, tagName: string) => string,
): string {
  let nextHtml = '';
  let index = 0;
  let rawTextTagName: string | undefined;

  while (index < html.length) {
    if (rawTextTagName) {
      const closeMatch = new RegExp(`</\\s*${escapeRegExp(rawTextTagName)}\\b`, 'i').exec(html.slice(index));

      if (!closeMatch) {
        nextHtml += html.slice(index);

        break;
      }

      const closeTagStart = index + closeMatch.index;
      const closeTagEnd = findTagEnd(html, closeTagStart);

      if (closeTagEnd < 0) {
        nextHtml += html.slice(index);

        break;
      }

      const rawText = html.slice(index, closeTagStart);

      nextHtml += transformRawText ? transformRawText(rawText, rawTextTagName) : rawText;
      nextHtml += transformTag(html.slice(closeTagStart, closeTagEnd + 1));
      index = closeTagEnd + 1;
      rawTextTagName = undefined;
      continue;
    }

    const tagStart = html.indexOf('<', index);

    if (tagStart < 0) {
      nextHtml += html.slice(index);

      break;
    }

    const tagEnd = findTagEnd(html, tagStart);

    if (tagEnd < 0) {
      nextHtml += html.slice(index);

      break;
    }

    const tag = html.slice(tagStart, tagEnd + 1);
    const tagInfo = getTagInfo(tag);

    nextHtml += html.slice(index, tagStart);
    nextHtml += transformTag(tag);

    if (tagInfo && !tagInfo.isClosing && !tagInfo.isSelfClosing && RAW_TEXT_TAG_NAMES.has(tagInfo.name)) {
      rawTextTagName = tagInfo.name;
    }

    index = tagEnd + 1;
  }

  return nextHtml;
}

function freezeViewportUnitsInCss (
  css: string,
  basis: HtmlViewportFreezeBasis,
  includeRestoreRecord = true,
): string {
  let output = '';
  let index = 0;

  while (index < css.length) {
    if (css.startsWith('/*', index)) {
      const commentEnd = css.indexOf('*/', index + 2);
      const end = commentEnd < 0 ? css.length : commentEnd + 2;

      output += css.slice(index, end);
      index = end;
      continue;
    }

    const character = css[index];

    if (character === '"' || character === '\'') {
      const quote = character;
      let end = index + 1;

      while (end < css.length) {
        if (css[end] === '\\') {
          end += 2;
          continue;
        }
        end += 1;
        if (css[end - 1] === quote) {
          break;
        }
      }
      output += css.slice(index, end);
      index = end;
      continue;
    }

    const match = /^-?(?:\d+(?:\.\d*)?|\.\d+)(dvh|svh|lvh|vh|vb|vmax|vmin)\b/i.exec(css.slice(index));
    const previous = index > 0 ? css[index - 1] : '';

    if (match && !/[\w.-]/.test(previous)) {
      const unit = match[1];
      const value = match[0].slice(0, -unit.length);
      const pxValue = viewportUnitToPx(value, unit, basis);

      if (pxValue) {
        output += includeRestoreRecord
          ? `${pxValue}/*${VIEWPORT_FREEZE_CSS_RECORD}:${match[0]}*/`
          : pxValue;
        index += match[0].length;
        continue;
      }
    }

    output += character;
    index += 1;
  }

  return output;
}

function restoreViewportUnitsInCss (css: string): string {
  return css.replace(
    new RegExp(`-?\\d+px/\\*${VIEWPORT_FREEZE_CSS_RECORD}:(-?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:dvh|svh|lvh|vh|vb|vmax|vmin))\\*/`, 'gi'),
    (_match: string, originalValue: string) => originalValue,
  );
}

/** Set the dimensions that depend on the viewport height to a specified value within the viewport. */
export function freezeViewportHeightUnitsForHtml (
  html: string,
  basis: HtmlViewportFreezeBasis,
): string {
  return transformHtmlOpeningTags(
    html,
    tag => freezeViewportOpeningTag(tag, basis),
    (text, tagName) => tagName === 'style' ? freezeViewportUnitsInCss(text, basis) : text,
  );
}

function restoreViewportClassValue (classValue: string, records: string[]): string {
  const restoreMap = new Map(
    records
      .map(record => record.split('==='))
      .filter((parts): parts is [string, string] => parts.length === 2),
  );

  if (!restoreMap.size) {
    return classValue;
  }

  return classValue
    .split(/\s+/)
    .filter(Boolean)
    .map(token => restoreMap.get(token) ?? token)
    .join(' ');
}

function restoreViewportFreezeOpeningTag (tag: string): string {
  const freezeAttributePattern = new RegExp(
    `\\s${HTML_VIEWPORT_FREEZE_ATTRIBUTE}=(["'])([\\s\\S]*?)\\1`,
    'i',
  );
  const freezeAttributeMatch = freezeAttributePattern.exec(tag);

  if (!freezeAttributeMatch) {
    return tag;
  }

  const records = freezeAttributeMatch[2].split(';').filter(Boolean);
  let nextTag = tag.replace(/\sclass=(["'])([\s\S]*?)\1/i, (match: string, quote: string, classValue: string) => {
    const restoredClassValue = restoreViewportClassValue(classValue, records);

    return ` class=${quote}${restoredClassValue}${quote}`;
  });

  nextTag = nextTag.replace(/\sstyle=(["'])([\s\S]*?)\1/i, (match: string, quote: string, styleValue: string) => {
    const restoredStyleValue = restoreViewportUnitsInCss(styleValue);

    return ` style=${quote}${restoredStyleValue}${quote}`;
  });

  return nextTag.replace(freezeAttributePattern, '');
}

/** @hidden */
export function restoreViewportFreezeRecords (html: string): string {
  return transformHtmlOpeningTags(
    html,
    restoreViewportFreezeOpeningTag,
    (text, tagName) => tagName === 'style' ? restoreViewportUnitsInCss(text) : text,
  );
}
