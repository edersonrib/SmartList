import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Service Worker registration and update prompts are managed inside <PWAProvider>
createRoot(document.getElementById('root')!).render(<App />);
