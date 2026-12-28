import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';

import { api } from '../api';
import { dateTime, number, words } from '../format';
import { list } from '../targets';
import type { Me, Message, MessageInput, Reach } from '../types';
import { Badge, Check, Confirm, Field, fieldError, Notice, OtherErrors, Page, Section, Table, useAction, useToast, type Tone } from '../ui';

type Channel = MessageInput['channel'];

/** What a message can open. The server and the app have the same list. */
const SCREENS: Record<string, string> = {
  '': 'Home',
  plan: 'My plan',
  foods: 'Foods',
  progress: 'Progress',
  recommendations: 'For you',
  hydration: 'Water',
  'subscriptions/paywall': 'Plans and prices',
};
const TIERS = ['free', 'plus', 'premium'];
const FIELDS = ['subject', 'title', 'body', 'screen', 'countries', 'tiers'];
const STATUS: Record<Message['status'], [Tone, string]> = { sending: ['warn', 'Sending'], sent: ['good', 'Finished'], cancelled: ['plain', 'Cancelled'] };

const ERRORS: Record<string, string> = {
  DeviceNotRegistered: 'the app is no longer on that phone',
  InvalidCredentials: 'the Firebase or Apple key is missing or wrong in Expo',
  MismatchSenderId: 'the Firebase key in Expo belongs to another project',
  MessageTooBig: 'the message was too long',
  MessageRateExceeded: 'too many messages to one phone',
  no_answer: 'the service did not answer',
  no_longer_wanted: 'changed their mind or signed out',
  cancelled: 'cancelled before it was sent',
};
export const why = (code: string) => ERRORS[code] ?? (code.startsWith('status_') ? `the email service refused it (${code.slice(7)})` : words(code).toLowerCase());

/** "sent" for a phone means that Firebase or Apple took the notification; nobody can tell whether it was read. */
export function outcome(m: Pick<Message, 'channel' | 'counts'>): string {
  const n = (k: keyof Message['counts']) => m.counts[k] ?? 0;
  const parts: [number, string][] = [
    [n('sent') + n('accepted'), 'sent'],
    [n('queued') + n('sending'), 'waiting'],
    [n('failed'), 'failed'],
    [n('skipped'), 'skipped'],
  ];
  return parts.filter(([c]) => c > 0).map(([c, w]) => `${number(c)} ${w}`).join(' · ');
}

const blank = (channel: Channel): MessageInput => ({
  id: crypto.randomUUID(),
  channel,
  kind: 'news',
  content: { subject: '', title: '', body: '', screen: '', stories: [] },
  audience: { tiers: [], countries: [] },
});

export function Messages({ me }: { me: Me }) {
  const [channel, setChannel] = useState<Channel>('push');
  return (
    <Page title="Messages" intro="Send a notification to people’s phones, or a newsletter to their inbox.">
      <div className="tabs" role="group" aria-label="Kind of message">
        <button aria-pressed={channel === 'push'} onClick={() => setChannel('push')}>
          Notification
        </button>
        <button aria-pressed={channel === 'email'} onClick={() => setChannel('email')}>
          Newsletter
        </button>
      </div>
      {/* Both stay on the page, so switching does not lose what was typed. */}
      <div hidden={channel !== 'push'}>
        <Compose channel="push" me={me} />
      </div>
      <div hidden={channel !== 'email'}>
        <Compose channel="email" me={me} />
      </div>
      <History />
    </Page>
  );
}

function Compose({ channel, me }: { channel: Channel; me: Me }) {
  const [m, setM] = useState(() => blank(channel));
  const [countries, setCountries] = useState('');
  const [asking, setAsking] = useState(false);
  const toast = useToast();
  const email = channel === 'email';
  const { content: c } = m;
  const edit = (v: Partial<MessageInput['content']>) => setM({ ...m, content: { ...c, ...v } });
  const story = (i: number, v: Partial<{ title: string; body: string }>) => edit({ stories: c.stories.map((s, at) => (at === i ? { ...s, ...v } : s)) });

  const input: MessageInput = { ...m, audience: { ...m.audience, countries: list(countries.toUpperCase()) } };
  const who = useDeferredValue([m.kind, m.audience.tiers.join(), input.audience.countries.filter((x) => /^[A-Z]{2}$/.test(x)).join()].join('|'));
  const reach = useQuery({
    queryKey: ['message-reach', channel, who],
    queryFn: () => {
      const [kind, tiers, places] = who.split('|');
      return api.get<Reach>('/admin/messages/reach', { channel, kind, tiers, countries: places });
    },
    placeholderData: (old) => old,
  });
  const people = reach.data?.people ?? 0;
  const goesTo = !reach.data
    ? '…'
    : email
      ? `${number(people)} ${people === 1 ? 'person' : 'people'}`
      : `${number(reach.data.phones)} ${reach.data.phones === 1 ? 'phone' : 'phones'} of ${number(people)} ${people === 1 ? 'person' : 'people'}`;

  const test = useAction(() => api.post('/admin/messages/test', input), email ? `Test sent to ${me.email}.` : 'Test sent to your phone.');
  const send = useAction(
    () => api.post<Message>('/admin/messages', input),
    () => {
      toast('Your message is on its way.');
      setM(blank(channel));
      setCountries('');
    },
  );
  const error = send.error ?? test.error;
  const ready = c.title.trim() !== '' && c.body.trim() !== '' && (!email || c.subject.trim() !== '') && c.stories.every((s) => s.title.trim() && s.body.trim());

  return (
    <Section
      title={email ? 'New newsletter' : 'New notification'}
      note={email ? 'Goes by Ensend to people who said yes to emails in the app. Every newsletter has an unsubscribe link.' : 'Goes through Firebase to Android phones, and through Apple to iPhones.'}>
      <div className="compose">
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            send.reset();
            test.reset();
            setAsking(true);
          }}>
          {email ? (
            <Field label="Subject" icon="mail" hint="The line people see in their inbox." error={fieldError(error, 'subject')}>
              {(id, a) => <input id={id} {...a} required maxLength={100} value={c.subject} onChange={(e) => edit({ subject: e.target.value })} />}
            </Field>
          ) : null}
          <Field label={email ? 'Headline' : 'Title'} icon="pencil" hint={email ? undefined : `${c.title.length} of 50 characters`} error={fieldError(error, 'title')}>
            {(id, a) => <input id={id} {...a} required maxLength={email ? 80 : 50} value={c.title} onChange={(e) => edit({ title: e.target.value })} />}
          </Field>
          <Field label={email ? 'Introduction' : 'Text'} icon="note" hint={email ? 'Leave an empty line to start a new paragraph.' : `${c.body.length} of 178 characters`} error={fieldError(error, 'body')}>
            {(id, a) => <textarea id={id} {...a} required rows={email ? 5 : 3} maxLength={email ? 3000 : 178} value={c.body} onChange={(e) => edit({ body: e.target.value })} />}
          </Field>
          {email ? (
            <>
              {c.stories.map((s, i) => (
                <fieldset key={i} className="story">
                  <legend>Story {i + 1}</legend>
                  <Field label="Heading" icon="tag">
                    {(id) => <input id={id} required maxLength={80} value={s.title} onChange={(e) => story(i, { title: e.target.value })} />}
                  </Field>
                  <Field label="Text" icon="note" hint="One paragraph.">
                    {(id) => <textarea id={id} required rows={3} maxLength={1500} value={s.body} onChange={(e) => story(i, { body: e.target.value })} />}
                  </Field>
                  <button type="button" className="link" onClick={() => edit({ stories: c.stories.filter((_, at) => at !== i) })}>
                    Remove story {i + 1}
                  </button>
                </fieldset>
              ))}
              {c.stories.length < 8 ? (
                <div>
                  <button type="button" className="button quiet" onClick={() => edit({ stories: [...c.stories, { title: '', body: '' }] })}>
                    Add a story
                  </button>
                </div>
              ) : null}
            </>
          ) : null}
          <Field label={email ? 'The button opens' : 'Tapping it opens'} icon="link" error={fieldError(error, 'screen')}>
            {(id, a) => (
              <select id={id} {...a} value={c.screen} onChange={(e) => edit({ screen: e.target.value })}>
                {Object.entries(SCREENS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {email ? null : (
            <Field
              label="Who may get it"
              icon="person"
              hint={m.kind === 'news' ? 'For news, tips and offers.' : 'Only for something people need to know to use NutriQ, such as an outage. The app stores don’t allow news or offers here.'}>
              {(id) => (
                <select id={id} value={m.kind} onChange={(e) => setM({ ...m, kind: e.target.value as MessageInput['kind'] })}>
                  <option value="news">People who said yes to news</option>
                  <option value="service">Everyone with notifications on</option>
                </select>
              )}
            </Field>
          )}
          <Field label="Only in these countries" icon="globe" hint="Two-letter codes such as NG, GH. Empty means everywhere." error={fieldError(error, 'countries')}>
            {(id, a) => <input id={id} {...a} value={countries} onChange={(e) => setCountries(e.target.value)} />}
          </Field>
          <fieldset>
            <legend>Only on these plans (none means all)</legend>
            <div className="row">
              {TIERS.map((t) => (
                <Check key={t} checked={m.audience.tiers.includes(t)} onChange={(on) => setM({ ...m, audience: { ...m.audience, tiers: TIERS.filter((x) => (x === t ? on : m.audience.tiers.includes(x))) } })}>
                  {words(t)}
                </Check>
              ))}
            </div>
          </fieldset>
          <OtherErrors error={error} except={FIELDS} />
          {reach.error ? <Notice tone="warn">Could not count who gets it: {reach.error.message}</Notice> : null}
          <div className="row between">
            <span aria-live="polite">
              Goes to <strong>{goesTo}</strong>
            </span>
            <div className="row">
              <button type="button" className="button quiet" disabled={!ready || test.isPending} onClick={() => { send.reset(); test.mutate(undefined); }}>
                {test.isPending ? 'Sending…' : 'Send me a test'}
              </button>
              <button className="button" disabled={!ready || people === 0}>
                Send…
              </button>
            </div>
          </div>
          {reach.data && people === 0 ? <Notice>{email ? 'Nobody matches yet. People say yes to newsletters in the app.' : 'No phone matches yet. Phones appear here once someone opens the app and allows notifications.'}</Notice> : null}
        </form>
        <Preview m={m} />
      </div>
      {asking ? (
        <Confirm
          title={email ? 'Send this newsletter?' : 'Send this notification?'}
          action="Send now"
          busy={send.isPending}
          onClose={() => setAsking(false)}
          onConfirm={() => send.mutate(undefined, { onSettled: () => setAsking(false) })}>
          <p>
            “{email ? c.subject : c.title}” goes to <strong>{goesTo}</strong>. It can’t be taken back once it has arrived.
          </p>
        </Confirm>
      ) : null}
    </Section>
  );
}

function Preview({ m }: { m: MessageInput }) {
  const { content: c } = m;
  if (m.channel === 'push') {
    return (
      <figure className="preview phone">
        <figcaption>On the phone</figcaption>
        <div className="note-card">
          <small>NutriQ · now</small>
          <strong>{c.title || 'Title'}</strong>
          <p>{c.body || 'Text'}</p>
        </div>
      </figure>
    );
  }
  return (
    <figure className="preview">
      <figcaption>In the inbox</figcaption>
      <div className="letter">
        <div className="letter-top yolk">NutriQ</div>
        <div className="letter-body">
          <h3>{c.title || 'Headline'}</h3>
          {(c.body.trim() || 'Introduction').split(/\n\n+/).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {c.stories.map((s, i) => (
            <div key={i}>
              <h4>{s.title || `Story ${i + 1}`}</h4>
              <p>{s.body}</p>
            </div>
          ))}
          <span className="button">Open NutriQ</span>
        </div>
      </div>
    </figure>
  );
}

function History() {
  const [stopping, setStopping] = useState<Message | null>(null);
  const q = useInfiniteQuery({
    queryKey: ['messages'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.get<{ items: Message[]; next_before: string | null }>('/admin/messages', { before: pageParam }),
    getNextPageParam: (l) => l.next_before ?? undefined,
    refetchInterval: (query) => (query.state.data?.pages.some((p) => p.items.some((m) => m.status === 'sending')) ? 5_000 : false),
  });
  const stop = useAction((m: Message) => api.post(`/admin/messages/${m.id}/cancel`), 'Stopped. Nobody else gets it.');
  return (
    <Section title="Sent messages" note="Phones report back after about 15 minutes, so a failure can appear later. Nobody can see whether a message was read.">
      {q.error ? <Notice tone="bad">{q.error.message}</Notice> : null}
      <Table label="Sent messages" head={['Message', 'Kind', 'Result', 'Sent']} empty={q.isPending ? 'Loading…' : 'Nothing has been sent yet.'}>
        {(q.data?.pages.flatMap((p) => p.items) ?? []).map((m) => (
          <tr key={m.id}>
            <td className="message">
              {m.content.subject || m.content.title}
              <small>{m.content.body.length > 120 ? `${m.content.body.slice(0, 120)}…` : m.content.body}</small>
            </td>
            <td>
              {m.channel === 'email' ? 'Newsletter' : 'Notification'}
              <small>{[m.kind === 'service' ? 'Everyone' : 'Said yes to news', ...m.audience.tiers.map(words), ...m.audience.countries].join(', ')}</small>
            </td>
            <td>
              <Badge tone={STATUS[m.status][0]}>{STATUS[m.status][1]}</Badge> {outcome(m)}
              {Object.entries(m.errors).map(([code, n]) => (
                <small key={code}>
                  {number(n)}: {why(code)}
                </small>
              ))}
              {m.status === 'sending' ? (
                <button className="link" onClick={() => setStopping(m)}>
                  Stop sending
                </button>
              ) : null}
            </td>
            <td>
              {dateTime(m.created_at)}
              <small>{m.sent_by ?? 'Someone who left'}</small>
            </td>
          </tr>
        ))}
      </Table>
      {q.hasNextPage ? (
        <button className="button quiet" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          Show more
        </button>
      ) : null}
      {stopping ? (
        <Confirm title="Stop sending?" action="Stop" danger busy={stop.isPending} onClose={() => setStopping(null)} onConfirm={() => stop.mutate(stopping, { onSettled: () => setStopping(null) })}>
          <p>Whoever already got it keeps it. Nobody else gets it, and it can’t be continued.</p>
        </Confirm>
      ) : null}
    </Section>
  );
}
