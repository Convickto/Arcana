import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined' && !window.location.hostname.endsWith('itch.zone')) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Ignore SW registration failures inside restricted browser sandboxes/iframes.
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
