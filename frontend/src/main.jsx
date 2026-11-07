import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { registerServiceWorker } from './pwa/registerServiceWorker'
import { startInstallCapture } from './hooks/useInstallPrompt'
import './styles/index.css'

startInstallCapture() // `beforeinstallprompt` fires early; keep it until the user menu can offer "Install app"
registerServiceWorker() // production builds only

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
