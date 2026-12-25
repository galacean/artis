import { productConfig } from 'virtual:product-config';
import { lazy } from 'react';
import { mountApp } from './app/mount-app';
import { prepareConnectBootstrap } from './features/connect/bootstrap';
import { ConnectGate } from './features/connect/connect-gate';
import './styles.css';

const bootstrap = prepareConnectBootstrap();
const SessionTracePage = lazy(async () => ({ default: (await import('./features/session-trace/session-trace-page')).SessionTracePage }));

mountApp(<ConnectGate bootstrap={bootstrap} title={productConfig.brand.traceTitle}><SessionTracePage /></ConnectGate>, productConfig.brand.traceTitle, import.meta.hot);
