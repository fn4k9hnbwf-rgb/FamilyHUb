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