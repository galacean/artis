import { useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent, ReactNode } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ExecutionAvatarMenu } from './execution-menu';
import type { ExecutionControls } from './execution-controls';
import type { ComposerState } from './use-composer-state';
import './composer-shell.css';

type ComposerShellProps = {
  state: ComposerState;
  execution: ExecutionControls;
  placeholder: string;
  disabled: boolean;
  attachmentDisabled: boolean;
  variant?: 'hero' | 'dock';
  topSlot?: ReactNode;
  leadingSlot?: ReactNode;
  extraSlot?: ReactNode;
  hasExtraSlot?: boolean;
  action: ReactNode;
  onSubmit: () => void;
  label: string;
}

export function ComposerShell ({ state, execution, placeholder, disabled, attachmentDisabled, variant = 'dock', topSlot, leadingSlot, extraSlot, hasExtraSlot = false, action, onSubmit, label }: ComposerShellProps): React.JSX.Element {
  useLocale();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
    const pasted = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));

    if (pasted.length > 0) {
      state.appendFiles(pasted);
    }
  };
  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragging(false);
    if (!attachmentDisabled) { state.appendFiles(Array.from(event.dataTransfer.files)); }
  };

  return (
    <div className={`composer${variant === 'hero' ? ' is-hero' : ''}${dragging ? ' is-dragging' : ''}`} onDragEnter={() => setDragging(true)} onDragLeave={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setDragging(false);
      }
    }} onDragOver={event => {
      event.preventDefault();
    }} onDrop={onDrop}>
      <div className='composer-shell'>
        {topSlot && <div className='composer-top-slot'>{topSlot}</div>}
        {state.files.length > 0 && <div className='composer-attachments'>
          {state.files.map((file, index) => {
            const key = `${file.name}-${file.size}`;
            const thumbnail = state.thumbnails[key];

            return <span key={key} className={thumbnail ? 'composer-attachment-thumb' : ''}>
              {thumbnail ? <img src={thumbnail} alt={file.name} /> : <Icon name='attach' />}
              <span className='composer-attachment-name'>{file.name}</span>
              <button type='button' disabled={attachmentDisabled} aria-label={t('composer:composerShell.remove', { value1: file.name })} onClick={() => state.removeFile(index)}><Icon name='close' /></button>
            </span>;
          })}
        </div>}
        <label className='sr-only' htmlFor='agent-message'>{label}</label>
        <textarea dir='auto' ref={state.textareaRef} id='agent-message' value={state.message} onChange={event => state.setMessage(event.target.value)} onPaste={onPaste} onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onSubmit();
          }
        }} placeholder={placeholder} disabled={disabled} rows={2} />
        <div className={`composer-row${hasExtraSlot ? ' has-extra-controls' : ''}`}>
          <button type='button' className='composer-attach' data-tooltip={t('composer:composerShell.addProjectMaterial')} data-tooltip-pos='top' aria-label={t('composer:composerShell.addProjectMaterial')} disabled={attachmentDisabled} onClick={() => fileRef.current?.click()}><Icon name='attach' /></button>
          {leadingSlot}
          <ExecutionAvatarMenu activeProfileId={execution.providerProfileId} daemonOnline={execution.daemonOnline} profiles={execution.providerProfiles} runtimeId={execution.runtimeId} runtimes={execution.runtimes} onOpenSettings={execution.onOpenSettings} onProviderProfileChange={execution.onProviderProfileChange} onRefreshRuntimes={execution.onRefreshRuntimes} onRuntimeChange={execution.onRuntimeChange} />
          {extraSlot}
          <input ref={fileRef} type='file' multiple hidden disabled={attachmentDisabled} onChange={event => {
            if (event.target.files) {
              state.appendFiles(Array.from(event.target.files));
            }
            event.target.value = '';
          }} />
          <span className='composer-spacer' />
          {action}
        </div>
      </div>
      {state.error && <p className='composer-feedback' role='alert'>{state.error}</p>}
    </div>
  );
}
