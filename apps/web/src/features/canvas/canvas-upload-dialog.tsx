/**
 * GE/Lottie upload dialog.
 *
 * Opened by Upload animation in the left "+" menu. Both input methods support GE (Galacean
 * Effects) and Lottie; {@link canvas-upload-prepare} detects the format and converts as needed:
 * GE returns unchanged; Lottie uses lottie-ir → ge-ir (IR → GE). ZIP archives embed assets through extractLottieFromZip before conversion.
 *
 *   1. Animation URL: enter an online .json / .zip URL, then Import fetches, routes, and validates it.
 *   2. Local upload: select a local .json / .zip file, then Import routes and validates it.
 *
 * After validation, call `onImport(file)`; the caller delegates to `bridge.importAsset({ kind:'effect',
 * source:{ type:'file', file } })`. `validateGeScene` validates GE structure.
 *
 * Use URL / Local as the option axis rather than GE / Lottie to keep format separate from input method.
 */
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { validateGeScene } from '@galacean/artis-app-protocol';
import { translate as t, useDisplayMessage, localizedMessage, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { prepareEffectsFromFile, prepareEffectsFromURL } from './canvas-upload-prepare';
import type { PreparedEffect } from './canvas-upload-prepare';
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, ModalCloseButton } from '../../components/dialog';

export type CanvasUploadDialogProps = {
  /** After receiving a validated GE JSON File, the caller invokes bridge.importAsset. */
  onImport: (file: File) => void;
  onClose: () => void;
}

type UploadMode = 'link' | 'local'

export function CanvasUploadDialog (props: CanvasUploadDialogProps): React.JSX.Element {
  useLocale();
  const { onImport, onClose } = props;

  const [mode, setMode] = useState<UploadMode>('link');

  /* —— Tab 1: Animation URL —— */
  const [url, setURL] = useState('');

  /* —— Tab 2: Local upload —— */
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  /* —— Shared state —— */
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useDisplayMessage(null);

  const resetStatus = (): void => {
    setErrors([]);
    setWarnings([]);
    setBusy(false);
    setStatusMessage(null);
  };

  const switchMode = (next: UploadMode): void => {
    if (busy) {
      return;
    }
    setMode(next);
    resetStatus();
  };

  /* —— Local file selection —— */
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }
    setSelectedFile(file);
    resetStatus();
  };

  /* —— Shared import entry: fetch/read → route/convert → validate GE → import —— */
  const runImport = async (): Promise<void> => {
    setErrors([]);
    setWarnings([]);
    setBusy(true);
    setStatusMessage(mode === 'link' ? localizedMessage('canvas:canvasUploadDialog.pullingAndParsingAnimation') : localizedMessage('canvas:canvasUploadDialog.parsingLocalAnimation'));
    try {
      const prepared: PreparedEffect = mode === 'link'
        ? await prepareEffectsFromURL(url.trim())
        : await prepareEffectsFromFile(selectedFile!);

      if (prepared.warnings.length > 0) {
        setWarnings([...prepared.warnings]);
      }
      const validationErrors = validateGeScene(prepared.geScene);

      if (validationErrors.length > 0) {
        setErrors(validationErrors);
        setStatusMessage(localizedMessage('canvas:canvasUploadDialog.geStructureVerificationFailed'));

        return;
      }
      onImport(prepared.geFile);
    } catch (cause) {
      setErrors([cause instanceof Error ? cause.message : t('canvas:canvasUploadDialog.motionEffectAnalysisFailed')]);
      setStatusMessage(mode === 'link' ? localizedMessage('canvas:canvasUploadDialog.dynamicLinkParsingFailed') : localizedMessage('canvas:canvasUploadDialog.localAnimationAnalysisFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleImport = (): void => {
    if (busy) {
      return;
    }
    if (mode === 'local' && !selectedFile) {
      return;
    }
    if (mode === 'link' && url.trim() === '') {
      return;
    }
    void runImport();
  };

  const handleURLKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && !busy && url.trim() !== '' && mode === 'link') {
      event.preventDefault();
      handleImport();
    }
  };

  const canImport =
    !busy &&
    (mode === 'link' ? url.trim() !== '' : selectedFile !== null);

  return (
    <Dialog
      onClose={busy ? undefined : onClose}
      closeOnEscape={!busy}
      closeOnBackdrop={!busy}
      layout='sectioned'
      ariaLabel={t('canvas:canvasLeftToolbar.uploadingEffect')}
      className='canvas-upload-dialog'
    >
      <ModalCloseButton onClose={onClose} disabled={busy} />
      <DialogHeader>
        <DialogTitle>{t('canvas:canvasLeftToolbar.uploadingEffect')}</DialogTitle>
      </DialogHeader>

      <DialogBody className='canvas-upload-body'>
        <p className='canvas-upload-hint'>
          {t('canvas:canvasUploadDialog.supportGalaceanEffectsAndLottieJsonZip')}</p>

        <div className='canvas-upload-tabs' role='tablist'>
          <button
            type='button'
            role='tab'
            aria-selected={mode === 'link'}
            className={`canvas-upload-tab${mode === 'link' ? ' is-active' : ''}`}
            onClick={() => {
              switchMode('link');
            }}
            disabled={busy}
          >
            <Icon name='link-out' /> {t('canvas:canvasUploadDialog.dynamicLink')}</button>
          <button
            type='button'
            role='tab'
            aria-selected={mode === 'local'}
            className={`canvas-upload-tab${mode === 'local' ? ' is-active' : ''}`}
            onClick={() => {
              switchMode('local');
            }}
            disabled={busy}
          >
            <Icon name='upload' /> {t('canvas:canvasUploadDialog.localUpload')}</button>
        </div>

        {mode === 'link' && (
          <div className='canvas-upload-panel'>
            <input
              type='url'
              className='canvas-upload-url-input'
              placeholder={t('canvas:canvasUploadDialog.enterJsonOrZipDynamicLinkHttps')}
              value={url}
              onChange={event => {
                setURL(event.target.value);
              }}
              onKeyDown={handleURLKeyDown}
              disabled={busy}
              autoFocus
            />
            {busy && <p className='canvas-upload-info'>{statusMessage}</p>}
            {!busy && warnings.length > 0 && (
              <div className='canvas-upload-warnings'>
                <p><Icon name='exclamation' /> {t('canvas:canvasUploadDialog.conversionWarningDoesNotAffectImport')}</p>
                <ul>{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
              </div>
            )}
            {!busy && errors.length > 0 && (
              <div className='canvas-upload-error'>
                <p><Icon name='exclamation' /> {statusMessage ?? t('canvas:canvasUploadDialog.parsingFailed')}</p>
                <ul>{errors.map(error => <li key={error}>{error}</li>)}</ul>
              </div>
            )}
          </div>
        )}

        {mode === 'local' && (
          <div className='canvas-upload-panel'>
            <input
              ref={fileInputRef}
              type='file'
              accept='.json,.zip,.lottie,application/json,application/zip'
              onChange={handleFileChange}
              disabled={busy}
              style={{ display: 'none' }}
            />
            <button
              type='button'
              className='secondary-button canvas-upload-select'
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
            >
              <Icon name='upload' /> {t('canvas:canvasUploadDialog.selectLocalJsonZipFile')}</button>
            {selectedFile !== null && (
              <p className='canvas-upload-filename'>{selectedFile.name}</p>
            )}
            {busy && <p className='canvas-upload-info'>{statusMessage}</p>}
            {!busy && warnings.length > 0 && (
              <div className='canvas-upload-warnings'>
                <p><Icon name='exclamation' /> {t('canvas:canvasUploadDialog.conversionWarningDoesNotAffectImport')}</p>
                <ul>{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
              </div>
            )}
            {!busy && errors.length > 0 && (
              <div className='canvas-upload-error'>
                <p><Icon name='exclamation' /> {statusMessage ?? t('canvas:canvasUploadDialog.parsingFailed')}</p>
                <ul>{errors.map(error => <li key={error}>{error}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </DialogBody>

      <DialogFooter className='row'>
        <button
          type='button'
          className='secondary-button'
          onClick={onClose}
          disabled={busy}
        >
          {t('common:confirmDialog.cancel')}</button>
        <button
          type='button'
          className='primary-button'
          onClick={handleImport}
          disabled={!canImport}
        >
          {busy ? t('canvas:canvasUploadDialog.importing') : t('canvas:canvasUploadDialog.import')}
        </button>
      </DialogFooter>
    </Dialog>
  );
}
