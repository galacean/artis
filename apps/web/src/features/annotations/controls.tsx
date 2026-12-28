import type { CanvasAnnotation } from '@galacean/artis-app-protocol';
import { FieldSelect, Switch } from '../../components/ui';
import { translate as t } from '../../shared/i18n/react';
import { capturing } from './frames';
import type { useAnnotationSession } from './session';

export function AnnotationSummary({ note, editing = false }: { note: CanvasAnnotation; editing?: boolean }) {
  if (!note.subject) { return null; }
  const { label, role, metadata, id } = note.subject;

  return <span className='annotation-detail' dir='auto'>
    <span>{[label ?? id, role].filter(Boolean).join(' · ')}</span>
    {metadata && <span>{Object.entries(metadata).map(([key, value]) => key + ' ' + String(value)).join(' · ')}</span>}
    {!editing && note.controls?.map(change => <span key={change.id}>{change.label} {String(change.previous)} → {String(change.value)}</span>)}
  </span>;
}

export function AnnotationControls({ session }: { session: ReturnType<typeof useAnnotationSession> }) {
  const { editor, control, compare } = session;
  const selection = editor?.selection;

  if (!editor || !selection?.alive() || !selection.controls.length) { return null; }

  return <fieldset className='annotation-controls' disabled={!!editor.note.frames?.some(capturing)}>
    {selection.controls.map(spec => {
      const value = editor.note.controls?.find(item => item.id === spec.id)?.value ?? spec.currentValue;

      return <div className='annotation-control' key={spec.id}>
        <span>{spec.label}</span>
        {spec.type === 'select' && <FieldSelect className='annotation-select' ariaLabel={spec.label} value={String(value)}
          options={spec.options} onChange={next => control(spec.id, next)} />}
        {spec.type === 'toggle' && <Switch ariaLabel={spec.label} checked={value === true} onChange={next => control(spec.id, next)} size='xs' />}
        {spec.type === 'color' && <input aria-label={spec.label} type='color' value={String(value)}
          onChange={event => control(spec.id, event.target.value)} />}
        {spec.type === 'range' && <><input type='range' aria-label={spec.label} value={Number(value)}
          min={spec.min} max={spec.max} step={spec.step} onChange={event => control(spec.id, event.target.valueAsNumber)} />
          <output>{value}</output></>}
      </div>;
    })}
    {selection.apply && !!editor.note.controls?.length && <button type='button' className='text-link'
      onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); compare(true); }}
      onLostPointerCapture={() => compare(false)}
      onKeyDown={event => { if (event.key === ' ') { compare(true); } }}
      onKeyUp={() => compare(false)} onBlur={() => compare(false)}>{t('chat:mark.original')}</button>}
  </fieldset>;
}
