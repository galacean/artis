import { createContext } from 'react';
import type { HtmlElementQuickEditPanelProps } from './html-element-quick-edit';

export const HtmlStyleValueContext = createContext<
  Pick<
    HtmlElementQuickEditPanelProps,
    | 'renderField'
    | 'getFieldOptions'
    | 'getStyleInspection'
    | 'onStyleTokenChange'
    | 'renderIcon'
    | 'getStyleTokenOptions'
    | 'renderStyleOptionIcon'
    | 'resolveFontStylesheetUrls'
  >
>({});
