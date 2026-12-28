import { useState } from 'react';

import { signIn } from '../api';
import { Field, fieldError, Notice } from '../ui';

export function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="gate">
      <img src="/email/rodo.png" alt="" width={88} height={88} />
      <h1>NutriQ Admin</h1>
      <p>Sign in with your NutriQ account. It needs a staff role.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          signIn(email.trim(), password)
            .then(onDone)
            .catch((err: Error) => setError(err))
            .finally(() => setBusy(false));
        }}>
        {error ? <Notice tone="bad">{error.message}</Notice> : null}
        <Field label="Email" error={fieldError(error, 'email')}>
          {(id, a) => <input id={id} {...a} type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="Password" error={fieldError(error, 'password')} hint="Signed up with Google? Set a password with “Forgot password” in the app first.">
          {(id, a) => <input id={id} {...a} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <button className="button" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
