import * as v from 'valibot';
import { toJsonSchema } from '@valibot/to-json-schema';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import type { CreativeBrief } from '../creative';
import { nonEmptyString } from './common';

const factBase = {
  source: v.picklist(['user-explicit', 'user-answer', 'project-default', 'agent-inferred', 'agent-recommended']),
  sourceMessageId: v.optional(v.pipe(nonEmptyString, v.maxLength(200))),
  responseId: v.optional(v.pipe(nonEmptyString, v.maxLength(200))),
  needsConfirmation: v.boolean(),
};
const stringFact = v.strictObject({ ...factBase, key: v.picklist(['goal', 'purpose', 'audience', 'visualDirection', 'subject', 'copy', 'size', 'aspectRatio']), value: v.pipe(nonEmptyString, v.maxLength(4000)) });
const stringArrayFact = v.strictObject({ ...factBase, key: v.picklist(['contentFocus', 'constraints', 'referenceAssetIds', 'acceptanceCriteria', 'inputAssetIds']), value: v.pipe(v.array(v.pipe(nonEmptyString, v.maxLength(512))), v.maxLength(100)) });
const quantityFact = v.strictObject({ ...factBase, key: v.literal('quantity'), value: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)) });
// Unknown plugin facts are preserved on reads. The registered scenario validates them on write.
const pluginFact = v.strictObject({
  ...factBase,
  key: v.pipe(v.string(), v.regex(/^[a-z][a-z0-9-]{0,63}\.[A-Za-z][A-Za-z0-9_]{0,63}$/)),
  value: v.unknown(),
});

/** @hidden */
export const creativeBriefSchema = v.strictObject({
  schemaVersion: v.literal(1),
  scenarioId: v.pipe(nonEmptyString, v.regex(/^[a-z][a-z0-9-]{0,63}$/)),
  scenarioVersion: v.literal(1),
  facts: v.pipe(v.array(v.union([stringFact, stringArrayFact, quantityFact, pluginFact])), v.maxLength(100)),
});

/** Generate a JSON Schema for the output of a brief on generating constraints for creative writing. */
export function createCreativeBriefJSONSchema (): Record<string, unknown> {
  const { $schema: _schema, ...schema } = toJsonSchema(creativeBriefSchema, {
    target: 'draft-07',
    overrideAction: ({ valibotAction, jsonSchema }) => valibotAction.type === 'finite' ? jsonSchema : undefined,
  });

  return schema;
}

/** Validate the creative brief and return usable data for subsequent interaction. */
export function parseCreativeBrief (input: unknown): CreativeBrief {
  if (input && typeof input === 'object' && !Array.isArray(input) && 'facts' in input && Array.isArray(input.facts)) {
    const facts = input.facts as unknown[];
    const stringKeys = new Set(['goal', 'purpose', 'audience', 'visualDirection', 'subject', 'copy', 'size', 'aspectRatio']);
    const arrayKeys = new Set(['contentFocus', 'constraints', 'referenceAssetIds', 'acceptanceCriteria', 'inputAssetIds']);

    for (const [index, fact] of facts.entries()) {
      if (!fact || typeof fact !== 'object' || Array.isArray(fact) || !('key' in fact) || typeof fact.key !== 'string') {
        continue;
      }
      const factSchema = stringKeys.has(fact.key) ? stringFact
        : arrayKeys.has(fact.key) ? stringArrayFact
          : fact.key === 'quantity' ? quantityFact
 : undefined;

      if (!factSchema) {
        continue;
      }
      const parsedFact = v.safeParse(factSchema, fact);

      if (!parsedFact.success) {
        const issue = parsedFact.issues.find(candidate => candidate.path?.length) ?? parsedFact.issues[0];
        const suffix = issue.path?.map(segment => String(segment.key)).join('/') || '/';

        throw new ProtocolValidationError(`CreativeBrief invalid at facts/${index}/${suffix}: ${issue.message}`);
      }
    }
  }
  const parsed = v.safeParse(creativeBriefSchema, input);

  if (!parsed.success) {
    const issue = parsed.issues[0];
    const path = issue.path?.map(segment => String(segment.key)).join('/') || '/';

    throw new ProtocolValidationError(`CreativeBrief invalid at ${path}: ${issue.message}`);
  }
  const brief = parsed.output as CreativeBrief;
  const keys = new Set<string>();

  for (const [index, fact] of brief.facts.entries()) {
    if (keys.has(fact.key)) {
      throw new ProtocolValidationError(`CreativeBrief invalid at facts/${index}/key: fact keys must be unique.`);
    }
    keys.add(fact.key);
    if ((brief.scenarioId === 'image' && fact.key.includes('.')) ||
        (brief.scenarioId !== 'image' && ['subject', 'copy', 'size', 'aspectRatio', 'inputAssetIds'].includes(fact.key))) {
      throw new ProtocolValidationError(`CreativeBrief invalid at facts/${index}/key: facts do not match the scenario ${brief.scenarioId}.`);
    }
    if (['project-default', 'agent-inferred', 'agent-recommended'].includes(fact.source) && !fact.needsConfirmation) {
      throw new ProtocolValidationError(`CreativeBrief invalid at facts/${index}/needsConfirmation: ${fact.source} facts must be confirmed.`);
    }
  }

  return brief;
}
