import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { BottomSheet } from '../BottomSheet';
import { interval, number } from '../format';
import type { Catalogue, Plan, PlanFeature } from '../types';
import { Badge, Check, Confirm, Field, fieldError, Load, Notice, OtherErrors, Page, Section, Switch, Table, useAction } from '../ui';

function EditPlan({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const [f, setF] = useState({ name: plan.name, sort_order: String(plan.sort_order), recommended: plan.recommended, is_active: plan.is_active });
  const save = useAction(() => {
    const next = { name: f.name.trim(), sort_order: Number(f.sort_order), recommended: f.recommended && f.is_active, is_active: f.is_active };
    return api.patch(`/admin/plans/${plan.code}`, Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== plan[k as keyof Plan])));
  }, 'Plan saved.');
  const free = plan.tier === 'free';
  return (
    <BottomSheet title={`Edit ${plan.name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        <Field label="Name" icon="pencil" error={fieldError(save.error, 'name')}>
          {(id, a) => <input id={id} {...a} required maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
        </Field>
        <Field label="Position" icon="number" hint="Lower numbers come first." error={fieldError(save.error, 'sort_order')}>
          {(id, a) => <input id={id} {...a} type="number" required value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} />}
        </Field>
        {free ? null : (
          <>
            <Check checked={f.is_active} onChange={(is_active) => setF({ ...f, is_active })}>
              Offer this plan
            </Check>
            {!f.is_active && plan.is_active ? <Notice>New people no longer see it. {number(plan.subscribers)} current subscribers keep it and keep paying until they cancel.</Notice> : null}
            <Check checked={f.recommended && f.is_active} onChange={(recommended) => setF({ ...f, recommended })}>
              Highlight it on the paywall (only one plan can be highlighted)
            </Check>
          </>
        )}
        <OtherErrors error={save.error} except={['name', 'sort_order']} />
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

function EditFeature({ feature, tiers, onClose }: { feature: PlanFeature; tiers: Catalogue['tiers']; onClose: () => void }) {
  const start = Object.fromEntries(tiers.map((t) => [t.code, { granted: feature.tiers[t.code]?.granted ?? false, limit: String(feature.tiers[t.code]?.daily_limit ?? '') }]));
  const [name, setName] = useState(feature.name);
  const [description, setDescription] = useState(feature.description);
  const [grants, setGrants] = useState(start);
  const save = useAction(async () => {
    if (name !== feature.name || description !== feature.description) await api.patch(`/admin/plan-features/${feature.code}`, { name, description });
    for (const t of tiers) {
      const g = grants[t.code]!;
      const was = start[t.code]!;
      if (g.granted !== was.granted || g.limit !== was.limit) {
        await api.put(`/admin/plan-features/${feature.code}/tiers/${t.code}`, { granted: g.granted, daily_limit: g.granted && feature.metered && g.limit !== '' ? Number(g.limit) : null });
      }
    }
  }, 'Feature saved.');
  return (
    <BottomSheet title={`Edit ${feature.name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        <Field label="Name on the paywall" icon="pencil" error={fieldError(save.error, 'name')}>
          {(id, a) => <input id={id} {...a} required value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Description" icon="note" error={fieldError(save.error, 'description')}>
          {(id, a) => <input id={id} {...a} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <fieldset>
          <legend>Included in</legend>
          {tiers.map((t) => {
            const g = grants[t.code]!;
            return (
              <div key={t.code} className="row between">
                <Check checked={g.granted} onChange={(granted) => setGrants({ ...grants, [t.code]: { ...g, granted } })}>
                  {t.name}
                </Check>
                {feature.metered && g.granted ? (
                  <label className="inline">
                    Per day
                    <input type="number" min={1} placeholder="No limit" value={g.limit} onChange={(e) => setGrants({ ...grants, [t.code]: { ...g, limit: e.target.value } })} />
                  </label>
                ) : null}
              </div>
            );
          })}
        </fieldset>
        <Notice>This takes effect straight away, for current subscribers too. Someone who paid for a feature loses it if you take it off their plan.</Notice>
        <OtherErrors error={save.error} except={['name', 'description']} />
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

function Available({ feature }: { feature: PlanFeature }) {
  const [asking, setAsking] = useState(false);
  const save = useAction((available: boolean) => api.patch(`/admin/plan-features/${feature.code}`, { available }), `${feature.name} saved.`);
  return (
    <>
      <Switch checked={feature.available} label={`${feature.name} is available`} disabled={save.isPending} onChange={(on) => (on ? save.mutate(true) : setAsking(true))} />
      {asking ? (
        <Confirm
          title={`Take ${feature.name} away?`}
          action="Take it away"
          danger
          busy={save.isPending}
          onClose={() => setAsking(false)}
          onConfirm={() => save.mutate(false, { onSettled: () => setAsking(false) })}>
          <p>Nobody can use it until you switch it back on, people who pay for it included, and the paywall stops listing it.</p>
        </Confirm>
      ) : null}
    </>
  );
}

export function Plans() {
  const q = useQuery({ queryKey: ['plans'], queryFn: () => api.get<Catalogue>('/admin/plans') });
  const [plan, setPlan] = useState<Plan | null>(null);
  const [feature, setFeature] = useState<PlanFeature | null>(null);
  return (
    <Page title="Plans" intro={<>What each plan is called and what it includes. What people pay is on <a href="#/prices">Prices</a>.</>}>
      <Load query={q}>
        {(d) => (
          <>
            <Section title="Plans">
              <Table label="Plans" head={['Plan', 'Length', 'Subscribers', 'Status', '']} empty="No plans.">
                {d.plans.map((p) => (
                  <tr key={p.code}>
                    <td>
                      <strong>{p.name}</strong> {p.recommended ? <Badge tone="good">Highlighted</Badge> : null}
                      <small>{p.ios_product_id ?? 'No store product'}</small>
                    </td>
                    <td>{p.tier === 'free' ? 'Always' : interval(p.billing_interval)}</td>
                    <td>{p.tier === 'free' ? '' : number(p.subscribers)}</td>
                    <td>
                      <Badge tone={p.is_active ? 'good' : 'plain'}>{p.is_active ? 'Offered' : 'Hidden'}</Badge>
                    </td>
                    <td>
                      <button className="link" onClick={() => setPlan(p)} aria-label={`Edit ${p.name} ${p.code}`}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            </Section>
            <Section title="What each plan includes" note="The server checks these on every request.">
              <Table label="Plan features" head={['Feature', ...d.tiers.map((t) => t.name), 'Available', '']} empty="No features.">
                {d.features.map((f) => (
                  <tr key={f.code}>
                    <td>
                      <strong>{f.name}</strong>
                      <small>{f.description}</small>
                    </td>
                    {d.tiers.map((t) => {
                      const g = f.tiers[t.code];
                      return <td key={t.code}>{g?.granted ? (g.daily_limit ? `${g.daily_limit} a day` : f.metered ? 'No limit' : 'Yes') : <span className="soft">No</span>}</td>;
                    })}
                    <td>
                      <Available feature={f} />
                    </td>
                    <td>
                      <button className="link" onClick={() => setFeature(f)} aria-label={`Edit ${f.name}`}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            </Section>
            {plan ? <EditPlan plan={plan} onClose={() => setPlan(null)} /> : null}
            {feature ? <EditFeature feature={feature} tiers={d.tiers} onClose={() => setFeature(null)} /> : null}
          </>
        )}
      </Load>
    </Page>
  );
}
