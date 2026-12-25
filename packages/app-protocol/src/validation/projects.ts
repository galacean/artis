import * as v from 'valibot';
import type { CreateProjectRequest, UpdateProjectRequest } from '../project';
import type { CreateConversationRequest, UpdateConversationRequest } from '../conversation';
import { MAX_TITLE_GRAPHEMES } from '../title';
import { protocolVersion, parseSchema } from './common';

const title = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxGraphemes(MAX_TITLE_GRAPHEMES));
const createTitleRequestSchema = v.variant('titleSource', [
  v.strictObject({ protocolVersion, titleSource: v.literal('default'), title: v.literal('') }),
  v.strictObject({ protocolVersion, titleSource: v.picklist(['prompt', 'user']), title }),
]);

const updateTitleRequestSchema = v.strictObject({ protocolVersion, title });

/** Validate and parse data submitted during the creation of a new project. */
export function parseCreateProjectRequest (input: unknown): CreateProjectRequest {
  return parseSchema(createTitleRequestSchema, input, 'CreateProjectRequest');
}

/** Validate and parse project updates. */
export function parseUpdateProjectRequest (input: unknown): UpdateProjectRequest {
  return parseSchema(updateTitleRequestSchema, input, 'UpdateProjectRequest');
}

/** Validate and parse data submitted by a newly created session within the project. */
export function parseCreateConversationRequest (input: unknown): CreateConversationRequest {
  return parseSchema(createTitleRequestSchema, input, 'CreateConversationRequest');
}

/** Verify session update content and return writeable fields. */
export function parseUpdateConversationRequest (input: unknown): UpdateConversationRequest {
  return parseSchema(updateTitleRequestSchema, input, 'UpdateConversationRequest');
}
