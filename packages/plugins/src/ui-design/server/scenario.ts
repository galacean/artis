import * as v from 'valibot';
import { toJsonSchema } from '@valibot/to-json-schema';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type { CreativeScenario } from '@galacean/artis-app-server/plugin';
import type { DesignSystemRef } from '../protocol.js';

function isRecord (value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isDesignSystemRef (value: unknown): value is DesignSystemRef {
  return isRecord(value) && Object.keys(value).every(key => ['id', 'revision', 'contentHash'].includes(key)) &&
    typeof value.id === 'string' && Number.isInteger(value.revision) &&
    typeof value.contentHash === 'string' && /^[a-f0-9]{64}$/.test(value.contentHash);
}

const positiveInteger = v.pipe(v.number(), v.integer(), v.minValue(1));
const nonEmptyString = v.pipe(v.string(), v.minLength(1));
const fields = {
  'ui.output': v.picklist(['html', 'image', 'design-system']),
  'ui.device': v.picklist(['desktop', 'mobile']),
  'ui.imagePolicy': v.picklist(['generate', 'placeholder']),
  'ui.viewport': v.strictObject({ width: v.pipe(positiveInteger, v.maxValue(8192)), height: v.pipe(positiveInteger, v.maxValue(8192)) }),
  'ui.designSystem': v.strictObject({
    id: v.pipe(nonEmptyString, v.maxLength(128)), revision: positiveInteger,
    contentHash: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
  }),
};

export const designScenario: CreativeScenario = {
  factSchemas: Object.fromEntries(Object.entries(fields).map(([key, field]) => {
    const { $schema: _schema, ...value } = toJsonSchema(field, { target: 'draft-07' });

    return [key, value];
  })),
  validateFact(key, value, index) {
    const schema = Object.hasOwn(fields, key) ? fields[key as keyof typeof fields] : undefined;

    if (!schema || !v.is(schema, value)) {
      throw new ProtocolValidationError(`CreativeBrief invalid at facts/${index}/value: invalid value for ${key}.`);
    }
  },
  execution(brief) {
    const imagePolicyFact = brief.facts.find(fact => fact.key === 'ui.imagePolicy');
    const designSystemFact = brief.facts.find(fact => fact.key === 'ui.designSystem');
    const confirmedFacts = brief.facts.filter(fact => !fact.needsConfirmation &&
      (fact.source === 'user-explicit' || fact.source === 'user-answer'));

    return {
      ...(brief.scenarioId === 'ui-design' && confirmedFacts.length ? { confirmedFacts } : {}),
      ...(imagePolicyFact?.key === 'ui.imagePolicy' && !imagePolicyFact.needsConfirmation &&
        (imagePolicyFact.source === 'user-answer' || imagePolicyFact.source === 'user-explicit')
        ? { uiImagePolicy: imagePolicyFact.value }
        : {}),
      ...(designSystemFact?.key === 'ui.designSystem' && !designSystemFact.needsConfirmation &&
        (designSystemFact.source === 'user-answer' || designSystemFact.source === 'user-explicit')
        ? { uiDesignSystem: designSystemFact.value }
        : {}),
    };
  },
  accepts(field) {
    if (['subject', 'copy', 'size', 'aspectRatio', 'inputAssetIds'].includes(field.factKey)) { return false; }
    if (field.factKey === 'ui.device') {
      return field.type === 'single-select' && field.options.every(option => option.id === 'desktop' || option.id === 'mobile');
    }
    if (field.factKey === 'ui.output') {
      return field.type === 'single-select' && field.options.every(option => option.id === 'html' || option.id === 'image' || option.id === 'design-system');
    }
    if (field.factKey === 'ui.imagePolicy') {
      return field.type === 'single-select' && field.options.every(option => option.id === 'generate' || option.id === 'placeholder');
    }
    if (field.factKey === 'ui.designSystem') {
      return field.type === 'single-select' && field.options.length > 0 && field.options.every(option => {
        return isDesignSystemRef(option.value);
      });
    }

    return undefined;
  },
  answer(field, value, responseId) {
    const base = { source: 'user-answer' as const, responseId, needsConfirmation: false };

    if (field.factKey === 'ui.device' && value.kind === 'option' && (value.optionId === 'desktop' || value.optionId === 'mobile')) {
      return { ...base, key: 'ui.device', value: value.optionId };
    }
    if (field.factKey === 'ui.output' && value.kind === 'option' && (value.optionId === 'html' || value.optionId === 'image' || value.optionId === 'design-system')) {
      return { ...base, key: 'ui.output', value: value.optionId };
    }
    if (field.factKey === 'ui.imagePolicy' && value.kind === 'option' && (value.optionId === 'generate' || value.optionId === 'placeholder')) {
      return { ...base, key: 'ui.imagePolicy', value: value.optionId };
    }
    if (field.factKey === 'ui.designSystem' && value.kind === 'option' && 'options' in field) {
      const optionValue = field.options.find(option => option.id === value.optionId)?.value;

      if (isDesignSystemRef(optionValue)) {
        return { ...base, key: 'ui.designSystem', value: optionValue };
      }
    }

    return undefined;
  },
  canConsult(currentBrief, request, fields, runtime) {
    const uiConsultationKeys = new Set<string>(['purpose', 'audience', 'visualDirection', 'constraints', 'ui.designSystem', 'ui.imagePolicy']);
    const confirmedFacts = new Set<string>(currentBrief.facts
      .filter(fact => !fact.needsConfirmation && (fact.source === 'user-explicit' || fact.source === 'user-answer'))
      .map(fact => fact.key));
    const uiConsultation = request.kind === 'collect' &&
      fields.length > 0 && fields.length <= 5 && fields.every(field => uiConsultationKeys.has(field.factKey) && !confirmedFacts.has(field.factKey));

    if (fields.some(field => field.factKey === 'ui.designSystem')) {
      const runtimeContext = isRecord(runtime) ? runtime : undefined;
      const pluginData = runtimeContext?.pluginData;
      const design = isRecord(pluginData) ? pluginData['ui-design'] : undefined;
      const availableSystems = isRecord(design) && Array.isArray(design.designSystems)
        ? design.designSystems.flatMap(entry => isRecord(entry) && isDesignSystemRef(entry.reference) ? [entry.reference] : [])
        : [];
      const options = fields.find(field => field.factKey === 'ui.designSystem');

      if (!options || options.type !== 'single-select' || options.options.length === 0 ||
        options.options.some(option => !isDesignSystemRef(option.value) ||
          !availableSystems.some(reference => canonicalSerialize(reference) === canonicalSerialize(option.value)))) {
        throw new Error('Design-system choices must come from the available UI project systems.');
      }
    }

    return uiConsultation;
  },
  ready(brief, answers) {
    const quantity = brief.facts.find(fact => fact.key === 'quantity');

    if (quantity && !quantity.needsConfirmation && quantity.value !== 1) { throw new Error('Quantity must be 1 for the current generation flow.'); }

    return brief.facts.some(fact => fact.key === 'ui.device') ||
      answers.some(fact => fact.key === 'ui.imagePolicy' || fact.key === 'ui.designSystem');
  },
};
