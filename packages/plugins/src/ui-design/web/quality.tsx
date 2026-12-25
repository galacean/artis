import { useId } from 'react';
import type { HtmlQualityFinding, UIHTMLQualityReport } from '../protocol.js';
import type { MessageHost } from './messages.js';
import { QUALITY_RULE_KEYS } from './revision.js';
import { useQualityReportSelection } from './selection.js';

type QualityHost = MessageHost & {
  Checkbox: React.ComponentType<{
    checked: boolean; disabled: boolean; id?: string; className?: string; indeterminate?: boolean;
    onChange(event: React.ChangeEvent<HTMLInputElement>): void;
  }>;
  Icon: React.ComponentType<{
    name: 'unordered-list' | 'check' | 'chevron-down' | 'info-circle' | 'code' | 'spinner' | 'edit';
    size: number; className?: string;
  }>;
};

/** Create a report component to display HTML check results on the host. */
export function createQualityReport(host: QualityHost) {
  const { Icon, Checkbox, t, useLocale } = host;

  function UIQualityReport ({ report, onApply, disabled = false }: {
    report: UIHTMLQualityReport;
    onApply?: (findings: HtmlQualityFinding[]) => Promise<void>;
    disabled?: boolean;
  }): React.JSX.Element {
    useLocale();
    const hasFindings = report.findings.length > 0;
    const selectionId = useId();
    const {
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
    } = useQualityReportSelection(host, report.findings, onApply, disabled);

    return <details className='ui-quality-report'>
      <summary className='ui-quality-summary'>
        <span className='ui-quality-icon' aria-hidden='true'><Icon name='unordered-list' size={14} /></span>
        <span className='ui-quality-summary-copy'>
          <strong>{t('chat:quality.title')}</strong>
          <span className={`ui-quality-status${hasFindings ? ' has-findings' : ''}`}>
            {!hasFindings && <Icon name='check' size={12} />}
            {hasFindings ? t('chat:quality.count', { value1: report.findings.length }) : t('chat:quality.none')}
          </span>
        </span>
        <Icon className='ui-quality-chevron' name='chevron-down' size={14} />
      </summary>
      <div className='ui-quality-content'>
        <p className='ui-quality-scope'>
          <Icon name='info-circle' size={13} />
          <span>{t('chat:quality.scope')}</span>
        </p>
        {hasFindings && onApply && <div className='ui-quality-selection'>
          <label className='ui-quality-select-all'>
            <Checkbox checked={allSelected} disabled={locked} indeterminate={indeterminate} onChange={toggleAll} />
            <span>{t('chat:quality.selectAll')}</span>
          </label>
          <span role='status'>{t('chat:quality.selected', { value1: selected.length })}</span>
        </div>}
        {hasFindings && <ol className='ui-quality-findings' role='list'>
          {report.findings.map((finding, index) => <li className='ui-quality-finding' key={`${finding.ruleId}-${index}`}>
            {onApply ? <Checkbox
              className='ui-quality-finding-checkbox'
              id={`${selectionId}-${index}`}
              checked={selected.includes(index)}
              disabled={locked}
              onChange={event => toggleItem(index, event.target.checked)}
            /> : <span className='ui-quality-finding-number' aria-hidden='true'>{index + 1}</span>}
            <div className='ui-quality-finding-content'>
              {onApply ? <label htmlFor={`${selectionId}-${index}`}>{t(QUALITY_RULE_KEYS[finding.ruleId])}</label> : <strong>{t(QUALITY_RULE_KEYS[finding.ruleId])}</strong>}
              <div className='ui-quality-evidence'>
                <span className='ui-quality-evidence-file'><Icon name='code' size={12} /><bdi>{finding.evidence.file}</bdi></span>
                <pre><code dir='auto'>{finding.evidence.snippet}</code></pre>
              </div>
            </div>
          </li>)}
        </ol>}
        {hasFindings && onApply && <div className='ui-quality-actions'>
          <p className='ui-quality-revision-hint'>{t('chat:quality.revisionHint')}</p>
          <button className='ui-quality-apply' type='button' disabled={locked || selected.length === 0} onClick={() => { void apply(); }}>
            <Icon name={pending ? 'spinner' : submitted ? 'check' : 'edit'} size={13} />
            {t(pending ? 'chat:quality.submitting' : submitted ? 'chat:quality.submitted' : 'chat:quality.apply')}
          </button>
          {submitted && <p className='ui-quality-submitted' role='status'>{t('chat:quality.submittedHint')}</p>}
          {error && <p className='ui-quality-error' role='alert'>{error}</p>}
        </div>}
      </div>
    </details>;
  }

  return UIQualityReport;
}
