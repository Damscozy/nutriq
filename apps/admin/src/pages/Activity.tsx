import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { dateTime, words } from '../format';
import type { AuditEntry } from '../types';
import { Badge, Field, Notice, Page, Table } from '../ui';

const AREAS: Record<string, string> = {
  price_change: 'Price change',
  plan: 'Plan',
  plan_feature: 'Plan feature',
  flag: 'App feature',
  experiment: 'Experiment',
  user: 'User',
  region: 'Country',
  currency: 'Currency',
  food: 'Food',
  feedback: 'Feedback',
  webhook: 'Purchase event',
  message: 'Message',
};

export function Activity() {
  const [area, setArea] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['audit', area],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.get<{ items: AuditEntry[]; next_before: string | null }>('/admin/audit', { area, before: pageParam, limit: 50 }),
    getNextPageParam: (l) => l.next_before ?? undefined,
    placeholderData: (old) => old,
  });
  return (
    <Page title="Activity log" intro="Every change made here or through the admin API, newest first. Nobody can edit it.">
      <div className="filters">
        <Field label="Show" icon="list">
          {(id) => (
            <select id={id} value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Everything</option>
              {Object.entries(AREAS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {q.error ? <Notice tone="bad">{q.error.message}</Notice> : null}
      <Table label="Activity" head={['When', 'Who', 'What', 'Details']} empty={q.isPending ? 'Loading…' : 'Nothing yet.'}>
        {(q.data?.pages.flatMap((p) => p.items) ?? []).map((e, i) => (
          <tr key={e.created_at + e.entity_key + i}>
            <td>{dateTime(e.created_at)}</td>
            <td>{e.actor_email ?? 'The system'}</td>
            <td>
              <Badge>{AREAS[e.area] ?? words(e.area)}</Badge> {words(e.action)}
              <small>{e.area === 'user' ? <a href={`#/users/${e.entity_key}`}>Open the user</a> : e.label}</small>
            </td>
            <td>
              <details>
                <summary>Show</summary>
                <pre>{JSON.stringify(e.changes, null, 2)}</pre>
              </details>
            </td>
          </tr>
        ))}
      </Table>
      {q.hasNextPage ? (
        <button className="button quiet" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          Show more
        </button>
      ) : null}
    </Page>
  );
}
