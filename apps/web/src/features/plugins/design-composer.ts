import { createDesignClient } from '../../shared/api/design-client';
import { extensions } from '../../shared/extensions';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ToolbarIconMenu, ToolbarSelect } from '../../components/ui';
import './ui-design-controls.css';

export type { DesignSession } from '@galacean/artis-plugins/ui-design/components';

export const designComposer = extensions?.components.createDesignComposer({
  t, useLocale, Icon, ToolbarIconMenu, ToolbarSelect,
  getUIDesignSystems: signal => createDesignClient()!.getUIDesignSystems(signal),
});
