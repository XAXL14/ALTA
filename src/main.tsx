import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { AppErrorBoundary } from './components/ErrorBoundary';
import { App } from './App';
import { isTauri } from './utils/platform';
import './index.css';

if (!isTauri()) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary scope="root">
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
