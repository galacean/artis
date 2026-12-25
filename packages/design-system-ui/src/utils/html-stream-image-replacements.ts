/** @hidden */
export const HTML_STREAM_IMAGE_KEY_ATTRIBUTES = [
  'data-hm-html-picture-key',
] as const;

/** The option to replace an inline image with a fluid image when used in HTML. */
export type ApplyHtmlStreamImageReplacementsOptions = {
  removePictureTemplates?: boolean;
}

const cssUrl = (url: string) => `url("${url.replace(/["\\\n\r]/g, char => `\\${char}`)}")`;

const escapeHtmlAttribute = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;');

function replaceAttribute (tag: string, attribute: string, value: string): string {
  const pattern = new RegExp(`(\\s${attribute}\\s*=\\s*)(["'])(.*?)\\2`, 'i');
  const escapedValue = escapeHtmlAttribute(value);

  if (pattern.test(tag)) {
    return tag.replace(pattern, `$1"${escapedValue}"`);
  }

  return tag.replace(/\s*\/?\s*>$/, match => ` ${attribute}="${escapedValue}"${match}`);
}

function removePictureTemplatesFromHtmlString (html: string): string {
  return html.replace(
    /<template\b(?=[^>]*\bdata-hm-html-pictures\b)[^>]*>[\s\S]*?<\/template\s*>/gi,
    '',
  );
}

/** @hidden */
export function applyHtmlStreamImageReplacementsToHtmlString (
  html: string,
  replacements: Record<string, string>,
): string {
  return html.replace(/<([a-z][\w:-]*)\b[^>]*>/gi, (tag, rawTagName: string) => {
    const match = new RegExp(`\\s${HTML_STREAM_IMAGE_KEY_ATTRIBUTES[0]}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(tag);
    const key = match?.[2]?.trim() || undefined;
    const url = key ? replacements[key] : undefined;

    if (!url) {
      return tag;
    }

    const tagName = rawTagName.toLowerCase();
    let replaced = tag;

    if (tagName === 'object') {
      replaced = replaceAttribute(replaced, 'data', url);
    } else if (['audio', 'embed', 'iframe', 'img', 'source', 'video'].includes(tagName)) {
      replaced = replaceAttribute(replaced, 'src', url);
      if (tagName === 'img' || tagName === 'source') {
        replaced = replaceAttribute(replaced, 'srcset', url);
      }
    } else {
      return tag;
    }

    return replaceAttribute(replaced, 'data-hm-image-resolved', 'true');
  });
}

function replacementKey (element: Element): string | undefined {
  return element.getAttribute(HTML_STREAM_IMAGE_KEY_ATTRIBUTES[0])?.trim() || undefined;
}

function applyReplacement (element: Element, url: string): void {
  const tagName = element.tagName.toLowerCase();

  if (tagName === 'picture') {
    element.querySelectorAll('source,img').forEach(child => {
      applyReplacement(child, url);
    });
    element.setAttribute('data-hm-image-resolved', 'true');

    return;
  }
  if (tagName === 'object') {
    element.setAttribute('data', url);
  } else if (['audio', 'embed', 'iframe', 'img', 'source', 'video'].includes(tagName)) {
    element.setAttribute('src', url);
    if (tagName === 'img' || tagName === 'source') {
      element.setAttribute('srcset', url);
    }
  } else if (element instanceof HTMLElement) {
    element.style.backgroundImage = cssUrl(url);
  } else {
    element.setAttribute('data-hm-image-url', url);
  }
  element.setAttribute('data-hm-image-resolved', 'true');
}

/** Update the resource address in the current document based on the image identifier. */
export function applyHtmlStreamImageReplacementsToDocument (
  document: Document,
  replacements: Record<string, string>,
): Element[] {
  const changed: Element[] = [];
  const selector = HTML_STREAM_IMAGE_KEY_ATTRIBUTES.map(attribute => `[${attribute}]`).join(',');

  Array.from(document.querySelectorAll(selector)).forEach(element => {
    if (element.closest('template[data-hm-html-pictures]')) {
      return;
    }
    const key = replacementKey(element);
    const url = key ? replacements[key] : undefined;

    if (!url) {
      return;
    }
    applyReplacement(element, url);
    changed.push(element);
  });

  return changed;
}

/** Replace resource addresses in HTML with image identifiers and return the updated document text. */
export function applyHtmlStreamImageReplacementsToHtml (
  html: string,
  replacements: Record<string, string>,
  options: ApplyHtmlStreamImageReplacementsOptions = {},
): string {
  if (!html) {
    return html;
  }
  const removePictureTemplates = options.removePictureTemplates !== false;
  const hasReplacements = Object.keys(replacements).length > 0;

  if (typeof DOMParser === 'undefined') {
    const resolved = hasReplacements
      ? applyHtmlStreamImageReplacementsToHtmlString(html, replacements)
      : html;

    return removePictureTemplates
      ? removePictureTemplatesFromHtmlString(resolved)
      : resolved;
  }
  const document = new DOMParser().parseFromString(html, 'text/html');
  let removedPictureTemplate = false;

  if (removePictureTemplates) {
    document.querySelectorAll('template[data-hm-html-pictures]').forEach(template => {
      template.remove();
      removedPictureTemplate = true;
    });
  }
  const changedElements = hasReplacements
    ? applyHtmlStreamImageReplacementsToDocument(document, replacements)
    : [];

  if (!removedPictureTemplate && !changedElements.length) {
    return html;
  }

  const hasDoctype = /^\s*<!doctype/i.test(html);
  const hasHtmlElement = /<html[\s>]/i.test(html);

  if (!hasDoctype && !hasHtmlElement) {
    return document.body.innerHTML;
  }

  return `${hasDoctype ? '<!doctype html>\n' : ''}${document.documentElement.outerHTML}`;
}
