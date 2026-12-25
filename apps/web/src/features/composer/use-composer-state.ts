import { useEffect, useRef, useState } from 'react';
import { useDisplayMessage, localizedMessage } from '../../shared/i18n/react';
import { validateProjectFiles } from '../../shared/project-file';

export type ComposerSubmitOptions = { clearOn: 'start' | 'success' }
export type ComposerSubmitHandler = (message: string, files: File[]) => Promise<void>

export type ComposerState = {
  message: string;
  setMessage: (message: string) => void;
  files: File[];
  thumbnails: Record<string, string>;
  sending: boolean;
  error?: string;
  canSubmit: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  appendFiles: (files: FileList | File[]) => void;
  removeFile: (index: number) => void;
  clear: () => void;
  cancelSubmission: () => void;
  submit: (handler: ComposerSubmitHandler, options: ComposerSubmitOptions) => Promise<boolean>;
  setError: (message?: string) => void;
}

type UseComposerStateOptions = {
  enabled: boolean;
  hasContext?: boolean;
  draftKey?: string;
}

function readDraft (key?: string): string {
  if (!key) {
    return '';
  }
  try {
    return globalThis.sessionStorage.getItem(`artis.composer.${key}`) ?? '';
  } catch {
    return '';
  }
}

export function useComposerState ({ enabled, hasContext = false, draftKey }: UseComposerStateOptions): ComposerState {
  const [message, setMessage] = useState(() => readDraft(draftKey));
  const [files, setFiles] = useState<File[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const submissionRef = useRef<object | undefined>(undefined);
  const [error, setError] = useDisplayMessage();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const canSubmit = enabled && (Boolean(message.trim()) || files.length > 0 || hasContext);

  useEffect(() => {
    if (!draftKey) {
      return;
    }
    try {
      if (message) {
        globalThis.sessionStorage.setItem(`artis.composer.${draftKey}`, message);
      } else {
        globalThis.sessionStorage.removeItem(`artis.composer.${draftKey}`);
      }
    } catch {
      setError(localizedMessage('composer:useComposerState.unableToSaveCurrentDraft'));
    }
  }, [draftKey, message, setError]);

  useEffect(() => {
    const node = textareaRef.current;

    if (!node) {
      return;
    }
    node.style.height = '0px';
    node.style.height = `${Math.min(180, Math.max(52, node.scrollHeight))}px`;
  }, [message]);

  useEffect(() => {
    const created: Record<string, string> = {};

    for (const file of files) {
      if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) { created[`${file.name}-${file.size}`] = URL.createObjectURL(file); }
    }
    setThumbnails(created);

    return () => {
      Object.values(created).forEach(url => URL.revokeObjectURL(url));
    };
  }, [files]);

  const appendFiles = (incoming: FileList | File[]): void => {
    const next = [...files, ...Array.from(incoming)].filter((file, index, all) => all.findIndex(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified) === index);

    try { validateProjectFiles(next); setFiles(next); setError(undefined); } catch (error) { setError(error instanceof Error ? error : String(error)); }
  };
  const removeFile = (index: number): void => {
    setFiles(current => current.filter((_, itemIndex) => itemIndex !== index));
  };
  const clear = (): void => {
    setMessage('');
    setFiles([]);
    setError(undefined);
  };
  const submit = async (handler: ComposerSubmitHandler, options: ComposerSubmitOptions): Promise<boolean> => {
    if (!canSubmit || submissionRef.current) {
      return false;
    }
    const submission = {};

    submissionRef.current = submission;
    const outgoingMessage = message;
    const outgoingFiles = files;

    setSending(true);
    setError(undefined);
    if (options.clearOn === 'start') {
      clear();
    }
    try {
      await handler(outgoingMessage, outgoingFiles);
      if (submissionRef.current !== submission) { return false; }
      if (options.clearOn === 'success') {
        clear();
      }

      return true;
    } catch (caught) {
      if (submissionRef.current !== submission) { return false; }
      setMessage(outgoingMessage);
      setFiles(outgoingFiles);
      setError(caught instanceof Error ? caught : localizedMessage('composer:useComposerState.sendingFailedTryAgain'));

      return false;
    } finally {
      if (submissionRef.current === submission) {
        submissionRef.current = undefined;
        setSending(false);
      }
    }
  };
  const cancelSubmission = (): void => {
    submissionRef.current = undefined;
    setSending(false);
  };

  return { message, setMessage, files, thumbnails, sending, error, canSubmit, textareaRef, appendFiles, removeFile, clear, cancelSubmission, submit, setError };
}
