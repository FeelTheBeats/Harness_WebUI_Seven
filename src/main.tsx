import './lib/polyfills'
import { applyTheme, resolveInitialTheme } from './lib/theme'

// Apply persisted/system theme before first paint (avoids a theme flash).
applyTheme(resolveInitialTheme())

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { LanguageProvider } from './lib/LanguageContext.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </StrictMode>,
)
