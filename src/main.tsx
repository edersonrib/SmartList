import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Progressive Web App service worker for offline-first asset caching
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Non-fatal in sandboxed iframe previews where SW registration may be restricted
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
