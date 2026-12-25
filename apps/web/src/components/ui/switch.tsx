export type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
  id?: string;
  size?: 'sm' | 'xs';
}

/** Switch: a role='switch' button replacing a native checkbox. */
export function Switch ({ checked, onChange, ariaLabel, disabled = false, id, size }: SwitchProps): React.JSX.Element {
  return (
    <button
      type='button'
      id={id}
      role='switch'
      className={`ui-switch${size ? ` ui-switch--${size}` : ''}${checked ? ' is-on' : ''}`}
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className='ui-switch-thumb' aria-hidden='true' />
    </button>
  );
}
