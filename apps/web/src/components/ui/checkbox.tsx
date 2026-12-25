import type { ComponentPropsWithRef } from 'react';
import './checkbox.css';

export type CheckboxProps = Omit<ComponentPropsWithRef<'input'>, 'type'> & {
  indeterminate?: boolean;
}

export function Checkbox ({ indeterminate = false, className, ref, ...inputProps }: CheckboxProps): React.JSX.Element {
  return <input
    {...inputProps}
    type='checkbox'
    className={`ui-checkbox${className ? ` ${className}` : ''}`}
    ref={input => {
      if (input) { input.indeterminate = indeterminate; }
      if (typeof ref === 'function') { return ref(input); }
      if (ref) { ref.current = input; }
    }}
  />;
}
