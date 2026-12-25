import type { ChatMessageRecord, CreativeInteractionSnapshot, CreativeSessionSnapshot, InteractionAnswerValue, InteractionField } from '@galacean/artis-app-protocol';
import { translate as t } from '../../../shared/i18n';
import { buildAssistantTurn } from './build-assistant-turn';

export function displayAnswer (field: InteractionField, value: InteractionAnswerValue): string {
  if (value.kind === 'option') {
    return 'options' in field ? field.options.find(option => option.id === value.optionId)?.label ?? value.optionId : value.optionId;
  }
  if (value.kind === 'options') {
    return 'options' in field ? value.optionIds.map(id => field.options.find(option => option.id === id)?.label ?? id).join('、') : value.optionIds.join('、');
  }
  if (value.kind === 'custom' || value.kind === 'text') {
    return value.value;
  }
  if (value.kind === 'number') {
    return String(value.value);
  }
  if (value.kind === 'boolean') {
    return value.value ? t('chat:interactionCard.yes') : t('chat:interactionReplies.no');
  }

  return '';
}

export function submittedAnswers (snapshot: CreativeInteractionSnapshot): { id: string; label: string; text: string }[] | undefined {
  const { response } = snapshot;

  if (snapshot.state !== 'answered' || response?.action !== 'submit') {
    return undefined;
  }
  const fields = snapshot.request.pages.flatMap(page => page.fields);

  return response.answers.flatMap(answer => {
    const field = fields.find(candidate => candidate.fieldId === answer.fieldId);
    const text = field ? displayAnswer(field, answer.value) : '';

    return field && text ? [{ id: answer.fieldId, label: field.label, text }] : [];
  });
}

type SubmittedReply = { id: string; answers: NonNullable<ReturnType<typeof submittedAnswers>> }

export function collectSubmittedReplies (
  content: ReturnType<typeof buildAssistantTurn>['content'],
  creativeSessions: CreativeSessionSnapshot[],
): Map<string, SubmittedReply> {
  const replies = new Map<string, SubmittedReply>();

  for (const block of content) {
    if (block.type !== 'interaction') {
      continue;
    }
    const current = creativeSessions.flatMap(session => session.interactions).find(interaction => interaction.request.interactionId === block.request.interactionId);
    const answers = current ? submittedAnswers(current) : undefined;

    if (answers?.length) {
      replies.set(block.id, { id: block.id, answers });
    }
  }

  return replies;
}

export function endsWithSubmittedReply (message: ChatMessageRecord, creativeSessions: CreativeSessionSnapshot[]): boolean {
  return collectSubmittedReplies(buildAssistantTurn(message).content, creativeSessions).size > 0;
}
