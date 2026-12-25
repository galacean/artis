import type {
  DesignMdGenerationProductSurface,
  DesignMdPresetMatch,
} from './types';

export const SURFACE_KEYWORDS: Record<DesignMdGenerationProductSurface, string[]> = {
  dashboard: ['dashboard', 'admin', 'operator', 'analytics', 'metric', 'table', 'filter', 'incident', 'operations'],
  marketing: ['landing', 'marketing', 'hero', 'pricing', 'testimonial', 'campaign', 'conversion', 'cta'],
  ecommerce: ['shop', 'store', 'product', 'cart', 'checkout', 'sku', 'shipping', 'discount', 'variant', 'price'],
  documentation: ['docs', 'documentation', 'api', 'sdk', 'guide', 'reference', 'code', 'developer'],
  content: ['article', 'blog', 'news', 'editorial', 'newsletter', 'author', 'reader'],
  webapp: ['app', 'workspace', 'platform', 'profile', 'account', 'notification'],
  'mobile-app': ['mobile', 'app', 'tab bar', 'bottom nav', 'phone', 'touch', 'native'],
};

export const SURFACE_COMPONENTS: Record<DesignMdGenerationProductSurface, string[]> = {
  dashboard: ['metric-card', 'filter-bar', 'data-table', 'status-badge', 'bulk-action'],
  marketing: ['hero', 'cta', 'feature-card', 'pricing-card', 'social-proof'],
  ecommerce: ['product-card', 'variant-selector', 'price', 'cart', 'checkout'],
  documentation: ['sidebar-nav', 'code-block', 'api-table', 'callout'],
  content: ['article', 'metadata-row', 'related-card', 'newsletter'],
  webapp: ['nav', 'button', 'card', 'form-field', 'modal'],
  'mobile-app': ['bottom-nav', 'list-row', 'sheet', 'touch-button', 'status-pill'],
};

export const EXPLORATION_NOTES = [
  'Use a slightly asymmetrical section rhythm to keep repeated modules from feeling mechanical.',
  'Let one supporting surface carry a subtle tonal shift so dense content has a clear resting area.',
  'Reserve the strongest contrast for the primary decision point and keep secondary controls quieter.',
  'Use compact dividers and whitespace together so grouping remains clear without adding extra chrome.',
  'Keep motion functional: confirm state changes, reveal hierarchy, and avoid decorative movement.',
  'Prefer repeated component rhythm over one-off decorative treatments when the page grows.',
];

export function componentRules (match: DesignMdPresetMatch): string[] {
  if (match.productSurface === 'dashboard') {
    return [
      'Data tables should support sorting, filtering, loading, empty, error, and dense-row states without changing the base token system.',
      'Filter bars should group high-frequency controls first and keep advanced filters visually secondary.',
      'Metric cards should use concise labels, comparable values, trend indicators, and consistent alignment for scanning.',
    ];
  }
  if (match.productSurface === 'ecommerce') {
    return [
      'Product cards should prioritize image, title, price, availability, and primary purchase action in a stable layout.',
      'Variant selectors should expose selected, unavailable, disabled, and error states without relying on color alone.',
      'Cart and checkout components should make totals, fees, validation, and next actions explicit.',
    ];
  }
  if (match.productSurface === 'documentation') {
    return [
      'Code blocks should include readable monospace styling, copy affordances, overflow handling, and language labels when available.',
      'API tables should preserve alignment, type contrast, required or optional state, and long-token wrapping.',
      'Callouts should use restrained semantic emphasis for notes, warnings, tips, and breaking changes.',
    ];
  }
  if (match.productSurface === 'marketing') {
    return [
      'Hero sections should establish the offer quickly with one dominant heading, supporting copy, and a primary CTA.',
      'Feature cards should use scannable headings, short supporting text, and a visible hierarchy between primary and secondary proof points.',
      'Social proof and pricing blocks should make tradeoffs and recommended actions obvious.',
    ];
  }

  return [
    'Navigation, forms, cards, buttons, and feedback components should expose clear hover, focus, disabled, loading, and error states.',
    'Reusable components should keep token references stable so new screens can match the generated design language.',
  ];
}

export function doRules (match: DesignMdPresetMatch): string[] {
  if (match.productSurface === 'dashboard') {
    return [
      'Do preserve information density for repeated operational workflows.',
      'Do make table, filter, pagination, and empty-state behavior visually predictable.',
      'Don\'t use oversized marketing-style hero sections inside operational dashboard views.',
    ];
  }
  if (match.productSurface === 'ecommerce') {
    return [
      'Do keep product imagery, price, variant choice, and purchase CTA easy to compare.',
      'Do make inventory, shipping, discount, and checkout states visible before commitment.',
      'Don\'t obscure price, availability, or selected variant state behind decorative UI.',
    ];
  }

  return [
    'Do use token references for colors, typography, spacing, and shapes.',
    'Do preserve visible focus, disabled, loading, empty, error, and success states.',
    'Don\'t introduce raw one-off colors when a token exists.',
  ];
}
