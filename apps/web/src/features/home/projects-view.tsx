import { useMemo, useRef, useState } from 'react';
import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { translate as t, formatNumber, useDisplayMessage, localizedMessage, searchText, displayProjectTitle, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ToolbarSelect } from '../../components/ui';
import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';
import { ProjectDeleteConfirm, PROJECT_SORTS, RenameProjectDialog, sortProjects } from '../projects';
import type { ProjectAction, ProjectListState, ProjectSort } from '../projects';
import { ProjectCard } from './project-card';

type ProjectsViewProps = {
  projectList: ProjectListState;
  creating: boolean;
  createError?: string;
  projectHref: (projectId: string) => string;
  onCreate: () => void;
  onOpenProject: (projectId: string) => void;
}

export function ProjectsView ({ projectList, creating, createError, projectHref, onCreate, onOpenProject }: ProjectsViewProps): React.JSX.Element {
  const locale = useLocale();
  const sortOptions = PROJECT_SORTS.map(option => ({ value: option.id, label: t(option.labelKey) }));
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState<ProjectSort>(() => readBrowserPreferences().homeSort ?? 'updated');
  const [busyProjectId, setBusyProjectId] = useState<string>();
  const [pendingRename, setPendingRename] = useState<ProjectRecord>();
  const [pendingDelete, setPendingDelete] = useState<ProjectRecord>();
  const [error, setError] = useDisplayMessage();
  const visibleProjects = useMemo(() => {
    const normalizedQuery = searchText(query.trim(), locale);

    return sortProjects(projectList.projects.filter(project => searchText(displayProjectTitle(project, t), locale).includes(normalizedQuery)), sort, locale);
  }, [projectList.projects, query, sort, locale]);

  const handleAction = (action: ProjectAction, project: ProjectRecord): void => {
    if (action === 'rename') {
      setPendingRename(project);
    } else {
      setPendingDelete(project);
    }
  };

  const renameProject = async (title: string): Promise<void> => {
    if (!pendingRename) {
      return;
    }
    const projectId = pendingRename.id;

    setBusyProjectId(projectId);
    setError(undefined);
    try {
      await projectList.rename(projectId, title);
      setPendingRename(undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught : localizedMessage('home:projectsView.renameFailed'));
      await projectList.refresh();
      throw caught;
    } finally {
      setBusyProjectId(undefined);
    }
  };

  const deleteProject = async (): Promise<void> => {
    if (!pendingDelete) {
      return;
    }
    const projectId = pendingDelete.id;

    setBusyProjectId(projectId);
    setError(undefined);
    try {
      await projectList.remove(projectId);
      setPendingDelete(undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught : localizedMessage('home:projectsView.failedToDeleteItem'));
      await projectList.refresh();
    } finally {
      setBusyProjectId(undefined);
    }
  };

  return (
    <section id='home-projects' className='projects-view' aria-labelledby='projects-heading'>
      <header className='projects-toolbar'>
        <div className='projects-toolbar-heading'>
          <div className='projects-toolbar-title'>
            <h1 id='projects-heading'>{t('home:projectsView.recentProjects')}</h1>
            <span className='projects-count' aria-label={t('projects:count', { count: projectList.projects.length })}>{formatNumber(projectList.projects.length, locale)}</span>
          </div>
          {(error || createError || projectList.error) && <div className='projects-alert' role='alert'>
            <Icon name='exclamation' size={14} />
            <span>{error ?? createError ?? projectList.error}</span>
            <button type='button' className='secondary-button' aria-label={t('home:projectsView.refreshProjectList')} title={t('home:projectsView.refreshProjectList')} onClick={() => { void projectList.refresh(); }}><Icon name='reload' size={16} /></button>
          </div>}
        </div>
        <div className='projects-search' onClick={() => searchInputRef.current?.focus()}>
          <Icon name='search' />
          <label className='sr-only' htmlFor='projects-search-input'>{t('home:projectsView.searchItems')}</label>
          <input ref={searchInputRef} id='projects-search-input' type='search' value={query} placeholder={t('home:projectsView.searchItems')} onChange={event => setQuery(event.target.value)} />
          {query && <button type='button' className='projects-search-clear' aria-label={t('home:projectsView.clearSearch')} title={t('home:projectsView.clearSearch')} onClick={() => setQuery('')}><Icon name='close' /></button>}
        </div>
        <div className='projects-sort'>
          <ToolbarSelect className='projects-sort-select' ariaLabel={t('home:projectsView.projectSorting')} title={t('home:projectsView.projectSorting')} leadingIcon='sliders' value={sort} options={sortOptions} onChange={value => {
            const nextSort = value as ProjectSort;

            setSort(nextSort);
            writeBrowserPreferences({ homeSort: nextSort });
          }} />
        </div>
        <button type='button' className='home-rail-button is-primary' aria-label={t('app:brandMenu.newProject')} data-tooltip={t('app:brandMenu.newProject')} data-tooltip-pos='top' disabled={creating} onClick={onCreate}>
          {creating ? <Icon name='spinner' size={18} /> : <Icon name='plus' size={18} />}
        </button>
      </header>

      {projectList.loading && projectList.projects.length === 0
        ? <div className='projects-state' role='status'><Icon name='spinner' /><span>{t('home:projectsView.loadingProject')}</span></div>
        : projectList.projects.length === 0
          ? <div className='projects-state is-empty is-projects-empty'>
            <img className='projects-empty-art' src={`${import.meta.env.BASE_URL}projects-empty-art.svg`} alt='' aria-hidden='true' />
            <div className='projects-empty-copy'>
              <span>{t('home:projectsView.createProjectAndStartNewCreation')}</span>
            </div>
          </div>
          : visibleProjects.length === 0
            ? <div className='projects-state is-empty'><Icon name='search' size={24} /><strong>{t('home:projectsView.noMatchingItems')}</strong><span>{t('home:projectsView.tryOtherNames')}</span></div>
            : <div className='projects-grid'>
              {visibleProjects.map(project => <ProjectCard key={project.id} project={project} href={projectHref(project.id)} busy={busyProjectId === project.id} onOpenProject={onOpenProject} onAction={handleAction} />)}
            </div>}

      {pendingRename && <RenameProjectDialog project={pendingRename} onCancel={() => setPendingRename(undefined)} onRename={renameProject} />}
      {pendingDelete && <ProjectDeleteConfirm project={pendingDelete} busy={busyProjectId === pendingDelete.id} onCancel={() => setPendingDelete(undefined)} onConfirm={() => { void deleteProject(); }} />}
    </section>
  );
}
