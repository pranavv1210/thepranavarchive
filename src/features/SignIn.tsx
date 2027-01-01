import { useState } from 'react'
import type { FormEvent } from 'react'
import { LockKeyhole } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { BrandMark } from '../components/BrandMark'

export function SignIn({ client }: { client: SupabaseClient }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw error
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Sign-in failed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-screen">
    <section className="auth-card" aria-labelledby="sign-in-heading">
      <Link className="auth-wordmark" to="/" aria-label="The Pranav Archive">
        <BrandMark className="auth-brand-mark" />
        <span className="auth-wordmark-copy"><span>THE PRANAV </span><span>ARCHIVE</span></span>
      </Link>
      <LockKeyhole size={24} aria-hidden="true" />
      <p className="eyebrow">Private Collection</p>
      <h1 id="sign-in-heading">Sign in to your archive</h1>
      <p className="auth-copy">Use your existing archive account to continue.</p>
      <form className="auth-form" onSubmit={submit}>
        <label className="field">Email
          <input type="email" name="email" autoComplete="username" required value={email}
            onChange={event => setEmail(event.target.value)} />
        </label>
        <label className="field">Password
          <input type="password" name="password" autoComplete="current-password" required value={password}
            onChange={event => setPassword(event.target.value)} />
        </label>
        {problem && <p className="problem" role="alert">{problem}</p>}
        <button className="button primary" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign In'}
        </button>
      </form>
    </section>
  </main>
}
