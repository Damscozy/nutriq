import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { BottomSheet } from '../BottomSheet';
import { date, number, words } from '../format';
import { list, Targets, TargetSummary } from '../targets';
import type { Experiment, ExperimentResults } from '../types';
import { Badge, Confirm, Empty, Field, fieldError, Load, Notice, OtherErrors, Page, Table, useAction, type Tone } from '../ui';

const TONE: Record<Experiment['status'], Tone> = { draft: 'plain', running: 'good', paused: 'warn', completed: 'good', rolled_back: 'plain' };
type Step = 'start' | 'pause' | 'complete' | 'rollback';
const STEPS: Record<Experiment['status'], Step[]> = { draft: ['start'], running: ['pause', 'complete', 'rollback'], paused: ['start', 'complete', 'rollback'], completed: ['rollback'], rolled_back: [] };
const STEP: Record<Step, { label: string; text: string }> = {
  start: { label: 'Start', text: 'People begin to see the variants. Its variants, audience and metrics can no longer change.' },
  pause: { label: 'Pause', text: 'Nobody new joins. People keep the variant they have.' },
  complete: { label: 'Finish', text: 'Everyone gets the variant you choose.' },
  rollback: { label: 'Roll back', text: 'Everyone sees the original at once.' },
};

const ICONS = { name: 'pencil', key: 'key', hypothesis: 'bulb', metric: 'chart', guardrails: 'shield' } as const;

function Create({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ key: '', name: '', hypothesis: '', variants: 'control 50\nvariant 50', allocation: '100', metric: '', guardrails: '', countries: '', tiers: [] as string[], environments: [] as string[] });
  const save = useAction(
    () =>
      api.post('/admin/experiments', {
        key: f.key,
        name: f.name,
        hypothesis: f.hypothesis,
        variants: f.variants
          .split('\n')
          .filter((l) => l.trim())
          .map((l) => {
            const [key = '', weight] = l.trim().split(/\s+/);
            return { key, weight: Math.trunc(Number(weight)) || 0 };
          }),
        allocation_percentage: Number(f.allocation),
        primary_metric: f.metric,
        guardrail_metrics: list(f.guardrails),
        countries: list(f.countries),
        tiers: f.tiers,
        environments: f.environments,
      }),
    'Saved as a draft.',
  );
  const input = (k: 'key' | 'name' | 'metric' | 'guardrails' | 'hypothesis', label: string, server: string, hint?: string, required = true) => (
    <Field label={label} icon={ICONS[k]} hint={hint} error={fieldError(save.error, server)}>
      {(id, a) => <input id={id} {...a} required={required} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
    </Field>
  );
  return (
    <BottomSheet title="New experiment" onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        <Notice>An experiment only does something once the app’s code uses its key.</Notice>
        <div className="cols">
          {input('name', 'Name', 'name')}
          {input('key', 'Key', 'key', 'Lower case, for example paywall_copy')}
        </div>
        {input('hypothesis', 'What you expect to happen', 'hypothesis', undefined, false)}
        <Field label="Variants" icon="split" hint="One per line with its share. The shares add up to 100 and one is called control." error={fieldError(save.error, 'variants')}>
          {(id, a) => <textarea id={id} {...a} rows={3} value={f.variants} onChange={(e) => setF({ ...f, variants: e.target.value })} />}
        </Field>
        <div className="cols">
          {input('metric', 'Main metric', 'primary_metric', 'For example trial_started')}
          {input('guardrails', 'Metrics that must not get worse', 'guardrail_metrics', undefined, false)}
        </div>
        <Field label="Share of people who take part (%)" icon="percent" error={fieldError(save.error, 'allocation_percentage')}>
          {(id, a) => <input id={id} {...a} type="number" min={0} max={100} required value={f.allocation} onChange={(e) => setF({ ...f, allocation: e.target.value })} />}
        </Field>
        <Targets value={f} onChange={(t) => setF({ ...f, ...t })} error={save.error} />
        <OtherErrors error={save.error} except={['name', 'key', 'hypothesis', 'variants', 'primary_metric', 'guardrail_metrics', 'allocation_percentage', 'countries']} />
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={save.isPending}>
            Save as a draft
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

function Results({ e }: { e: Experiment }) {
  const q = useQuery({ queryKey: ['experiment', e.key], queryFn: () => api.get<ExperimentResults>(`/admin/experiments/${e.key}/results`) });
  const metrics = [e.primary_metric, ...e.guardrail_metrics];
  return (
    <Load query={q}>
      {(d) => (
        <Table label={`Results of ${e.name}`} head={['Variant', 'People', 'Saw it', ...metrics.map(words)]} empty="Nobody has taken part yet.">
          {d.variants.map((v) => (
            <tr key={v.variant}>
              <td>
                {v.variant} {e.winning_variant === v.variant ? <Badge tone="good">Chosen</Badge> : null}
              </td>
              <td>{number(v.assigned)}</td>
              <td>{number(v.exposed)}</td>
              {metrics.map((m) => {
                const r = v.metrics[m];
                return <td key={m}>{r?.conversion_rate == null ? '' : `${(r.conversion_rate * 100).toFixed(1)}% (${number(r.converted_users)})`}</td>;
              })}
            </tr>
          ))}
        </Table>
      )}
    </Load>
  );
}

function Item({ e }: { e: Experiment }) {
  const [step, setStep] = useState<Step | null>(null);
  const [winner, setWinner] = useState('control');
  const run = useAction((s: Step) => api.post(`/admin/experiments/${e.key}/${s}`, s === 'complete' ? { winning_variant: winner } : undefined), 'Saved.');
  return (
    <div className="card">
      <div className="row between">
        <div>
          <h3>{e.name}</h3>
          <small>
            {e.key}
            {e.started_at ? `, started ${date(e.started_at)}` : ''}
          </small>
        </div>
        <Badge tone={TONE[e.status]}>{words(e.status)}</Badge>
      </div>
      {e.hypothesis ? <p>{e.hypothesis}</p> : null}
      <TargetSummary t={{ ...e, rollout_percentage: e.allocation_percentage }} on />
      {e.status === 'draft' ? null : <Results e={e} />}
      <div className="row end">
        {STEPS[e.status].map((s) => (
          <button key={s} className={s === 'start' ? 'button' : 'button quiet'} onClick={() => setStep(s)}>
            {STEP[s].label}
          </button>
        ))}
      </div>
      {step ? (
        <Confirm title={`${STEP[step].label} “${e.name}”?`} action={STEP[step].label} busy={run.isPending} onClose={() => setStep(null)} onConfirm={() => run.mutate(step, { onSettled: () => setStep(null) })}>
          <p>{STEP[step].text}</p>
          {step === 'complete' ? (
            <Field label="Everyone gets" icon="check">
              {(id) => (
                <select id={id} value={winner} onChange={(ev) => setWinner(ev.target.value)}>
                  {e.variants.map((v) => (
                    <option key={v.key}>{v.key}</option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}
        </Confirm>
      ) : null}
    </div>
  );
}

export function Experiments() {
  const q = useQuery({ queryKey: ['experiments'], queryFn: () => api.get<{ experiments: Experiment[] }>('/admin/experiments') });
  const [open, setOpen] = useState(false);
  return (
    <Page
      title="Experiments"
      intro="Show two versions to different people and see which works better."
      actions={
        <button className="button quiet" onClick={() => setOpen(true)}>
          New experiment
        </button>
      }>
      <Load query={q}>{(d) => (d.experiments.length ? <div className="stack">{d.experiments.map((e) => <Item key={e.key} e={e} />)}</div> : <Empty>No experiments yet.</Empty>)}</Load>
      {open ? <Create onClose={() => setOpen(false)} /> : null}
    </Page>
  );
}
