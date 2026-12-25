import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { compareNames, displayProjectTitle, fixedTranslator } from '../../shared/i18n';
import type { SupportedLocale } from '../../shared/i18n';

export const PROJECT_SORTS = [
  { id: 'updated', labelKey: 'projects:projectListItem.latestUpdate' },
  { id: 'created', labelKey: 'projects:projectSorts.creationTime' },
  { id: 'title', labelKey: 'projects:projectSorts.name' },
] as const;

export type ProjectSort = typeof PROJECT_SORTS[number]['id']

export function sortProjects (projects: ProjectRecord[], sort: ProjectSort, locale: SupportedLocale): ProjectRecord[] {
  const t = fixedTranslator(locale);

  return [...projects].sort((left, right) => {
    if (sort === 'title') {
      return compareNames(displayProjectTitle(left, t), displayProjectTitle(right, t), locale) || left.id.localeCompare(right.id);
    }
    const leftDate = sort === 'updated' ? left.updatedAt : left.createdAt;
    const rightDate = sort === 'updated' ? right.updatedAt : right.createdAt;

    return Date.parse(rightDate) - Date.parse(leftDate);
  });
}
