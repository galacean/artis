import { useState } from 'react';
import { Icon } from '../../components/icon';
import type { agentIcon } from '../settings/runtime-options';

export type AgentIconName = ReturnType<typeof agentIcon>;

export function AgentIcon ({ icon, className }: { icon: AgentIconName; className?: string }): React.JSX.Element {
  const [failed, setFailed] = useState<string>();

  if (icon !== 'remote' && icon !== 'agent' && icon !== failed) {
    return <img className={className} src={icon} width={24} height={24} alt='' aria-hidden draggable={false} referrerPolicy='no-referrer' onError={() => setFailed(icon)} />;
  }

  return <Icon name={icon === 'remote' ? 'cloud-server' : 'code'} className={className} />;
}
