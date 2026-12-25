import { lazy, Suspense } from 'react';
import { DocsLink } from '@galacean/docs-site';
import { siteRoutes } from '../../../site.config';
import { messages } from '../../i18n/message-catalog';
import type { SiteLocale } from '../../i18n/message-catalog';
import './home-page.css';

const HomeCanvas = lazy(async () => {
  await new Promise<void>(resolve => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => resolve(), { timeout: 1200 });
    } else {
      window.setTimeout(resolve, 200);
    }
  });

  return import('./home-canvas');
});

export default function HomePage({ locale }: { locale: SiteLocale }) {
  const t = messages(locale);

  return (
    <main className="home-page">
      <section className="home-page-hero" aria-label={t.homeHeroAriaLabel}>
        <h1 className="home-page-sr-only">{t.homeHeroTitle}</h1>
        <div className="home-live-stage">
          <Suspense
            fallback={
              <div className="home-canvas" aria-busy="true">
                <div className="home-live-caption" aria-hidden="true">
                  <span className="home-live-label">{t.homeLiveStageLabel}</span>
                  <span>{t.homeLiveStageInstruction}</span>
                  <span className="home-canvas-reset-placeholder" />
                </div>
                <div className="home-live-layout" aria-busy="true">
                  <div className="home-canvas-viewport" />
                  <aside className="home-agent-chat home-agent-chat-pending" aria-hidden="true" />
                </div>
              </div>
            }
          >
            <HomeCanvas key={locale} messages={t} />
          </Suspense>
        </div>
      </section>

      <section className="home-capabilities" aria-label={t.homeCapabilitiesAriaLabel}>
        <article className="home-capability">
          <span className="home-capability-index">{t.homeCanvasIndex}</span>
          <h2 className="home-capability-title">{t.homeCanvasTitle}</h2>
          <p className="home-capability-description">{t.homeCanvasDescription}</p>
          <DocsLink className="home-detail-link" to={siteRoutes.manual(locale, 'canvas')}>
            {t.homeCanvasLink} <span aria-hidden="true">↗</span>
          </DocsLink>
          <div className="home-capability-visual home-capability-visual-canvas" aria-hidden="true">
            <span className="home-canvas-layer home-canvas-layer-back" />
            <span className="home-canvas-layer home-canvas-layer-front" />
            <span className="home-canvas-label">{t.homeCanvasVisualLabel}</span>
          </div>
        </article>

        <article className="home-capability home-capability-agent">
          <span className="home-capability-index">{t.homeAgentIndex}</span>
          <h2 className="home-capability-title">{t.homeAgentTitle}</h2>
          <p className="home-capability-description">{t.homeAgentDescription}</p>
          <DocsLink className="home-detail-link" to={siteRoutes.manual(locale, 'agent-context')}>
            {t.homeAgentLink} <span aria-hidden="true">↗</span>
          </DocsLink>
          <div className="home-capability-visual home-capability-visual-agent" aria-hidden="true">
            <span className="home-agent-node">A</span>
            <span className="home-agent-line" />
            <span className="home-agent-node home-agent-node-small">✓</span>
            <span className="home-agent-label">
              {t.homeAgentVisualSuggestion} <b>→</b> {t.homeAgentVisualConfirmation}
            </span>
          </div>
        </article>
      </section>

      <section className="home-bridge" aria-labelledby="home-bridge-title">
        <div>
          <span className="home-capability-index">{t.homeBridgeIndex}</span>
          <h2 className="home-bridge-title" id="home-bridge-title">
            {t.homeBridgeTitle}
          </h2>
          <p className="home-bridge-description">{t.homeBridgeDescription}</p>
          <DocsLink className="home-detail-link" to={siteRoutes.manual(locale, 'agent-collaboration')}>
            {t.homeBridgeLink} <span aria-hidden="true">↗</span>
          </DocsLink>
        </div>
        <ol className="home-bridge-steps">
          <li className="home-bridge-step">
            <span className="home-bridge-step-index">01</span>
            <strong className="home-bridge-step-label">{t.homeBridgeStepUnderstand}</strong>
          </li>
          <li className="home-bridge-step">
            <span className="home-bridge-step-index">02</span>
            <strong className="home-bridge-step-label">{t.homeBridgeStepSuggest}</strong>
          </li>
          <li className="home-bridge-step">
            <span className="home-bridge-step-index">03</span>
            <strong className="home-bridge-step-label">{t.homeBridgeStepApply}</strong>
          </li>
        </ol>
      </section>

      <footer className="home-ecosystem">
        <p className="home-ecosystem-description">{t.homeEcosystemDescription}</p>
        <div className="home-ecosystem-links">
          <DocsLink className="home-ecosystem-link" to={siteRoutes.manual(locale, 'artis-connect')}>
            {t.homeConnectGuide} <span className="home-ecosystem-link-icon">↗</span>
          </DocsLink>
          <DocsLink className="home-ecosystem-link" to={siteRoutes.manual(locale, 'developer-overview')}>
            {t.homePackageGuide} <span className="home-ecosystem-link-icon">↗</span>
          </DocsLink>
          <DocsLink className="home-ecosystem-link" to={siteRoutes.manual(locale, 'studio-delivery')}>
            {t.homeEcosystemMediaExport} <span className="home-ecosystem-link-icon">↗</span>
          </DocsLink>
          <DocsLink className="home-ecosystem-link" to={siteRoutes.manual(locale, 'studio-ui-design')}>
            {t.homeEcosystemDesignGuidelines} <span className="home-ecosystem-link-icon">↗</span>
          </DocsLink>
          <DocsLink className="home-ecosystem-link" to={siteRoutes.package(locale, 'design-system-ui')}>
            {t.homeEcosystemUiComponents} <span className="home-ecosystem-link-icon">↗</span>
          </DocsLink>
        </div>
      </footer>
    </main>
  );
}
