import { useRef, useState } from 'react';
import type { AssetAttachment } from '@galacean/artis-app-protocol';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { validateProjectFiles } from '../../shared/project-file';
import { requestId } from '../../shared/request-id';
import { AppClient } from '../../shared/api/app-client';
import { Icon } from '../../components/icon';
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, ModalCloseButton } from '../../components/dialog';
import './project-files-dialog.css';

type Entry = { id: string; file: File; asset?: AssetAttachment; status: 'queued' | 'uploading' | 'adding' | 'done' | 'failed'; error?: string };
export function ProjectFilesDialog({ projectId, onAdd, onClose }: {
  projectId: string;
  onAdd(asset: AssetAttachment, id: string): Promise<void>;
  onClose(): void;
}): React.JSX.Element {
  useLocale();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const update = (id: string, change: Partial<Entry>) => setEntries(current => current.map(entry => entry.id === id ? { ...entry, ...change } : entry));
  const run = async (): Promise<void> => {
    if (active.current) { return; }
    active.current = true;
    setBusy(true);
    const client = new AppClient();

    try {
      for (const entry of entries.filter(entry => entry.status !== 'done')) {
        let asset = entry.asset;

        try {
          if (!asset) {
            update(entry.id, { status: 'uploading', error: undefined });
            asset = (await client.uploadProjectFile(projectId, entry.file)).asset;
            update(entry.id, { asset });
          }
          update(entry.id, { status: 'adding', error: undefined });
          await onAdd(asset, entry.id);
          update(entry.id, { status: 'done' });
        } catch (cause) {
          update(entry.id, { asset, status: 'failed', error: cause instanceof Error ? cause.message : String(cause) });
        }
      }
    } finally { active.current = false; setBusy(false); }
  };
  const pending = entries.some(entry => entry.status !== 'done');

  return <Dialog onClose={busy ? undefined : onClose} closeOnEscape={!busy} closeOnBackdrop={!busy}
    layout='sectioned' ariaLabel={t('app:files.upload')} className='project-files-dialog'>
    <ModalCloseButton onClose={onClose} disabled={busy} />
    <DialogHeader><DialogTitle>{t('app:files.upload')}</DialogTitle></DialogHeader>
    <DialogBody>
      <p>{t('app:files.hint')}</p>
      <input ref={input} type='file' multiple hidden onChange={event => {
        const files = Array.from(event.target.files ?? []);

        try {
          validateProjectFiles(files);
          setEntries(files.map(file => ({ id: `file-${requestId()}`, file, status: 'queued' })));
          setError(undefined);
        } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
        event.target.value = '';
      }} />
      <button className='secondary-button' type='button' disabled={busy} onClick={() => input.current?.click()}><Icon name='attach' />{t('app:files.choose')}</button>
      {error && <p role='alert'>{error}</p>}
      <ul className='project-files-list' aria-live='polite'>
        {entries.map(entry => <li key={entry.id}>
          <div><bdi>{entry.file.name}</bdi><small>{(entry.file.size / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KiB</small></div>
          <span role='status'>{t(`app:files.${entry.status}`)}</span>
          {entry.error && <p role='alert'>{entry.error}</p>}
        </li>)}
      </ul>
    </DialogBody>
    <DialogFooter>
      <button className='secondary-button' type='button' disabled={busy} onClick={onClose}>{t('app:files.close')}</button>
      <button className='primary-button' type='button' disabled={busy || !pending} onClick={() => { void run(); }}>{t(entries.some(entry => entry.status === 'failed') ? 'app:files.retry' : 'app:files.add')}</button>
    </DialogFooter>
  </Dialog>;
}
