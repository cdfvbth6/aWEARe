import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App, { appDeps } from './App';
import './index.css';

void appDeps.then((deps) =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App deps={deps} />
    </StrictMode>,
  ),
);
