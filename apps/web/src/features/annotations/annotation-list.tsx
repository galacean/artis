import { useEffect, useState } from 'react';
import type { CanvasAnnotations } from '@galacean/artis-app-protocol';
import { AppClient } from '../../shared/api/app-client';
import { Icon } from '../../components/icon';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { AnnotationSummary } from './controls';
import { isOutline } from './frames';
import { useAnnotations } from './session';

export function AnnotationList() {
  const session = useAnnotations();

  useLocale();
  const suspended = session && !session.active ? session.editor?.note : undefined;

  if (!session || (!session.notes.length && !suspended)) { return null; }
  const scene = session.canvas.annotationScene();
  const blocked = session.sending || !!session.editor;
  const outline = session.notes.some(note => isOutline(scene, note));

  return <section className='annotation-list' aria-label={t('chat:mark.tool')}>
    {suspended && <div className='annotation-row annotation-resume'>
      <button type='button' className='annotation-jump' onClick={() => session.enter()}>
        <Icon name='edit' />
        <span>{t('chat:mark.resume')}</span>
        <span dir='auto' className='annotation-target'>{suspended.text}</span>
      </button>
      <button type='button' className='icon-button' aria-label={t('chat:mark.cancel')}
        data-tooltip={t('chat:mark.cancel')} onClick={session.cancel}><Icon name='close' /></button>
    </div>}
    {session.notes.map((note, index) => {
      const stale = !scene || session.stale(scene, note);

      return <div key={note.id} className='annotation-row'>
        <button type='button' className='annotation-jump' disabled={blocked} onClick={() => session.enter(note)}>
          <span className='annotation-index'>{index + 1}</span>
          <span dir='auto'>{note.text}<AnnotationSummary note={note} /></span>
          {stale && <span role='alert'>{t('chat:mark.stale')}</span>}
        </button>
        <button type='button' className='icon-button' disabled={blocked} aria-label={t('chat:mark.remove') + ' ' + (index + 1)}
          data-tooltip={t('chat:mark.remove')} onClick={() => session.remove(note.id)}><Icon name='close' /></button>
      </div>;
    })}
    {session.fallback ? <small role='status'>{t('chat:mark.failed')}</small> : outline && <small>{t('chat:mark.schematic')}</small>}
  </section>;
}

type SentProps = { batch: CanvasAnnotations; projectId?: string; conversationId: string; previewId?: string };

export function SentAnnotations({ batch, projectId, conversationId, previewId }: SentProps) {
  const session = useAnnotations();
  const [expanded, expand] = useState(false);
  const [image, setImage] = useState<string>();

  useEffect(() => {
    setImage(undefined);
    if (!projectId || !previewId) { return; }
    const controller = new AbortController();
    let url: string | undefined;

    void new AppClient().getAnnotationPreview(projectId, conversationId, previewId, controller.signal).then(blob => {
      if (controller.signal.aborted) { return; }
      url = URL.createObjectURL(blob);
      setImage(url);
    }).catch(() => { /* Keep the numbered text available even if the preview is offline. */ });

    return () => {
      controller.abort();
      if (url) { URL.revokeObjectURL(url); }
    };
  }, [projectId, conversationId, previewId]);

  useLocale();

  return <section className='annotation-list sent' aria-label={t('chat:mark.tool')}>
    {image && <button type='button' className='annotation-thumbnail' aria-expanded={expanded} onClick={() => expand(!expanded)}>
      <img alt={t('chat:mark.preview')} src={image} />
    </button>}
    {batch.schematic && <small>{t('chat:mark.schematic')}</small>}
    {batch.notes.map((note, index) => <div key={note.id} className='annotation-row'>
      <button type='button' className='annotation-jump' disabled={!session || !note.elementIds.length}
        onClick={() => session?.locate(note.elementIds)}>
        <span className='annotation-index'>{index + 1}</span>
        <span dir='auto'>{note.text}<AnnotationSummary note={note} /></span>
      </button>
    </div>)}
  </section>;
}
