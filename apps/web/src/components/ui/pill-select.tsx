import { UISelect } from './ui-select';
import type { UISelectProps } from './ui-select';

export type PillSelectProps = Omit<UISelectProps, 'variant'>

/** Pill dropdown: a rounded filled trigger for dialog toolbars and home page selectors (task type, runtime, etc.). */
export function PillSelect (props: PillSelectProps): React.JSX.Element {
  return <UISelect {...props} variant='pill' />;
}
