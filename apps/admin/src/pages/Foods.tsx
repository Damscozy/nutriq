import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useRef, useState } from 'react';

import { api } from '../api';
import { BottomSheet } from '../BottomSheet';
import { dateTime, date, number, words } from '../format';
import type { Food, FoodDetail, FoodQuality, ImportJob } from '../types';
import { Badge, Confirm, Field, fieldError, Load, Notice, OtherErrors, Page, Section, Stat, Table, useAction, type Tone } from '../ui';

const tone = (s: string): Tone => (s === 'verified' ? 'good' : s === 'rejected' ? 'bad' : s === 'incomplete' || s === 'unverified' ? 'warn' : 'plain');

function List() {
  const [q, setQ] = useState('');
  const [verification, setVerification] = useState('');
  const search = useDeferredValue(q.trim());
  const quality = useQuery({ queryKey: ['food-quality'], queryFn: () => api.get<FoodQuality>('/admin/catalogue/quality') });
  const foods = useInfiniteQuery({
    queryKey: ['foods', search, verification],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.get<{ items: Food[]; next_cursor: string | null; total: number }>('/admin/foods', { q: search, verification, limit: 50, cursor: pageParam }),
    getNextPageParam: (l) => l.next_cursor ?? undefined,
    placeholderData: (old) => old,
  });
  return (
    <Page title="Foods" intro="The catalogue people search and plan meals from.">
      <Load query={quality}>
        {(d) => (
          <div className="stats">
            <Stat label="In the catalogue" value={number(d.active)} note={`${number(d.archived)} archived`} />
            <Stat label="Verified" value={number(d.verified)} note="Measured or from a label" />
            <Stat label="Estimated" value={number(d.estimated)} note={`${number(d.unverified)} not verified`} />
            <Stat label="Allergens incomplete" value={number(d.allergens_incomplete)} note="Never shown as safe" />
          </div>
        )}
      </Load>
      <div className="filters">
        <Field label="Search" icon="search">{(id) => <input id={id} type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />}</Field>
        <Field label="Nutrition data" icon="chart">
          {(id) => (
            <select id={id} value={verification} onChange={(e) => setVerification(e.target.value)}>
              <option value="">All</option>
              {['verified', 'estimated', 'unverified', 'incomplete', 'rejected'].map((v) => (
                <option key={v} value={v}>
                  {words(v)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {foods.error ? <Notice tone="bad">{foods.error.message}</Notice> : null}
      <Table label="Foods" head={['Food', 'Category', 'Allergens', 'Status']} empty={foods.isPending ? 'Loading…' : 'No food matches.'}>
        {(foods.data?.pages.flatMap((p) => p.items) ?? []).map((f) => (
          <tr key={f.id}>
            <td>
              <a href={`#/foods/${f.id}`}>{f.name}</a>
              <small>{words(f.food_type)}</small>
            </td>
            <td>{f.category_name}</td>
            <td>{f.allergens.length ? f.allergens.map(words).join(', ') : f.allergen_status === 'incomplete' ? <Badge tone="warn">Not known</Badge> : <span className="soft">None listed</span>}</td>
            <td>
              <Badge tone={f.status === 'active' ? 'good' : 'plain'}>{words(f.status)}</Badge>
            </td>
          </tr>
        ))}
      </Table>
      {foods.hasNextPage ? (
        <button className="button quiet" disabled={foods.isFetchingNextPage} onClick={() => void foods.fetchNextPage()}>
          Show more
        </button>
      ) : null}
      <Imports />
    </Page>
  );
}

function Imports() {
  const q = useQuery({
    queryKey: ['food-imports'],
    queryFn: () => api.get<ImportJob[]>('/admin/food-imports'),
    refetchInterval: (x) => (x.state.data?.some((j) => ['queued', 'running'].includes(j.status)) ? 3000 : false),
  });
  const [open, setOpen] = useState<string | null>(null);
  const detail = useQuery({ queryKey: ['food-import', open], enabled: !!open, queryFn: () => api.get<ImportJob>(`/admin/food-imports/${open}`) });
  const file = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState('create_only');
  const upload = useAction(async () => {
    const f = file.current?.files?.[0];
    if (!f) throw new Error('Choose a file first.');
    await api.post('/admin/foods/import', { format: f.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json', mode, filename: f.name, content: await f.text() });
    file.current!.value = '';
  }, 'The file is being read. The result appears below.');
  return (
    <Section title="Add foods from a file" note="CSV or JSON, up to 5 MB. Each food is checked; foods your team edited by hand are never overwritten.">
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          upload.mutate(undefined);
        }}>
        <Field label="File" icon="upload" error={fieldError(upload.error, 'content') ?? fieldError(upload.error, 'format')}>
          {(id, a) => <input id={id} {...a} ref={file} type="file" accept=".csv,.json" required />}
        </Field>
        <Field label="Foods that exist already" icon="food">
          {(id) => (
            <select id={id} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="create_only">Skip them</option>
              <option value="upsert">Update them</option>
            </select>
          )}
        </Field>
        <button className="button quiet" disabled={upload.isPending}>
          {upload.isPending ? 'Sending…' : 'Import'}
        </button>
      </form>
      <Load query={q}>
        {(jobs) => (
          <Table label="Imports" head={['When', 'File', 'Result', '']} empty="No imports yet.">
            {jobs.map((j) => (
              <tr key={j.id}>
                <td>{dateTime(j.created_at)}</td>
                <td>{j.filename ?? j.format.toUpperCase()}</td>
                <td>
                  <Badge tone={j.status === 'completed' ? 'good' : j.status === 'failed' ? 'bad' : 'plain'}>{words(j.status)}</Badge>
                  <small>{j.error ?? `${j.created} added, ${j.updated} updated, ${j.skipped} skipped, ${j.failed} failed`}</small>
                </td>
                <td>
                  {j.failed + j.skipped > 0 ? (
                    <button className="link" onClick={() => setOpen(j.id)}>
                      See why
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Load>
      {open ? (
        <BottomSheet title="Foods that were not imported" onClose={() => setOpen(null)} wide>
          <Load query={detail}>
            {(d) => (
              <Table label="Problems" head={['Row', 'Food', 'Problem']} empty="No problems.">
                {(d.errors ?? []).map((e, i) => (
                  <tr key={i}>
                    <td>{e.record}</td>
                    <td>{e.slug}</td>
                    <td>
                      {e.field ? `${e.field}: ` : ''}
                      {e.message}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Load>
        </BottomSheet>
      ) : null}
    </Section>
  );
}

function Edit({ f, onClose }: { f: FoodDetail; onClose: () => void }) {
  const [name, setName] = useState(f.name);
  const [description, setDescription] = useState(f.description);
  const save = useAction(() => api.patch(`/admin/foods/${f.id}`, { ...(name !== f.name ? { name } : {}), ...(description !== f.description ? { description } : {}) }), 'Food saved.');
  return (
    <BottomSheet title={`Edit ${f.name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        <Field label="Name" icon="pencil" error={fieldError(save.error, 'name')}>
          {(id, a) => <input id={id} {...a} required value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Description" icon="note" error={fieldError(save.error, 'description')}>
          {(id, a) => <textarea id={id} {...a} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <OtherErrors error={save.error} except={['name', 'description']} />
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={save.isPending}>
            Save
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

function ReviewData({ f, onClose }: { f: FoodDetail; onClose: () => void }) {
  const estimated = f.nutrients.some((n) => n.basis === 'estimated');
  const [verdict, setVerdict] = useState(estimated ? 'unverified' : 'verified');
  const [notes, setNotes] = useState('');
  const save = useAction(() => api.post(`/admin/foods/${f.id}/review`, { verification_status: verdict, notes }), 'Review recorded.');
  return (
    <BottomSheet title={`Review the nutrition data of ${f.name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        {estimated ? <Notice>Some values are estimates. Estimates can never be marked verified; replace them with measured or label values first.</Notice> : null}
        <Field label="Result" icon="check" error={fieldError(save.error, 'verification_status')}>
          {(id, a) => (
            <select id={id} {...a} value={verdict} onChange={(e) => setVerdict(e.target.value)}>
              <option value="verified" disabled={estimated}>
                Verified: checked against its source
              </option>
              <option value="unverified">Not verified yet</option>
              <option value="rejected">Rejected: the values are wrong</option>
            </select>
          )}
        </Field>
        <Field label="Notes" icon="note">{(id) => <textarea id={id} rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={save.isPending}>
            Record the review
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

function Detail({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['food', id], queryFn: () => api.get<FoodDetail>(`/admin/foods/${encodeURIComponent(id)}`) });
  const [open, setOpen] = useState<'edit' | 'review' | 'archive' | null>(null);
  const close = () => setOpen(null);
  const status = useAction((to: 'archive' | 'restore') => api.post(`/admin/foods/${id}/${to}`), 'Saved.');
  return (
    <Load query={q}>
      {(f) => (
        <Page
          title={f.name}
          intro={<a href="#/foods">All foods</a>}
          actions={
            <>
              <button className="button quiet" onClick={() => setOpen('edit')}>
                Edit
              </button>
              <button className="button quiet" onClick={() => setOpen('review')} disabled={f.nutrients.length === 0}>
                Review data
              </button>
              {f.status === 'archived' ? (
                <button className="button quiet" onClick={() => status.mutate('restore')}>
                  Restore
                </button>
              ) : (
                <button className="button danger" onClick={() => setOpen('archive')}>
                  Archive
                </button>
              )}
            </>
          }>
          <p className="prose">{f.description}</p>
          <dl className="facts">
            <div>
              <dt>Status</dt>
              <dd>
                <Badge tone={f.status === 'active' ? 'good' : 'plain'}>{words(f.status)}</Badge>
              </dd>
            </div>
            <div>
              <dt>Nutrition data</dt>
              <dd>
                <Badge tone={tone(f.verification.status)}>{words(f.verification.status)}</Badge>
                {f.verification.reviewed_at ? <small>Reviewed {date(f.verification.reviewed_at)}</small> : null}
              </dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{f.category_name}</dd>
            </div>
            <div>
              <dt>Allergens</dt>
              <dd>
                {f.allergens.length ? f.allergens.map(words).join(', ') : 'None listed'} <small>{words(f.allergen_status)}</small>
              </dd>
            </div>
          </dl>
          <Section title="Nutrients">
            <Table label="Nutrients" head={['Nutrient', 'Amount', 'Basis', 'Checked', 'Source record']} empty="No nutrition data.">
              {f.nutrients.map((n) => (
                <tr key={n.code}>
                  <td>{n.name}</td>
                  <td>
                    {number(n.amount)} {n.unit} per {n.per_quantity} {n.per_unit}
                  </td>
                  <td>{words(n.basis)}</td>
                  <td>
                    <Badge tone={tone(n.verification_status)}>{words(n.verification_status)}</Badge>
                  </td>
                  <td>{n.source_reference ?? ''}</td>
                </tr>
              ))}
            </Table>
          </Section>
          {open === 'edit' ? <Edit f={f} onClose={close} /> : null}
          {open === 'review' ? <ReviewData f={f} onClose={close} /> : null}
          {open === 'archive' ? (
            <Confirm title={`Archive ${f.name}?`} action="Archive" danger busy={status.isPending} onClose={close} onConfirm={() => status.mutate('archive', { onSettled: close })}>
              <p>It leaves search and new meal plans. Plans that already use it keep it, and you can restore it.</p>
            </Confirm>
          ) : null}
        </Page>
      )}
    </Load>
  );
}

export const Foods = ({ id }: { id?: string }) => (id ? <Detail key={id} id={id} /> : <List />);
