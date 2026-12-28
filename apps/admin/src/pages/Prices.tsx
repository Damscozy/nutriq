import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { api } from '../api';
import { BottomSheet } from '../BottomSheet';
import { date, dateTime, daysFromNow, firstAppStoreDate, interval, micros, percentChange, plainAmount, STORE_NAMES, words } from '../format';
import type { Me, PriceChange, Pricing, ProductPrices, RegionPrice, Store, Warning } from '../types';
import { Badge, Check, Confirm, Empty, Field, fieldError, Load, Notice, OtherErrors, Page, Section, Table, useAction, useToast, type Tone } from '../ui';

const STATUS: Record<PriceChange['status'], { label: string; tone: Tone }> = {
  preparing: { label: 'Checking with the store', tone: 'plain' },
  ready: { label: 'Waiting for your review', tone: 'warn' },
  blocked: { label: 'Cannot be applied', tone: 'bad' },
  no_change: { label: 'Nothing to change', tone: 'plain' },
  applying: { label: 'Being sent to the store', tone: 'warn' },
  applied: { label: 'Applied', tone: 'good' },
  failed: { label: 'Failed', tone: 'bad' },
  discarded: { label: 'Discarded', tone: 'plain' },
  expired: { label: 'Expired', tone: 'plain' },
};

const regions = new Intl.DisplayNames('en', { type: 'region' });
const place = (region: string, currency: string) => {
  if (!region) return currency;
  try {
    return regions.of(region) ?? region;
  } catch {
    return region;
  }
};

const planTitle = (p: { plan_name: string; billing_interval: string }) => `${p.plan_name}, ${interval(p.billing_interval)}`;

function Warnings({ items }: { items: Warning[] }) {
  return items.map((w, i) => (
    <Notice key={i} tone={w.severity === 'blocker' ? 'bad' : w.severity === 'warning' ? 'warn' : 'plain'} title={words(w.severity)}>
      {w.message} <small>{w.field}</small>
    </Notice>
  ));
}

/** The one open change: what RevenueCat says it will do, then apply or discard. */
function Review({ change, project }: { change: PriceChange; project: string }) {
  const busy = change.status === 'preparing' || change.status === 'applying';
  // Reading the prices asks the store about every product, so only the change itself is checked again and again.
  const live = useQuery({
    queryKey: ['price-change', change.id],
    queryFn: () => api.get<PriceChange>(`/admin/price-changes/${change.id}`),
    initialData: change,
    refetchInterval: (q) => (['preparing', 'applying'].includes(q.state.data?.status ?? '') ? 3000 : false),
    refetchOnMount: busy ? 'always' : true,
  });
  const c = live.data;
  const [confirming, setConfirming] = useState(false);
  const [large, setLarge] = useState(false);
  const apply = useAction(() => api.post(`/admin/price-changes/${c.id}/apply`, { review_hash: c.review_hash, confirm_large: large }), 'The change is on its way to the store.');
  const discard = useAction(() => api.post(`/admin/price-changes/${c.id}/discard`));
  const hasLarge = c.items.some((i) => i.large);
  const when = c.store === 'app_store' && c.options.start_date ? `on ${date(c.options.start_date)}` : 'as soon as the store accepts it';
  const done = !['preparing', 'ready', 'blocked', 'applying'].includes(c.status);
  const qc = useQueryClient();
  const toast = useToast();
  useEffect(() => void qc.invalidateQueries({ queryKey: ['price-changes'] }), [c.status, qc]);
  useEffect(() => {
    if (!done) return;
    // Finished: the prices and the history now show it.
    toast(c.status === 'applied' ? 'The store accepted the new prices.' : `Price change: ${STATUS[c.status].label.toLowerCase()}.`, c.status === 'failed' ? 'bad' : 'good');
    void qc.invalidateQueries();
  }, [c.status, done, qc, toast]);
  return (
    <Section title="Open change" actions={<Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>}>
      <div className="card">
        <p>
          {STORE_NAMES[c.store]}. “{c.reason}”, asked for on {dateTime(c.created_at)}.
        </p>
        <Table label="Prices that change" head={['Plan', 'Where', 'Now', 'New', 'Change']} empty="Nothing.">
          {c.items.map((i) => {
            const pc = i.from_micros === null ? null : percentChange(i.from_micros, i.to_micros);
            return (
              <tr key={i.product_id + i.region + i.currency}>
                <td>{planTitle(i)}</td>
                <td>{place(i.region, i.currency)}</td>
                <td>{i.from_micros === null ? 'No price' : micros(i.from_micros, i.currency)}</td>
                <td>
                  <strong>{micros(i.to_micros, i.currency)}</strong>
                </td>
                <td>{pc === null ? '' : <Badge tone={i.large ? 'bad' : 'plain'}>{`${pc > 0 ? '+' : ''}${pc}%`}</Badge>}</td>
              </tr>
            );
          })}
        </Table>
        <ul className="plain">
          <li>{c.store === 'test_store' ? 'Test purchases use the new price' : 'New customers pay the new price'} {when}.</li>
          {c.store === 'app_store' ? (
            <li>{c.options.keep_existing_price ? 'Current subscribers keep paying their old price.' : 'Current subscribers move to the new price too. Apple tells them, and for some increases asks them to agree.'}</li>
          ) : null}
          {c.store === 'play_store' ? <li>Current subscribers keep their old price until you move them in Google Play.</li> : null}
          {c.store === 'test_store' ? <li>The Test Store is only for test purchases. No real customer sees this price.</li> : null}
          {c.options.match_other_countries ? <li>Every other country is also set, converted from this price by the store. This replaces prices you set for them before.</li> : null}
        </ul>
        <Warnings items={[...c.review.warnings, ...c.review.items.flatMap((i) => i.warnings ?? [])]} />
        {c.error ? <Notice tone="bad" title="RevenueCat reported a problem">{c.error}</Notice> : null}
        {c.review.items.some((i) => i.diff?.length) ? (
          <details>
            <summary>Everything RevenueCat will change ({c.review.items.reduce((n, i) => n + (i.diff?.length ?? 0), 0)})</summary>
            <Table label="Everything that changes" head={['Product', 'Setting', 'From', 'To']} empty="">
              {c.review.items.flatMap((i) =>
                (i.diff ?? []).map((d) => {
                  const show = (v: unknown) => (v === null || v === undefined ? 'None' : d.field.endsWith('amount_micros') && typeof v === 'number' ? plainAmount(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
                  return (
                    <tr key={i.store_identifier + d.field}>
                      <td>{i.store_identifier}</td>
                      <td>
                        <code>{d.field}</code>
                      </td>
                      <td>{show(d.from_value)}</td>
                      <td>{show(d.to_value)}</td>
                    </tr>
                  );
                }),
              )}
            </Table>
          </details>
        ) : null}
        {done || c.status === 'applying' ? null : (
          <div className="row end">
            <a className="link" target="_blank" rel="noreferrer" href={`https://app.revenuecat.com/projects/${project}/product-catalog/product-editor`}>
              Open RevenueCat
            </a>
            <button className="button quiet" disabled={discard.isPending} onClick={() => discard.mutate(undefined)}>
              Discard
            </button>
            <button className="button" disabled={c.status !== 'ready'} onClick={() => setConfirming(true)}>
              Apply this change
            </button>
          </div>
        )}
      </div>
      {confirming ? (
        <Confirm
          title={c.store === 'test_store' ? 'Change the test prices?' : 'Change what customers pay?'}
          action={c.store === 'test_store' ? 'Change test prices' : 'Change the prices'}
          danger={c.store !== 'test_store'}
          busy={apply.isPending}
          blocked={hasLarge && !large}
          onClose={() => setConfirming(false)}
          onConfirm={() => apply.mutate(undefined, { onSettled: () => setConfirming(false) })}>
          <ul className="plain">
            {c.items.map((i) => (
              <li key={i.product_id + i.region + i.currency}>
                {planTitle(i)} in {place(i.region, i.currency)}: {i.from_micros === null ? 'no price' : micros(i.from_micros, i.currency)} to <strong>{micros(i.to_micros, i.currency)}</strong>
              </li>
            ))}
          </ul>
          {hasLarge ? (
            <Check checked={large} onChange={setLarge}>
              A price moves by half or more. I checked that it is not a typing mistake.
            </Check>
          ) : null}
        </Confirm>
      ) : null}
    </Section>
  );
}

type Row = { product_id: string; region: string; currency: string; amount: string; from: number | null };

function Change({ store, products, focus, onClose }: { store: Store; products: ProductPrices[]; focus: { product: ProductPrices; price?: RegionPrice }; onClose: () => void }) {
  const apple = store === 'app_store';
  const test = store === 'test_store';
  // Every plan priced in the same place, so a price list is changed in one go. RevenueCat takes one change at a time.
  const region = focus.price?.region ?? (test ? '' : 'NG');
  const curr = focus.price?.currency ?? (test ? 'USD' : 'NGN');
  const [where, setWhere] = useState({ region, currency: curr });
  const build = (w: { region: string; currency: string }): Row[] =>
    products
      .filter((p) => !p.error && (focus.price || p === focus.product))
      .map((p) => {
        const now = p.prices.find((x) => x.region === w.region && (w.region !== '' || x.currency === w.currency));
        return { product_id: p.product_id, region: w.region, currency: now?.currency ?? w.currency, amount: now ? plainAmount(now.amount_micros) : '', from: now?.amount_micros ?? null };
      });
  const [rows, setRows] = useState<Row[]>(() => build({ region, currency: curr }));
  const [reason, setReason] = useState('');
  const [start, setStart] = useState(daysFromNow(1, new Date(firstAppStoreDate())));
  const [keep, setKeep] = useState(true);
  const [match, setMatch] = useState(false);
  const changed = rows.filter((r) => r.amount.trim() !== '' && r.amount.trim() !== (r.from === null ? '' : plainAmount(r.from)));
  const dated = apple && changed.some((r) => products.find((p) => p.product_id === r.product_id)?.approved);
  const save = useAction(
    () =>
      api.post('/admin/price-changes', {
        store,
        reason,
        items: changed.map(({ product_id, region: reg, currency, amount }) => ({ product_id, region: reg, currency, amount: amount.trim() })),
        ...(dated ? { start_date: start } : {}),
        ...(apple ? { keep_existing_price: keep } : {}),
        match_other_countries: match,
      }),
    'Asking the store. Nothing has changed yet.',
  );
  const byId = (id: string) => products.find((p) => p.product_id === id)!;
  const place_ = (w: Partial<typeof where>) => {
    const next = { ...where, ...w };
    setWhere(next);
    setRows(build(next));
  };
  return (
    <BottomSheet title={`New prices in the ${STORE_NAMES[store]}`} onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        <div className="cols">
          {test ? null : (
            <Field label="Country" icon="globe" hint={/^[A-Z]{2}$/.test(where.region) ? place(where.region, '') : 'Two-letter code'}>
              {(id, a) => <input id={id} {...a} required maxLength={2} value={where.region} onChange={(e) => place_({ region: e.target.value.toUpperCase() })} />}
            </Field>
          )}
          <Field label="Currency" icon="money" hint={test ? 'Test prices are in US dollars: $1 stands for ₦1,000.' : 'The currency the store uses in this country'}>
            {(id, a) => <input id={id} {...a} required maxLength={3} value={where.currency} onChange={(e) => place_({ currency: e.target.value.toUpperCase() })} />}
          </Field>
        </div>
        {rows.map((r, i) => {
          const n = changed.indexOf(r);
          const err = n < 0 ? undefined : ['amount', 'currency', 'region', 'product_id'].map((k) => fieldError(save.error, `items.${n}.${k}`)).find(Boolean);
          return (
            <Field key={r.product_id} icon="money" label={`${planTitle(byId(r.product_id))} (${r.currency})`} hint={r.from === null ? 'No price here yet' : `Now ${micros(r.from, r.currency)}`} error={err}>
              {(id, a) => <input id={id} {...a} inputMode="decimal" pattern="\d{1,9}(\.\d{1,2})?" title="A number such as 2500 or 2500.50" value={r.amount} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />}
            </Field>
          );
        })}
        {dated ? (
          <Field label="Starts on" icon="calendar" hint="Apple never changes an approved subscription at once." error={fieldError(save.error, 'start_date')}>
            {(id, a) => <input id={id} {...a} type="date" required min={firstAppStoreDate()} value={start} onChange={(e) => setStart(e.target.value)} />}
          </Field>
        ) : null}
        {apple ? (
          <Check checked={keep} onChange={setKeep}>
            Current subscribers keep their old price
          </Check>
        ) : null}
        {test ? null : (
          <Check checked={match} onChange={setMatch}>
            Also set every other country, converted from this price by the store
          </Check>
        )}
        <Field label="Reason" icon="note" hint="Kept in the activity log." error={fieldError(save.error, 'reason')}>
          {(id, a) => <input id={id} {...a} required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <OtherErrors error={save.error} except={['reason', 'start_date', ...changed.flatMap((_, n) => ['amount', 'currency', 'region', 'product_id'].map((k) => `items.${n}.${k}`))]} />
        <div className="row end">
          <span className="soft">Nothing changes until you review and apply it.</span>
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={save.isPending || changed.length === 0}>
            {save.isPending ? 'Asking the store…' : 'Review the change'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

function Product({ p, locked, onChange }: { p: ProductPrices; locked: boolean; onChange: (price?: RegionPrice) => void }) {
  const [all, setAll] = useState(false);
  // Nigeria first: it is the home market, and a store can list 175 countries.
  const prices = [...p.prices].sort((a, b) => Number(b.region === 'NG') - Number(a.region === 'NG'));
  return (
    <div className="card price">
      <div className="row between">
        <div>
          <h3>{planTitle(p)}</h3>
          <small>{p.store_identifier}</small>
        </div>
        {p.plan_active ? null : <Badge>Hidden in the app</Badge>}
      </div>
      {p.error ? <Notice tone="warn">{p.error}</Notice> : null}
      {!p.error && prices.length === 0 ? (
        p.store_status === 'could_not_check' ? <Notice tone="warn">There was an error getting this product from the store.</Notice> : <p className="soft">No price yet.</p>
      ) : null}
      <ul className="amounts">
        {(all ? prices : prices.slice(0, 3)).map((r) => (
          <li key={r.region + r.currency}>
            <span>{place(r.region, r.currency)}</span>
            <strong>{micros(r.amount_micros, r.currency)}</strong>
            <button className="link" disabled={locked} onClick={() => onChange(r)} aria-label={`Change ${planTitle(p)} in ${place(r.region, r.currency)}`}>
              Change
            </button>
            {r.scheduled_micros ? (
              <small>
                {micros(r.scheduled_micros, r.currency)} from {r.scheduled_on ? date(r.scheduled_on) : 'a later date'}
              </small>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="row">
        {prices.length > 3 ? (
          <button className="link" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${prices.length} countries`}
          </button>
        ) : null}
        {p.error ? null : (
          <button className="link" disabled={locked} onClick={() => onChange()}>
            {p.store_identifier && prices.length && !prices[0]!.region ? 'Add a currency' : 'Price another country'}
          </button>
        )}
      </div>
    </div>
  );
}

function StorePrices({ me }: { me: Me }) {
  const [store, setStore] = useState<Store>('app_store');
  const [picked, setPicked] = useState(false);
  const [editing, setEditing] = useState<{ product: ProductPrices; price?: RegionPrice } | null>(null);
  const q = useQuery({ queryKey: ['prices', store], queryFn: () => api.get<Pricing>('/admin/prices', { store }), staleTime: 60_000 });
  const stores = q.data?.stores;
  // Until a real store is connected, the Test Store is the only one with something to show.
  useEffect(() => {
    if (picked || !stores) return;
    setPicked(true);
    const first = stores.find((s) => s.connected);
    if (first && !stores.find((s) => s.store === store)?.connected) setStore(first.store);
  }, [picked, stores, store]);
  return (
    <>
      <div className="tabs" role="group" aria-label="Store">
        {(Object.keys(STORE_NAMES) as Store[]).map((s) => (
          <button key={s} aria-pressed={s === store} onClick={() => (setPicked(true), setStore(s))}>
            {STORE_NAMES[s]}
          </button>
        ))}
      </div>
      <Load query={q}>
        {(d) => {
          const connected = d.stores.find((s) => s.store === store)?.connected;
          return (
            <>
              {d.open_change ? <Review key={d.open_change.id} change={d.open_change} project={me.setup.revenuecat_project} /> : null}
              {store === 'test_store' ? <Notice title="Practice prices">Only test purchases use these. Changing them never changes what a real customer pays.</Notice> : null}
              {connected ? (
                <Section title="Prices now" note={`Read live from the ${STORE_NAMES[store]}${d.open_change ? '. Finish the open change before you start another' : ''}`}>
                  {d.products.length ? (
                    <div className="grid">
                      {d.products.map((p) => (
                        <Product key={p.product_id} p={p} locked={!!d.open_change} onChange={(price) => setEditing({ product: p, ...(price ? { price } : {}) })} />
                      ))}
                    </div>
                  ) : (
                    <Empty>RevenueCat has no products here that match NutriQ’s plans.</Empty>
                  )}
                </Section>
              ) : (
                <Notice tone="warn" title={`${STORE_NAMES[store]} is not connected yet`}>
                  Create the subscriptions in {store === 'app_store' ? 'App Store Connect, then add its API key' : 'Google Play Console, then add its service account'} to the app in RevenueCat. After that its prices show up here and can be changed.
                </Notice>
              )}
              {editing ? <Change store={store} products={d.products} focus={editing} onClose={() => setEditing(null)} /> : null}
            </>
          );
        }}
      </Load>
    </>
  );
}

function History() {
  const q = useQuery({ queryKey: ['price-changes'], queryFn: () => api.get<{ items: PriceChange[] }>('/admin/price-changes') });
  return (
    <Section title="History">
      <Load query={q}>
        {(d) => (
          <Table label="Price changes" head={['When', 'Store', 'Change', 'Reason', 'Result']} empty="No price changes yet.">
            {d.items.map((c) => (
              <tr key={c.id}>
                <td>{dateTime(c.applied_at ?? c.created_at)}</td>
                <td>{STORE_NAMES[c.store]}</td>
                <td>
                  {c.items.map((i) => (
                    <div key={i.product_id + i.region + i.currency}>
                      {planTitle(i)} in {place(i.region, i.currency)}: {i.from_micros === null ? 'none' : micros(i.from_micros, i.currency)} to {micros(i.to_micros, i.currency)}
                    </div>
                  ))}
                </td>
                <td>{c.reason}</td>
                <td>
                  <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                  {c.error ? <small>{c.error}</small> : null}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Load>
    </Section>
  );
}

export function Prices({ me }: { me: Me }) {
  return (
    <Page title="Prices" intro="What the stores charge. A change is checked by the store first, and only happens after you review and apply it.">
      {me.setup.pricing ? (
        <StorePrices me={me} />
      ) : (
        <Notice tone="warn" title="Prices are not connected yet">
          The server needs a RevenueCat secret key with API version V2, saved as <code>REVENUECAT_V2_API_KEY</code>. The steps are in docs/admin-dashboard.md.
        </Notice>
      )}
      <History />
    </Page>
  );
}
