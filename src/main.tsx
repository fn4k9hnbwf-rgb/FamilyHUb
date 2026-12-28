
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import AuthGate from './AuthGate.tsx'
import PasswordRecoveryGate from './PasswordRecoveryGate.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PasswordRecoveryGate>
    <AuthGate>
      <App />
    </AuthGate>
    </PasswordRecoveryGate>
  </StrictMode>,
)
