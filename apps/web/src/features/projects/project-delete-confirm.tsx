import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { translate as t, displayProjectTitle, useLocale } from '../../shared/i18n/react';
import { ConfirmDialog } from '../../components/confirm-dialog';

type ProjectDeleteConfirmProps = {
  project: ProjectRecord;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ProjectDeleteConfirm ({ project, busy, onCancel, onConfirm }: ProjectDeleteConfirmProps): React.JSX.Element {
  useLocale();

  return (
    <ConfirmDialog
      testId='project-delete-confirm'
      title={t('common:delete.confirm', { title: displayProjectTitle(project, t) })}
      description={t('projects:projectDeleteConfirm.allDialoguesAndGeneratedProductsWillBe')}
      onCancel={onCancel}
      onConfirm={onConfirm}
      busy={busy}
    />
  );
}
