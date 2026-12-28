import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { date, dateTime, daysFromNow, minor, number, storeName, words } from '../format';
import type { Revenue as Data, Transaction } from '../types';
import { Badge, Load, Notice, Page, Section, Stat, Table, useAction } from '../ui';

export function Transactions({ items, withUser }: { items: Transaction[]; withUser?: boolean }) {
  return (
    <Table label="Payments" head={['When', ...(withUser ? ['Who'] : []), 'What', 'Store', 'Amount']} empty="No payments yet.">
      {items.map((t) => (
        <tr key={t.id}>
          <td>{dateTime(t.at)}</td>
          {withUser ? (
            <td>
              <a href={`#/users/${t.user_id}`}>{t.email}</a>
            </td>
          ) : null}
          <td>
            {words(t.type)} {t.status === 'refunded' ? <Badge tone="warn">Refunded</Badge> : null}
            <small>{t.product_id}</small>
          </td>
          <td>
            {storeName(t.store)} {t.environment === 'production' ? null : <Badge>Test</Badge>}
          </td>
          <td>{t.amount_minor === null || !t.currency ? 'Not reported' : minor(t.amount_minor, t.currency)}</td>
        </tr>
      ))}
    </Table>
  );
}

function Retry({ id }: { id: string }) {
  const run = useAction(() => api.post<{ outcome: string }>(`/admin/purchase-events/${id}/retry`), 'Tried again. The list shows the result.');
  return (
    <button className="link" disabled={run.isPending} onClick={() => run.mutate(undefined)}>
      {run.isPending ? 'Trying…' : 'Try again'}
    </button>
  );
}

export function Range({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <div className="tabs" role="group" aria-label="Period">
      {[7, 30, 90, 365].map((d) => (
        <button key={d} aria-pressed={d === days} onClick={() => onChange(d)}>
          {d === 365 ? '1 year' : `${d} days`}
        </button>
      ))}
    </div>
  );
}

export function Revenue() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['revenue', days], queryFn: () => api.get<Data>('/admin/revenue', { from: daysFromNow(1 - days), to: daysFromNow(0) }) });
  return (
    <Page title="Revenue" intro="What customers paid, before store fees and taxes. Currencies are never added together.">
      <Range days={days} onChange={setDays} />
      <Load query={q}>
        {(d) => {
          const real = d.totals.filter((t) => t.environment === 'production');
          const test = d.totals.filter((t) => t.environment !== 'production');
          return (
            <>
              {real.length ? (
                <div className="stats">
                  {real.map((t) => (
                    <Stat
                      key={t.store + t.currency}
                      label={`${storeName(t.store)}, ${t.currency}`}
                      value={minor(t.net_minor, t.currency)}
                      note={`${number(t.payments)} payments${t.refunded_minor ? `, ${minor(t.refunded_minor, t.currency)} refunded` : ''}`}
                    />
                  ))}
                </div>
              ) : (
                <Notice>
                  No real payments between {date(d.from)} and {date(d.to)}.
                </Notice>
              )}
              {test.length ? (
                <p className="soft">
                  Test purchases, not real money: {test.map((t) => `${minor(t.net_minor, t.currency)} in the ${storeName(t.store)}`).join(', ')}.
                </p>
              ) : null}
              <Section title="Subscribers now">
                <Table label="Subscribers" head={['Plan', 'Status', 'Kind', 'People']} empty="No subscribers yet.">
                  {d.subscribers.map((s, i) => (
                    <tr key={i}>
                      <td>{words(s.plan_code || s.tier)}</td>
                      <td>
                        {words(s.status)} {s.is_trial ? <Badge>Free trial</Badge> : null}
                      </td>
                      <td>{s.environment === 'production' ? 'Real' : <Badge>Test</Badge>}</td>
                      <td>{number(s.users)}</td>
                    </tr>
                  ))}
                </Table>
              </Section>
              <Section title="Latest payments">
                <Transactions items={d.transactions} withUser />
              </Section>
              <Section title="Purchase events that need a look" note="RevenueCat tells the server about each purchase. Events that failed are listed here.">
                <Table label="Purchase events" head={['Received', 'Event', 'Status', 'Problem', '']} empty="Every event was handled.">
                  {d.webhook_events.map((e) => (
                    <tr key={e.id}>
                      <td>{dateTime(e.received_at)}</td>
                      <td>{words(e.type.toLowerCase())}</td>
                      <td>
                        <Badge tone={e.status === 'failed' ? 'bad' : 'warn'}>{words(e.status)}</Badge>
                        <small>{number(e.attempts)} attempts</small>
                      </td>
                      <td>{e.error ?? ''}</td>
                      <td>
                        <Retry id={e.id} />
                      </td>
                    </tr>
                  ))}
                </Table>
              </Section>
            </>
          );
        }}
      </Load>
    </Page>
  );
}
