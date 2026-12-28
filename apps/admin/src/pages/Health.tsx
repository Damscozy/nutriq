import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { ago, dateTime, number, percent, time, words } from '../format';
import type { HealthItem, HealthReport, HealthState } from '../types';
import { Badge, Empty, Load, Notice, Page, Section, Table, type Tone } from '../ui';

const STATES: Record<HealthState, [Tone, string]> = {
  failing: ['bad', 'Failing'],
  unsteady: ['warn', 'Unsteady'],
  working: ['good', 'Working'],
  no_calls: ['plain', 'Not used yet'],
  not_set_up: ['plain', 'Not set up'],
};

const PROVIDERS: Record<string, [string, string]> = {
  database: ['Database', 'Keeps everything'],
  email: ['Email', 'Codes, password resets, invites and newsletters'],
  push: ['Notifications', 'Expo, which passes them to Firebase and Apple'],
  revenuecat_purchases: ['RevenueCat purchases', 'Checks what a customer has paid for'],
  revenuecat_prices: ['RevenueCat prices', 'Reads and changes store prices'],
  google: ['Google sign-in', 'Checks people who sign in with Google'],
  openai: ['OpenAI', 'The AI assistant and AI plans'],
  redis: ['Redis', 'Request limits and job locks'],
};
export const providerName = (s: string) => PROVIDERS[s]?.[0] ?? words(s);

const REASONS: Record<string, string> = {
  timeout: 'No answer in time',
  no_connection: 'Could not connect',
  address_not_found: 'Its address was not found',
  bad_certificate: 'Its security certificate is wrong',
  not_sent: 'The email was not sent',
  status_401: 'It refused our key (401)',
  status_402: 'It wants a payment (402)',
  status_403: 'It refused access (403)',
  status_429: 'Too many requests (429)',
  INTERNAL: 'The server hit an error',
  SERVICE_UNAVAILABLE: 'A service it needs did not answer',
  AI_UNAVAILABLE: 'The AI service did not answer',
  AI_OUTPUT_INVALID: 'The AI gave an answer we could not use',
};
export function reason(s: string): string {
  if (REASONS[s]) return REASONS[s];
  if (s.startsWith('status_5')) return `It had a server error (${s.slice(7)})`;
  if (s.startsWith('sql_')) return `The database refused (${s.slice(4)})`;
  return words(s.toLowerCase());
}

const PERIODS: [number, string][] = [
  [15, '15 minutes'],
  [60, '1 hour'],
  [1440, '24 hours'],
  [10080, '7 days'],
];

const State = ({ of }: { of: HealthState }) => <Badge tone={STATES[of][0]}>{STATES[of][1]}</Badge>;
const troubled = (i: HealthItem) => i.state === 'failing' || i.state === 'unsteady';

/** "/api/v1" says nothing here: every endpoint starts with it. */
const endpoint = (s: string) => s.replace(' /api/v1', ' ');

export const useHealth = (minutes: number, every: number) =>
  useQuery({
    queryKey: ['health', minutes],
    queryFn: () => api.get<HealthReport>('/admin/health', { minutes }),
    refetchInterval: every,
    staleTime: 0,
    placeholderData: (old) => old,
  });

export function Health() {
  const [minutes, setMinutes] = useState(60);
  const [all, setAll] = useState(false);
  // A day or a week barely moves in five seconds, and adding it up is a lot of work for the database.
  const q = useHealth(minutes, minutes > 60 ? 60_000 : 5_000);
  const failing = q.data && [...q.data.providers, ...q.data.endpoints].filter((i) => i.state === 'failing').length;
  return (
    <Page title="Live health" lead={{ label: 'failing now', value: failing === undefined ? '–' : number(failing) }}>
      <div className="row between">
        <div className="tabs" role="group" aria-label="Period">
          {PERIODS.map(([m, name]) => (
            <button key={m} aria-pressed={m === minutes} onClick={() => setMinutes(m)}>
              {name}
            </button>
          ))}
        </div>
        {q.data ? (
          <p className="live">
            <span className={q.error ? 'dot-off' : 'dot-on'} aria-hidden="true" />
            {q.error ? 'Last checked at' : 'Live. Checked at'} {time(q.data.as_of)}
          </p>
        ) : null}
      </div>
      <Load query={q}>
        {(d) => {
          const down = d.providers.filter((i) => i.state === 'failing');
          const shown = all ? d.endpoints : d.endpoints.filter(troubled);
          const now = Date.parse(d.as_of);
          return (
            <>
              {down.length ? (
                <Notice tone="bad" title={`Failing: ${down.map((i) => providerName(i.name)).join(', ')}`}>
                  Endpoints that need {down.length === 1 ? 'it' : 'them'} fail too, until {down.length === 1 ? 'it works' : 'they work'} again.
                </Notice>
              ) : null}
              <Section title="Providers" note="The outside services the app depends on. “Failing” means the latest call failed. “Unsteady” means some calls failed, but the latest one worked.">
                <ul className="checks">
                  {d.providers.map((i) => {
                    const last = d.failures.find((f) => f.kind === 'provider' && f.name === i.name);
                    return (
                      <li key={i.name}>
                        <State of={i.state} />
                        <span>
                          {providerName(i.name)}
                          <small>{PROVIDERS[i.name]?.[1]}</small>
                          {i.failures ? (
                            <small>
                              {/* Only the database's failures are counted, not every question it answers. */}
                              {number(i.failures)} failed{i.name === 'database' ? '' : ` of ${number(i.calls)} calls`}
                              {last ? `. ${reason(last.reason)}, ${ago(last.at, now)}` : ''}
                            </small>
                          ) : null}
                        </span>
                        {i.state === 'working' || i.state === 'unsteady' ? <span className="speed">{number(i.average_ms)} ms</span> : null}
                      </li>
                    );
                  })}
                </ul>
              </Section>
              <Section
                title="Endpoints"
                note="The addresses the app and this dashboard call. “Turned away” counts requests the server refused correctly, such as a wrong password."
                actions={
                  <div className="tabs" role="group" aria-label="Endpoints to show">
                    <button aria-pressed={!all} onClick={() => setAll(false)}>
                      Problems
                    </button>
                    <button aria-pressed={all} onClick={() => setAll(true)}>
                      All {number(d.endpoints.length)}
                    </button>
                  </div>
                }>
                {shown.length === 0 && d.endpoints.length > 0 ? (
                  <Empty>No endpoint failed in this period. {number(d.endpoints.reduce((n, i) => n + i.calls, 0))} calls were answered.</Empty>
                ) : (
                  <Table label="Endpoints" head={['State', 'Endpoint', 'Calls', 'Failed', 'Turned away', 'Average', 'Slowest', 'Last failure']} empty="Nothing called the server in this period.">
                    {shown.map((i) => (
                      <tr key={i.name}>
                        <td>
                          <State of={i.state} />
                        </td>
                        <td>
                          <code>{endpoint(i.name)}</code>
                        </td>
                        <td>{number(i.calls)}</td>
                        <td>
                          {number(i.failures)} {i.failures ? <small className="beside">{percent(i.failures, i.calls)}</small> : null}
                        </td>
                        <td>{number(i.refused)}</td>
                        <td>{number(i.average_ms)} ms</td>
                        <td>{number(i.slowest_ms)} ms</td>
                        <td>{i.last_failure_at ? ago(i.last_failure_at, now) : ''}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Section>
              <Section title="Latest failures" note="The newest 50. The request number finds the full error in the server’s log.">
                <Table label="Latest failures" head={['When', 'What', 'Why', 'Request number']} empty="Nothing failed in this period.">
                  {d.failures.map((f, i) => (
                    <tr key={f.at + f.name + i}>
                      <td className="nowrap">{dateTime(f.at)}</td>
                      <td>{f.kind === 'provider' ? providerName(f.name) : <code>{endpoint(f.name)}</code>}</td>
                      <td>{reason(f.reason)}</td>
                      <td>{f.request_id ? <code>{f.request_id}</code> : ''}</td>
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
