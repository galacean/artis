import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { MediaProviderConfigSummary, MediaProviderDescriptor, MediaProviderId, MediaSurface, MediaSurfaceModels } from '@galacean/artis-app-protocol';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  translate as t,
  useDisplayMessage,
  LocalizedError,
  localizedMessage,
  useLocale,
} from '../../shared/i18n/react';
import type { StaticTranslationKey } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { AppClient } from '../../shared/api/app-client';
import { ConfirmDialog } from '../../components/confirm-dialog';

const surfaces: { id: MediaSurface; labelKey: StaticTranslationKey }[] = [{ id: 'image', labelKey: 'canvas:canvasExportDialog.picture' }, { id: 'video', labelKey: 'canvas:canvasExportDialog.video' }, { id: 'audio', labelKey: 'chat:mediaAssetCard.audio' }];

type Draft = { apiKey: string; baseUrl: string; models: MediaSurfaceModels }

function sanitizeModels (input: MediaSurfaceModels): MediaSurfaceModels {
  const result: MediaSurfaceModels = {};

  for (const surface of surfaces) {
    const value = input[surface.id]?.trim();

    if (value) {
      result[surface.id] = value;
    }
  }

  return result;
}

export function MediaProvidersPanel (): React.JSX.Element {
  useLocale();
  const [configs, setConfigs] = useState<MediaProviderConfigSummary[]>([]);
  const [providers, setProviders] = useState<MediaProviderDescriptor[]>([]);
  const [providerId, setProviderId] = useState<MediaProviderId>();
  const [draft, setDraft] = useState<Draft>({ apiKey: '', baseUrl: '', models: {} });
  const [showKey, setShowKey] = useState(false);
  const [state, setState] = useState<'loading' | 'idle' | 'saving' | 'saved' | 'error'>('loading');
  const [error, setError] = useDisplayMessage();
  const [pendingClear, setPendingClear] = useState(false);
  const skipAutoSaveRef = useRef(false);
  const client = useMemo(() => new AppClient(), []);
  const provider = providers.find(item => item.id === providerId);
  const config = configs.find(item => item.providerId === providerId);

  const selectProvider = (nextId: MediaProviderId, nextConfigs = configs, nextProviders = providers): void => {
    const nextProvider = nextProviders.find(item => item.id === nextId);

    if (!nextProvider) {
      return;
    }
    const nextConfig = nextConfigs.find(item => item.providerId === nextId);

    skipAutoSaveRef.current = true;
    setProviderId(nextId);
    setDraft({ apiKey: '', baseUrl: nextConfig?.baseUrl ?? nextProvider.defaultBaseUrl, models: { ...(nextConfig?.models ?? {}) } });
    setShowKey(false);
    setState('idle');
    setError(undefined);
  };

  const load = async (): Promise<void> => {
    setState('loading');
    try {
      const [catalog, response] = await Promise.all([client.getMediaModels(), client.getMediaConfig()]);

      setProviders(catalog.providers);
      setConfigs(response.providers);
      const nextProvider = catalog.providers.find(item => response.providers.some(config => config.providerId === item.id && Object.keys(config.models ?? {}).length > 0))
        ?? catalog.providers[0];

      if (!nextProvider) {
        throw new LocalizedError('chat:mediaProvidersPanel.noMediaProviderAvailable');
      }
      selectProvider(nextProvider.id, response.providers, catalog.providers);
      setState('idle');
    } catch (caught) {
      setState('error'); setError(caught instanceof Error ? caught : localizedMessage('chat:mediaProvidersPanel.unableToLoadMediaConfiguration'));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const availableProviders = providers
    .sort((left, right) => Number(Boolean(configs.find(item => item.providerId === right.id)?.apiKeyConfigured)) - Number(Boolean(configs.find(item => item.providerId === left.id)?.apiKeyConfigured)));

  const save = async (clear = false): Promise<void> => {
    if (!provider || !providerId) {
      return;
    }
    setState('saving');
    setError(undefined);
    try {
      const models = clear ? {} : sanitizeModels(draft.models);
      const response = await client.updateMediaConfig({
        protocolVersion: PROTOCOL_VERSION,
        providers: [{
          providerId,
          baseUrl: clear ? provider.defaultBaseUrl : (draft.baseUrl.trim() || provider.defaultBaseUrl),
          models,
          apiKey: clear ? { action: 'clear' } : draft.apiKey.trim() ? { action: 'replace', value: draft.apiKey.trim() } : { action: 'preserve' },
        }],
      });

      setConfigs(response.providers);
      skipAutoSaveRef.current = true;
      setDraft(current => ({ ...current, apiKey: clear ? '' : current.apiKey, models, baseUrl: clear ? provider.defaultBaseUrl : current.baseUrl }));
      setState('saved');
      window.setTimeout(() => {
        setState('idle');
      }, 1_600);
    } catch (caught) {
      setState('error'); setError(caught instanceof Error ? caught : localizedMessage('chat:mediaProvidersPanel.unableToSaveMediaConfiguration'));
    }
  };

  useEffect(() => {
    if (state === 'loading' || !provider || !providerId) {
      return;
    }
    if (skipAutoSaveRef.current) {
      skipAutoSaveRef.current = false;

      return;
    }
    const timer = window.setTimeout(() => {
      void save();
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [draft.apiKey, draft.baseUrl, draft.models, provider, providerId]);

  return (
    <section id='settings-media-panel' aria-labelledby='media-providers-heading' className='settings-section media-settings'>
      <div className='settings-section-heading with-action'>
        <div>
          <h3 id='media-providers-heading'>{t('chat:mediaProvidersPanel.serviceConfiguration')}</h3>
          <p>{t('chat:mediaProvidersPanel.selectProviderAndConfigureConnectionInformationKeys')}</p>
        </div>
        <button type='button' className='settings-icon-button' aria-label={t('chat:mediaProvidersPanel.reload')} data-tooltip={t('chat:mediaProvidersPanel.reload')} data-tooltip-pos='inline-start' disabled={state === 'loading' || state === 'saving'} onClick={() => { void load(); }}>
          <Icon name='reload' size={16} />
        </button>
      </div>

      <div className='media-provider-picker' role='tablist' aria-label={t('chat:mediaProvidersPanel.mediaModelSupplier')}>
        <div className='media-provider-picker-options'>
          {availableProviders.map(item => {
            const itemConfig = configs.find(value => value.providerId === item.id);
            const configured = Boolean(itemConfig?.apiKeyConfigured);
            const active = providerId === item.id;

            return (
              <button key={item.id} type='button' role='tab' aria-selected={active} className={`media-provider-chip${active ? ' is-active' : ''}`} onClick={() => {
                if (!active) {
                  selectProvider(item.id);
                }
              }} title={t('chat:mediaProvidersPanel.label', { value1: item.label, value2: configured ? t('chat:mediaProvidersPanel.configured') : t('chat:mediaProvidersPanel.notConfigured') })}>
                <span className={`media-provider-chip-status${configured ? ' is-configured' : ''}`} aria-hidden='true' />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {provider ? <article className='media-provider-detail'>
        <div className='media-provider-detail-head'>
          <div className='media-provider-title'>
            <div>
              <strong>{provider.label}</strong>
              <span>{provider.hint}</span>
            </div>
            <div className='media-provider-badges'>
              {config?.apiKeyConfigured && <span className='media-provider-badge is-configured'>{t('chat:mediaProvidersPanel.alreadyConfigured')}</span>}
              {config?.credentialSource === 'environment' && <span className='media-provider-badge'>{t('chat:mediaProvidersPanel.environmentVariables')}</span>}
              {config?.apiKeyConfigured && config.apiKeyTail && <span className='media-provider-badge'>····{config.apiKeyTail}</span>}
            </div>
          </div>
          <a className='media-provider-doc-link' href={provider.docsUrl} target='_blank' rel='noreferrer'>{t('chat:mediaProvidersPanel.viewDocument')}<Icon name='link-out' /></a>
        </div>

        <div className='settings-byok-form'>
          <label className='field-label settings-field-wide'><span className='field-label-title'>API key <span className='field-required' aria-label='required'>*</span></span>
            <span className='settings-byok-key-input-wrap'>
              <input type={showKey ? 'text' : 'password'} value={draft.apiKey} autoComplete='off' placeholder={config?.apiKeyConfigured ? t('chat:mediaProvidersPanel.leaveBlankToRetainExistingKey') : t('chat:mediaProvidersPanel.enterApiKey')} onChange={event => {
                setDraft(current => ({ ...current, apiKey: event.target.value }));
              }} />
              <button type='button' className='settings-byok-key-toggle' title={showKey ? t('chat:mediaProvidersPanel.hiddenKey') : t('chat:mediaProvidersPanel.displayKey')} aria-label={showKey ? t('chat:mediaProvidersPanel.hiddenKey') : t('chat:mediaProvidersPanel.displayKey')} onMouseDown={event => {
                event.preventDefault();
              }} onClick={() => {
                setShowKey(value => !value);
              }}>{showKey ? <Icon name='eye-off' /> : <Icon name='eye' />}</button>
            </span>
          </label>
          <label className='field-label settings-field-wide'><span className='field-label-title'>Base URL <span className='field-required' aria-label='required'>*</span></span>
            <input type='url' value={draft.baseUrl} spellCheck={false} onChange={event => {
              setDraft(current => ({ ...current, baseUrl: event.target.value }));
            }} />
          </label>
          {provider.surfaces.map(surfaceId => {
            const surfaceMeta = surfaces.find(item => item.id === surfaceId);

            return (
              <label className='field-label settings-field-wide' key={surfaceId}><span className='field-label-title'>{surfaceMeta ? t(surfaceMeta.labelKey) : surfaceId} Model{surfaceId === 'image' ? <> <span className='field-required' aria-label='required'>*</span></> : null}</span>
                <input value={draft.models[surfaceId] ?? ''} spellCheck={false} placeholder={t('chat:mediaProvidersPanel.modelId', { value1: surfaceMeta ? t(surfaceMeta.labelKey) : surfaceId })} onChange={event => {
                  setDraft(current => ({ ...current, models: { ...current.models, [surfaceId]: event.target.value } }));
                }} />
              </label>
            );
          })}
        </div>

        {error && <p className='media-settings-error' role='alert'>{error}</p>}
        <div className='media-provider-detail-actions'>
          <span className='media-provider-save-hint' role='status'>{state === 'saving' ? t('chat:mediaProvidersPanel.savingAutomatically') : state === 'saved' ? t('chat:mediaProvidersPanel.configurationHasBeenAutomaticallySaved') : t('chat:mediaProvidersPanel.automaticallySaveAfterModification')}</span>
          <div>
            <button type='button' className='danger-quiet-button' disabled={!config?.apiKeyConfigured || state === 'saving'} onClick={() => {
              setPendingClear(true);
            }}><Icon name='trash' /> {t('chat:mediaProvidersPanel.clearConfiguration')}</button>
          </div>
        </div>
      </article> : <div className='media-provider-detail media-provider-detail-empty'>{error ? <p className='media-settings-error' role='alert'>{error}</p> : <p>{t('chat:mediaProvidersPanel.loadingMediaProvider')}</p>}</div>}
      {pendingClear && provider && (
        <ConfirmDialog
          testId='media-clear-confirm'
          title={t('chat:mediaProvidersPanel.clearSavedConfigurationOf', { value1: provider.label })}
          description={t('chat:mediaProvidersPanel.savedApiKeysAndModelConfigurationsWill')}
          confirmText={t('chat:mediaProvidersPanel.clear')}
          onCancel={() => {
            setPendingClear(false);
          }}
          onConfirm={() => {
            setPendingClear(false); void save(true);
          }}
          busy={state === 'saving'}
        />
      )}
    </section>
  );
}

export function MediaProvidersContent (): React.JSX.Element {
  useLocale();

  return (
    <div className='settings-body'>
      <MediaProvidersPanel />
    </div>
  );
}
