import { appPath } from '../../shared/app-path';

type DeepSeekIconProps = {
  className?: string;
}

export function DeepSeekIcon ({ className }: DeepSeekIconProps): React.JSX.Element {
  return <img className={className} src={appPath('agent-icons/deepseek.svg')} alt='' aria-hidden draggable={false} />;
}
