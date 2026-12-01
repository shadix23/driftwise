import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/onest/400.css';
import '@fontsource/onest/500.css';
import '@fontsource/onest/600.css';
import '@fontsource/literata/500.css';
import '@fontsource/literata/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './landing.css';
import Landing from './Landing';

createRoot(document.getElementById('landing')!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
