import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { BrowserRouter } from 'react-router-dom'

createRoot(document.getElementById('root')).render(
  // basename follows Vite's base, so the app also works under a sub-path
  // (e.g. built with --base=/aria/)
  <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <StrictMode>
    <App />
  </StrictMode>
  </BrowserRouter>
)
