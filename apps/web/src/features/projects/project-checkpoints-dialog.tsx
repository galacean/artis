import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogTitle, DialogDescription, DialogFooter, ModalCloseButton } from '../../components/dialog';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { Icon } from '../../components/icon';
import { projectFiles } from '../../shared/api/project-files';
import type { ProjectCheckpoint } from '../../shared/api/project-files';
import { translate as t, useLocale, useDisplayMessage } from '../../shared/i18n/react';
import { formatDate } from '../../shared/i18n/format';
import './project-checkpoints.css';

type Action = { type: 'restore' | 'delete' | 'rename'; checkpoint: ProjectCheckpoint; trigger: HTMLButtonElement };
type Notice = 'app:checkpoints.saved' | 'app:checkpoints.restored' | 'app:checkpoints.unchanged' | 'app:checkpoints.renamed' | 'app:checkpoints.deleted';

export function ProjectCheckpointsDialog({ projectId, onClose }: { projectId: string; onClose(): void }): React.JSX.Element {
  const locale = useLocale();
  const [checkpoints, setCheckpoints] = useState<ProjectCheckpoint[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useDisplayMessage();
  const [notice, setNotice] = useState<Notice>();
  const [action, setAction] = useState<Action>();
  const [newName, setNewName] = useState('');
  const loadController = useRef<AbortController | undefined>(undefined);
  const nameInput = useRef<HTMLInputElement>(null);
  const refresh = useCallback((): void => {
    loadController.current?.abort();
    const controller = new AbortController();

    loadController.current = controller;
    setLoading(true);
    setError(undefined);
    void projectFiles.checkpoints(projectId, controller.signal).then(items => { if (!controller.signal.aborted) { setCheckpoints(items); } }).catch((cause: unknown) => {
      if (!controller.signal.aborted) { setError(cause instanceof Error ? cause : String(cause)); }
    }).finally(() => { if (!controller.signal.aborted) { setLoading(false); } });
  }, [projectId, setError]);

  useEffect(() => {
    refresh();

    return () => loadController.current?.abort();
  }, [refresh]);

  const begin = (type: Action['type'], checkpoint: ProjectCheckpoint, trigger: HTMLButtonElement): void => {
    setAction({ type, checkpoint, trigger });
    setNewName(checkpoint.name);
    setError(undefined);
    setNotice(undefined);
  };
  const cancel = (): void => {
    if (busy) { return; }
    setAction(undefined);
    setError(undefined);
    action?.trigger.focus();
  };
  const submit = async (): Promise<void> => {
    if (busy) { return; }
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      if (!action) {
        await projectFiles.saveCheckpoint(projectId, name.trim());
        setName('');
        setNotice('app:checkpoints.saved');
      } else if (action.type === 'rename') {
        await projectFiles.renameCheckpoint(projectId, action.checkpoint.id, newName.trim());
        setNotice('app:checkpoints.renamed');
      } else if (action.type === 'delete') {
        await projectFiles.deleteCheckpoint(projectId, action.checkpoint.id);
        setNotice('app:checkpoints.deleted');
      } else {
        const result = await projectFiles.restoreCheckpoint(projectId, action.checkpoint.id);

      if (result.status === 'restored') { window.dispatchEvent(new Event('artis:project-restored')); }
        setNotice(result.status === 'unchanged' ? 'app:checkpoints.unchanged' : 'app:checkpoints.restored');
      }
      setAction(undefined);
      refresh();
      nameInput.current?.focus();
    } catch (cause) { setError(cause instanceof Error ? cause : String(cause)); } finally { setBusy(false); }
  };
  const errorMessage = error && <span className='dialog-error' role='alert'>{error}</span>;
  const deleting = action?.type === 'delete';
  const validRename = newName.trim() && newName.trim() !== action?.checkpoint.name;

  return <>
    <Dialog className='project-checkpoints' onClose={busy || action ? undefined : onClose} closeOnEscape ariaLabelledBy='project-checkpoints-title'>
      <ModalCloseButton onClose={onClose} disabled={busy || Boolean(action)} />
      <DialogTitle id='project-checkpoints-title'>{t('app:checkpoints.title')}</DialogTitle>
      <DialogDescription>{t('app:checkpoints.description')}</DialogDescription>
      <form className='project-checkpoint-form' onSubmit={event => { event.preventDefault(); if (name.trim() && !action) { void submit(); } }}>
        <label className='dialog-field-label' htmlFor='checkpoint-name'>{t('app:checkpoints.name')}</label>
        <div className='project-checkpoint-actions'>
          <input ref={nameInput} id='checkpoint-name' className='dialog-input' autoFocus value={name} maxLength={120} readOnly={busy} onChange={event => setName(event.target.value)} />
          <button type='submit' className='primary-button' disabled={busy || !name.trim()}>{t('app:checkpoints.save')}</button>
        </div>
      </form>
      {notice && <p className='modal-description' role='status'>{t(notice)}</p>}
      {!action && errorMessage}
      <div className='project-checkpoint-list' aria-busy={loading}>
        {loading ? <p role='status'>{t('app:workspace.loading')}</p> : checkpoints.length ? checkpoints.map(checkpoint => <div className='project-checkpoint-row' key={checkpoint.id} role='group' aria-label={checkpoint.name}>
          <div className='project-checkpoint-info'>
            <strong dir='auto'>{checkpoint.name}</strong>
            <small>{formatDate(checkpoint.createdAt, { dateStyle: 'medium', timeStyle: 'medium' }, locale)}</small>
          </div>
          <div className='project-checkpoint-tools'>
            {checkpoint.isCurrent
              ? <span className='project-checkpoint-current' title={t('app:checkpoints.unchanged')}><Icon name='check' size={14} />{t('app:checkpoints.current')}</span>
              : <button type='button' className='icon-button' disabled={busy}
                aria-label={t('app:checkpoints.restore')} data-tooltip={t('app:checkpoints.restore')} data-tooltip-pos='inline-start'
                onClick={event => begin('restore', checkpoint, event.currentTarget)}><Icon name='history' /></button>}
            <button type='button' className='icon-button' disabled={busy} title={t('projects:projectActions.rename')} aria-label={t('projects:projectActions.rename')} onClick={event => begin('rename', checkpoint, event.currentTarget)}><Icon name='edit' /></button>
            <button type='button' className='icon-button' disabled={busy} title={t('common:confirmDialog.delete')} aria-label={t('common:confirmDialog.delete')} onClick={event => begin('delete', checkpoint, event.currentTarget)}><Icon name='trash' /></button>
          </div>
        </div>) : !error && <p className='modal-description'>{t('app:checkpoints.empty')}</p>}
      </div>
      <DialogFooter><button type='button' className='secondary-button' disabled={busy || loading} onClick={() => { setNotice(undefined); refresh(); }}>{t('app:checkpoints.refresh')}</button></DialogFooter>
    </Dialog>
    {action?.type === 'rename' ? <Dialog as='form' ariaLabelledBy='rename-checkpoint-title' closeOnEscape onClose={cancel} onSubmit={event => { event.preventDefault(); if (validRename) { void submit(); } }}>
      <DialogTitle id='rename-checkpoint-title'>{t('projects:projectActions.rename')}</DialogTitle>
      <label className='dialog-field-label' htmlFor='checkpoint-new-name'>{t('app:checkpoints.name')}</label>
      <input id='checkpoint-new-name' className='dialog-input' autoFocus maxLength={120} value={newName} disabled={busy} onFocus={event => event.target.select()} onChange={event => setNewName(event.target.value)} />
      {errorMessage}
      <DialogFooter>
        <button type='button' className='secondary-button' disabled={busy} onClick={cancel}>{t('common:confirmDialog.cancel')}</button>
        <button type='submit' className='primary-button' disabled={busy || !validRename}>{t('projects:renameProjectDialog.save')}</button>
      </DialogFooter>
    </Dialog> : action && <ConfirmDialog
      title={<span className='project-checkpoint-title'>{t(deleting ? 'app:checkpoints.deleteTitle' : 'app:checkpoints.restoreTitle', { name: action.checkpoint.name })}</span>}
      description={<>{t(deleting ? 'app:checkpoints.deleteDescription' : 'app:checkpoints.restoreDescription')}{errorMessage}</>}
      confirmText={deleting ? t('common:confirmDialog.delete') : t('app:checkpoints.restore')}
      danger={deleting}
      busy={busy}
      onCancel={cancel}
      onConfirm={() => { void submit(); }}
    />}
  </>;
}
