// Превью режима «Теплица» до подключения в App.tsx: http://localhost:5190/greenhouse.html (только dev).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/onest/400.css';
import '@fontsource/onest/500.css';
import '@fontsource/onest/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '../index.css';
import GreenhouseMode from './GreenhouseMode.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
      <GreenhouseMode />
    </main>
  </StrictMode>,
);
