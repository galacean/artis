import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { MAX_ANNOTATIONS, MAX_NOTE_LENGTH, type AnnotationPoint as Point } from '@galacean/artis-app-protocol';
import { AnnotationControls, AnnotationSummary } from './controls';
import { Icon } from '../../components/icon';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { frozenImage } from './frames';
import { bounds, positions, project, rectangle, type Scene } from './geometry';
import { useAnnotations } from './session';
import './annotations.css';

type Session = NonNullable<ReturnType<typeof useAnnotations>>;
type Gesture = { pointer: number; start: Point; pan: boolean };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const startPoint = (e: PointerEvent<HTMLDivElement>): Point => {
  const r = e.currentTarget.getBoundingClientRect();

  return [clamp(e.clientX - r.left, 0, r.width), clamp(e.clientY - r.top, 0, r.height)];
};

function Outline({ points, kind }: { points: Point[]; kind: string }) {
  if (points.length !== 4) { return null; }

  return <svg className={'annotation-outline ' + kind} aria-hidden='true'><polygon points={points.map(p => p.join(',')).join(' ')} /></svg>;
}

function Editor({ session, scene }: { session: Session; scene: Scene }) {
  const { editor, notes, save, move, cancel, edit } = session;
  const box = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const note = editor!.note;
  const index = notes.findIndex(n => n.id === note.id);
  const stale = session.stale(scene, note);
  const points = positions(scene, note);
  const area = points.length ? bounds(points) : undefined;
  const label = t('chat:mark.tool') + ' ' + (index < 0 ? notes.length + 1 : index + 1);

  useLayoutEffect(() => {
    const node = box.current;
    const parent = node?.parentElement;

    if (!node || !parent) { return; }
    const position = () => {
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      const x = area?.x ?? width / 2;
      const y = area?.y ?? height / 2;
      const right = x + (area?.width ?? 0) + 20;
      const bottom = y + (area?.height ?? 0) + 20;
      const left = x - node.offsetWidth - 20;
      const top = y - node.offsetHeight - 20;
      const fitsRight = right + node.offsetWidth <= width - 8;
      const fitsBelow = bottom + node.offsetHeight <= height - 8;
      const horizontal = fitsRight || left >= 8;

      node.style.left = clamp(fitsRight ? right : horizontal ? left : x, 8, width - node.offsetWidth - 8) + 'px';
      node.style.top = clamp(fitsBelow ? bottom : top >= 8 ? top : horizontal ? y : bottom, 8, height - node.offsetHeight - 8) + 'px';
    };
    const observer = new ResizeObserver(position);

    position();
    observer.observe(parent);
    observer.observe(node);

    return () => observer.disconnect();
  }, [area]);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, [note.id]);

  return <form className='annotation-editor' ref={box} aria-label={label} onSubmit={e => {
    e.preventDefault();
    if (!stale && !editor?.picking) { save(); }
  }}>
    <header><strong>{label}</strong>
      <button type='button' onClick={move} className='text-link'>{t('chat:mark.relocate')}</button>
    </header>
    {note.label && <span className='annotation-target' dir='auto'>{note.label}</span>}
    {note.subject && <AnnotationSummary note={note} editing={!!editor?.selection?.alive()} />}
    {!stale && <AnnotationControls session={session} />}
    {stale && <div role='alert'>{t('chat:mark.stale')}</div>}
    <textarea ref={field} maxLength={MAX_NOTE_LENGTH} rows={3} value={note.text} dir='auto'
      aria-label={t('chat:mark.placeholder')} placeholder={t('chat:mark.placeholder')}
      onChange={e => edit(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          if (!stale && !editor?.picking) { save(); }
        }
      }} />
    <footer>
      <button type='button' className='secondary-button' onClick={cancel}>{t('chat:mark.cancel')}</button>
      <button type='submit' className='primary-button' disabled={stale || editor?.picking || !note.text.trim()}>{index < 0 ? t('chat:mark.add') : t('chat:mark.save')}</button>
    </footer>
  </form>;
}

export function AnnotationLayer() {
  const session = useAnnotations();

  useLocale();
  if (!session?.active) { return null; }

  return <Surface key={session.key} session={session} />;
}

function Surface({ session }: { session: Session }) {
  const { notes, editor, sending, canvas, mark, enter, leave } = session;
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<Gesture | undefined>(undefined);
  const [outline, setOutline] = useState<Point[]>([]);
  const [hovered, hover] = useState<string>();
  const scene = useMemo(() => canvas.annotationScene(), [canvas]);
  const full = notes.length >= MAX_ANNOTATIONS && !editor;
  const disabled = sending || !!editor && !editor.moving;

  useEffect(() => {
    if (!editor || editor.moving) { layer.current?.focus({ preventScroll: true }); }
  }, [editor]);
  useEffect(() => {
    const node = layer.current;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { canvas.zoomBy(-e.deltaY * 0.01); } else { canvas.panBy(-e.deltaX, -e.deltaY); }
    };

    node?.addEventListener('wheel', wheel, { passive: false });

    return () => node?.removeEventListener('wheel', wheel);
  }, [canvas]);
  if (!scene) { return null; }
  const current = editor && !notes.some(n => n.id === editor.note.id) ? [...notes, editor.note] : notes;
  const reviewing = editor && !editor.selection?.apply && !editor.moving && !session.stale(scene, editor.note) ? editor.note.frames : undefined;
  const endDrag = () => { drag.current = undefined; setOutline([]); };

  return <>
    <div className='annotation-layer' ref={layer} role='group' aria-label={t('chat:mark.tool')} tabIndex={0}
      onContextMenu={e => e.preventDefault()}
      onKeyDown={e => {
        if (e.key === 'Enter' && !disabled && !full && e.target === e.currentTarget) {
          mark(scene, [[e.currentTarget.clientWidth / 2, e.currentTarget.clientHeight / 2]]);
        }
      }}
      onPointerDown={e => {
        if (disabled || !e.isPrimary || e.button > 1 || (e.target as HTMLElement).closest('button')) { return; }
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { pointer: e.pointerId, start: startPoint(e), pan: e.button === 1 };
        hover(undefined);
        e.preventDefault();
      }}
      onPointerMove={e => {
        const point = startPoint(e);
        const gesture = drag.current;

        if (!gesture) {
 hover(!disabled && !full ? scene.hit(point)[0] : undefined);

 return;
}
        if (gesture.pointer !== e.pointerId) { return; }
        if (gesture.pan) {
          canvas.panBy(point[0] - gesture.start[0], point[1] - gesture.start[1]);
          gesture.start = point;
        } else if (!full) { setOutline(rectangle(gesture.start, point)); }
      }}
      onPointerLeave={() => hover(undefined)}
      onPointerCancel={endDrag} onLostPointerCapture={endDrag}
      onPointerUp={e => {
        const gesture = drag.current;

        if (!gesture || gesture.pointer !== e.pointerId) { return; }
        endDrag();
        if (gesture.pan || disabled || full) { return; }
        const end = startPoint(e);
        const [x, y] = gesture.start;

        mark(scene, Math.hypot(x - end[0], y - end[1]) < 5 ? [gesture.start] : rectangle(gesture.start, end));
      }}>
      {reviewing?.map(frame => {
        const image = frozenImage(frame);
        const target = scene.targets.get(frame.id);

        if (!image || !target) { return null; }
        const [a, b, , d] = target.box;
        const matrix = [b[0] - a[0], b[1] - a[1], d[0] - a[0], d[1] - a[1], ...a];

        return <svg key={frame.id} className='annotation-snapshot' aria-hidden='true'>
          <image href={image} width={1} height={1} preserveAspectRatio='none' transform={`matrix(${matrix.join(' ')})`} />
        </svg>;
      })}
      {hovered && !editor && <Outline points={scene.targets.get(hovered)?.box ?? []} kind='hover' />}
      {current.map((saved, i) => {
        const editing = saved.id === editor?.note.id;
        const note = editing ? editor.note : saved;
        const points = positions(scene, note);
        const first = points[0];
        const region = note.subject?.rect;
        const owner = note.space === 'element' ? scene.targets.get(note.elementIds[0]) : undefined;
        const subject = owner && region && rectangle([region[0], region[1]],
          [region[0] + region[2], region[1] + region[3]]).map(point => project(owner.box, point));

        if (!first || editing && editor.moving) { return null; }
        if (!editing && reviewing?.some(frame => frozenImage(frame) && note.frames?.some(other =>
          other.id === frame.id && other.hash !== frame.hash))) { return null; }

        return <div className='annotation-marker' key={saved.id}>
          {editing && subject && <Outline points={subject} kind='hover' />}
          <Outline points={points} kind={editing ? 'editing' : ''} />
          <button type='button' className='annotation-pin' aria-label={t('chat:mark.tool') + ' ' + (i + 1)}
            style={{ left: first[0], top: first[1] }} onClick={() => enter(note)} disabled={!!editor || sending}>{i + 1}</button>
        </div>;
      })}
      <Outline points={outline} kind='editing' />
    </div>
    {editor && !editor.moving && <Editor session={session} scene={scene} />}
    <div className='annotation-hint' role='status'>
      <span>{full ? t('chat:mark.full') : editor?.moving ? t('chat:mark.relocate') : t('chat:mark.hint')}</span>
      <button type='button' className='icon-button' disabled={!!editor && !editor.moving} aria-label={t('chat:mark.exit')} data-tooltip={t('chat:mark.exit')} onClick={leave}><Icon name='close' /></button>
    </div>
  </>;
}
