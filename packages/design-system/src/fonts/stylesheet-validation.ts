/** The reason for the font style sheet address not being validated. */
export type FontStylesheetValidationError = {
  code: 'FETCH_FAILED' | 'INVALID_FONT_CSS' | 'FONT_FILE_FETCH_FAILED';
  url: string;
  message: string;
}

/** Validation result of the font style sheet address. */
export type FontStylesheetValidationResult = {
  valid: boolean;
  errors: FontStylesheetValidationError[];
}

type FetchLike = (input: string) => Promise<Response>

/** Check if the font style sheet address meets the loading requirements. */
export async function validateFontStylesheetUrls (
  urls: readonly string[],
  options: { fetch?: FetchLike } = {},
): Promise<FontStylesheetValidationResult> {
  const fetchResource = options.fetch ?? (url => fetch(url));
  const errors: FontStylesheetValidationError[] = [];

  for (const url of Array.from(new Set(urls))) {
    let response: Response;

    try {
      response = await fetchResource(url);
    } catch (error) {
      errors.push({ code: 'FETCH_FAILED', url, message: String(error) });
      continue;
    }
    if (!response.ok) {
      errors.push({ code: 'FETCH_FAILED', url, message: `HTTP ${response.status}` });
      continue;
    }
    const css = await response.text();

    if (!/@font-face\s*\{/i.test(css) || !/font-family\s*:/i.test(css)) {
      errors.push({ code: 'INVALID_FONT_CSS', url, message: 'Response does not contain a valid @font-face rule.' });
      continue;
    }
    const fontUrls = Array.from(css.matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/gi))
      .map(match => new URL(match[1], url).href);

    for (const fontUrl of Array.from(new Set(fontUrls))) {
      try {
        const fontResponse = await fetchResource(fontUrl);

        if (!fontResponse.ok) {
          errors.push({ code: 'FONT_FILE_FETCH_FAILED', url: fontUrl, message: `HTTP ${fontResponse.status}` });
        }
      } catch (error) {
        errors.push({ code: 'FONT_FILE_FETCH_FAILED', url: fontUrl, message: String(error) });
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
