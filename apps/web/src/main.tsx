import { productConfig } from 'virtual:product-config';
import { lazy } from 'react';
import { mountApp } from './app/mount-app';
import { prepareConnectBootstrap, watchConnectInvitations } from './features/connect/bootstrap';
import { ConnectGate } from './features/connect/connect-gate';
import { createPageLoader } from './app/page-loader';
import './styles.css';

const bootstrap = prepareConnectBootstrap();
const disposeInvitations = watchConnectInvitations();
const App = lazy(createPageLoader(async () => ({ default: (await import('./app/app')).App }), bootstrap === undefined));

import.meta.hot?.dispose(disposeInvitations);
mountApp(<ConnectGate bootstrap={bootstrap} title={productConfig.brand.title}><App /></ConnectGate>, productConfig.brand.title, import.meta.hot);
