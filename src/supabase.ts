import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Supabase-Konfiguration fehlt.')
}

const preferenceKey = 'familyhub-remember-login'

let rememberLogin =
  sessionStorage.getItem(preferenceKey) !== 'false'

export function setRememberLogin(remember: boolean) {
  rememberLogin = remember

  if (remember) {
    sessionStorage.removeItem(preferenceKey)
  } else {
    sessionStorage.setItem(preferenceKey, 'false')
  }
}

// Only devices where the user opted into persistent sign-in may use the offline cache.
export function getRememberedUserId(): string | null {
  if (!rememberLogin) return null
  try {
    const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    return typeof saved?.user?.id === 'string' ? saved.user.id : null
  } catch { return null }
}

const authStorage = {
  getItem(key: string) {
    return rememberLogin
      ? localStorage.getItem(key)
      : sessionStorage.getItem(key)
  },

  setItem(key: string, value: string) {
    if (rememberLogin) {
      localStorage.setItem(key, value)
      sessionStorage.removeItem(key)
    } else {
      sessionStorage.setItem(key, value)
      localStorage.removeItem(key)
    }
  },

  removeItem(key: string) {
    localStorage.removeItem(key)
    sessionStorage.removeItem(key)
  }
}

const recoveryUrl = new URL(window.location.href)
const recoveryHash = new URLSearchParams(
  recoveryUrl.hash.slice(1)
)

type RecoveryState =
  | { status: 'none' | 'loading' | 'invalid' }
  | { status: 'ready'; userId: string; email: string }

let recoveryState: RecoveryState = {
  status:
    recoveryUrl.searchParams.get('recovery') === '1' ||
    recoveryHash.get('type') === 'recovery'
      ? 'loading'
      : 'none'
}

const recoveryListeners = new Set<() => void>()

function setRecoveryState(state: RecoveryState) {
  recoveryState = state
  recoveryListeners.forEach(listener => listener())
}

export function getRecoveryState() {
  return recoveryState
}

export function subscribeRecovery(listener: () => void) {
  recoveryListeners.add(listener)
  return () => {
    recoveryListeners.delete(listener)
  }
}

export function endPasswordRecovery() {
  const url = new URL(window.location.href)
  url.searchParams.delete('recovery')
  url.hash = ''
  window.history.replaceState(null, '', url.href)
  setRecoveryState({ status: 'none' })
}

export const supabase = createClient(
  supabaseUrl,
  supabaseKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: authStorage
    }
  }
)

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) {
    setRecoveryState({
      status: 'ready',
      userId: session.user.id,
      email: session.user.email ?? ''
    })
  } else if (
    event === 'INITIAL_SESSION' &&
    recoveryState.status === 'loading'
  ) {
    setRecoveryState({ status: 'invalid' })
  } else if (
    recoveryState.status === 'ready' &&
    (
      event === 'SIGNED_OUT' ||
      (session && session.user.id !== recoveryState.userId)
    )
  ) {
    setRecoveryState({ status: 'invalid' })
  }
})
