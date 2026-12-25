import type { spec, ItemCreateType } from '../../shared';
import type { ArtisItem, ArtisItemType } from '../item';
import type { HistoryOperation } from '../history/types';
import type { ArtisData } from './page';
import type { AnyArtisErrorInfo } from '../quality/error-monitor/types';
import type { ResourceErrorDetails } from './resource-error';

/** The Artis warning event data for degrading exceptions. */
export type ArtisWarningEventInfo = {
  /** warning: Scene identifier, enumerated by source: 'zero-size-fallback' | 'viewport-resize-skipped' | ... */
  code: string;
  /** Human-readable description */
  message: string;
  /** id of related elements (fill with id if available, otherwise leave empty) */
  itemId?: string;
  /** Pass the original input snapshot, using the actual parameter names for each operation. */
  params?: Record<string, unknown>;
  /** The executed/confirmed result data (warning: effective after the actual state) */
  result?: Record<string, unknown>;
  /** Timestamp. */
  timestamp: number;
}

/** Text font resource loading failure provides a fallback context to the host. */
export type FontLoadFailedEventInfo = ResourceErrorDetails & {
  /** Need to restore the ID of the text element with the font. */
  itemId: string;
  /** The font name used for element persistence. */
  fontFamily: string;
  /** The original font address that caused the failure to load. */
  fontUrl: string;
  /** The current text content of the element when the failure callback occurs, to be used by the host for dynamically requesting a subset of the font. */
  text: string;
  /** The reason for the font loading failure. */
  error: Error;
}

/** Error state callback information for resource failure during element creation phase. */
export type ItemErrorCreateEventInfo = ResourceErrorDetails & {
  /** The ID of the failed element. */
  id: string;
  /** Type of the failed element. */
  type: ArtisItem['type'];
  /** The normalized error. */
  error: Error;
  /** The actual error message displayed when it fails. */
  errorText: string;
  /** The source of the failure handler; the specific type of the element is provided by `type`. */
  source: 'resource-load' | 'asset-import';
  /** The ID of the command that triggered the failure. */
  commandId?: string;
}

/** Public event contract shared by all Artis variants. */
export type BaseArtisEvents = {
  /** Event parameters list. */
  'artis.init': [];
  /** Event parameters list. */
  'artis.ready': [];
  /** Event parameters list. */
  'artis.dispose': [];
  /** Event parameters list. */
  'scene.loaded': [];
  /** Event parameters list. */
  'renderer.contextlost': [];
  /** Event parameters list. */
  'renderer.contextrestored': [info: { syncFailures: string[] }];
  /** Event parameters list. */
  'recovery.rebuilding': [info: { attempt: number }];
  /** Event parameters list. */
  'recovery.failed': [info: { reason: string }];
  /** Event parameters list. */
  'scene.datachange': [pageData: ArtisData];
  /** Event parameters list. */
  'selection.change': [ids: string[]];
  /** Event parameters list. */
  'selection.preselectchange': [id: string | undefined];
  /** Event parameters list. */
  'loading.change': [ids: string[]];
  /** Event parameters list. */
  'item.propertychange': [info: { id: string; propertyKeys: string[] }];
  /** Event parameters list. */
  'view.transform': [transform: { zoom: number; translation: [number, number] }];
  /** Event parameters list. */
  'item.dragstart': [type: string];
  /** Event parameters list. */
  'item.drag': [type: string];
  /** Event parameters list. */
  'item.dragend': [type: string];
  /** Event parameters list. */
  'item.create': [info: { type: ItemCreateType; position: spec.vec2; id: string; width?: number }];
  /** Shape or Pen interaction is complete. */
  'item.geometryCreate': [info: { type: ArtisItemType.SHAPE | ArtisItemType.PEN; position: spec.vec2; id: string; width: number }];
  /** Event parameters list. */
  'item.errorCreate': [info: ItemErrorCreateEventInfo];
  /** Event parameters list. */
  'video.play': [info: { id: string; time: number }];
  /** Event parameters list. */
  'spritetext.click': [info: { id: string; index: number; text: string } | undefined];
  /** Event parameters list. */
  'history.change': [operation: HistoryOperation];
  /** fontFamily is the persistent business font name for the element, and it does not expose ArtisFont-* runtime aliases. */
  'text.input': [info: { itemId: string; text: string; fontFamily: string }];
  /** The font loading failed; the host should restore the font by calling the `item.setFontFamily` command after pulling resources. */
  'font.loadfailed': [info: FontLoadFailedEventInfo];
  /** Failure scenario: Load snapshot of the scenario + Last 5 Command Logs (AnyArtisErrorInfo) */
  'artis.error': [info: AnyArtisErrorInfo];
  /** Degradable scenario: Load is a Generalized ArtisWarningEventInfo (code + params + result) */
  'artis.warning': [info: ArtisWarningEventInfo];
}
