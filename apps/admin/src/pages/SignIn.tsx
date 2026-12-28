import { useState, type ReactNode } from 'react';

import { ApiError, firstPassword, forgotPassword, resetPassword, signIn } from '../api';
import type { FieldIconName } from '../../../mobile/src/components/ui/fieldIcons';
import { Scene, Stage, type StickerName } from '../Rodo';
import { Field, fieldError, FieldIcon, Notice } from '../ui';

/** Rodo covers its eyes while a password is typed, and lowers one hand when it is shown. */
function usePeek() {
  const [peeking, setPeeking] = useState(false);
  const [shown, setShown] = useState(false);
  const scene = (says: string, left: StickerName, right: StickerName) => (
    <Scene says={peeking ? 'Not looking' : says} left={left} right={right} mood={peeking ? (shown ? 'sneak' : 'peek') : 'happy'} />
  );
  return { scene, shown, setShown, setPeeking };
}

function Password({ label, icon = 'lock', hint, error, value, onChange, peek, current }: {
  label: string;
  icon?: FieldIconName;
  hint?: ReactNode;
  error?: string;
  value: string;
  onChange: (v: string) => void;
  peek: ReturnType<typeof usePeek>;
  current?: boolean;
}) {
  const { shown, setShown, setPeeking } = peek;
  return (
    <Field label={label} icon={icon} error={error} hint={hint}>
      {(id, a) => (
        <>
          <input id={id} {...a} type={shown ? 'text' : 'password'} autoComplete={current ? 'current-password' : 'new-password'} required onFocus={() => setPeeking(true)} onBlur={() => setPeeking(false)} value={value} onChange={(e) => onChange(e.target.value)} />
          {/* The focus stays in the field, so the keyboard does not close. */}
          <button type="button" className="reveal" aria-label={shown ? 'Hide password' : 'Show password'} onPointerDown={(e) => e.preventDefault()} onClick={() => setShown(!shown)}>
            <FieldIcon name={shown ? 'eyeOff' : 'eye'} />
          </button>
        </>
      )}
    </Field>
  );
}

function NewPassword({ value, onChange, again, onAgain, error, peek }: { value: string; onChange: (v: string) => void; again: string; onAgain: (v: string) => void; error: Error | null; peek: ReturnType<typeof usePeek> }) {
  return (
    <>
      <Password label="New password" value={value} onChange={onChange} peek={peek} error={fieldError(error, 'new_password')} hint="At least 8 characters, with a letter and a number." />
      <Password label="New password again" value={again} onChange={onAgain} peek={peek} error={fieldError(error, 'confirm_password')} />
    </>
  );
}

/** Runs one request at a time and keeps its error for the form. */
function useSend() {
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    job()
      .catch((e: Error) => setError(e))
      .finally(() => setBusy(false));
  };
  return { error, busy, run };
}

const Failed = ({ error }: { error: Error | null }) => (error ? <Notice tone="bad">{error.message}</Notice> : null);

const Back = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="button quiet large" onClick={onClick}>
    Back to sign in
  </button>
);

const code = (e: unknown) => (e instanceof ApiError ? e.code : '');

export function SignIn({ onDone, notice }: { onDone: () => void; notice?: string }) {
  const [step, setStep] = useState<'signin' | 'forgot' | 'first'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const peek = usePeek();
  const { error, busy, run } = useSend();
  const address = email.trim();

  if (step === 'forgot') return <Forgot email={email} onEmail={setEmail} onBack={() => setStep('signin')} />;
  if (step === 'first') {
    return (
      <FirstPassword
        email={address}
        temporary={password}
        onDone={onDone}
        onBack={() => {
          setPassword('');
          setStep('signin');
        }}
      />
    );
  }
  return (
    <Stage title="NutriQ Admin" intro="Sign in with your NutriQ account. It needs a staff role." scene={peek.scene('Good to see you', 'chart', 'lock')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() =>
            signIn(address, password).then(onDone, (err) => {
              if (code(err) !== 'PASSWORD_CHANGE_REQUIRED') throw err;
              setStep('first');
            }),
          );
        }}>
        <Failed error={error} />
        {notice && !error ? <Notice tone="good">{notice}</Notice> : null}
        <Field label="Email" icon="mail" error={fieldError(error, 'email')}>
          {(id, a) => <input id={id} {...a} type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Password label="Password" current value={password} onChange={setPassword} peek={peek} error={fieldError(error, 'password')} />
        <button type="button" className="link" onClick={() => setStep('forgot')}>
          Forgot password?
        </button>
        <button className="button large" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </Stage>
  );
}

function Forgot({ email, onEmail, onBack }: { email: string; onEmail: (v: string) => void; onBack: () => void }) {
  const [sentTo, setSentTo] = useState('');
  const { error, busy, run } = useSend();
  const ask = () => run(() => forgotPassword(email.trim()).then(() => setSentTo(email.trim())));
  if (sentTo) {
    return (
      <Stage title="Check your email" intro={`If ${sentTo} has an account, a link to choose a new password is on its way.`} scene={<Scene says="Off it goes" left="check" right="clock" reactTo={sentTo} />}>
        <Failed error={error} />
        <p>The link works once, for 30 minutes. Look in your spam folder too.</p>
        <button type="button" className="button large" onClick={onBack}>
          Back to sign in
        </button>
        <button type="button" className="button quiet large" disabled={busy} onClick={ask}>
          {busy ? 'Sending…' : 'Send another link'}
        </button>
      </Stage>
    );
  }
  return (
    <Stage title="Forgot your password?" intro="We will email you a link to choose a new one." scene={<Scene says="It happens" left="lock" right="search" />}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}>
        <Failed error={error} />
        <Field label="Email" icon="mail" error={fieldError(error, 'email')} hint="This also works if you sign in to the app with Google and have no password yet.">
          {(id, a) => <input id={id} {...a} type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => onEmail(e.target.value)} />}
        </Field>
        <button className="button large" disabled={busy}>
          {busy ? 'Sending…' : 'Email me a link'}
        </button>
        <Back onClick={onBack} />
      </form>
    </Stage>
  );
}

/** An invited person's first sign-in: the code from their email, and a password of their own. */
function FirstPassword({ email, temporary, onDone, onBack }: { email: string; temporary: string; onDone: () => void; onBack: () => void }) {
  const [digits, setDigits] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [resent, setResent] = useState(false);
  const peek = usePeek();
  const { error, busy, run } = useSend();
  return (
    <Stage title="Choose your own password" intro={`We emailed a 6-digit code to ${email}.`} scene={peek.scene('Welcome to the team', 'check', 'lock')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setResent(false);
          run(() => firstPassword({ email, temporary_password: temporary, code: digits, new_password: next, confirm_password: again }).then(onDone));
        }}>
        <Failed error={error} />
        {resent && !error ? <Notice tone="good">We sent a new code. The earlier one no longer works.</Notice> : null}
        <Field label="Code from the email" icon="shield" error={fieldError(error, 'code')} hint="It works for 15 minutes.">
          {(id, a) => <input id={id} {...a} inputMode="numeric" autoComplete="one-time-code" required autoFocus pattern="[0-9]{6}" maxLength={6} title="The 6 digits from the email" value={digits} onChange={(e) => setDigits(e.target.value.replace(/\D/g, ''))} />}
        </Field>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() =>
            // Signing in with the temporary password again is what sends a code.
            run(() =>
              signIn(email, temporary).then(onDone, (err) => {
                if (code(err) !== 'PASSWORD_CHANGE_REQUIRED') throw err;
                setDigits('');
                setResent(true);
              }),
            )
          }>
          Send a new code
        </button>
        <NewPassword value={next} onChange={setNext} again={again} onAgain={setAgain} error={error} peek={peek} />
        <button className="button large" disabled={busy}>
          {busy ? 'One moment…' : 'Save and sign in'}
        </button>
        <Back onClick={onBack} />
      </form>
    </Stage>
  );
}

/** Opened by the link in a reset email. */
export function ResetPassword({ token, onDone, onLeave }: { token: string; onDone: () => void; onLeave: () => void }) {
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const peek = usePeek();
  const { error, busy, run } = useSend();
  return (
    <Stage title="Choose a new password" intro="It signs you out everywhere else, and changes your password in the app too." scene={peek.scene('Make it a good one', 'pencil', 'lock')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() => resetPassword({ token, new_password: next, confirm_password: again }).then(onDone));
        }}>
        <Failed error={error} />
        <NewPassword value={next} onChange={setNext} again={again} onAgain={setAgain} error={error} peek={peek} />
        <button className="button large" disabled={busy}>
          {busy ? 'Saving…' : 'Save password'}
        </button>
        <Back onClick={onLeave} />
      </form>
    </Stage>
  );
}
