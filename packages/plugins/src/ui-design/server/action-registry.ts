import type { DesignSystemDefinition } from '@galacean/design-system/generator';
import { Ajv } from 'ajv';
import { UIFileFormatError } from './file-system.js';
import { containsHTMLDocumentShell } from './html-document.js';

export type UIAgentActionType =
  | 'resolve_request'
  | 'plan_page'
  | 'define_design_system'
  | 'define_image_prompt'
  | 'write_html_chunk'
  | 'complete_html'

export type UIAgentAction<T extends UIAgentActionType = UIAgentActionType> = T extends UIAgentActionType ? {
  actionId: string;
  type: T;
  stateVersion: number;
  instruction: string;
  responseSchema: Record<string, unknown>;
  context: Record<string, unknown>;
} : never;

const stringSchema = { type: 'string', minLength: 1, pattern: '\\S' };
const definitionSchema: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'description', 'colors', 'typography', 'cornerRadius', 'density', 'productSurface', 'visualDirection', 'coreModules'],
  properties: {
    name: { ...stringSchema, maxLength: 120 },
    description: { ...stringSchema, maxLength: 2000 },
    colors: {
      type: 'object',
      additionalProperties: false,
      required: ['strategy', 'primary'],
      properties: {
        strategy: { type: 'string', enum: ['fidelity', 'tonalSpot', 'vibrant', 'expressive', 'content'] },
        primary: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        secondary: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        tertiary: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        accent: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        background: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        surface: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        onBackground: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        onSurface: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        outline: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        success: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        warning: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        error: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
      },
    },
    typography: {
      type: 'object',
      additionalProperties: false,
      required: ['tone', 'expression', 'reading'],
      properties: {
        tone: { type: 'string', enum: ['neutral', 'professional', 'warm', 'playful', 'bold', 'vintage', 'futuristic'] },
        expression: { type: 'string', enum: ['restrained', 'balanced', 'distinctive'] },
        reading: { type: 'string', enum: ['interface', 'long-form', 'display'] },
        familyPreference: { type: 'string', enum: ['auto', 'sans', 'serif', 'display', 'mono', 'handwriting'] },
      },
    },
    cornerRadius: { type: 'string', enum: ['sharp', 'subtle', 'rounded', 'soft'] },
    density: { type: 'string', enum: ['compact', 'comfortable', 'spacious'] },
    productSurface: { type: 'string', enum: ['dashboard', 'marketing', 'ecommerce', 'documentation', 'content', 'webapp', 'mobile-app'] },
    visualDirection: {
      type: 'object',
      additionalProperties: false,
      required: ['tone', 'material', 'imagery', 'keywords', 'avoid'],
      properties: {
        tone: { type: 'string', enum: ['professional', 'playful', 'premium', 'editorial', 'technical', 'warm', 'bold'] },
        material: { ...stringSchema, maxLength: 240 },
        imagery: { ...stringSchema, maxLength: 240 },
        keywords: { type: 'array', maxItems: 12, items: { ...stringSchema, maxLength: 80 } },
        avoid: { type: 'array', maxItems: 12, items: { ...stringSchema, maxLength: 80 } },
      },
    },
    coreModules: { type: 'array', maxItems: 16, items: { ...stringSchema, maxLength: 120 } },
  },
};
const schemas: Record<UIAgentActionType, Record<string, unknown>> = {
  resolve_request: {
    type: 'object',
    additionalProperties: false,
    required: ['decision', 'summary'],
    properties: {
      decision: { type: 'string', enum: ['ready'] },
      summary: { ...stringSchema, maxLength: 4000 },
    },
  },
  plan_page: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'summary', 'sections', 'imageNeeds'],
    properties: {
      title: { ...stringSchema, maxLength: 160 },
      summary: { ...stringSchema, maxLength: 4000 },
      sections: {
        type: 'array',
        minItems: 1,
        maxItems: 16,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'title', 'description'],
          properties: {
            id: { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$' },
            title: { ...stringSchema, maxLength: 120 },
            description: { ...stringSchema, maxLength: 1000 },
          },
        },
      },
      imageNeeds: {
        type: 'array',
        maxItems: 6,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'alt', 'description'],
          properties: {
            id: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,31}$' },
            alt: { ...stringSchema, maxLength: 200 },
            description: { ...stringSchema, maxLength: 500 },
          },
        },
      },
    },
  },
  define_design_system: {
    type: 'object',
    additionalProperties: false,
    required: ['definition'],
    properties: { definition: definitionSchema },
  },
  define_image_prompt: {
    type: 'object',
    additionalProperties: false,
    required: ['prompt'],
    properties: { prompt: { ...stringSchema, maxLength: 8000 } },
  },
  write_html_chunk: {
    type: 'object',
    additionalProperties: false,
    required: ['content', 'done'],
    properties: {
      content: { type: 'string', maxLength: 16000 },
      done: { type: 'boolean' },
      media: {
        type: 'array',
        maxItems: 4,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'alt', 'prompt'],
          properties: {
            id: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,31}$' },
            alt: { ...stringSchema, maxLength: 200 },
            prompt: { ...stringSchema, maxLength: 4000 },
          },
        },
      },
    },
  },
  complete_html: {
    type: 'object',
    additionalProperties: false,
    properties: {},
  },
};

export const uiAgentActionTypes = Object.keys(schemas) as UIAgentActionType[];

const validator = new Ajv({ strict: true });
const validateDefinition = validator.compile<DesignSystemDefinition>(definitionSchema);

for (const [type, schema] of Object.entries(schemas)) {
  validator.addSchema(schema, type);
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isDesignSystemDefinition (value: unknown): value is DesignSystemDefinition {
  return validateDefinition(value);
}

export function createUIAgentAction<T extends UIAgentActionType> (
  actionId: string,
  type: T,
  stateVersion: number,
  context: Record<string, unknown> = {},
): UIAgentAction<T> {
  const instruction: Record<UIAgentActionType, string> = {
    resolve_request: 'Summarize the user-confirmed intent and assess whether any truly blocking high-impact choice remains unresolved before proceeding. Use the user request, creativeBrief facts, designSystemSelection source/current value, and availableOptions as objective context. If the prompt already specifies or implies a visual direction, or if the agent/user already selected a system (request, creative-brief, project-default, or source-artifact), mark the request ready directly—do not interrupt the user merely to choose among built-in design systems or because designSystemSelection.source is built-in-fallback. Ask a follow-up ui.designSystem question here only when no prior design-system decision was made AND there is genuine high-impact ambiguity (such as choosing whether to reuse project-custom design systems, or a completely unspecified visual direction). When you do ask, use creative_read to inspect the active UI brief and ask one concise structured Creative Consultant question through interaction_request with factKey ui.designSystem and exact reference objects from availableOptions as option values. Do not invent systems or references. If no active UI brief exists, create one from confirmed request facts before asking. After the user answers, resume this existing UI workflow. Mark the request ready as soon as blocking questions are resolved.',
    plan_page: 'Produce a concise, ordered single-page information architecture that satisfies the request. Reuse supplied context.projectAssets first; their assetName and dimensions describe their existing roles. Identify only essential image roles that no supplied asset can reasonably serve in imageNeeds (maximum six), with a stable lowercase id, concise alt text, and purpose. Do not request a new image merely because an existing image needs responsive sizing, cropping, a background, or a visual overlay. Use an empty imageNeeds array when supplied images cover the page.',
    define_design_system: 'Return a complete DesignSystemDefinition that reflects the requested product and pinned design-system context.',
    define_image_prompt: 'Turn the request, pinned visual style, device, and layout into one precise image-generation prompt.',
    write_html_chunk: 'Write the next HTML body fragment only. Do not repeat the document shell, head, or prior chunks. Submit a small, visibly renderable first chunk (page frame, heading, and first content region) before writing the rest. Aim for 1,000-3,000 characters per chunk and never exceed 16,000 characters or 60,000 UTF-8 bytes. Reuse supplied context.projectAssets for matching roles using exactly one <img src="ui-asset:<asset id>" alt="..."> marker per asset; no media request or image-policy answer is needed for supplied assets. Adapt images to the layout with responsive width/height, aspect-ratio, object-fit, positioning, backgrounds, and restrained CSS overlays. Use object-fit: contain when the complete product/artwork must remain visible and cover/cropping for scenes; never stretch or obscure important product details. Do not generate a replacement only to change image proportions or styling. If imageNeeds contains essential roles that supplied assets cannot reasonably serve and imageChoiceRequired is true, call creative_read for the active UI session and ask one structured ui.imagePolicy question with interaction_request (options generate and placeholder); do not submit HTML until the answer resumes the workflow. For generate, include only those missing planned images as media requests (maximum four per chunk), each with a standalone prompt and exactly one matching <img src="ui-media:<id>" alt="..."> marker in that fragment. For placeholder, render intentional accessible placeholders for missing roles only. Never generate without confirmed permission or use remote/invented asset paths. Image generation runs in parallel while writing later chunks. Continue section by section with done=false until complete; do not buffer the entire page in one response. When resuming, read every saved chunk using the cursor until hasMore is false. If the saved draft already contains the complete page, submit empty content with done=true to finalize without duplicating markup.',
    complete_html: 'Confirm that the accumulated HTML body is complete and ready for deterministic packaging. Review task-specific composition, brief-derived copy and metric attribution, pinned tokens, CJK heading spacing, labels, image alternatives and requested interactive states before completion. The host runs advisory source checks and returns artifact.quality; this is not a visual quality score. Do not append duplicate HTML or regenerate media to address an already published report; use a revision when changes are requested.',
  };

  const action: UIAgentAction = {
    actionId,
    type,
    stateVersion,
    instruction: instruction[type],
    responseSchema: structuredClone(schemas[type]),
    context: structuredClone(context),
  };

  return action as UIAgentAction<T>;
}

export function getUIActionType (value: unknown): UIAgentActionType | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  switch (value.type) {
    case 'resolve_request':
    case 'plan_page':
    case 'define_design_system':
    case 'define_image_prompt':
    case 'write_html_chunk':
    case 'complete_html':
      return value.type;
    default:
      return undefined;
  }
}

export function isUIAgentAction (value: unknown): value is UIAgentAction {
  return isRecord(value) && getUIActionType(value) !== undefined &&
    typeof value.actionId === 'string' && Number.isInteger(value.stateVersion) &&
    typeof value.instruction === 'string' && isRecord(value.responseSchema) && isRecord(value.context);
}

export function validateUIAgentResponse (type: UIAgentActionType, value: unknown): void {
  if (!isRecord(value)) {
    throw new UIFileFormatError(`Response for ${type} must be an object.`);
  }
  const fail = (): never => { throw new UIFileFormatError(`Response for ${type} does not match its action schema.`); };
  const validate = validator.getSchema(type);

  if (validate?.(value) !== true) {
    throw new UIFileFormatError(`Response for ${type} does not match its action schema: ${validator.errorsText(validate?.errors)}.`);
  }
  if (type === 'plan_page' && Array.isArray(value.sections) &&
      new Set(value.sections.map(section => (section as { id: string }).id)).size !== value.sections.length) {
    fail();
  }
  if (type === 'plan_page' && Array.isArray(value.imageNeeds) &&
      new Set(value.imageNeeds.map(image => (image as { id: string }).id)).size !== value.imageNeeds.length) {
    fail();
  }
  if (type === 'write_html_chunk' && typeof value.content === 'string') {
    if (Buffer.byteLength(value.content) > 60_000) {
      throw new UIFileFormatError('HTML chunk must not exceed 60,000 UTF-8 bytes. Submit a smaller fragment using the same actionId and stateVersion.');
    }
    if (containsHTMLDocumentShell(value.content)) {
      throw new UIFileFormatError('HTML draft must contain body fragments only; the daemon owns the document shell. Resubmit this chunk without <!doctype>, <html>, <head>, or <body> tags using the same actionId and stateVersion.');
    }
  }
}
