import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { ToastProvider } from './components/ui/ToastProvider'
import { AuthProvider } from './contexts/AuthProvider'
import { BackgroundProvider } from './contexts/BackgroundProvider'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename="/Music_Organizer_Website">
      <AuthProvider>
        <BackgroundProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </BackgroundProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
