import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { DayChart } from '../chart';
import { date, daysFromNow, number, words } from '../format';
import type { Analytics as Data } from '../types';
import { Load, Page, Section, Stat, Table } from '../ui';
import { Range } from './Revenue';

type Cohort = { cohort_week: string; size: number; retained: number[] };

export function Analytics() {
  const [days, setDays] = useState(30);
  const range = { from: daysFromNow(1 - days), to: daysFromNow(0) };
  const q = useQuery({ queryKey: ['analytics', days], queryFn: () => api.get<Data>('/admin/analytics/overview', range) });
  const events = useQuery({ queryKey: ['analytics-events', days], queryFn: () => api.get<{ events: { event: string; events: number; users: number }[] }>('/admin/analytics/events', range) });
  const retention = useQuery({ queryKey: ['retention'], queryFn: () => api.get<{ cohorts: Cohort[] }>('/admin/analytics/retention', { weeks: 8 }) });
  return (
    <Page title="Analytics" intro="Only people who agreed to share usage are counted, and small groups are hidden.">
      <Range days={days} onChange={setDays} />
      <Load query={q}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Active in 7 days" value={number(d.wau)} />
              <Stat label="Active in 30 days" value={number(d.mau)} />
              <Stat label="New accounts" value={number(d.signups)} note="In this period" />
              <Stat label="Started paying" value={number(d.paid_starts)} note={`${number(d.churned)} stopped`} />
            </div>
            <Section title="People using the app" note="Per day">
              <DayChart data={d.dau} kind="line" unit="People" />
            </Section>
            <Section title="By country">
              <Table label="Active people by country" head={['Country', 'People']} empty="Nobody yet in this period.">
                {d.active_by_country.map((c) => (
                  <tr key={c.country_code}>
                    <td>{c.country_code}</td>
                    <td>{c.suppressed ? 'Too few to show' : number(c.users ?? 0)}</td>
                  </tr>
                ))}
              </Table>
            </Section>
          </>
        )}
      </Load>
      <Section title="What people do">
        <Load query={events}>
          {(d) => (
            <Table label="Events" head={['Action', 'People', 'Times']} empty="Nothing recorded in this period.">
              {d.events.map((e) => (
                <tr key={e.event}>
                  <td>{words(e.event)}</td>
                  <td>{number(e.users)}</td>
                  <td>{number(e.events)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Load>
      </Section>
      <Section title="Who comes back" note="Of the people who joined in a week, how many used the app in each week after">
        <Load query={retention}>
          {(d) => {
            const weeks = Math.max(0, ...d.cohorts.map((c) => c.retained.length));
            return (
              <Table label="Retention" head={['Joined in the week of', 'People', ...Array.from({ length: weeks }, (_, i) => `Week ${i}`)]} empty="Not enough people yet.">
                {d.cohorts.map((c) => (
                  <tr key={c.cohort_week}>
                    <td>{date(c.cohort_week)}</td>
                    <td>{number(c.size)}</td>
                    {Array.from({ length: weeks }, (_, i) => (
                      <td key={i}>{c.retained[i] === undefined || c.size === 0 ? '' : `${Math.round((c.retained[i] / c.size) * 100)}%`}</td>
                    ))}
                  </tr>
                ))}
              </Table>
            );
          }}
        </Load>
      </Section>
    </Page>
  );
}
