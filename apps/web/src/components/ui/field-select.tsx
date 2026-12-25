import { UISelect } from './ui-select';
import type { UISelectProps } from './ui-select';

export type FieldSelectProps = Omit<UISelectProps, 'variant'>

/** Form field dropdown: a borderless filled pill spanning the full width, for settings and forms. */
export function FieldSelect (props: FieldSelectProps): React.JSX.Element {
  return <UISelect {...props} variant='field' />;
}
