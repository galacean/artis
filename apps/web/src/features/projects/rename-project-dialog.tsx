import { useState } from 'react';
import { MAX_TITLE_GRAPHEMES, truncateTitle } from '@galacean/artis-app-protocol';
import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { translate as t, useDisplayMessage, localizedMessage, useLocale } from '../../shared/i18n/react';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../components/dialog';

type RenameProjectDialogProps = {
  project: ProjectRecord;
  onCancel: () => void;
  onRename: (title: string) => Promise<void>;
}

export function RenameProjectDialog ({ project, onCancel, onRename }: RenameProjectDialogProps): React.JSX.Element {
  useLocale();
  const [title, setTitle] = useState(project.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useDisplayMessage();
  const nextTitle = title.trim();
  const tooLong = truncateTitle(nextTitle, MAX_TITLE_GRAPHEMES) !== nextTitle;
  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (tooLong || busy) { return; }

    if (!nextTitle || nextTitle === project.title) {
      onCancel();

      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await onRename(nextTitle);
      onCancel();
    } catch (caught) {
      setError(caught instanceof Error ? caught : localizedMessage('home:projectsView.renameFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog as='form' onSubmit={event => { void submit(event); }} onClose={onCancel} closeOnEscape ariaLabelledBy='rename-project-title' data-testid='rename-project-dialog'>
      <DialogTitle id='rename-project-title'>{t('app:workspace.renameProject')}</DialogTitle>
      <DialogDescription>{t('projects:renameProjectDialog.giveProjectEasilyIdentifiableName')}</DialogDescription>
      <label className='dialog-field-label' htmlFor='rename-project-input'>{t('projects:renameProjectDialog.projectName')}</label>
      <input id='rename-project-input' className='dialog-input' autoFocus aria-invalid={tooLong} aria-describedby={tooLong ? 'rename-project-length' : undefined} value={title} disabled={busy} onChange={event => setTitle(event.target.value)} />
      {tooLong && <p id='rename-project-length' className='dialog-error'>{t('projects:titleLimit', { limit: MAX_TITLE_GRAPHEMES })}</p>}
      {error && <p role='alert' className='dialog-error'>{error}</p>}
      <DialogFooter className='row'>
        <button type='button' className='secondary-button' onClick={onCancel} disabled={busy}>{t('common:confirmDialog.cancel')}</button>
        <button type='submit' className='primary-button' disabled={busy || tooLong || !nextTitle || nextTitle === project.title}>{busy ? t('projects:renameProjectDialog.saving') : t('projects:renameProjectDialog.save')}</button>
      </DialogFooter>
    </Dialog>
  );
}
