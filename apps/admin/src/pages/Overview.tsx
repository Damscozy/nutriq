import { useQuery } from '@tanstack/react-query';

import { api } from '../api';
import { DayChart } from '../chart';
import { dateTime, number, percentChange, storeName, words } from '../format';
import type { Me, Overview as Data } from '../types';
import { Badge, Load, Notice, Page, Section, Stat } from '../ui';
import { useHealth } from './Health';

const PAYING = ['active', 'trialing', 'grace_period', 'billing_issue', 'cancelled'];

function Setup({ me }: { me: Me }) {
  const rows: [string, boolean, string][] = [
    ['Purchases reach the server', me.setup.purchase_webhook, 'Set REVENUECAT_WEBHOOK_AUTH on the server.'],
    ['Purchases can be checked again', me.setup.purchase_sync, 'Set REVENUECAT_SECRET_API_KEY on the server.'],
    ['Prices can be changed here', me.setup.pricing, 'Set REVENUECAT_V2_API_KEY on the server.'],
    ['AI assistant', me.setup.ai, 'Add an AI key on the server.'],
  ];
  return (
    <ul className="checks">
      {rows.map(([name, ok, fix]) => (
        <li key={name}>
          <Badge tone={ok ? 'good' : 'warn'}>{ok ? 'Ready' : 'Not set up'}</Badge>
          <span>
            {name}
            {ok ? null : <small>{fix}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Overview({ me }: { me: Me }) {
  const q = useQuery({ queryKey: ['overview'], queryFn: () => api.get<Data>('/admin/overview'), refetchInterval: 60_000 });
  const health = useHealth(60, 60_000);
  const failing = [...(health.data?.providers ?? []), ...(health.data?.endpoints ?? [])].filter((i) => i.state === 'failing').length;
  return (
    <Page title="Overview" lead={{ label: 'accounts', value: q.data ? number(q.data.users.total) : '–' }}>
      <Load query={q}>
        {(d) => {
          const real = d.subscribers.filter((s) => s.environment === 'production' && PAYING.includes(s.status));
          const paying = real.filter((s) => !s.is_trial).reduce((n, s) => n + s.users, 0);
          const trials = real.filter((s) => s.is_trial).reduce((n, s) => n + s.users, 0);
          const test = d.subscribers.filter((s) => s.environment !== 'production').reduce((n, s) => n + s.users, 0);
          const change = percentChange(d.users.previous_7_days, d.users.last_7_days);
          const failed = d.webhooks_30d.find((w) => w.status === 'failed');
          return (
            <>
              {failing ? (
                <Notice tone="bad" title={failing === 1 ? 'Something is failing' : `${number(failing)} things are failing`}>
                  An endpoint or a provider did not work the last time it was called. <a href="#/health">See which</a>
                </Notice>
              ) : null}
              {d.open_price_change ? (
                <Notice tone="warn" title="A price change is open">
                  {storeName(d.open_price_change.store)}: {words(d.open_price_change.status)}. <a href="#/prices">Review it</a>
                </Notice>
              ) : null}
              {failed ? (
                <Notice tone="bad" title={`${number(failed.events)} purchase ${failed.events === 1 ? 'event' : 'events'} failed in the last 30 days`}>
                  The last one was on {dateTime(failed.last_at)}. <a href="#/revenue">See them and try again</a>
                </Notice>
              ) : null}
              <div className="stats">
                <Stat
                  label="New in 7 days"
                  value={number(d.users.last_7_days)}
                  note={change === null ? `${number(d.users.previous_7_days)} the week before` : `${change >= 0 ? '+' : ''}${change}% on the week before`}
                />
                <Stat label="Finished onboarding" value={number(d.users.onboarded)} note={`of ${number(d.users.total)} accounts`} />
                <Stat label="Paying" value={number(paying)} note={`${number(trials)} on a free trial${test ? `, ${number(test)} test purchases` : ''}`} />
                <Stat label="Open feedback" value={number(d.open_feedback)} note={<a href="#/feedback">Open the inbox</a>} />
              </div>
              <Section title="New accounts" note="Per day, last 30 days">
                <DayChart data={d.signups} kind="columns" unit="New accounts" />
              </Section>
              <Section title="Setup">
                <Setup me={me} />
              </Section>
            </>
          );
        }}
      </Load>
    </Page>
  );
}
