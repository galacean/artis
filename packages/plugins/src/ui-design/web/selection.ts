import { useRef, useState } from 'react';
import type { HtmlQualityFinding } from '../protocol.js';
import type { MessageHost } from './messages.js';

/** Displays the current selected issue and interaction state. */
export type QualityReportSelectionState = {
  selected: number[];
  allSelected: boolean;
  indeterminate: boolean;
  pending: boolean;
  submitted: boolean;
  locked: boolean;
  error: string | undefined;
  toggleAll: () => void;
  toggleItem: (index: number, checked: boolean) => void;
  apply: () => Promise<void>;
}

/** Maintain the selected issue for quality reports, allowing users to initiate targeted revisions. */
export function useQualityReportSelection (
  { useDisplayMessage, LocalizedError }: MessageHost,
  findings: HtmlQualityFinding[],
  onApply?: (findings: HtmlQualityFinding[]) => Promise<void>,
  disabled = false,
): QualityReportSelectionState {
  const [selected, setSelected] = useState<number[]>([]);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useDisplayMessage();
  const pendingRef = useRef(false);

  const hasFindings = findings.length > 0;
  const locked = disabled || pending || submitted;
  const allSelected = hasFindings && selected.length === findings.length;
  const indeterminate = selected.length > 0 && !allSelected;

  const toggleAll = (): void => {
    setSelected(allSelected ? [] : findings.map((_, index) => index));
  };

  const toggleItem = (index: number, checked: boolean): void => {
    setSelected(current => checked ? [...current, index] : current.filter(value => value !== index));
  };

  const apply = async (): Promise<void> => {
    if (!onApply || locked || pendingRef.current || selected.length === 0) {
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setError(undefined);
    try {
      await onApply(findings.filter((_, index) => selected.includes(index)));
      setSubmitted(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught : new LocalizedError('chat:quality.applyFailed'));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return {
    selected,
    allSelected,
    indeterminate,
    pending,
    submitted,
    locked,
    error,
    toggleAll,
    toggleItem,
    apply,
  };
}
