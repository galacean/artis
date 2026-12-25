import type {
  DesignMdAestheticArchetype,
  DesignMdGenerationContext,
  DesignMdGenerationDensity,
  DesignMdGenerationProductSurface,
  DesignMdGenerationVisualTone,
  DesignMdPresetMatch,
  DesignMdSceneArchetype,
} from './types';
import {
  SURFACE_COMPONENTS,
  SURFACE_KEYWORDS,
} from './presets';

const SURFACES = Object.keys(SURFACE_KEYWORDS) as DesignMdGenerationProductSurface[];

const AESTHETIC_KEYWORDS: Record<DesignMdAestheticArchetype, string[]> = {
  institutional: ['institutional', 'legal', 'finance', 'banking', 'authority', 'trust', 'serious'],
  artisan: ['artisan', 'crafted', 'handcrafted', 'ceramic', 'maker', 'craft'],
  'neon-gaming': ['neon', 'gaming', 'esports', 'competitive', 'arena'],
  wellness: ['wellness', 'mindfulness', 'calm', 'nurturing', 'sanctuary', 'health'],
  brutalist: ['brutalist', 'raw', 'monolithic', 'severe'],
  'high-contrast': ['high-contrast', 'high contrast', 'stark', 'bold contrast'],
  'soft-minimal': ['soft minimal', 'soft-minimal', 'minimal', 'minimalist', 'quiet'],
  luxury: ['luxury', 'luxurious', 'premium', 'opulent', 'prestige'],
  material: ['material', 'material you', 'material design', 'container roles'],
  retro: ['retro', 'nostalgic', 'vintage', 'analog'],
  cyberpunk: ['cyberpunk', 'neon noir', 'futuristic', 'dystopian'],
  'data-dense': ['data dense', 'data-dense', 'dense data', 'high density', 'metrics'],
  technical: ['technical', 'developer', 'engineer', 'infrastructure', 'machine learning', 'ai'],
  editorial: ['editorial', 'magazine', 'portfolio', 'gallery', 'publication'],
  culinary: ['culinary', 'kitchen', 'recipe', 'food', 'cooking', 'appetizing'],
  finance: ['finance', 'banking', 'money', 'transaction', 'portfolio', 'premium financial'],
  travel: ['travel', 'adventure', 'destination', 'booking', 'journey'],
  'cloud-saas': ['cloud', 'saas', 'workspace', 'collaboration', 'platform'],
  naturalist: ['naturalist', 'nature', 'organic', 'landscape', 'glacial', 'canyon'],
  cinematic: ['cinematic', 'immersive', 'dramatic', 'awe', 'epic'],
  tactile: ['tactile', 'skeuomorphic', 'texture', 'material', 'soft organic'],
  glassmorphism: ['glassmorphism', 'glass', 'translucent', 'crystalline', 'frosted'],
  ambient: ['ambient', 'atmospheric', 'moody', 'night shift', 'night-shift', 'low glare', 'soft glow', 'quiet urgency'],
  trustworthy: ['trustworthy', 'confidence', 'controlled', 'reliable', 'assurance', 'credible', 'high confidence', 'traceable', 'evidence'],
  warm: ['warm', 'humane', 'approachable', 'welcoming', 'gentle', 'human warmth'],
  industrial: ['industrial', 'warehouse', 'logistics', 'dispatch', 'operations floor', 'steel', 'utility'],
  botanical: ['botanical', 'garden', 'flora', 'plant', 'verdant', 'greenhouse'],
  'playful-illustrative': ['playful illustrative', 'illustrative', 'whimsical', 'friendly mascot', 'storybook'],
  monochrome: ['monochrome', 'black and white', 'single-color', 'single color', 'ink'],
  aurora: ['aurora', 'iridescent', 'prismatic', 'glow', 'luminous gradient'],
};

const AESTHETIC_PRIORITY: DesignMdAestheticArchetype[] = [
  'brutalist',
  'high-contrast',
  'technical',
  'glassmorphism',
  'ambient',
  'trustworthy',
  'warm',
  'industrial',
  'data-dense',
  'institutional',
  'artisan',
  'neon-gaming',
  'wellness',
  'soft-minimal',
  'luxury',
  'material',
  'retro',
  'cyberpunk',
  'editorial',
  'culinary',
  'finance',
  'travel',
  'cloud-saas',
  'naturalist',
  'cinematic',
  'tactile',
  'botanical',
  'playful-illustrative',
  'monochrome',
  'aurora',
];

const SCENE_KEYWORDS: Record<DesignMdSceneArchetype, string[]> = {
  'operations-command-center': ['operations', 'operator', 'monitoring', 'incident', 'triage', 'queue', 'approval', 'command center', 'control room', 'dispatch center', 'sla'],
  'ai-workbench': ['ai workbench', 'prompt', 'ai model', 'model monitor', 'model monitoring', 'model health', 'model output', 'model evaluation', 'dataset', 'evaluation run', 'retry', 'llm'],
  'commerce-marketplace': ['marketplace', 'shop', 'store', 'catalog', 'merchant', 'seller'],
  'product-detail-commerce': ['product detail', 'pdp', 'sku', 'variant', 'availability', 'product page'],
  'checkout-funnel': ['checkout', 'cart', 'payment', 'shipping', 'fees', 'promotion'],
  'developer-docs': ['api', 'sdk', 'developer', 'docs', 'reference', 'code'],
  'finance-ledger': ['ledger', 'transaction', 'balance', 'banking', 'finance', 'portfolio'],
  'travel-planning': ['travel', 'itinerary', 'destination', 'booking', 'map', 'saved trips'],
  'wellness-coaching': ['wellness', 'mindfulness', 'habit', 'coaching', 'therapy', 'health coaching'],
  'recipe-cooking': ['recipe', 'cooking', 'kitchen', 'ingredient', 'meal', 'chef'],
  'editorial-publishing': ['editorial', 'article', 'publishing', 'newsletter', 'reader', 'story'],
  'creative-portfolio': ['portfolio', 'gallery', 'case study', 'creative', 'exhibition', 'artist'],
  'gaming-arena': ['gaming', 'esports', 'arena', 'match', 'scoreboard', 'player'],
  'learning-platform': ['learning', 'course', 'lesson', 'student', 'quiz', 'assignment'],
  'healthcare-care': ['healthcare', 'clinic', 'patient', 'care plan', 'appointment', 'medical'],
  'collaboration-workspace': ['workspace', 'collaboration', 'team', 'project', 'comment', 'handoff'],
  'logistics-tracking': ['logistics', 'route', 'shipment', 'warehouse', 'courier', 'eta', 'handoff', 'dispatch', 'fleet', 'delivery'],
  'crm-sales': ['crm', 'sales', 'lead', 'pipeline', 'deal', 'account', 'opportunity', 'quota'],
  'security-review': ['security', 'risk', 'audit', 'permission', 'threat', 'vulnerability', 'access review', 'policy-as-code', 'red team', 'safety alert'],
  'event-ticketing': ['event', 'ticket', 'seat', 'venue', 'schedule', 'reservation', 'attendee'],
  'real-estate-browsing': ['real estate', 'property', 'listing', 'home', 'floor plan', 'mortgage', 'neighborhood'],
  'media-streaming': ['media', 'streaming', 'playlist', 'episode', 'watch', 'player', 'subscription'],
  'creator-studio': ['creator', 'studio', 'campaign asset', 'asset production', 'content timeline', 'render queue', 'publish readiness'],
  'iot-control': ['iot', 'device', 'sensor', 'automation', 'energy', 'control panel'],
  'project-management': ['project', 'task', 'milestone', 'roadmap', 'kanban', 'sprint'],
  'customer-support': ['support', 'ticket', 'customer', 'conversation', 'inbox', 'case', 'sla'],
  'presentation-deck': ['slides', 'slide deck', 'pitch deck', 'keynote', 'ppt', 'slideshow', 'talk slides', 'technical presentation', 'conference talk', 'course module', 'ask slide', 'cover slide'],
  'finance-reporting': ['finance report', 'financial report', 'earnings report', 'budget report', 'p&l', 'profit and loss', 'invoice', 'billing statement', 'cash flow report'],
  'investment-research': ['investment', 'investor', 'pitch deck', 'valuation', 'dcf', 'market sizing', 'traction', 'fundraising', 'seed round', 'price target', 'intrinsic value', 'financial model'],
  'clinical-case-report': ['clinical case', 'case report', 'case presentation', 'soap note', 'ward rounds', 'patient presentation', 'vitals', 'labs', 'assessment and plan', 'plan by problem'],
  'hr-onboarding': ['hr onboarding', 'employee onboarding', 'new hire', 'recruiting', 'candidate', 'benefits', 'people ops', 'employee handbook'],
  'product-planning': ['pm spec', 'prd', 'product requirements', 'team okr', 'team okrs', 'okrs', 'roadmap', 'product spec', 'planning workspace'],
  'meeting-notes': ['meeting notes', 'meeting minutes', 'decision log', 'action items', 'weekly status', 'status update', 'team update'],
  'engineering-runbook': ['engineering runbook', 'runbook', 'on-call', 'incident response', 'postmortem', 'rollback', 'playbook', 'policy-as-code', 'red team', 'safety alert'],
  'email-campaign': ['email marketing', 'email campaign', 'drip campaign', 'subject line', 'waitlist email', 'newsletter signup', 'email hero'],
  'pricing-conversion': ['pricing page', 'pricing preview', 'pricing', 'plans and pricing', 'conversion proof', 'signup form', 'waitlist', 'conversion page'],
  'social-community': ['dating', 'matchmaking', 'community dashboard', 'social network', 'mutuals', 'member trust', 'community members', 'moderators'],
  'social-media-analytics': ['social media dashboard', 'creator analytics', 'engagement rate', 'campaign metrics', 'content calendar', 'social media', 'creator dashboard'],
  'education-course': ['course module', 'course', 'curriculum', 'lesson plan', 'learning objective', 'student progress'],
  'wireframe-exploration': ['wireframe', 'lo-fi', 'low fidelity', 'sketch', 'whiteboard', 'prototype exploration', 'annotation notes'],
  'design-critique': ['design critique', 'design review', 'design audit', '5-dimension review', '5-dim', 'keep fix quick wins', 'score cards', 'quick wins'],
  'research-briefing': ['research brief', 'x research', 'twitter sentiment', 'sentiment research', 'public sentiment', 'market research', 'research report', 'source coverage'],
  'market-trading': ['trading', 'market data', 'watchlist', 'portfolio analysis', 'candlestick', 'ohlc', 'price chart', 'risk dashboard'],
};

export function normalizedText (value: unknown): string {
  return (typeof value === 'string' ? value : '').trim().replace(/\s+/g, ' ');
}

type ContextCorpusOptions = {
  includeAvoidStyleDirections?: boolean;
}

function contextCorpus (
  context: DesignMdGenerationContext,
  options: ContextCorpusOptions = {},
): string {
  return [
    context.productSurface,
    context.presetCategories?.join(' '),
    context.intent,
    context.audience,
    context.businessGoal,
    context.visualMood,
    context.styleInference,
    context.sceneDescription,
    context.atmosphere,
    context.emotionalTone,
    context.scenario,
    context.narrativePremise,
    context.experiencePromise,
    context.signatureMoment,
    context.designTension,
    context.contentStrategy,
    context.emotionalArc?.join(' '),
    context.interactionRhythm,
    context.compositionPattern,
    context.materialLanguage,
    context.imageryStyle,
    context.themeColorStrategy,
    context.styleKeywords?.join(' '),
    context.brandMetaphors?.join(' '),
    context.userJourney?.join(' '),
    options.includeAvoidStyleDirections ? context.avoidStyleDirections?.join(' ') : undefined,
    context.coreModules?.join(' '),
  ].map(normalizedText).join(' ').toLowerCase();
}

function avoidCorpus (context: DesignMdGenerationContext): string {
  return (context.avoidStyleDirections ?? []).map(normalizedText).join(' ').toLowerCase();
}

function unique<T> (items: T[]): T[] {
  return Array.from(new Set(items));
}

function scoreSurface (context: DesignMdGenerationContext, surface: DesignMdGenerationProductSurface): number {
  const corpus = contextCorpus(context);
  let score = context.productSurface === surface ? 10 : 0;

  if (context.presetCategories?.includes(surface)) {
    score += 12;
  }
  SURFACE_KEYWORDS[surface].forEach(keyword => {
    if (keywordMatches(corpus, keyword)) {
      score += 1;
    }
  });

  return score;
}

function inferProductSurface (context: DesignMdGenerationContext): DesignMdGenerationProductSurface {
  const [best] = SURFACES
    .map(surface => ({ surface, score: scoreSurface(context, surface) }))
    .sort((a, b) => b.score - a.score);

  return best?.score ? best.surface : (context.productSurface ?? 'webapp');
}

function inferDensity (context: DesignMdGenerationContext, surface: DesignMdGenerationProductSurface): DesignMdGenerationDensity {
  if (context.density) {
    return context.density;
  }
  if (surface === 'dashboard' || context.presetCategories?.includes('data-heavy')) {
    return 'compact';
  }
  if (surface === 'marketing' || surface === 'content') {
    return 'spacious';
  }

  return 'comfortable';
}

function inferVisualTone (context: DesignMdGenerationContext, surface: DesignMdGenerationProductSurface): DesignMdGenerationVisualTone {
  if (context.visualTone) {
    return context.visualTone;
  }
  if (surface === 'documentation') {
    return 'technical';
  }
  if (surface === 'content') {
    return 'editorial';
  }
  if (surface === 'marketing' || surface === 'ecommerce') {
    return 'premium';
  }
  if (surface === 'dashboard') {
    return 'professional';
  }

  return 'professional';
}

/** Select design presets based on the input scenario. */
export function matchDesignMdPresets (context: DesignMdGenerationContext = {}): DesignMdPresetMatch {
  const corpus = contextCorpus(context);
  const surfaceScores = Object.fromEntries(
    SURFACES.map(surface => [surface, scoreSurface(context, surface)]),
  ) as Record<DesignMdGenerationProductSurface, number>;
  const productSurface = inferProductSurface(context);
  const aestheticArchetypes = detectAestheticArchetypes(context);
  const sceneArchetypes = detectSceneArchetypes(corpus);
  const device = context.device ?? 'desktop';
  const categories = unique([
    productSurface,
    ...(context.presetCategories ?? []),
    device,
    ...aestheticArchetypes,
    ...sceneArchetypes,
  ]);
  const componentPresets = unique([
    ...SURFACE_COMPONENTS[productSurface],
    ...(context.coreModules ?? []).map(slugifyPresetName),
  ].filter(Boolean));

  return {
    productSurface,
    categories,
    componentPresets,
    density: inferDensity(context, productSurface),
    visualTone: inferVisualTone(context, productSurface),
    explorationIntensity: context.explorationIntensity ?? 'none',
    surfaceScores,
    matchReasons: matchReasons(context, productSurface, surfaceScores, aestheticArchetypes, sceneArchetypes),
    aestheticArchetypes,
    sceneArchetypes,
  };
}

function detectAestheticArchetypes (context: DesignMdGenerationContext): DesignMdAestheticArchetype[] {
  const corpus = contextCorpus(context);
  const negativeCorpus = avoidCorpus(context);
  const explicitStyles = (context.styleKeywords ?? []).map(keyword => keyword.toLowerCase());
  const directFields = [
    context.visualMood,
    context.styleInference,
    context.materialLanguage,
    context.atmosphere,
    context.emotionalTone,
  ].map(normalizedText).join(' ').toLowerCase();

  return (Object.keys(AESTHETIC_KEYWORDS) as DesignMdAestheticArchetype[])
    .map((archetype, index) => {
      if (AESTHETIC_KEYWORDS[archetype].some(keyword => keywordMatches(negativeCorpus, keyword))) {
        return { archetype, index, score: 0 };
      }
      let score = 0;

      AESTHETIC_KEYWORDS[archetype].forEach(keyword => {
        if (keywordMatches(corpus, keyword)) {
          score += 1;
        }
        if (keywordMatches(directFields, keyword)) {
          score += 1;
        }
        if (explicitStyles.some(style => keywordMatches(style, keyword) || keywordMatches(keyword, style))) {
          score += 3;
        }
      });
      if (context.visualTone === archetype) {
        score += 4;
      }

      return { archetype, index, score };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || aestheticPriority(a.archetype) - aestheticPriority(b.archetype) || a.index - b.index)
    .slice(0, 6)
    .map(item => item.archetype);
}

function detectSceneArchetypes (corpus: string): DesignMdSceneArchetype[] {
  return (Object.keys(SCENE_KEYWORDS) as DesignMdSceneArchetype[])
    .filter(scene => SCENE_KEYWORDS[scene].some(keyword => keywordMatches(corpus, keyword)));
}

function keywordMatches (corpus: string, keyword: string): boolean {
  const value = keyword.trim().toLowerCase();

  if (!value) {
    return false;
  }
  if (value.includes(' ')) {
    return corpus.includes(value);
  }

  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(value)}([^a-z0-9]|$)`).test(corpus);
}

function escapeRegExp (value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function slugifyPresetName (value: string): string {
  return normalizedText(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(part => part && part !== 'and')
    .join('-');
}

function aestheticPriority (archetype: DesignMdAestheticArchetype): number {
  const index = AESTHETIC_PRIORITY.indexOf(archetype);

  return index === -1 ? AESTHETIC_PRIORITY.length : index;
}

function matchReasons (
  context: DesignMdGenerationContext,
  productSurface: DesignMdGenerationProductSurface,
  surfaceScores: Record<DesignMdGenerationProductSurface, number>,
  aestheticArchetypes: DesignMdAestheticArchetype[],
  sceneArchetypes: DesignMdSceneArchetype[],
): string[] {
  const reasons: string[] = [];

  if (context.productSurface) {
    reasons.push(`explicit productSurface:${context.productSurface}`);
  }
  if (context.presetCategories?.length) {
    context.presetCategories.forEach(category => reasons.push(`presetCategory:${category}`));
  }
  reasons.push(`selected surface:${productSurface} score:${surfaceScores[productSurface]}`);
  aestheticArchetypes.forEach(archetype => reasons.push(`aesthetic:${archetype}`));
  sceneArchetypes.forEach(scene => reasons.push(`scene:${scene}`));

  return unique(reasons);
}
