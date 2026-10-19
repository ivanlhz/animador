import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadBundledFonts } from './text/fonts';
import './ui/styles.css';
import { initTheme } from './ui/theme';

initTheme();

// El layout de los textos necesita las fuentes incluidas: se pinta cuando están cargadas.
loadBundledFonts()
  .catch((error: unknown) => console.error(error))
  .finally(() =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  );
