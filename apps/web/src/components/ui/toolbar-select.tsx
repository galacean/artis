import { UISelect } from './ui-select';
import type { UISelectOption, UISelectProps } from './ui-select';

export type ToolbarSelectOption = UISelectOption

export type ToolbarSelectProps = Omit<UISelectProps, 'variant' | 'size' | 'id' | 'ariaLabelledBy'>

/** Compact toolbar dropdown: extends UISelect with a fixed toolbar appearance and caller-provided options. */
export function ToolbarSelect (props: ToolbarSelectProps): React.JSX.Element {
  return <UISelect {...props} variant='toolbar' />;
}
