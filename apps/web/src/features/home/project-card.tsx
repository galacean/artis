import { useCallback, useRef, useState } from 'react';
import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { translate as t, displayProjectTitle, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { useUIContextMenu, useUIDismissible } from '../../components/ui';
import { PROJECT_ACTIONS, ProjectGlyph, ProjectListItem } from '../projects';
import type { ProjectAction } from '../projects';

type ProjectCardProps = {
  project: ProjectRecord;
  href: string;
  busy?: boolean;
  onOpenProject: (projectId: string) => void;
  onAction: (action: ProjectAction, project: ProjectRecord) => void;
}

function openProject (event: React.MouseEvent<HTMLAnchorElement>, projectId: string, onOpenProject: (projectId: string) => void): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  onOpenProject(projectId);
}

export function ProjectCard ({ project, href, busy = false, onOpenProject, onAction }: ProjectCardProps): React.JSX.Element {
  useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const menuTriggerRef = useRef<HTMLElement>(null);
  const contextMenu = useUIContextMenu();
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useUIDismissible({ open: menuOpen, onDismiss: closeMenu, insideRefs: [menuRef], returnFocusRef: menuTriggerRef });

  const renderProjectActions = (context = false): React.JSX.Element[] => PROJECT_ACTIONS.map(action => (
    <button key={action.id} type='button' role='menuitem' disabled={busy} className={context ? `ui-context-menu-item${action.id === 'delete' ? ' is-danger' : ''}` : action.id === 'delete' ? 'is-danger' : ''} onClick={() => {
      setMenuOpen(false);
      contextMenu.close();
      onAction(action.id, project);
    }}>
      <Icon name={action.icon} /><span>{t(action.labelKey)}</span>
    </button>
  ));

  return (
    <article className='project-card' aria-busy={busy} onContextMenu={event => {
      setMenuOpen(false);
      contextMenu.onContextMenu(event);
    }}>
      <a className='project-card-link' href={href} onClick={event => openProject(event, project.id, onOpenProject)}>
        <span className='project-card-thumb'><ProjectGlyph project={project} size='lg' /></span>
        <ProjectListItem project={project} />
      </a>
      <details ref={menuRef} className='project-card-menu' open={menuOpen}>
        <summary ref={menuTriggerRef} aria-label={t('home:projectCard.projectOperations', { value1: displayProjectTitle(project, t) })} title={t('home:projectCard.projectOperation')} onClick={event => {
          event.preventDefault();
          setMenuOpen(current => !current);
        }}><Icon name='more-horizontal' size={14} /></summary>
        <div className='project-card-menu-items' role='menu'>{renderProjectActions()}</div>
      </details>
      {contextMenu.renderMenu(renderProjectActions(true))}
    </article>
  );
}
