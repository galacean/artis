import { DEFAULT_VIEWPORT } from './request.js';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { UIDesignRequest, UIDesignSystemOption } from '../protocol.js';

/** Before submitting the interface design request, editable preferences and input fields are available. */
export type UIDesignDraft = { output: 'html' | 'image'; device: 'desktop' | 'mobile'; viewport?: { width: number; height: number }; designSystem?: UIDesignRequest['designSystem'] }
type PickerAnchor = { left: number; top?: number; bottom?: number; width: number; maxHeight: number }

type UIDesignControlsProps = {
  active: boolean;
  draft: UIDesignDraft;
  systems: UIDesignSystemOption[];
  loading: boolean;
  error?: string;
  onDraftChange: (draft: UIDesignDraft) => void;
}

type Label =
  | 'canvas:uiDesignCard.designSpecification'
  | 'composer:uiDesignControls.availableDesignSpecifications'
  | 'composer:uiDesignControls.builtInSpecificationProductType'
  | 'composer:uiDesignControls.closeDesignSpecificationSelector'
  | 'composer:uiDesignControls.designEquipment'
  | 'composer:uiDesignControls.desktop'
  | 'composer:uiDesignControls.desktopViewport'
  | 'composer:uiDesignControls.inspirationVisualDraft'
  | 'composer:uiDesignControls.letCurrentRoundDesignDetermineVisualStyle'
  | 'composer:uiDesignControls.loadingProjectUiConfiguration'
  | 'composer:uiDesignControls.mobilePhone'
  | 'composer:uiDesignControls.mobilePhoneViewport'
  | 'composer:uiDesignControls.noSpecificationSpecified'
  | 'composer:uiDesignControls.productType'
  | 'composer:uiDesignControls.projectSpecification'
  | 'composer:uiDesignControls.prototypeDesign'
  | 'composer:uiDesignControls.quickPreviewLevelAndTextEffects'
  | 'composer:uiDesignControls.selectDesignSpecifications'
  | 'composer:uiDesignControls.thereIsCurrentlyNoAvailableSpecification';

type Menu = {
  className: string;
  ariaLabel: string;
  value: string;
  disabled: boolean;
  onChange(value: string): void;
};

/** The host provides the components and services needed to create UI design controls. */
export interface ControlsHost {
  useLocale(): unknown;
  t(key: Label): string;
  t(key: 'composer:uiDesignControls.specificationPreview', values: { value1: string }): string;
  Icon: React.ComponentType<{ name: 'close' | 'check' }>;
  ToolbarIconMenu: React.ComponentType<Menu & {
    options: { label: string; value: string; tooltip: string; icon: 'code' | 'picture' | 'desktop' | 'smartphone' }[];
  }>;
  ToolbarSelect: React.ComponentType<Menu & {
    leadingIcon: 'swatchbook';
    options: { value: string; label: string }[];
    placeholder: string;
    title: string;
    popupRole: 'dialog';
    expanded: boolean;
    onDismiss(): void;
    onTriggerClick(trigger: HTMLButtonElement): void;
  }>;
}

/** Bind the design preference controls to the host-provided interaction and localization capabilities. */
export function createDesignControls({ t, useLocale, Icon, ToolbarIconMenu, ToolbarSelect }: ControlsHost) {
  function UIDesignSystemSample ({ option }: { option: UIDesignSystemOption }): React.JSX.Element {
    useLocale();
    const preview = option.preview;
    const previewColors = preview ? [preview.background, preview.foreground, preview.primary, preview.secondary, preview.surface] : [];

    return (
      <div className='ui-design-system-preview' aria-label={t('composer:uiDesignControls.specificationPreview', { value1: option.name })}>
        <div className='ui-design-preview-head'>
          <strong>{option.name}</strong>
          {preview && <span className='ui-design-swatches'>{previewColors.map((color, index) => <i key={`${index}-${color}`} style={{ backgroundColor: color }} />)}</span>}
        </div>
        <small>{option.description}{preview ? ` · ${preview.headline}` : ''}</small>
        {preview && <div className='ui-design-system-sample' style={{ backgroundColor: preview.background, color: preview.foreground }}>
          <strong style={{ fontFamily: preview.headline }}>Aa</strong>
          <p style={{ fontFamily: preview.body }}>{t('composer:uiDesignControls.quickPreviewLevelAndTextEffects')}</p>
          <span style={{ backgroundColor: preview.primary }} />
          <span style={{ backgroundColor: preview.secondary }} />
          <span style={{ backgroundColor: preview.surface }} />
        </div>}
      </div>
    );
  }

  const OUTPUT_OPTIONS = [
    { value: 'html', labelKey: 'composer:uiDesignControls.prototypeDesign', icon: 'code', tooltipKey: 'composer:uiDesignControls.prototypeDesign' },
    { value: 'image', labelKey: 'composer:uiDesignControls.inspirationVisualDraft', icon: 'picture', tooltipKey: 'composer:uiDesignControls.inspirationVisualDraft' },
  ] as const;
  const DEVICE_OPTIONS = [
    { value: 'desktop', labelKey: 'composer:uiDesignControls.desktop', icon: 'desktop', tooltipKey: 'composer:uiDesignControls.desktopViewport' },
    { value: 'mobile', labelKey: 'composer:uiDesignControls.mobilePhone', icon: 'smartphone', tooltipKey: 'composer:uiDesignControls.mobilePhoneViewport' },
  ] as const;

  function UIDesignControls ({ active, draft, systems, loading, error, onDraftChange }: UIDesignControlsProps): React.JSX.Element {
    useLocale();
    const [pickerOpen, setPickerOpen] = useState(false);
    const [pickerAnchor, setPickerAnchor] = useState<PickerAnchor>();
    const [previewedSystem, setPreviewedSystem] = useState<UIDesignSystemOption>();
    const triggerRef = useRef<HTMLButtonElement>(null);
    const controlsRef = useRef<HTMLDivElement>(null);
    const pickerRef = useRef<HTMLElement>(null);
    const selectedSystem = systems.find(option => option.reference.id === draft.designSystem?.id && option.reference.revision === draft.designSystem.revision);
    const projectSystems = systems.filter(option => option.source === 'project');
    const builtinSystems = systems.filter(option => option.source === 'builtin');
    const systemGroups = [
      { label: t('composer:uiDesignControls.projectSpecification'), systems: projectSystems },
      { label: t('composer:uiDesignControls.builtInSpecificationProductType'), systems: builtinSystems },
    ].filter(group => group.systems.length > 0);
    const previewSystem = previewedSystem ?? selectedSystem;
    const systemOptions = systems.map(option => ({ value: `${option.reference.id}@${option.reference.revision}`, label: option.name }));

    useEffect(() => {
      if (!pickerOpen) {
        return;
      }
      const closeOnOutsidePointer = (event: MouseEvent): void => {
        const target = event.target as Node;

        if (!controlsRef.current?.contains(target) && !pickerRef.current?.contains(target)) {
          setPickerOpen(false);
        }
      };
      const closeOnEscape = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setPickerOpen(false);
          window.setTimeout(() => triggerRef.current?.focus(), 0);
        }
      };

      document.addEventListener('mousedown', closeOnOutsidePointer, true);
      document.addEventListener('keydown', closeOnEscape);

      return () => {
        document.removeEventListener('mousedown', closeOnOutsidePointer, true);
        document.removeEventListener('keydown', closeOnEscape);
      };
    }, [pickerOpen]);

    useLayoutEffect(() => {
      if (!pickerOpen) {
        setPickerAnchor(undefined);

        return;
      }
      const updateAnchor = (): void => {
        const trigger = triggerRef.current;

        if (!trigger) {
          return;
        }
        const rect = trigger.getBoundingClientRect();
        const width = Math.min(460, window.innerWidth - 24);
        const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
        const gap = 6;
        const margin = 12;
        const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
        const spaceAbove = rect.top - gap - margin;
        const openUp = spaceBelow < 320 && spaceAbove > spaceBelow;

        setPickerAnchor({ left, width, maxHeight: Math.max(220, Math.min(420, openUp ? spaceAbove : spaceBelow)), ...(openUp ? { bottom: window.innerHeight - rect.top + gap } : { top: rect.bottom + gap }) });
      };

      updateAnchor();
      window.addEventListener('resize', updateAnchor);
      window.addEventListener('scroll', updateAnchor, true);

      return () => {
        window.removeEventListener('resize', updateAnchor);
        window.removeEventListener('scroll', updateAnchor, true);
      };
    }, [pickerOpen]);

    const closePicker = (): void => {
      setPickerOpen(false);
      setPreviewedSystem(undefined);
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    };
    const applySystem = (system?: UIDesignSystemOption): void => {
      if (system) {
        onDraftChange({ ...draft, designSystem: system.reference });
      } else {
        const next = { ...draft };

        delete next.designSystem;
        onDraftChange(next);
      }
      closePicker();
    };

    return (
      <>
        <div ref={controlsRef} className='ui-design-controls'>
          <ToolbarIconMenu className='ui-design-output-select' ariaLabel={t('composer:uiDesignControls.productType')} value={draft.output} options={OUTPUT_OPTIONS.map(({ labelKey, tooltipKey, ...option }) => ({ ...option, label: t(labelKey), tooltip: t(tooltipKey) }))} disabled={active} onChange={value => onDraftChange({ ...draft, output: value as 'html' | 'image' })} />
          <ToolbarIconMenu className='ui-design-device-select' ariaLabel={t('composer:uiDesignControls.designEquipment')} value={draft.device} options={DEVICE_OPTIONS.map(({ labelKey, tooltipKey, ...option }) => ({ ...option, label: t(labelKey), tooltip: t(tooltipKey) }))} disabled={active} onChange={value => {
            const device = value as 'desktop' | 'mobile';

            onDraftChange({ ...draft, device, viewport: DEFAULT_VIEWPORT[device] });
          }} />
          <ToolbarSelect className='ui-design-system-select' ariaLabel={t('canvas:uiDesignCard.designSpecification')} leadingIcon='swatchbook' value={selectedSystem ? `${selectedSystem.reference.id}@${selectedSystem.reference.revision}` : ''} options={systemOptions} placeholder={t('composer:uiDesignControls.selectDesignSpecifications')} title={selectedSystem?.name ?? t('composer:uiDesignControls.selectDesignSpecifications')} disabled={active || loading} popupRole='dialog' expanded={pickerOpen} onDismiss={closePicker} onTriggerClick={trigger => {
            triggerRef.current = trigger;
            setPreviewedSystem(undefined);
            setPickerOpen(value => !value);
          }} onChange={() => undefined} />
        </div>
        {loading && <p className='ui-design-feedback' role='status'>{t('composer:uiDesignControls.loadingProjectUiConfiguration')}</p>}
        {error && <p className='ui-design-feedback' role='alert'>{error}</p>}
        {pickerOpen && pickerAnchor && <section ref={pickerRef} className='ui-design-system-picker' role='dialog' aria-label={t('composer:uiDesignControls.selectDesignSpecifications')} style={pickerAnchor}>
          <div className='ui-design-system-picker-head'>
            <strong>{t('composer:uiDesignControls.selectDesignSpecifications')}</strong>
            <button type='button' aria-label={t('composer:uiDesignControls.closeDesignSpecificationSelector')} onClick={closePicker}><Icon name='close' /></button>
          </div>
          <div className='ui-design-system-picker-body'>
            <div className='ui-design-system-list' role='listbox' aria-label={t('composer:uiDesignControls.availableDesignSpecifications')}>
              <button type='button' role='option' aria-selected={!selectedSystem} onMouseEnter={() => setPreviewedSystem(undefined)} onFocus={() => setPreviewedSystem(undefined)} onClick={() => applySystem()}>
                <span>{t('composer:uiDesignControls.noSpecificationSpecified')}</span>
                {!selectedSystem && <Icon name='check' />}
              </button>
              {systemGroups.map(group => <Fragment key={group.label}>
                <strong className='ui-design-system-group-label'>{group.label}</strong>
                {group.systems.map(system => {
                  const selected = system.reference.id === selectedSystem?.reference.id && system.reference.revision === selectedSystem.reference.revision;

                  return <button type='button' role='option' aria-selected={selected} key={`${system.reference.id}-${system.reference.revision}`} onMouseEnter={() => setPreviewedSystem(system)} onFocus={() => setPreviewedSystem(system)} onClick={() => applySystem(system)}>
                    <span>{system.name}</span>
                    {selected && <Icon name='check' />}
                  </button>;
                })}
              </Fragment>)}
              {!loading && systems.length === 0 && <p>{t('composer:uiDesignControls.thereIsCurrentlyNoAvailableSpecification')}</p>}
            </div>
            <div className='ui-design-system-picker-preview'>
              {previewSystem ? <UIDesignSystemSample option={previewSystem} /> : <div className='ui-design-system-empty-preview'><strong>{t('composer:uiDesignControls.noSpecificationSpecified')}</strong><p>{t('composer:uiDesignControls.letCurrentRoundDesignDetermineVisualStyle')}</p></div>}
            </div>
          </div>
        </section>}
      </>
    );
  }

  return UIDesignControls;
}
