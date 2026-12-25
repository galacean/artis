import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app';
import '@galacean/design-system-ui/styles.css';
import './main.less';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
