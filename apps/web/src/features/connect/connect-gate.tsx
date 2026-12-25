import { Suspense, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { connectURL, CONNECT_PROTOCOL_VERSION } from '@galacean/artis-app-protocol';
import { CONNECT_CHANGED } from '../../shared/api/connect-connection';
import type { ConnectBootstrap } from './bootstrap';
import { useLocale, translate as t } from '../../shared/i18n/react';
import { AppLoading } from '../../app/app-loading';
import { ProductBrandImage } from '../../components/product-brand-image';
import { ConnectInstructions } from './connect-instructions';
import './connect.css';

const messages = {
  zh: {
    title: '连接本机 Agent', starting: '正在连接本机 Artis…', waiting: '连接你电脑上的 Artis 与 AI Agent，项目保存在本机。',
    connect: '连接本机 Agent', retry: '重试连接', disconnected: '本地连接已断开',
    expired: '配对链接已过期或已使用，请重新配对。', version: '网页与连接器版本不兼容，请更新后重新连接。',
    origin: '此配对链接属于另一个网站，请使用 CLI 打开的页面。', unavailable: '未能连接本地服务。请确认启动终端仍在运行，并允许浏览器访问本机。',
  },
  en: {
    title: 'Connect your local agent', starting: 'Connecting to local Artis…', waiting: 'Connect Artis and your AI agent on this computer. Projects stay local.',
    connect: 'Connect local agent', retry: 'Try again', disconnected: 'Local connection lost',
    expired: 'This invitation expired or was already used. Pair again to continue.', version: 'The App and connector versions are incompatible. Update and reconnect.',
    origin: 'This invitation belongs to another website. Use the page opened by the CLI.', unavailable: 'Cannot reach the local service. Keep its terminal running and allow browser access to this computer.',
  },
};

export function ConnectGate({ bootstrap, title, children }: { bootstrap?: ConnectBootstrap; title: string; children: ReactNode }): React.JSX.Element {
  const locale = useLocale();
  const text = messages[locale.startsWith('zh') ? 'zh' : 'en'];
  const [ready, setReady] = useState(bootstrap === undefined);
  const [state, setState] = useState<'setup' | 'waiting' | 'starting' | 'connected' | 'failed' | 'disconnected'>(bootstrap ? bootstrap.setup ? 'setup' : bootstrap.automatic ? 'starting' : 'waiting' : 'connected');
  const [error, setError] = useState('');
  const connect = useCallback(() => {
    if (!bootstrap) { return; }
    setError('');
    setState('starting');
    void bootstrap.connect().then(() => { setReady(true); setState('connected'); }).catch((failure: unknown) => {
      setError(failure instanceof Error ? failure.message : 'CONNECT_FAILED');
      setState('failed');
    });
  }, [bootstrap]);

  useEffect(() => { if (bootstrap?.automatic) { connect(); } }, [bootstrap, connect]);
  useEffect(() => {
    if (!bootstrap) { return; }
    const status = (event: Event): void => {
      const detail = (event as CustomEvent<{ instanceId: string; connected: boolean; expired?: boolean }>).detail;

      if (!ready || detail.instanceId !== bootstrap.session?.instanceId) { return; }
      setError(detail.expired === true ? 'CONNECT_SESSION_EXPIRED' : '');
      setState(detail.connected ? 'connected' : 'disconnected');
    };

    window.addEventListener(CONNECT_CHANGED, status);

    return () => window.removeEventListener(CONNECT_CHANGED, status);
  }, [bootstrap, ready]);

  useEffect(() => {
    const session = bootstrap?.session;

    if (!ready || !session) { return; }
    let active = true;
    const check = (): void => {
      void fetch(connectURL(session.serviceURL, 'session'), {
        credentials: 'omit', headers: { authorization: `Bearer ${session.accessToken}` }, signal: AbortSignal.timeout(4000),
      }).then(async response => {
        const info = await response.json() as { protocolVersion?: number; instanceId?: string };

        if (!active) { return; }
        setError(response.status === 401 ? 'CONNECT_SESSION_EXPIRED' : '');
        setState(response.ok && info.protocolVersion === CONNECT_PROTOCOL_VERSION && info.instanceId === session.instanceId ? 'connected' : 'disconnected');
      }).catch(() => { if (active) { setState('disconnected'); } });
    };
    // The project list has no Run event stream to reveal an idle disconnect.
    const timer = window.setInterval(check, 8000);

    return () => { active = false; window.clearInterval(timer); };
  }, [bootstrap, ready]);

  const expired = error.includes('SESSION');
  const invalidInvite = /TICKET|INVITATION/.test(error);
  const retryable = !expired && !invalidInvite && !error.includes('VERSION') && !error.includes('ORIGIN');
  const detail = invalidInvite ? text.expired : error.includes('VERSION') ? text.version : error.includes('ORIGIN') ? text.origin : text.unavailable;

  return <>
    {ready && <Suspense fallback={<AppLoading />}>{children}</Suspense>}
    {state === 'starting' && <AppLoading message={text.starting} overlay={ready} />}
    {state !== 'connected' && state !== 'starting' && <div className={`connect-screen${ready ? ' is-overlay' : ''}`}>
      <section className='connect-card' role={state === 'failed' || state === 'disconnected' ? 'alert' : 'status'}>
        <ProductBrandImage className='connect-brand' variant='logo' alt={title} />
        <h1>{state === 'setup' ? t('app:connect.setupTitle') : expired ? t('app:connect.sessionExpired') : state === 'disconnected' ? text.disconnected : text.title}</h1>
        <p>{state === 'setup' ? t('app:connect.setupDescription') : state === 'waiting' ? text.waiting : expired || state === 'disconnected' ? t('app:connect.recover') : detail}</p>
        {state === 'waiting'
          ? <button type='button' className='primary-button connect-action' onClick={connect}>{text.connect}</button>
          : <ConnectInstructions />}
        {(state === 'failed' || state === 'disconnected') && retryable &&
          <button type='button' className='secondary-button connect-action' onClick={connect}>{text.retry}</button>}
      </section>
    </div>}
  </>;
}
