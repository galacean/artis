import { appPath } from '../../shared/app-path';

type KimiIconProps = {
  className?: string;
}

export function KimiIcon ({ className }: KimiIconProps): React.JSX.Element {
  return <img className={className} src={appPath('agent-icons/kimi.svg')} alt='' aria-hidden draggable={false} />;
}
