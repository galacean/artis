import { useEffect, useState } from 'react';
import type { WorkState } from '@galacean/artis-workspace';
import { projectFiles } from '../../shared/api/project-files';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { workSyncStatus } from './work-sync-state';
import './work-sync-status.css';

/** Mounted only for an existing selected file work. GET never prepares an environment. */
export function WorkSyncStatus({ projectId, conversationId, workId }: { projectId: string; conversationId: string; workId: string }): React.JSX.Element {
  useLocale();
  const [work, setWork] = useState<WorkState>();
  const [status, setStatus] = useState<ReturnType<typeof workSyncStatus> | 'loading'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    setWork(undefined);
    setStatus('loading');
    const read = async (): Promise<void> => {
      try {
        const { runtime } = await projectFiles.workStatus(projectId, conversationId, controller.signal);
        const current = runtime?.works.find(item => item.workId === workId);

        if (controller.signal.aborted) { return; }
        setWork(current);
        setStatus(runtime?.status === 'checking' && current ? 'checking' : workSyncStatus(current));
      } catch {
        if (!controller.signal.aborted) { setWork(undefined); setStatus('unavailable'); }
      } finally {
        if (!controller.signal.aborted) { timer = setTimeout(() => { void read(); }, 3000); }
      }
    };

    void read();

    return () => { controller.abort(); clearTimeout(timer); };
  }, [projectId, conversationId, workId]);

  return <section className='work-sync-status' aria-label={t('app:workSync.title')}>
    <strong>{t('app:workSync.title')}</strong>
    <p role='status'>{t(`app:workSync.${status}`)}</p>
    {work?.diagnostics.map((diagnostic, index) => <p className='dialog-error' role='alert' key={index}>{diagnostic.message}</p>)}
    {status === 'conflict' && <p className='modal-description'>{t('app:workSync.conflictHelp')}</p>}
  </section>;
}
