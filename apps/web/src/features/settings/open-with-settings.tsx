import { useState, useSyncExternalStore } from 'react';
import { Icon } from '../../components/icon';
import { icons, readerLabel, sources } from '../code-workspace/viewer-labels';
import { FieldSelect } from '../../components/ui';
import { searchText, translate as t, useLocale } from '../../shared/i18n/react';
import { ATTACHMENT, hasCustomOpenWith, openWithFormats, openWithRevision, setOpenWith, subscribeOpenWith } from '../code-workspace/document-open-with';
import './open-with.css';

type Format = ReturnType<typeof openWithFormats>[number];

function FormatRow({ format }: { format: Format }): React.JSX.Element {
  const { key, mediaType, extensions, candidates, choice } = format;
  const primary = candidates.find(plugin => plugin.manualOnly !== true);
  const title = extensions.join('  ') || mediaType;
  const attachment = t('settings:openWith.attachment');
  const automatic = t('settings:openWith.auto', { reader: primary ? readerLabel(primary) : attachment });
  const selected = choice === ATTACHMENT || candidates.some(plugin => plugin.id === choice);
  const options = [
    { value: '', label: automatic },
    ...candidates.map(plugin => ({ value: plugin.id, label: readerLabel(plugin), description: t(sources[plugin.source]) })),
    { value: ATTACHMENT, label: attachment, icon: 'attach' as const },
  ];

  return (
    <div className='open-with-row' data-format={key}>
      <span className='open-with-icon' data-reader={primary?.id}>
        <Icon name={primary ? icons[primary.id] ?? 'appstore' : 'attach'} size={17} />
      </span>
      <div className='open-with-format'>
        <strong dir='ltr'>{title}</strong>
      </div>
      <div className='open-with-choice'>
        {candidates.length > 0 || choice !== undefined
          ? <FieldSelect size='md' value={selected ? choice ?? '' : ''} options={options}
            ariaLabel={t('settings:openWith.choose', { format: title })} title={options.find(option => option.value === choice)?.label ?? automatic}
            onChange={value => setOpenWith(key, value || undefined)} />
          : <span className='open-with-unavailable'>{attachment}</span>}
        {choice !== undefined && <button type='button' className='settings-icon-button'
          title={t('settings:openWith.resetOne', { format: title })} aria-label={t('settings:openWith.resetOne', { format: title })}
          onClick={() => setOpenWith(key)}><Icon name='undo' size={16} /></button>}
      </div>
    </div>
  );
}

export function OpenWithSettings(): React.JSX.Element {
  const locale = useLocale();
  const [query, setQuery] = useState('');

  useSyncExternalStore(subscribeOpenWith, openWithRevision);
  const term = searchText(query.trim(), locale);
  const formats = openWithFormats().filter(format => format.candidates.length > 0 || format.choice !== undefined);
  const rows = formats.filter(format => searchText([
    format.mediaType, ...format.extensions, ...format.candidates.map(readerLabel),
  ].join(' '), locale).includes(term));

  if (!formats.length) {
    return <div className='settings-body'><p className='modal-description'>{t('settings:openWith.onlyAuto')}</p></div>;
  }

  return (
    <div className='settings-body settings-open-with'>
      <div className='open-with-actions'>
        <label className='open-with-search'>
          <Icon name='search' size={16} />
          <input type='search' value={query} placeholder={t('settings:openWith.search')}
            aria-label={t('settings:openWith.search')} onChange={event => setQuery(event.target.value)} />
        </label>
        <button type='button' className='secondary-button' disabled={!hasCustomOpenWith()} onClick={() => setOpenWith()}>
          <Icon name='undo' size={14} />{t('settings:openWith.reset')}
        </button>
      </div>
      {rows.length > 0 && <section className='open-with-list'>
        <div className='open-with-head'><span>{t('canvas:canvasExportDialog.fileFormat')}</span><span>{t('settings:openWith.default')}</span></div>
        {rows.map(format => <FormatRow key={format.key} format={format} />)}
      </section>}
      {!rows.length && <p className='open-with-empty' role='status'>{t('settings:openWith.noMatch')}</p>}
    </div>
  );
}
