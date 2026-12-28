import { useState } from 'react';

import { signIn } from '../api';
import { Scene, Stage } from '../Rodo';
import { Field, fieldError, FieldIcon, Notice } from '../ui';

export function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <Stage
      title="NutriQ Admin"
      intro="Sign in with your NutriQ account. It needs a staff role."
      scene={<Scene says={peeking ? 'Not looking' : 'Good to see you'} left="chart" right="lock" mood={peeking ? (shown ? 'sneak' : 'peek') : 'happy'} />}>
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
        <Field label="Email" icon="mail" error={fieldError(error, 'email')}>
          {(id, a) => <input id={id} {...a} type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="Password" icon="lock" error={fieldError(error, 'password')} hint="Signed up with Google? Set a password with “Forgot password” in the app first.">
          {(id, a) => (
            <>
              <input id={id} {...a} type={shown ? 'text' : 'password'} autoComplete="current-password" required onFocus={() => setPeeking(true)} onBlur={() => setPeeking(false)} value={password} onChange={(e) => setPassword(e.target.value)} />
              {/* The focus stays in the field, so the keyboard does not close. */}
              <button type="button" className="reveal" aria-label={shown ? 'Hide password' : 'Show password'} onPointerDown={(e) => e.preventDefault()} onClick={() => setShown(!shown)}>
                <FieldIcon name={shown ? 'eyeOff' : 'eye'} />
              </button>
            </>
          )}
        </Field>
        <button className="button large" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </Stage>
  );
}
