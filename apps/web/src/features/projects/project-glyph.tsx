import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { Icon } from '../../components/icon';
import { projectVisual } from './project-visual';

type ProjectGlyphProps = {
  project: Pick<ProjectRecord, 'id' | 'canvasSavedAt' | 'conversationCount'>;
  size?: 'sm' | 'lg';
}

/** Project color-swatch icon: derive hue from the id hash and change the icon with content state. */
export function ProjectGlyph ({ project, size = 'sm' }: ProjectGlyphProps): React.JSX.Element {
  const visual = projectVisual(project);

  return (
    <span className={`project-glyph project-glyph--${size} project-tone-${visual.tone}`} aria-hidden='true'>
      <Icon name={visual.icon} size={size === 'lg' ? 30 : 13} />
    </span>
  );
}
