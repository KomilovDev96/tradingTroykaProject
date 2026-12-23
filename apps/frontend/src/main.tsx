import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './shared/motion/motion.css'
import { startSpotlight } from './shared/motion/motion'
import App from './app/App.tsx'
import { initTelegramMiniApp } from './shared/telegram/miniApp'

initTelegramMiniApp()

startSpotlight()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
