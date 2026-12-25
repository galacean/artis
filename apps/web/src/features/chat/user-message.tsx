import type { ChatMessageRecord } from '@galacean/artis-app-protocol';
import { useState } from 'react';
import type { DragEvent } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import type { IconName } from '../../components/icon';
import { chatTimeLabel } from './chat-view-model';
import { projectAssetURL, mediaKindFromPath, titleForId } from './model/user-attachments';
import type { MediaKind } from './model/user-attachments';
import { writeCanvasDragPayload } from '../../shared/canvas-drag-drop';
import type { CanvasImportKind } from '../../shared/canvas-drag-drop';
import { projectExportURL } from '../../shared/project-asset';
import { SentAnnotations } from '../annotations/annotation-list';

const KIND_ICON: Record<MediaKind, IconName> = {
  image: 'picture',
  video: 'video',
  audio: 'audio',
};

export function UserMessage ({ message, projectId }: { message: ChatMessageRecord; projectId?: string }): React.JSX.Element {
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const attachments = message.attachments?.length && projectId
    ? message.attachments.map(item => ({ ...item, url: projectExportURL(projectId, item.path, item.fileName)!, previewURL: projectAssetURL(projectId, item.path)!, kind: mediaKindFromPath(item.path) })).filter(item => item.url)
    : [];
  const text = message.content;
  const copy = (): void => {
    void navigator.clipboard.writeText([message.content, ...(message.annotations?.notes.map((note, i) => (i + 1) + '. ' + note.text) ?? [])].filter(Boolean).join('\n')).then(() => {
      setCopied(true); window.setTimeout(() => {
        setCopied(false);
      }, 1_200);
    });
  };

  return (
    <article id={`turn-${message.id}`} className='chat-message chat-message-user'>
      {text && <div className='user-message-bubble'>{text}</div>}
      {message.annotations && <SentAnnotations batch={message.annotations} projectId={projectId} conversationId={message.conversationId} previewId={message.annotations.hasPreview ? message.clientRequestId : undefined} />}
      {attachments.length > 0 && (
        <div className='user-attachments'>
          {attachments.map((attachment, index) => {
            const kindIconName = attachment.kind ? KIND_ICON[attachment.kind] : 'attach';
            const fileName = attachment.fileName;
            const draggableKind: CanvasImportKind | undefined = attachment.kind === 'image' || attachment.kind === 'video' ? attachment.kind : undefined;
            const onDragStart = (event: DragEvent<HTMLAnchorElement>): void => {
              if (!draggableKind) {
                return;
              }
              writeCanvasDragPayload(event.dataTransfer, { kind: draggableKind, url: attachment.previewURL });
            };

            return (
              <a key={attachment.path} href={attachment.url} download={fileName} rel='noreferrer' draggable={Boolean(draggableKind)} onDragStart={onDragStart} className={`user-attachment is-${attachment.kind ?? 'file'}${draggableKind ? ' is-draggable' : ''}`}>
                <span className='staged-order' aria-label={t('chat:userMessage.attachment', { value1: index + 1 })}>{index + 1}</span>
                {attachment.kind === 'image'
                  ? <img src={attachment.previewURL} alt={fileName} loading='lazy' draggable={false} />
                  : <Icon name={kindIconName} aria-hidden />}
                <span className='staged-name'>{fileName}</span>
              </a>
            );
          })}
        </div>
      )}
      {message.canvasElementIds?.length ? (
        <div className='user-canvas-refs'>
          {message.canvasElementIds.map((elementId, index) => (
            <span key={elementId} className='user-canvas-ref-chip' title={elementId} aria-label={t('chat:userMessage.referenceCanvasElement', { value1: index + 1 })}>
              <Icon name='appstore' aria-hidden />
              <span className='staged-name'>{titleForId(elementId)}</span>
            </span>
          ))}
        </div>
      ) : null}
      <footer className='user-message-footer'><time className='message-time' dateTime={message.createdAt}>{chatTimeLabel(message.createdAt, locale)}</time><button type='button' data-tooltip={t('chat:userMessage.copyMessage')} data-tooltip-pos='top' aria-label={t('chat:userMessage.copyMessage')} onClick={copy}>{copied ? <Icon name='check' /> : <Icon name='copy' />}</button></footer>
    </article>
  );
}
