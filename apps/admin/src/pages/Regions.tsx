import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../api';
import { BottomSheet } from '../BottomSheet';
import { words } from '../format';
import { list } from '../targets';
import type { Currency, Region } from '../types';
import { Badge, Field, fieldError, Load, Notice, OtherErrors, Page, Section, Switch, Table, useAction } from '../ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const ICONS = {
  status: 'flag',
  name: 'pencil',
  default_currency: 'money',
  measurement_system: 'ruler',
  date_format: 'calendar',
  default_language: 'language',
  supported_languages: 'language',
  default_timezone: 'clock',
  food_coverage: 'food',
} as const;

function Edit({ r, currencies, onClose }: { r: Region; currencies: Currency[]; onClose: () => void }) {
  const [f, setF] = useState({ ...r, supported_languages: r.supported_languages.join(', ') });
  const save = useAction(() => {
    const { supported_languages, country_code, ...rest } = f;
    const next: Record<string, unknown> = { ...rest };
    for (const k of Object.keys(next)) if (next[k] === r[k as keyof Region] || k === 'updated_at') delete next[k];
    if (supported_languages !== r.supported_languages.join(', ')) next.supported_languages = list(supported_languages);
    return api.patch(`/admin/regions/${country_code}`, next);
  }, 'Country saved.');
  const text = (k: 'name' | 'default_language' | 'supported_languages' | 'default_timezone', label: string, hint?: string) => (
    <Field label={label} icon={ICONS[k]} hint={hint} error={fieldError(save.error, k)}>
      {(id, a) => <input id={id} {...a} required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
    </Field>
  );
  const pick = (k: 'status' | 'default_currency' | 'measurement_system' | 'date_format' | 'food_coverage', label: string, options: [string, string][]) => (
    <Field label={label} icon={ICONS[k]} error={fieldError(save.error, k)}>
      {(id, a) => (
        <select id={id} {...a} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
          {options.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  const plain = (v: string[]): [string, string][] => v.map((x) => [x, words(x)]);
  return (
    <BottomSheet title={`Edit ${r.name}`} onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}>
        <div className="cols">
          {pick('status', 'Status', [
            ['active', 'Active'],
            ['beta', 'Beta'],
            ['disabled', 'Not offered'],
          ])}
          {text('name', 'Name')}
          {pick('default_currency', 'Currency', currencies.filter((c) => c.enabled || c.code === r.default_currency).map((c) => [c.code, `${c.name} (${c.code})`]))}
          {pick('measurement_system', 'Measurements', plain(['metric', 'imperial']))}
          {pick('date_format', 'Date format', ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'YYYY/MM/DD'].map((x) => [x, x]))}
          <Field label="Week starts on" icon="calendar">
            {(id) => (
              <select id={id} value={f.first_day_of_week} onChange={(e) => setF({ ...f, first_day_of_week: Number(e.target.value) })}>
                {DAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {text('default_language', 'Language')}
          {text('supported_languages', 'Languages offered', 'Tags such as en-NG, separated by commas')}
          {text('default_timezone', 'Time zone')}
          {pick('food_coverage', 'Local foods', plain(['curated', 'partial', 'none']))}
        </div>
        {f.status === 'disabled' && r.status !== 'disabled' ? <Notice>People who already chose this country keep it. New people cannot choose it.</Notice> : null}
        <OtherErrors error={save.error} except={['status', 'name', 'default_currency', 'measurement_system', 'date_format', 'default_language', 'supported_languages', 'default_timezone', 'food_coverage']} />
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

function CurrencyRow({ c }: { c: Currency }) {
  const save = useAction((enabled: boolean) => api.patch(`/admin/currencies/${c.code}`, { enabled }), `${c.name} saved.`);
  return (
    <tr>
      <td>
        {c.name} <small>{c.code}</small>
      </td>
      <td>{c.symbol}</td>
      <td>
        <Switch checked={c.enabled} label={c.name} disabled={save.isPending} onChange={(on) => save.mutate(on)} />
      </td>
    </tr>
  );
}

export function Regions() {
  const q = useQuery({ queryKey: ['regions'], queryFn: () => api.get<{ regions: Region[]; currencies: Currency[] }>('/admin/regions') });
  const [edit, setEdit] = useState<Region | null>(null);
  return (
    <Page title="Countries" intro="The countries people can choose, and what the app sets for each. Food budgets use these currencies; subscription prices do not.">
      <Load query={q}>
        {(d) => (
          <>
            <Table label="Countries" head={['Country', 'Status', 'Currency', 'Local foods', '']} empty="No countries.">
              {d.regions.map((r) => (
                <tr key={r.country_code}>
                  <td>
                    <strong>{r.name}</strong> <small>{r.country_code}</small>
                  </td>
                  <td>
                    <Badge tone={r.status === 'active' ? 'good' : r.status === 'beta' ? 'warn' : 'plain'}>{r.status === 'disabled' ? 'Not offered' : words(r.status)}</Badge>
                  </td>
                  <td>{r.default_currency}</td>
                  <td>{words(r.food_coverage)}</td>
                  <td>
                    <button className="link" onClick={() => setEdit(r)} aria-label={`Edit ${r.name}`}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
            <Section title="Currencies">
              <Table label="Currencies" head={['Currency', 'Symbol', 'Offered']} empty="No currencies.">
                {d.currencies.map((c) => (
                  <CurrencyRow key={c.code} c={c} />
                ))}
              </Table>
            </Section>
            {edit ? <Edit r={edit} currencies={d.currencies} onClose={() => setEdit(null)} /> : null}
          </>
        )}
      </Load>
    </Page>
  );
}
