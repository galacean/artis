import { extensions } from '../../shared/extensions';
import { Icon } from '../../components/icon';
import { Checkbox } from '../../components/ui';
import { designMessages } from './model/design-messages';
import './ui-quality-report.css';

export const UIQualityReport = extensions?.components.createQualityReport({ ...designMessages, Icon, Checkbox });
