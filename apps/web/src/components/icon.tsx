import type { ReactNode, SVGProps } from 'react';
import { REMIX_ICON_PATHS } from './remix-icon-paths';
import type { RemixGlyphName } from './remix-icon-paths';

export type IconName =
  | 'move' | 'hand' | 'frame' | 'text' | 'pen' | 'shape' | 'image-generate' | 'image-expand'
  | 'video-generate' | 'effect-generate' | 'upload' | 'duplicate' | 'group' | 'ungroup'
  | 'trash' | 'align-left' | 'align-right' | 'align-top' | 'align-bottom'
  | 'align-h-center' | 'align-v-center' | 'dist-h-space' | 'dist-v-space' | 'auto-layout'
  | 'fit-all' | 'fit-selected' | 'zoom-in' | 'zoom-out' | 'undo'
  | 'redo' | 'info' | 'download' | 'add-chat' | 'plus' | 'minus'
  | 'layer-up' | 'layer-down' | 'layer-front' | 'layer-back'
  | 'close' | 'check' | 'check-circle' | 'close-circle' | 'exclamation'
  | 'info-circle' | 'clock' | 'field-time' | 'pause-circle' | 'spinner'
  | 'chevron-down' | 'chevron-up' | 'chevron-right' | 'arrow-left' | 'eye' | 'eye-off' | 'copy'
  | 'reload' | 'settings' | 'send' | 'stop' | 'attach'
  | 'appstore' | 'picture' | 'video' | 'audio' | 'swatchbook'
  | 'sliders' | 'bulb' | 'comment' | 'code' | 'api'
  | 'cloud-server' | 'border' | 'unordered-list' | 'home' | 'history'
  | 'link-out' | 'export' | 'paste' | 'lock' | 'unlock' | 'play-circle' | 'edit'
  | 'robot' | 'search' | 'thunderbolt' | 'tool' | 'user'
  | 'desktop' | 'smartphone'
  | 'inbox'
  | 'more-horizontal'
  | 'crop'
  | 'layers'
  | 'zip' | 'frame-auto-layout' | 'frame-free-layout' | 'text-align-left' | 'text-align-center'
  | 'text-align-right' | 'color-ring' | 'text-settings'

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name' | 'stroke'> {
  name: IconName;
  size?: number | string;
  /** Only applies to stroke-fallback glyphs. Defaults to 1.6 to match Remix line style. */
  stroke?: number;
}

/**
 * Business name → Remix Icon glyph name. When a glyph exists in
 * `remix-icon-paths.ts`, the high-resolution Remix path is rendered as
 * `<svg fill="currentColor"><path d={data} /></svg>`. Names omitted here fall
 * through to the hand-drawn stroke fallback in {@link renderStrokeFallback}.
 */
const remixIcon: Partial<Record<IconName, RemixGlyphName>> = {
  desktop: 'computer-line',
  smartphone: 'smartphone-line',
  frame: 'artboard-2-line',
  text: 'font-size-2',
  upload: 'upload-2-line',
  duplicate: 'file-copy-line',
  trash: 'delete-bin-line',
  'align-left': 'align-item-left-line',
  'align-right': 'align-item-right-line',
  'align-top': 'align-item-top-line',
  'align-bottom': 'align-item-bottom-line',
  'auto-layout': 'layout-grid-line',
  'fit-all': 'fullscreen-line',
  'fit-selected': 'focus-3-line',
  'zoom-in': 'zoom-in-line',
  'zoom-out': 'zoom-out-line',
  undo: 'arrow-go-back-line',
  redo: 'arrow-go-forward-line',
  'layer-up': 'arrow-up-line',
  'layer-down': 'arrow-down-line',
  'layer-front': 'arrow-up-double-line',
  'layer-back': 'arrow-down-double-line',
  info: 'information-line',
  'info-circle': 'information-line',
  download: 'download-2-line',
  plus: 'add-line',
  minus: 'subtract-line',
  close: 'close-line',
  check: 'check-line',
  'check-circle': 'checkbox-circle-line',
  'close-circle': 'close-circle-line',
  exclamation: 'error-warning-line',
  clock: 'time-line',
  'field-time': 'timer-line',
  'pause-circle': 'pause-circle-line',
  spinner: 'loader-4-line',
  'chevron-down': 'arrow-down-s-line',
  'chevron-up': 'arrow-up-s-line',
  copy: 'file-copy-line',
  reload: 'refresh-line',
  settings: 'settings-3-line',
  send: 'send-plane-2-line',
  attach: 'attachment-2',
  appstore: 'apps-2-line',
  picture: 'image-line',
  video: 'video-line',
  audio: 'volume-up-line',
  swatchbook: 'artboard-line',
  sliders: 'equalizer-line',
  bulb: 'lightbulb-line',
  comment: 'chat-1-line',
  'add-chat': 'at-line',
  code: 'code-line',
  api: 'plug-2-line',
  'cloud-server': 'cloud-line',
  border: 'checkbox-blank-line',
  'unordered-list': 'list-check-3',
  home: 'home-5-line',
  history: 'history-line',
  'link-out': 'external-link-line',
  'chevron-right': 'arrow-right-s-line',
  paste: 'clipboard-line',
  lock: 'lock-line',
  'play-circle': 'play-circle-line',
  robot: 'robot-line',
  search: 'search-line',
  thunderbolt: 'flashlight-line',
  tool: 'tools-line',
  user: 'user-line',
  inbox: 'inbox-line',
  'more-horizontal': 'more-line',
  crop: 'crop-line',
  eye: 'eye-line',
  'eye-off': 'eye-off-line',
};

const SPINNER_CLASS = 'ix-icon-spin';

function baseClass (name: IconName, className?: string): string {
  const spinner = name === 'spinner' ? ` ${SPINNER_CLASS}` : '';
  const extra = className ? ` ${className}` : '';

  return `ix-icon${spinner}${extra}`;
}

export function Icon ({ name, size = 16, stroke = 1.6, className, ...rest }: IconProps): ReactNode {
  const glyph = remixIcon[name];

  if (glyph) {
    const path = REMIX_ICON_PATHS[glyph];

    if (path) {
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden
          focusable={false}
          className={baseClass(name, className)}
          {...rest}
        >
          <path d={path} />
        </svg>
      );
    }
  }

  return renderStrokeFallback(name, size, stroke, rest, className);
}

function strokeCommon (size: number | string, stroke: number, className: string, rest: Omit<IconProps, 'name' | 'size' | 'stroke' | 'className'>): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: stroke,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    className,
    ...rest,
  };
}

function renderStrokeFallback (
  name: IconName,
  size: number | string,
  stroke: number,
  rest: Omit<IconProps, 'name' | 'size' | 'stroke' | 'className'>,
  className?: string,
): ReactNode {
  const cn = baseClass(name, className);
  const common = strokeCommon(size, stroke, cn, rest);

  switch (name) {
    // Match the Pen and Shape icons in the effects-runtime 2D Gizmo demo.
    case 'pen':
      return (
        <svg {...common}>
          <path d='M4 20l4.8-1.2L19 8.6a2.2 2.2 0 0 0-3.1-3.1L5.7 16.7zM14.5 7.5l2 2M4 20l1.2-4.8' />
        </svg>
      );
    case 'shape':
      return (
        <svg {...common}>
          <path d='M5 5h14v14H5zM5 12h14M12 5v14' />
        </svg>
      );
    case 'arrow-left':
      return (
        <svg {...common}>
          <path d='M19 12H5' />
          <path d='m12 19-7-7 7-7' />
        </svg>
      );
    case 'edit':
      return (
        <svg {...common}>
          <path d='m14 5 5 5' />
          <path d='M4 20h4l11-11a2.1 2.1 0 0 0-4-4L4 16v4Z' />
        </svg>
      );
    case 'zip':
      return (
        <svg {...common}>
          <path d='M6 3h8l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z' />
          <path d='M14 3v5h4' />
          <path d='M10 8v1m0 2v1m0 2v1m0 2v1' />
          <path d='M9 11h2v2H9z' />
        </svg>
      );
    case 'export':
      return (
        <svg {...common}>
          <path d='M14 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8' />
          <path d='M10 12h10' />
          <path d='m16 8 4 4-4 4' />
        </svg>
      );
    // `hand` (pan tool): Remix ships `hand-coin-line` (coin‑holding hand, wrong
    // semantics). The grab-hand path below follows Lucide's `hand` shape.
    case 'hand':
      return (
        <svg {...common}>
          <path d="M5.5 13v-1.5a1.5 1.5 0 0 1 3 0V13" />
          <path d="M8.7 12V6.7a1.5 1.5 0 0 1 3 0V12" />
          <path d="M11.4 12V4.7a1.5 1.5 0 0 1 3 0V12" />
          <path d="M14.4 12V5.7a1.5 1.5 0 0 1 3 0V12" />
          <path d="M5 14a7 7 0 0 0 14 0V12" />
        </svg>
      );
    // `group` / `ungroup`: follow the reference icon set's glyphs `icon-chuangjianchengzu` /
    // `icon-quxiaochuangjianchengzu` — a solid angular frame with 3 inner squares
    // = "Create group", a dashed-by-segment frame = "Ungroup". Render in the original
    // 1024×1024 coordinate space to avoid re-authoring scaled paths.
    case 'group':
      return (
        <svg width={size} height={size} viewBox="0 0 1024 1024" fill="currentColor" aria-hidden focusable={false} className={cn} {...rest}>
          <path d="M204.8 921.6H102.4v-102.4h51.2V204.8H102.4V102.4h102.4v51.2h614.4V102.4h102.4v102.4h-51.2v614.4h51.2v102.4h-102.4v-51.2H204.8v51.2zM819.2 204.8H204.8v614.4h614.4V204.8z" />
          <path d="M307.2 358.4m51.2 0l0 0q51.2 0 51.2 51.2l0 204.8q0 51.2-51.2 51.2l0 0q-51.2 0-51.2-51.2l0-204.8q0 51.2 51.2-51.2Z" />
          <path d="M460.8 358.4m51.2 0l0 0q51.2 0 51.2 51.2l0 204.8q0 51.2-51.2 51.2l0 0q-51.2 0-51.2-51.2l0-204.8q0 51.2 51.2-51.2Z" />
          <path d="M614.4 358.4m51.2 0l0 0q51.2 0 51.2 51.2l0 204.8q0 51.2-51.2 51.2l0 0q-51.2 0-51.2-51.2l0-204.8q0 51.2 51.2-51.2Z" />
        </svg>
      );
    case 'ungroup':
      return (
        <svg width={size} height={size} viewBox="0 0 1024 1024" fill="currentColor" aria-hidden focusable={false} className={cn} {...rest}>
          <path d="M307.2 358.4m51.2 0l0 0q51.2 0 51.2 51.2l0 204.8q0 51.2-51.2 51.2l0 0q-51.2 0-51.2-51.2l0-204.8q0 51.2 51.2-51.2Z" />
          <path d="M460.8 358.4m51.2 0l0 0q51.2 0 51.2 51.2l0 204.8q0 51.2-51.2 51.2l0 0q-51.2 0-51.2-51.2l0-204.8q0 51.2 51.2-51.2Z" />
          <path d="M614.4 358.4m51.2 0l0 0q51.2 0 51.2 51.2l0 204.8q0 51.2-51.2 51.2l0 0q-51.2 0-51.2-51.2l0-204.8q0 51.2 51.2-51.2Z" />
          <path d="M153.6 128h76.8v51.2H153.6a25.6 25.6 0 0 1 0-51.2z" />
          <path d="M179.2 153.6v76.8h-51.2V153.6a25.6 25.6 0 0 1 51.2 0zM896 153.6v76.8h-51.2V153.6a25.6 25.6 0 1 1 51.2 0zM281.6 128h51.2v51.2h-51.2zM128 281.6h51.2v51.2h-51.2zM128 384h51.2v51.2h-51.2zM128 486.4h51.2v51.2h-51.2zM128 588.8h51.2v51.2h-51.2zM128 691.2h51.2v51.2h-51.2zM844.8 384h51.2v51.2h-51.2zM844.8 486.4h51.2v51.2h-51.2zM844.8 588.8h51.2v51.2h-51.2zM844.8 281.6h51.2v51.2h-51.2zM844.8 691.2h51.2v51.2h-51.2zM691.2 128h51.2v51.2h-51.2zM588.8 128h51.2v51.2h-51.2zM486.4 128h51.2v51.2h-51.2zM384 128h51.2v51.2h-51.2z" />
          <path d="M793.6 128H870.4a25.6 25.6 0 1 1 0 51.2h-76.8v-51.2zM870.4 896h-76.8v-51.2H870.4a25.6 25.6 0 0 1 0 51.2z" />
          <path d="M844.8 870.4v-76.8h51.2V870.4a25.6 25.6 0 0 1-51.2 0zM128 870.4v-76.8h51.2V870.4a25.6 25.6 0 1 1-51.2 0zM640 896h-51.2v-51.2h51.2zM742.4 896h-51.2v-51.2h51.2zM332.8 896h-51.2v-51.2h51.2zM435.2 896h-51.2v-51.2h51.2zM537.6 896h-51.2v-51.2h51.2z" />
          <path d="M230.4 896H153.6a25.6 25.6 0 1 1 0-51.2h76.8v51.2z" />
        </svg>
      );
    // `align-h-center`: drawn as a horizontal bar bisected by a vertical
    // centerline. Remix's `align-center-v-line` is named ambiguously (v denotes
    // the axis, opposite of "horizontal").
    case 'align-h-center':
      return (
        <svg {...common}>
          <path d="M4 9h16v6h-16z" />
          <path d="M12 3v18" />
        </svg>
      );
    case 'align-v-center':
      return (
        <svg {...common}>
          <path d="M9 4h6v16h-6z" />
          <path d="M3 12h18" />
        </svg>
      );
    // `dist-h-space` / `dist-v-space`: Remix ships no "distribute evenly"
    // glyph. Two datum bars with a bidirectional arrow communicate even spacing.
    case 'dist-h-space':
      return (
        <svg {...common}>
          <path d="M3 4h4v16h-4z" />
          <path d="M17 4h4v16h-4z" />
          <path d="M7 12h10" />
          <path d="M8.6 10L7 12l1.6 2" />
          <path d="M15.4 10L17 12l-1.6 2" />
        </svg>
      );
    case 'dist-v-space':
      return (
        <svg {...common}>
          <path d="M3 3h16v4h-16z" />
          <path d="M3 17h16v4h-16z" />
          <path d="M12 7v10" />
          <path d="M10 8.6L12 7l2 1.6" />
          <path d="M10 15.4L12 17l2-1.6" />
        </svg>
      );
    // `stop`: paired with `send` (Remix's paper plane). A bold filled square
    // clearly interrupts while the send icon continues.
    case 'stop':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable={false} className={cn} {...rest}>
          <path d="M9 7h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" />
        </svg>
      );
    // `move` (select tool): Remix's `cursor-line`/`cursor-fill` arrows render
    // as awkward filled blobs at 16px. This Lucide `mouse-pointer` outline
    // matches the thin-stroke style used by the reference icon library.
    case 'move':
      return (
        <svg {...common}>
          <path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.584 6.13a.5.5 0 0 1-.947.061z" />
        </svg>
      );
    // `frame-auto-layout` (Frame auto layout): equal-width 2×2 solid squares. Hand-drawn solid subpaths
    // contrast with the scattered outlined squares of `frame-free-layout`, avoiding an extra Remix glyph.
    case 'frame-auto-layout':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable={false} className={cn} {...rest}>
          <path d="M3 3h8v8h-8zM13 3h8v8h-8zM3 13h8v8h-8zM13 13h8v8h-8z" />
        </svg>
      );
    // `frame-free-layout` (Frame free layout): 3 scattered outlined squares indicating unconstrained positions.
    case 'frame-free-layout':
      return (
        <svg {...common}>
          <path d="M3 4h8v8h-8z" />
          <path d="M13 6h8v8h-8z" />
          <path d="M6 13h8v8h-8z" />
        </svg>
      );
    case 'text-settings':
      return (
        <svg {...common}>
          <path d='M3 5h11M8.5 5v14M5.5 19h6' />
          <path d='M15 9h6M15 14h6M17 7v4M19 12v4' />
        </svg>
      );
    // Horizontal text alignment, distinct from item alignment.
    case 'text-align-left':
      return (
        <svg {...common}>
          <path d="M3 5H21" />
          <path d="M3 12H14" />
          <path d="M3 19H18" />
        </svg>
      );
    case 'text-align-center':
      return (
        <svg {...common}>
          <path d="M3 5H21" />
          <path d="M6 12H18" />
          <path d="M5 19H19" />
        </svg>
      );
    case 'text-align-right':
      return (
        <svg {...common}>
          <path d="M3 5H21" />
          <path d="M10 12H21" />
          <path d="M6 19H21" />
        </svg>
      );
    // `color-ring`: a small square outline for the color picker / stroke preview; the outer ring encloses the color swatch.
    case 'color-ring':
      return (
        <svg {...common}>
          <path d="M3 3H21V21H3Z" />
        </svg>
      );
    // `layers`: stacked planes communicate the element hierarchy panel.
    case 'layers':
      return (
        <svg {...common}>
          <path d='m12 3 9 4.5-9 4.5-9-4.5L12 3Z' />
          <path d='m3 12 9 4.5 9-4.5' />
          <path d='m3 16.5 9 4.5 9-4.5' />
        </svg>
      );
    // `image-generate` / `video-generate` / `effect-generate`: the three resource entries in the canvas "+ Upload" menu
    // use outlines (like `hand` / `move` / `frame-free-layout`) instead of
    // Remix fills for a consistent appearance. Each icon represents only its resource type; the menu
    // text conveys the upload action.
    case 'image-generate':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="9" cy="9" r="2" />
          <path d="m21 15-3.087-3.087a2 2 0 0 0-2.828 0L6 21" />
        </svg>
      );
    // `image-expand`: the canvas version of designer's `icon-kuotu1` glyph.
    // Keep its 1024×1024 source viewBox so the rounded image frame and the two
    // outward corner marks retain the same proportions at toolbar size.
    case 'image-expand':
      return (
        <svg width={size} height={size} viewBox="0 0 1024 1024" fill="currentColor" aria-hidden focusable={false} className={cn} {...rest}>
          <path d="M819.2 153.6a102.4 102.4 0 0 1 102.4 102.4v563.2a102.4 102.4 0 0 1-102.4 102.4H256a102.4 102.4 0 0 1-102.4-102.4V256a102.4 102.4 0 0 1 102.4-102.4h563.2z m0 51.2H256a51.2 51.2 0 0 0-51.2 51.2v563.2a51.2 51.2 0 0 0 51.2 51.2h563.2a51.2 51.2 0 0 0 51.2-51.2V256a51.2 51.2 0 0 0-51.2-51.2z" />
          <path d="M794.2656 614.4v153.6512a25.6 25.6 0 0 1-25.6 25.6H614.912v-51.2h128.0512V614.4h51.2zM282.1632 460.8512v-153.6a25.6 25.6 0 0 1 25.6-25.6h153.7024v51.2H333.4144V460.8h-51.2z" />
        </svg>
      );
    case 'video-generate':
      return (
        <svg {...common}>
          <rect x="2" y="6" width="14" height="12" rx="2" />
          <path d="m22 8-6 4 6 4V8Z" />
        </svg>
      );
    case 'effect-generate':
      return (
        <svg {...common}>
          <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
          <path d="M5 3v4" />
          <path d="M3 5h4" />
          <path d="M19 17v4" />
          <path d="M17 19h4" />
        </svg>
      );
    // `unlock`: the open-lock counterpart to `lock` (Remix filled closed lock), used by the export dialog aspect-ratio lock toggle.
    // The curved shackle is raised and disconnected (with a gap on the right), clearly indicating an unlocked open padlock.
    case 'unlock':
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 7.5-1.7" />
          <path d="M12 15.5v2.5" />
        </svg>
      );
    default:
      return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable={false} className={cn} {...rest} />;
  }
}
