import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { daysFromNow, number, percent } from '../format';
import { ONBOARDING, screenName } from '../screens';
import type { ScreensReport } from '../types';
import { Badge, Empty, Load, Page, Section, Table } from '../ui';
import { Range } from './Revenue';

interface Step {
  name: string;
  people: number;
}

/** Steps people take in order: how many got to each, and how many got no further. */
function Steps({ label, steps }: { label: string; steps: Step[] }) {
  const first = steps[0]?.people ?? 0;
  if (first === 0) return <Empty>Nobody yet in this period.</Empty>;
  const lost = steps.map((s, i) => Math.max(0, s.people - (steps[i + 1]?.people ?? s.people)));
  const worst = lost.indexOf(Math.max(...lost));
  return (
    <ol className="bars" aria-label={label}>
      {steps.map((s, i) => (
        <li key={s.name}>
          <div>
            <span>{s.name}</span>
            <strong>
              {number(s.people)} <small>{percent(s.people, first)}</small>
            </strong>
          </div>
          <Bar of={s.people / first} />
          {lost[i] ? (
            <small>
              {number(lost[i])} stopped here ({percent(lost[i], s.people)}) {i === worst ? <Badge tone="warn">Biggest drop</Badge> : null}
            </small>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

const Bar = ({ of }: { of: number }) => (
  <span className="bar" aria-hidden="true">
    <span style={{ width: `${Math.max(of * 100, of > 0 ? 1 : 0)}%` }} />
  </span>
);

const SORTS = { people: 'Most used', exits: 'Most left' } as const;

export function Screens() {
  const [days, setDays] = useState(30);
  const [sort, setSort] = useState<keyof typeof SORTS>('people');
  const q = useQuery({
    queryKey: ['screens', days],
    queryFn: () => api.get<ScreensReport>('/admin/analytics/screens', { from: daysFromNow(1 - days), to: daysFromNow(0) }),
    refetchInterval: 15_000,
    placeholderData: (old) => old,
  });
  const online = q.data?.now.reduce((n, s) => n + s.people, 0);
  return (
    <Page title="Screens" lead={{ label: online === 1 ? 'person on the app now' : 'people on the app now', value: online === undefined ? '–' : number(online) }}>
      <Load query={q}>
        {(d) => {
          const top = Math.max(1, ...d.now.map((s) => s.people));
          return (
            <>
              <Section title="Where people are now" note={`The screen each person opened last, if that was in the last ${d.now_minutes} minutes and they have not left the app. Checked every 15 seconds.`}>
                {d.now.length ? (
                  <ul className="bars" aria-label="People on each screen now">
                    {d.now.map((s) => (
                      <li key={s.screen}>
                        <div>
                          <span>{screenName(s.screen)}</span>
                          <strong>{number(s.people)}</strong>
                        </div>
                        <Bar of={s.people / top} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty>Nobody is on the app right now.</Empty>
                )}
              </Section>
              <Range days={days} onChange={setDays} />
              <Section title="From sign-up to the first plan" note="Accounts created in this period, and how far they have got.">
                <Steps
                  label="From sign-up to the first plan"
                  steps={[
                    { name: 'Created an account', people: d.accounts.created },
                    { name: 'Confirmed their email', people: d.accounts.verified },
                    { name: 'Finished onboarding', people: d.accounts.onboarded },
                    { name: 'Made a meal plan', people: d.accounts.planned },
                  ]}
                />
              </Section>
              <Section title="Inside onboarding" note="People who opened each step in this period, or a later one.">
                <Steps
                  label="Onboarding steps"
                  steps={[...d.onboarding.map((s) => ({ name: `${s.step}. ${ONBOARDING[s.step - 1] ?? ''}`, people: s.people })), { name: 'Finished', people: d.onboarding_finished }]}
                />
              </Section>
              <Section
                title="Where visits end"
                note="A visit ends when nothing is opened for 30 minutes. Many visits end on Home because people have what they need, so look for screens where more people leave than you expect."
                actions={
                  <div className="tabs" role="group" aria-label="Order">
                    {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map((k) => (
                      <button key={k} aria-pressed={k === sort} onClick={() => setSort(k)}>
                        {SORTS[k]}
                      </button>
                    ))}
                  </div>
                }>
                <Table label="Screens" head={['Screen', 'People', 'Times opened', 'Visits', 'Visits that ended here']} empty="No screens recorded in this period.">
                  {[...d.screens]
                    .sort((a, b) => b[sort] - a[sort])
                    .map((s) => (
                      <tr key={s.screen}>
                        <td>{screenName(s.screen)}</td>
                        <td>{number(s.people)}</td>
                        <td>{number(s.views)}</td>
                        <td>{number(s.visits)}</td>
                        <td>
                          {number(s.exits)} {s.visits ? <small className="beside">{percent(s.exits, s.visits)}</small> : null}
                          <Bar of={s.visits ? s.exits / s.visits : 0} />
                        </td>
                      </tr>
                    ))}
                </Table>
              </Section>
              <p className="footnote">
                Screens are counted for signed-in people who share usage data. App versions from before this page do not send them. Nobody is named here, and what a screen shows is never recorded.
              </p>
            </>
          );
        }}
      </Load>
    </Page>
  );
}
