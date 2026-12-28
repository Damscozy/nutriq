import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { api } from '../api';
import { dateTime, number, words } from '../format';
import type { Feedback as Item } from '../types';
import { Badge, Field, fieldError, Load, Notice, OtherErrors, Page, Section, Stat, Table, useAction, type Tone } from '../ui';

const STATUSES = ['new', 'in_review', 'resolved', 'dismissed'];
const KINDS = ['rating', 'comment', 'issue', 'feature_request', 'food_correction'];
const tone = (s: string): Tone => (s === 'new' ? 'warn' : s === 'resolved' ? 'good' : 'plain');

function Inbox() {
  const [status, setStatus] = useState('new');
  const [kind, setKind] = useState('');
  const summary = useQuery({ queryKey: ['feedback-summary'], queryFn: () => api.get<{ average_rating_90d: number | null; ratings_90d: number }>('/admin/feedback/summary') });
  const q = useInfiniteQuery({
    queryKey: ['feedback', status, kind],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.get<{ items: Item[]; next_before: string | null }>('/admin/feedback', { status, kind, before: pageParam }),
    getNextPageParam: (l) => l.next_before ?? undefined,
    placeholderData: (old) => old,
  });
  return (
    <Page title="Feedback" intro="What people sent from the app.">
      {summary.data?.average_rating_90d ? (
        <div className="stats">
          <Stat label="Average rating" value={`${summary.data.average_rating_90d.toFixed(1)} of 5`} note={`${number(summary.data.ratings_90d)} ratings in 90 days`} />
        </div>
      ) : null}
      <div className="filters">
        <Field label="Status" icon="flag">
          {(id) => (
            <select id={id} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {words(s)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Kind" icon="tag">
          {(id) => (
            <select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All</option>
              {KINDS.map((s) => (
                <option key={s} value={s}>
                  {words(s)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {q.error ? <Notice tone="bad">{q.error.message}</Notice> : null}
      <Table label="Feedback" head={['Message', 'Kind', 'Status', 'Sent']} empty={q.isPending ? 'Loading…' : 'Nothing here.'}>
        {(q.data?.pages.flatMap((p) => p.items) ?? []).map((f) => (
          <tr key={f.id}>
            <td className="message">
              <a href={`#/feedback/${f.id}`}>{f.message || (f.rating ? `${f.rating} of 5` : (f.food_name ?? words(f.kind)))}</a>
              <small>
                {[f.food_name, f.rating ? `${f.rating} of 5` : null, f.attachment_count ? `${f.attachment_count} pictures` : null].filter(Boolean).join(' · ')}
              </small>
            </td>
            <td>{words(f.kind)}</td>
            <td>
              <Badge tone={tone(f.status)}>{words(f.status)}</Badge> {f.priority === 'high' ? <Badge tone="bad">High</Badge> : null}
            </td>
            <td>{dateTime(f.created_at)}</td>
          </tr>
        ))}
      </Table>
      {q.hasNextPage ? (
        <button className="button quiet" onClick={() => void q.fetchNextPage()}>
          Show more
        </button>
      ) : null}
    </Page>
  );
}

/** Pictures need the access token, so they are fetched rather than linked. */
function Picture({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    api
      .blob(path)
      .then((b) => {
        if (gone) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);
  if (failed) return <Notice tone="warn">This picture could not be loaded.</Notice>;
  return url ? <img className="shot" src={url} alt="Sent with the feedback" /> : <div className="loading">Loading…</div>;
}

function Triage({ f }: { f: Item }) {
  const [v, setV] = useState({ status: f.status, priority: f.priority ?? 'normal', resolution_note: f.resolution_note ?? '' });
  const save = useAction(() => api.patch(`/admin/feedback/${f.id}`, v), 'Saved.');
  const select = (k: 'status' | 'priority', label: string, options: string[]) => (
    <Field label={label} icon={k === 'status' ? 'flag' : 'alert'} error={fieldError(save.error, k)}>
      {(id, a) => (
        <select id={id} {...a} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })}>
          {options.map((o) => (
            <option key={o} value={o}>
              {words(o)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined);
      }}>
      <div className="cols">
        {select('status', 'Status', STATUSES)}
        {select('priority', 'Priority', ['low', 'normal', 'high'])}
      </div>
      <Field label="Answer" icon="chat" hint="The person who sent this can read it in the app." error={fieldError(save.error, 'resolution_note')}>
        {(id, a) => <textarea id={id} {...a} rows={3} value={v.resolution_note} onChange={(e) => setV({ ...v, resolution_note: e.target.value })} />}
      </Field>
      <OtherErrors error={save.error} except={['status', 'priority', 'resolution_note']} />
      <div className="row end">
        <button className="button" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

function Detail({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['feedback-item', id], queryFn: () => api.get<Item>(`/admin/feedback/${encodeURIComponent(id)}`) });
  return (
    <Load query={q}>
      {(f) => (
        <Page title={words(f.kind)} intro={<a href="#/feedback">All feedback</a>}>
          <blockquote>{f.message || (f.rating ? `${f.rating} of 5` : 'No message')}</blockquote>
          <dl className="facts">
            <div>
              <dt>Sent</dt>
              <dd>{dateTime(f.created_at)}</dd>
            </div>
            <div>
              <dt>About</dt>
              <dd>{f.food_id ? <a href={`#/foods/${f.food_id}`}>{f.food_name ?? 'A food'}</a> : words(f.area)}</dd>
            </div>
            {f.platform ? (
              <div>
                <dt>App</dt>
                <dd>
                  {words(f.platform)} {f.app_version}
                </dd>
              </div>
            ) : null}
            {f.correction ? (
              <div>
                <dt>Suggested {words(f.correction.field).toLowerCase()}</dt>
                <dd>
                  {f.correction.suggested_value} {f.correction.source ? <small>Source: {f.correction.source}</small> : null}
                </dd>
              </div>
            ) : null}
          </dl>
          {f.attachments?.map((a) => (
            <Picture key={a.id} path={`/admin/feedback/${f.id}/attachments/${a.id}`} />
          ))}
          <Section title="Handle it">
            <Triage f={f} />
          </Section>
        </Page>
      )}
    </Load>
  );
}

export const Feedback = ({ id }: { id?: string }) => (id ? <Detail key={id} id={id} /> : <Inbox />);
