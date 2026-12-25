import { lazy, Suspense, useRef, useState } from 'react';
import { productConfig } from 'virtual:product-config';
import { translate as t, useDisplayMessage, localizedMessage, useLocale } from '../shared/i18n/react';
import { ProductBrandImage } from '../components/product-brand-image';
import { Icon } from '../components/icon';
import { useUIDismissible } from '../components/ui';
import { homeHref, projectHref } from './routes';
import { navigateFromAnchor } from './use-route';

type BrandMenuProps = {
  onNewProject: () => Promise<string>;
  projectId?: string;
}

const ProjectCheckpointsDialog = lazy(async () => ({ default: (await import('../features/projects/project-checkpoints-dialog')).ProjectCheckpointsDialog }));

export function BrandMenu ({ onNewProject, projectId }: BrandMenuProps): React.JSX.Element {
  useLocale();
  const [open, setOpen] = useState(false);
  const [checkpointsOpen, setCheckpointsOpen] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [projectIdToOpen, setProjectIdToOpen] = useState<string>();
  const [createError, setCreateError] = useDisplayMessage();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useUIDismissible({ open, onDismiss: () => setOpen(false), insideRefs: [menuRef, triggerRef], outsideEvent: 'mousedown', outsideCapture: false, escapeCapture: false, preventEscapeDefault: false });

  const handleNewProject = async (): Promise<void> => {
    if (creatingProject) {
      return;
    }
    setCreatingProject(true);
    setCreateError(undefined);
    try {
      const projectId = projectIdToOpen ?? await onNewProject();

      setProjectIdToOpen(projectId);
      const projectWindow = window.open(projectHref(projectId), '_blank');

      if (!projectWindow) {
        setCreateError(localizedMessage('app:brandMenu.projectWasCreatedButBrowserBlockedNew'));

        return;
      }

      projectWindow.opener = null;
      setProjectIdToOpen(undefined);
      setOpen(false);
    } catch (caught) {
      setCreateError(caught instanceof Error ? caught : localizedMessage('app:brandMenu.unableToCreateProject'));
    } finally {
      setCreatingProject(false);
    }
  };

  const toggleOpen = (): void => {
    setOpen(current => !current);
  };

  const goHome = (event: React.MouseEvent<HTMLAnchorElement>): void => {
    setOpen(false);
    navigateFromAnchor(event, { name: 'home' });
  };

  return (
    <div className='brand-menu'>
      <button
        ref={triggerRef}
        type='button'
        className={`brand-menu-trigger${open ? ' is-active' : ''}`}
        onClick={toggleOpen}
        aria-haspopup='menu'
        aria-expanded={open}
        aria-label={t('app:brandMenu.menu', { value1: productConfig.brand.name })}
      >
        <ProductBrandImage className='brand-logo' variant='logo' alt={productConfig.brand.name} />
        <Icon name='chevron-down' className='brand-menu-caret' />
      </button>
      {open && (
        <div ref={menuRef} className='brand-menu-popover' role='menu' aria-label={t('app:brandMenu.menu', { value1: productConfig.brand.name })}>
          <a className='brand-menu-item' role='menuitem' href={homeHref()} onClick={goHome}>
            <span className='brand-menu-item-icon'><Icon name='home' /></span>
            <span>{t('app:brandMenu.returnToHomePage')}</span>
          </a>
          <button type='button' className='brand-menu-item' role='menuitem' onClick={() => { void handleNewProject(); }} disabled={creatingProject} aria-busy={creatingProject}>
            <span className='brand-menu-item-icon'>{creatingProject ? <Icon name='reload' className='brand-menu-spinner' /> : <Icon name='plus' />}</span>
            <span>{creatingProject ? t('app:brandMenu.creatingProject') : t('app:brandMenu.newProject')}</span>
          </button>
          {projectId && <button type='button' className='brand-menu-item' role='menuitem' onClick={() => { setOpen(false); setCheckpointsOpen(true); }}>
            <span className='brand-menu-item-icon'><Icon name='history' /></span>
            <span>{t('app:checkpoints.title')}</span>
          </button>}
          {projectIdToOpen && <a className='brand-menu-item' role='menuitem' href={projectHref(projectIdToOpen)} target='_blank' rel='noopener noreferrer' onClick={() => {
            setOpen(false);
            setProjectIdToOpen(undefined);
            setCreateError(undefined);
          }}>
            <span className='brand-menu-item-icon'><Icon name='export' /></span>
            <span>{t('app:brandMenu.openCreatedProject')}</span>
          </a>}
          {createError && <span className='brand-menu-message' role='status'>{createError}</span>}
        </div>
      )}
      {projectId && checkpointsOpen && <Suspense fallback={null}><ProjectCheckpointsDialog projectId={projectId} onClose={() => { setCheckpointsOpen(false); triggerRef.current?.focus(); }} /></Suspense>}
    </div>
  );
}
