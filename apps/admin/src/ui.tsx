import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { ApiError } from './api';
import { BottomSheet } from './BottomSheet';
import { FIELD_ICONS, type FieldIconName } from '../../mobile/src/components/ui/fieldIcons';
import { LookContext, type Look } from './look';
import { Rodo, Rolling, Sticker, Words } from './Rodo';

export type Tone = 'good' | 'warn' | 'bad' | 'plain';

export function Page({ title, intro, actions, lead, children }: {
  title: string;
  intro?: ReactNode;
  actions?: ReactNode;
  /** The one number the page is opened for, with Rodo beside it. */
  lead?: { label: string; value: string };
  children: ReactNode;
}) {
  const { field, sticker } = useContext(LookContext);
  return (
    <>
      <header className={`page-head ${field}`}>
        <div>
          <h1>
            <Words>{title}</Words>
          </h1>
          {intro ? <p>{intro}</p> : null}
          {lead ? (
            <p className="lead">
              <strong>
                <Rolling>{lead.value}</Rolling>
              </strong>
              {lead.label}
            </p>
          ) : null}
          {actions ? <div className="row">{actions}</div> : null}
        </div>
        {lead ? <Rodo size={148} reactTo={lead.value} /> : <Sticker name={sticker} size={112} className="pop" />}
      </header>
      {children}
    </>
  );
}

export function Section({ title, note, actions, children }: { title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          {note ? <p>{note}</p> : null}
        </div>
        {actions ? <div className="row">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export const Badge = ({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;

export const Notice = ({ tone = 'plain', title, children }: { tone?: Tone; title?: string; children: ReactNode }) => (
  <div className={`notice ${tone}`} role={tone === 'bad' ? 'alert' : undefined}>
    {title ? <strong>{title}</strong> : null}
    <div>{children}</div>
  </div>
);

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{typeof value === 'string' ? <Rolling>{value}</Rolling> : value}</strong>
      {note ? <small>{note}</small> : null}
    </div>
  );
}

/** A sticker on a coloured disc, which keeps white stickers visible on a white card. */
export const Disc = ({ sticker, field, size = 44 }: Look & { size?: number }) => (
  <span className={`disc ${field}`} style={{ width: size, height: size }}>
    <Sticker name={sticker} size={size * 0.68} />
  </span>
);

/** Nothing to show yet: the page's own picture on a disc of its colour, and why. */
export function Empty({ children }: { children: ReactNode }) {
  const { field, sticker } = useContext(LookContext);
  return (
    <div className="empty">
      <Disc sticker={sticker} field={field} size={72} />
      <p>{children}</p>
    </div>
  );
}

/** A table that scrolls inside its own box on a narrow screen. */
export function Table({ head, children, empty, label }: { head: ReactNode[]; children: ReactNode[]; empty: string; label: string }) {
  if (children.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div className="table" tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Shows a query's loading and error states, and its data once there is some. */
export function Load<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) {
    return (
      <>
        {query.error ? <Notice tone="warn">Could not refresh: {query.error.message}</Notice> : null}
        {children(query.data)}
      </>
    );
  }
  if (query.error) {
    return (
      <Notice tone="bad" title="This could not be loaded">
        {query.error.message}{' '}
        <button className="link" onClick={() => void query.refetch()}>
          Try again
        </button>
      </Notice>
    );
  }
  return (
    <div className="loading" role="status">
      Loading…
    </div>
  );
}

/** Says at a glance what an input is for. The label says it in words. */
export const FieldIcon = ({ name }: { name: FieldIconName }) => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={FIELD_ICONS[name]} />
  </svg>
);

export function Field({ label, icon, hint, error, children }: { label: string; icon: FieldIconName; hint?: ReactNode; error?: string; children: (id: string, invalid: { 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const described = error || hint ? `${id}-note` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input">
        <FieldIcon name={icon} />
        {children(id, { ...(error ? { 'aria-invalid': true as const } : {}), ...(described ? { 'aria-describedby': described } : {}) })}
      </div>
      {error || hint ? (
        <small id={described} className={error ? 'error' : undefined}>
          {error ?? hint}
        </small>
      ) : null}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="switch" onClick={() => onChange(!checked)} />;
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

const ToastContext = createContext<(text: string, tone?: Tone) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; tone: Tone; id: number } | null>(null);
  const show = useCallback((text: string, tone: Tone = 'good') => setToast({ text, tone, id: Date.now() }), []);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toast) return;
    // An open sheet covers the rest of the page, so the message is put on top of it.
    box.current?.hidePopover?.();
    box.current?.showPopover?.();
    const t = setTimeout(() => setToast(null), toast.tone === 'bad' ? 9000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <ToastContext value={show}>
      {children}
      <div ref={box} popover="manual" className="toasts" role="status">
        {toast ? <div key={toast.id} className={`toast ${toast.tone}`}>{toast.text}</div> : null}
      </div>
    </ToastContext>
  );
}

/** Runs a change, says how it went and reloads what is on screen, since most changes show up in several places. */
export function useAction<V, R>(run: (v: V) => Promise<R>, done?: string | ((r: R) => void)) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation<R, Error, V>({
    mutationFn: run,
    onSuccess: async (r) => {
      if (typeof done === 'function') done(r);
      else if (done) toast(done);
      await qc.invalidateQueries();
    },
    onError: (e) => {
      if (!(e instanceof ApiError && Object.keys(e.details).length)) toast(e.message, 'bad');
    },
  });
}

/** The server's message for one form field. */
export const fieldError = (e: Error | null, name: string): string | undefined => (e instanceof ApiError ? e.details[name] : undefined);

/** Field errors that no field on screen claims. */
export function OtherErrors({ error, except }: { error: Error | null; except: string[] }) {
  if (!(error instanceof ApiError)) return null;
  const rest = Object.entries(error.details).filter(([k]) => !except.includes(k));
  if (rest.length === 0) return null;
  return (
    <Notice tone="bad" title={error.message}>
      {rest.map(([k, v]) => (
        <div key={k}>
          {k}: {v}
        </div>
      ))}
    </Notice>
  );
}

/** Asks before a change that people would notice. */
export function Confirm({ title, children, action, danger, needsReason, busy, blocked, onConfirm, onClose }: {
  title: string;
  children: ReactNode;
  action: string;
  danger?: boolean;
  needsReason?: boolean;
  busy?: boolean;
  /** Something inside still has to be answered. */
  blocked?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <BottomSheet title={title} onClose={onClose} mood={danger ? 'calm' : 'happy'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(reason.trim());
        }}>
        <div className="prose">{children}</div>
        {needsReason ? (
          <Field label="Reason" icon="note" hint="Kept in the activity log.">
            {(id, a) => <input id={id} {...a} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} autoFocus />}
          </Field>
        ) : null}
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className={danger ? 'button danger' : 'button'} disabled={busy || blocked || (needsReason && reason.trim().length < 3)}>
            {busy ? 'Working…' : action}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
