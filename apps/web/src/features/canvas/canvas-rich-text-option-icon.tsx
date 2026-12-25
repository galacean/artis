/**
 * Dedicated graphical icons for rich-text layout options.
 */
import { Icon } from '../../components/icon';
import type { SettingsIcon } from './canvas-rich-text-options';

export function SettingsOptionIcon ({ name }: { name: SettingsIcon }): React.JSX.Element {
  if (name === 'text-align-left' || name === 'text-align-center' || name === 'text-align-right') {
    return <Icon name={name} size={16} stroke={2.2} />;
  }
  if (name === 'normal' || name === 'italic' || name === 'oblique') {
    return (
      <svg viewBox='0 0 24 24' aria-hidden='true' className='canvas-rich-text-option-icon'>
        <text x='12' y='18' textAnchor='middle' fontSize='20' fontFamily={name === 'italic' ? 'serif' : 'sans-serif'} fontStyle={name === 'normal' ? 'normal' : name}>a</text>
      </svg>
    );
  }

  return (
    <svg viewBox='0 0 24 24' aria-hidden='true' className='canvas-rich-text-option-icon' fill='none' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'>
      {name === 'top' && <path d='M4 4h16M12 19V7m-3 3 3-3 3 3' />}
      {name === 'middle' && <path d='M4 12h16M12 3v6m-2-2 2 2 2-2M12 21v-6m-2 2 2-2 2 2' />}
      {name === 'bottom' && <path d='M4 20h16M12 5v12m-3-3 3 3 3-3' />}
      {name === 'visible' && <><path d='M15 4v16' /><path d='M4 8h14M4 12h16M4 16h13' /></>}
      {name === 'fit' && <path d='M4 5v14M20 5v14M6.5 12h4m-2-2 2 2-2 2M17.5 12h-4m2-2-2 2 2 2' />}
      {name === 'clip' && <><path d='M17 4v16' /><path d='M4 8h13M4 12h13M4 16h9' /></>}
      {name === 'ellipsis' && <><path d='M4 8h15M4 12h10M4 16h5' /><path d='M12 16h.01M15.5 16h.01M19 16h.01' strokeWidth='2' /></>}
      {name === 'autoWidth' && <path d='M5 4v16M8 12h11m-4-4 4 4-4 4' />}
      {name === 'autoHeight' && <path d='M5 4v16M19 4v16M8 8h8M8 12h6M8 16h8' />}
      {name === 'fixed' && <><rect x='5' y='4' width='14' height='16' rx='1' /><path d='M8 8h8M8 12h8M8 16h5' /></>}
      {name === 'solid' && <path d='M4 12h16' />}
      {name === 'dotted' && <path d='M4 12h16' strokeDasharray='0.1 3.5' strokeWidth='2' />}
      {name === 'wavy' && <path d='M4 12c2-3 3-3 5 0s3 3 5 0 3-3 6 0' />}
    </svg>
  );
}
