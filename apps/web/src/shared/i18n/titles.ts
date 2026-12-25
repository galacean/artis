import type { ProjectRecord, ConversationSummary } from '@galacean/artis-app-protocol';
import type { Translate } from './instance';
export function displayProjectTitle (project: Pick<ProjectRecord, 'title' | 'titleSource'>, t: Translate): string {
  return project.titleSource === 'default' ? t('common:title.project') : project.title;
}
export function displayConversationTitle (conversation: Pick<ConversationSummary, 'title' | 'titleSource'>, t: Translate): string {
  return conversation.titleSource === 'default' ? t('common:title.conversation') : conversation.title;
}
