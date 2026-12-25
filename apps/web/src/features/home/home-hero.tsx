import { productConfig } from 'virtual:product-config';
import { useState } from 'react';
import { ProductBrandImage } from '../../components/product-brand-image';
import type { ReactNode } from 'react';
import type { ModeContribution } from '../composer/task-types';
import { composerCatalog } from '../composer/task-types';
import { shipped, usePlugins } from '../../shared/plugins';
import { readTaskType } from './home-mode';
import { HomeComposer } from './home-composer';
import type { ExecutionControls } from '../composer';
import type { LaunchProject } from './use-launch-project';

type HomeHeroProps = {
  execution: ExecutionControls;
  canLaunch: boolean;
  unavailableReason?: string;
  launchProject: LaunchProject;
}

export function HomeHero (props: HomeHeroProps): React.JSX.Element {
  const [chosen, setChosen] = useState(readTaskType);
  const { catalog, settings } = usePlugins();
  const selected = composerCatalog(catalog).find(chosen).id;
  const render = (slots: Record<string, ModeContribution>) => <HomeComposer selectedMode={chosen} onModeChange={setChosen} slots={slots} {...props} />;
  // Keep the input mounted while the active mode changes.
  const withModes = shipped.flatMap(entry => entry.composerModes ?? []).reduceRight<(slots: Record<string, ModeContribution>) => ReactNode>(
    (next, { HomeMode, id }) => HomeMode
      ? slots => <HomeMode selected={selected} defaults={settings?.resolved[id]}>{slot => next({ ...slots, [id]: slot })}</HomeMode>
      : next, render,
  );

  return (
    <div className='home-hero'>
      <ProductBrandImage className='home-hero-logo' variant='logo' alt={productConfig.brand.name} />
      {withModes({})}
    </div>
  );
}
