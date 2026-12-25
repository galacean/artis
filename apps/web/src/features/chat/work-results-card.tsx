import { useState } from 'react';
import type { WorkResult, WorkResults } from '@galacean/artis-app-protocol';
import { PackageAction } from '../code-workspace/plugin-package-card';
import { Icon } from '../../components/icon';
import { translate as t, useLocale } from '../../shared/i18n/react';
import type { StaticTranslationKey } from '../../shared/i18n/react';
import './work-results-card.css';

const labels: Record<WorkResult['status'], StaticTranslationKey> = {
  saved: 'chat:workResults.saved', removed: 'chat:workResults.removed', invalid: 'chat:workResults.invalid',
  conflict: 'chat:workResults.conflict', unsaved: 'chat:workResults.unsaved', failed: 'chat:workResults.failed', unknown: 'chat:workResults.unknown',
};

export function WorkResultsCard({ results, canvasReady, onLocate }: {
  results: WorkResults;
  canvasReady: boolean;
  onLocate?: (itemIds: string[]) => boolean;
}): React.JSX.Element | null {
  useLocale();
  const [missing, setMissing] = useState<string>();
  const saved = results.items.filter(item => item.status === 'saved').length;
  const unresolved = results.items.filter(item => item.status !== 'saved' && item.status !== 'removed').length;

  if (results.items.length === 0 && results.confirmed) { return null; }

  return <section className='work-results-card' aria-label={t('chat:workResults.title')}>
    <header><strong>{t('chat:workResults.title')}</strong><span>{t('chat:workResults.counts', { saved, unresolved })}</span></header>
    {!results.confirmed && <p role='status' className='work-results-notice'>{t('chat:workResults.unconfirmed')}</p>}
    <ul>{results.items.map(item => <li key={item.workId}>
      <div className='work-results-row'>
        <Icon name={item.status === 'saved' || item.status === 'removed' ? 'check-circle' : item.status === 'unsaved' || item.status === 'unknown' ? 'pause-circle' : 'exclamation'} size={15} />
        <div className='work-results-copy'><strong><bdi>{item.title}</bdi></strong><span>{t(labels[item.status])}</span></div>
        {results.confirmed && item.status === 'saved' && item.pluginPackage &&
          <PackageAction key={item.pluginPackage.hash} resource={item.pluginPackage} />}
        {item.status === 'saved' && item.itemIds.length > 0 && onLocate && <button type='button' className='secondary-button' disabled={!canvasReady} onClick={() => {
          setMissing(onLocate(item.itemIds) ? undefined : item.workId);
        }}>{t('chat:workResults.locate')}</button>}
      </div>
      {item.hasSavedVersion && item.status !== 'saved' && item.status !== 'removed' && <p className='work-results-note'>{t('chat:workResults.previousSaved')}</p>}
      {missing === item.workId && <p role='status' className='work-results-note'>{t('chat:workResults.missing')}</p>}
      {item.diagnostics.length > 0 && <details><summary>{t('chat:workResults.problem')}</summary><ul>{item.diagnostics.map((diagnostic, index) => <li key={index}>
        {diagnostic.file && <code dir='ltr'>{diagnostic.file}</code>}<p dir='auto'>{diagnostic.message}</p>
      </li>)}</ul></details>}
    </li>)}</ul>
  </section>;
}
