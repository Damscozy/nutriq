import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';

import { api } from '../api';
import { BottomSheet } from '../BottomSheet';
import { date, dateTime, storeName, words } from '../format';
import type { Me, Person, PersonDetail, Role } from '../types';
import { Badge, Confirm, Field, fieldError, Load, Notice, Page, Section, Table, useAction, type Tone } from '../ui';
import { Transactions } from './Revenue';

const ROLES: [Role, string][] = [
  ['user', 'No access to this dashboard'],
  ['analyst', 'Analytics only'],
  ['nutrition_data_manager', 'Foods and feedback'],
  ['admin', 'Everything, including prices and roles'],
];
const roleName = (r: string) => (r === 'user' ? 'Customer' : words(r));
const statusTone = (s: string): Tone => (s === 'active' ? 'good' : s === 'suspended' ? 'bad' : 'warn');

type PageOf = { items: Person[]; next_before: string | null; next_before_id: string | null };

function List() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [paid, setPaid] = useState('');
  const search = useDeferredValue(q.trim());
  const people = useInfiniteQuery({
    queryKey: ['users', search, role, status, paid],
    initialPageParam: null as { before: string; before_id: string } | null,
    queryFn: ({ pageParam }) => api.get<PageOf>('/admin/users', { q: search, role, status, paid, limit: 50, ...pageParam }),
    getNextPageParam: (l) => (l.next_before && l.next_before_id ? { before: l.next_before, before_id: l.next_before_id } : null),
    placeholderData: (old) => old,
  });
  const items = people.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Page title="Users" intro="Accounts and what they pay for. Health, diet and food data is not shown here.">
      <div className="filters">
        <Field label="Search" icon="search">{(id) => <input id={id} type="search" placeholder="Name or email" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />}</Field>
        <Field label="Role" icon="shield">
          {(id) => (
            <select id={id} value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All</option>
              {ROLES.map(([r]) => (
                <option key={r} value={r}>
                  {roleName(r)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Account" icon="person">
          {(id) => (
            <select id={id} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          )}
        </Field>
        <Field label="Plan" icon="star">
          {(id) => (
            <select id={id} value={paid} onChange={(e) => setPaid(e.target.value)}>
              <option value="">All</option>
              <option value="true">Paid</option>
              <option value="false">Free</option>
            </select>
          )}
        </Field>
      </div>
      {people.error ? <Notice tone="bad">{people.error.message}</Notice> : null}
      {people.data ? (
        <Table label="Users" head={['Name', 'Plan', 'Role', 'Account', 'Country', 'Joined']} empty="Nobody matches this search.">
          {items.map((p) => (
            <tr key={p.id}>
              <td>
                <a href={`#/users/${p.id}`}>{p.full_name || p.email}</a>
                <small>{p.email}</small>
              </td>
              <td>{p.tier === 'free' ? <span className="soft">Free</span> : <Badge tone="good">{words(p.tier)}</Badge>}</td>
              <td>{roleName(p.role)}</td>
              <td>
                <Badge tone={statusTone(p.status)}>{words(p.status)}</Badge>
              </td>
              <td>{p.country_code}</td>
              <td>{date(p.created_at)}</td>
            </tr>
          ))}
        </Table>
      ) : people.error ? null : (
        <div className="loading">Loading…</div>
      )}
      {people.hasNextPage ? (
        <button className="button quiet" disabled={people.isFetchingNextPage} onClick={() => void people.fetchNextPage()}>
          {people.isFetchingNextPage ? 'Loading…' : 'Show more'}
        </button>
      ) : null}
    </Page>
  );
}

function RoleDialog({ p, onClose }: { p: PersonDetail; onClose: () => void }) {
  const [role, setRole] = useState<Role>(p.role);
  const [reason, setReason] = useState('');
  const save = useAction(() => api.patch(`/admin/users/${p.id}`, { role, reason }), 'Role changed.');
  return (
    <BottomSheet title={`Role for ${p.email}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        <fieldset>
          <legend>Role</legend>
          {ROLES.map(([r, what]) => (
            <label key={r} className="check">
              <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} />
              <span>
                {roleName(r)}
                <small>{what}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <Field label="Reason" icon="note" hint="Kept in the activity log." error={fieldError(save.error, 'reason')}>
          {(id, a) => <input id={id} {...a} required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className={role === 'admin' ? 'button danger' : 'button'} disabled={save.isPending || role === p.role}>
            {role === 'admin' && p.role !== 'admin' ? 'Make admin' : 'Save'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

function Detail({ id, me }: { id: string; me: Me }) {
  const q = useQuery({ queryKey: ['user', id], queryFn: () => api.get<PersonDetail>(`/admin/users/${encodeURIComponent(id)}`) });
  const [open, setOpen] = useState<'role' | 'status' | 'signout' | null>(null);
  const close = () => setOpen(null);
  const status = useAction((v: { status: string; reason: string }) => api.patch(`/admin/users/${id}`, v), 'Saved.');
  const out = useAction(() => api.post(`/admin/users/${id}/sign-out`), 'Signed out on every device.');
  const sync = useAction(() => api.post(`/admin/users/${id}/sync-purchases`), 'Checked with RevenueCat.');
  return (
    <Load query={q}>
      {(p) => {
        const s = p.subscription;
        const mine = p.id === me.id;
        const suspended = p.status === 'suspended';
        return (
          <Page title={p.full_name || p.email} intro={<a href="#/users">All users</a>}>
            <dl className="facts">
              <div>
                <dt>Email</dt>
                <dd>
                  {p.email} {p.email_verified ? null : <Badge tone="warn">Not verified</Badge>}
                </dd>
              </div>
              <div>
                <dt>Account</dt>
                <dd>
                  <Badge tone={statusTone(p.status)}>{words(p.status)}</Badge>
                </dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>{roleName(p.role)}</dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{date(p.created_at)}</dd>
              </div>
              <div>
                <dt>Last signed in</dt>
                <dd>{p.last_session_at ? dateTime(p.last_session_at) : 'Not recorded'}</dd>
              </div>
              <div>
                <dt>Onboarding</dt>
                <dd>{p.onboarded ? 'Finished' : 'Not finished'}</dd>
              </div>
            </dl>
            {mine ? (
              <Notice>This is you. Another admin has to change your role or suspend you.</Notice>
            ) : (
              <div className="row">
                <button className="button quiet" onClick={() => setOpen('role')}>
                  Change role
                </button>
                <button className="button quiet" onClick={() => setOpen('signout')}>
                  Sign out everywhere
                </button>
                <button className={suspended ? 'button quiet' : 'button danger'} onClick={() => setOpen('status')} disabled={p.status !== 'active' && !suspended}>
                  {suspended ? 'Lift suspension' : 'Suspend'}
                </button>
              </div>
            )}
            <Section
              title="Subscription"
              actions={
                me.setup.purchase_sync ? (
                  <button className="button quiet" disabled={sync.isPending} onClick={() => sync.mutate(undefined)}>
                    {sync.isPending ? 'Checking…' : 'Check with RevenueCat'}
                  </button>
                ) : null
              }>
              <dl className="facts">
                <div>
                  <dt>Plan</dt>
                  <dd>
                    {s.tier_name} {s.is_trial ? <Badge>Free trial</Badge> : null} {s.environment && s.environment !== 'production' ? <Badge>Test</Badge> : null}
                  </dd>
                </div>
                {s.tier === 'free' ? null : (
                  <>
                    <div>
                      <dt>Status</dt>
                      <dd>{words(s.status)}</dd>
                    </div>
                    <div>
                      <dt>Store</dt>
                      <dd>{storeName(s.store)}</dd>
                    </div>
                    <div>
                      <dt>{s.will_renew ? 'Renews' : 'Ends'}</dt>
                      <dd>{s.expires_at ? date(s.expires_at) : 'No end date'}</dd>
                    </div>
                  </>
                )}
              </dl>
              <Table label="Subscription history" head={['When', 'What happened', 'Plan after', 'Status after']} empty="No subscription history.">
                {p.history.map((h) => (
                  <tr key={h.id}>
                    <td>{dateTime(h.effective_at)}</td>
                    <td>{words(h.event_type.toLowerCase())}</td>
                    <td>{words(h.new_tier)}</td>
                    <td>{words(h.new_status)}</td>
                  </tr>
                ))}
              </Table>
            </Section>
            <Section title="Payments" note="Refunds are made in the App Store or Google Play, not here.">
              <Transactions items={p.transactions} />
            </Section>
            {open === 'role' ? <RoleDialog p={p} onClose={close} /> : null}
            {open === 'signout' ? (
              <Confirm title="Sign out everywhere?" action="Sign out" onClose={close} busy={out.isPending} onConfirm={() => out.mutate(undefined, { onSettled: close })}>
                <p>{p.email} has to sign in again on every device.</p>
              </Confirm>
            ) : null}
            {open === 'status' ? (
              <Confirm
                title={suspended ? 'Lift the suspension?' : `Suspend ${p.email}?`}
                action={suspended ? 'Lift suspension' : 'Suspend'}
                danger={!suspended}
                needsReason
                busy={status.isPending}
                onClose={close}
                onConfirm={(reason) => status.mutate({ status: suspended ? 'active' : 'suspended', reason }, { onSettled: close })}>
                <p>
                  {suspended
                    ? 'They can sign in again.'
                    : 'They are signed out and cannot sign in. Nothing is deleted. A store subscription keeps charging until they cancel it in the store.'}
                </p>
              </Confirm>
            ) : null}
          </Page>
        );
      }}
    </Load>
  );
}

export const People = ({ me, id }: { me: Me; id?: string }) => (id ? <Detail key={id} id={id} me={me} /> : <List />);
