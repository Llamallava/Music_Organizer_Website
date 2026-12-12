import type { Session, User } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

export type AuthState = {
  session: Session | null
  user: User | null
  isLoading: boolean
}

export const AuthContext = createContext<AuthState>({ session: null, user: null, isLoading: true })

/** The single app-wide auth session (one Supabase subscription for the whole app). */
export const useAuth = () => useContext(AuthContext)
