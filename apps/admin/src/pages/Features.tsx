import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { BottomSheet } from '../BottomSheet';
import { dateTime, words } from '../format';
import type { FieldName } from '../look';
import type { StickerName } from '../Rodo';
import type { Flag } from '../types';
import { Badge, Confirm, Disc, Field, fieldError, Load, Notice, OtherErrors, Page, Section, Switch, Table, useAction } from '../ui';
import { list, Targets, TargetSummary } from '../targets';

const NAMES: Record<string, string> = {
  'feature.assistant': 'AI assistant',
  'feature.recommendations': 'Food suggestions',
  'feature.households': 'Household',
  'feature.auto_paywall': 'Automatic paywall',
};
const PICTURES: Record<string, [StickerName, FieldName]> = {
  'feature.assistant': ['chat', 'lilac'],
  'feature.recommendations': ['heart', 'peach'],
  'feature.households': ['house', 'sky'],
  'feature.auto_paywall': ['wallet', 'yolk'],
  'season.valentines': ['heart', 'peach'],
  'season.independence': ['leaf', 'leaf'],
  'season.ramadan': ['moon', 'lilac'],
  'season.eid': ['moon', 'sky'],
};
const nameOf = (f: Flag) => NAMES[f.key] ?? words(f.key.replace(/^(season|feature)\./, ''));

function Row({ flag, onEdit }: { flag: Flag; onEdit: () => void }) {
  const [asking, setAsking] = useState(false);
  const save = useAction((enabled: boolean) => api.patch(`/admin/flags/${flag.key}`, { enabled }), `${nameOf(flag)} saved.`);
  const [picture, field] = PICTURES[flag.key] ?? (flag.key.startsWith('season.') ? ['star', 'yolk'] : ['target', 'sky']);
  const released = flag.key.startsWith('feature.');
  return (
    <li className="flag">
      <Disc sticker={picture} field={field} />
      <div>
        <strong>{nameOf(flag)}</strong>
        <p>{flag.description}</p>
        <TargetSummary t={flag} on={flag.enabled} />
      </div>
      <button className="link" onClick={onEdit}>
        Who gets it
      </button>
      <Switch checked={flag.enabled} label={nameOf(flag)} disabled={save.isPending} onChange={(on) => (on || !released ? save.mutate(on) : setAsking(true))} />
      {asking ? (
        <Confirm
          title={`Switch off ${nameOf(flag)}?`}
          action="Switch off"
          danger
          onClose={() => setAsking(false)}
          onConfirm={() => save.mutate(false, { onSettled: () => setAsking(false) })}
          busy={save.isPending}>
          <p>
            {flag.key === 'feature.auto_paywall' ? 'The paywall stops opening by itself' : 'The server stops it for everyone at once, and it leaves the app'} when the app next checks, usually within a few minutes of use. Nothing people saved is deleted, and you can switch it back on at any time.
          </p>
        </Confirm>
      ) : null}
    </li>
  );
}

function Edit({ flag, onClose }: { flag: Flag | null; onClose: () => void }) {
  const [key, setKey] = useState('');
  const [f, setF] = useState({
    description: flag?.description ?? '',
    rollout_percentage: String(flag?.rollout_percentage ?? 100),
    countries: flag?.countries.join(', ') ?? '',
    tiers: flag?.tiers ?? [],
    environments: flag?.environments ?? [],
    allow: flag?.allow_user_ids.join('\n') ?? '',
    deny: flag?.deny_user_ids.join('\n') ?? '',
  });
  const history = useQuery({
    queryKey: ['flag-audit', flag?.key],
    enabled: !!flag,
    queryFn: () => api.get<{ entries: { id: string; action: string; created_at: string; changes: { before?: Flag; after?: Flag } }[] }>(`/admin/flags/${flag!.key}/audit`),
  });
  const save = useAction(() => {
    const body = {
      description: f.description,
      rollout_percentage: Number(f.rollout_percentage),
      countries: list(f.countries),
      tiers: f.tiers,
      environments: f.environments,
      allow_user_ids: list(f.allow),
      deny_user_ids: list(f.deny),
    };
    return flag ? api.patch(`/admin/flags/${flag.key}`, body) : api.post('/admin/flags', { key, enabled: false, ...body });
  }, 'Saved.');
  const err = (n: string) => fieldError(save.error, n);
  return (
    <BottomSheet title={flag ? `Who gets ${nameOf(flag)}` : 'New switch'} onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        {flag ? null : (
          <>
            <Notice>A new switch does nothing until the app’s code looks for it by this key.</Notice>
            <Field label="Key" icon="key" hint="Lower case, for example new_home" error={err('key')}>
              {(id, a) => <input id={id} {...a} required value={key} onChange={(e) => setKey(e.target.value)} />}
            </Field>
          </>
        )}
        <Field label="Description" icon="note" error={err('description')}>
          {(id, a) => <input id={id} {...a} maxLength={300} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}
        </Field>
        <Field label="Share of people who get it (%)" icon="percent" hint="The same people keep it when you raise the number." error={err('rollout_percentage')}>
          {(id, a) => <input id={id} {...a} type="number" min={0} max={100} required value={f.rollout_percentage} onChange={(e) => setF({ ...f, rollout_percentage: e.target.value })} />}
        </Field>
        <Targets value={f} onChange={(t) => setF({ ...f, ...t })} error={save.error} />
        <div className="cols">
          <Field label="Always on for" icon="person" hint="User ids, one per line" error={err('allow_user_ids')}>
            {(id, a) => <textarea id={id} {...a} rows={2} value={f.allow} onChange={(e) => setF({ ...f, allow: e.target.value })} />}
          </Field>
          <Field label="Always off for" icon="person" hint="User ids, one per line">
            {(id, a) => <textarea id={id} {...a} rows={2} value={f.deny} onChange={(e) => setF({ ...f, deny: e.target.value })} />}
          </Field>
        </div>
        <OtherErrors error={save.error} except={['key', 'description', 'rollout_percentage', 'countries', 'allow_user_ids']} />
        <div className="row end">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
      {flag ? (
        <Load query={history}>
          {(h) => (
            <>
              <h3>History</h3>
              <Table label="History" head={['When', 'What', 'Switch']} empty="No changes yet.">
                {h.entries.map((e) => (
                  <tr key={e.id}>
                    <td>{dateTime(e.created_at)}</td>
                    <td>{words(e.action)}</td>
                    <td>{e.changes.after ? <Badge tone={e.changes.after.enabled ? 'good' : 'plain'}>{e.changes.after.enabled ? 'On' : 'Off'}</Badge> : null}</td>
                  </tr>
                ))}
              </Table>
            </>
          )}
        </Load>
      ) : null}
    </BottomSheet>
  );
}

export function Features() {
  const q = useQuery({ queryKey: ['flags'], queryFn: () => api.get<{ flags: Flag[] }>('/admin/flags') });
  const [edit, setEdit] = useState<Flag | 'new' | null>(null);
  const group = (flags: Flag[], title: string, note: string) =>
    flags.length ? (
      <Section title={title} note={note}>
        <ul className="flags">
          {flags.map((f) => (
            <Row key={f.key} flag={f} onEdit={() => setEdit(f)} />
          ))}
        </ul>
      </Section>
    ) : null;
  return (
    <Page
      title="App features"
      intro="Switch parts of the app on and off without a new release."
      actions={
        <button className="button quiet" onClick={() => setEdit('new')}>
          New switch
        </button>
      }>
      <Load query={q}>
        {({ flags }) => (
          <>
            {group(flags.filter((f) => f.key.startsWith('feature.')), 'Features', 'Phones need the app version that knows these switches; older versions keep showing the feature, but the server refuses its requests.')}
            {group(flags.filter((f) => f.key.startsWith('season.')), 'Seasons', 'Festive app icon, widget and card. They only show on the season’s own dates.')}
            {group(flags.filter((f) => !/^(feature|season)\./.test(f.key)), 'Other switches', 'Made for work that is still being tried out.')}
          </>
        )}
      </Load>
      {edit ? <Edit flag={edit === 'new' ? null : edit} onClose={() => setEdit(null)} /> : null}
    </Page>
  );
}
