
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import AuthGate from './AuthGate.tsx'
import OfflineShoppingGate from './OfflineShoppingGate.tsx'
import PasswordRecoveryGate from './PasswordRecoveryGate.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PasswordRecoveryGate>
    <OfflineShoppingGate>
    <AuthGate>
      <App />
    </AuthGate>
    </OfflineShoppingGate>
    </PasswordRecoveryGate>
  </StrictMode>,
)

// Cache the public, versioned app shell only; never cache Supabase responses.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined)
}
