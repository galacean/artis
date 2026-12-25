import type { HtmlElementQuickEditPanelProps } from '@galacean/design-system-ui';
import type {
  ElementEditorMutation,
  ElementEditorSchema,
  ElementEditorSession,
  ElementMutationOptions,
} from '@galacean/design-system/element-editor';
import type { ComponentType, ReactElement, TextareaHTMLAttributes } from 'react';
import type { PPTNativeObjectValue } from '../element-editing/native-object';

interface PPTSvgInspectorBaseProps {
  /** The current selected SVG element, null when not selected. */
  element: Element | null;
  disabled?: boolean;
  transientClasses?: ElementMutationOptions['transientClasses'];
  /** Pass the generated revokable edits to the host for recording history. */
  onMutation?: (mutation: ElementEditorMutation) => void;
  /** Provide the current editing session to the host, allowing external controls to read and write fields. */
  onSession?: (session: ElementEditorSession) => void;
  onInteractionEnd?: () => void;
}

/** Properties received when the custom multi-line text control is accessed. */
export type PPTSvgInspectorTextAreaProps = Pick<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'disabled' | 'placeholder' | 'onChange' | 'onKeyDown' | 'onBlur'
> & {
  'aria-label': string;
  'aria-invalid'?: boolean;
  status?: 'error' | 'warning';
  'data-artis-style-draft': 'pending' | 'clean';
  autoSize: { minRows: number; maxRows: number };
};

/** Properties for image display and replacement behavior in custom checkers. */
export type PPTSvgInspectorImageProps = Pick<PPTSvgInspectorBaseProps, 'disabled' | 'transientClasses' | 'onMutation' | 'onInteractionEnd'> & {
  element: Element;
  onBusyChange: (busy: boolean) => void;
};

/** Specify the target and the callback for editing, and replace the image and text input components. */
export interface PPTSvgInspectorProps extends PPTSvgInspectorBaseProps {
  /** The unmodified baseline element, used for comparison and restoration of properties. */
  originalElement?: Element;
  onFontFamilyChange?: (value: string, session: ElementEditorSession) => void;
  fontLoading?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onPageResize?: (size: { width: number; height: number }) => Promise<void> | void;
  pageSizeLimits?: { min: number; max: number };
  /** Provide custom fields and bindings for the current element. */
  createElementSchema?: (element: Element) => ElementEditorSchema;
  pageSchema?: ElementEditorSchema;
  getPatternLabel?: (value: string) => string | undefined;
  QuickEditPanel?: ComponentType<HtmlElementQuickEditPanelProps>;
  TextArea?: ComponentType<PPTSvgInspectorTextAreaProps>;
  renderImageReplacement?: (props: PPTSvgInspectorImageProps) => ReactElement | null;
  /** Provide an independent interface for a protected native object. */
  renderNativeObject?: (object: PPTNativeObjectValue) => ReactElement | null;
}
