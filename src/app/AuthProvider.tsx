import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { getAuthClient } from '../services/auth'
import { localMode } from '../services/archive'

type AuthState = {
  client: SupabaseClient | null
  session: Session | null
  loading: boolean
  problem: string
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<SupabaseClient | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(!localMode)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (localMode) return
    try {
      const auth = getAuthClient()
      setClient(auth)
      const { data: { subscription } } = auth.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession)
        setLoading(false)
      })
      return () => subscription.unsubscribe()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Authentication could not be initialized.')
      setLoading(false)
    }
  }, [])

  async function signOut() {
    if (!client) throw new Error('Authentication is unavailable.')
    const { error } = await client.auth.signOut()
    if (error) throw error
  }

  return <AuthContext.Provider value={{ client, session, loading, problem, signOut }}>
    {children}
  </AuthContext.Provider>
}

export function useAuth() {
  const state = useContext(AuthContext)
  if (!state) throw new Error('The authentication provider is unavailable.')
  return state
}
