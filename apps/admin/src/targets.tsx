import { Check, Field, fieldError } from './ui';

const TIERS = ['free', 'plus', 'premium'];
const ENVIRONMENTS = ['development', 'staging', 'production'];

/** Splits typed text into its entries. */
export const list = (s: string) => s.split(/[\s,]+/).filter(Boolean);

const toggled = (all: string[], v: string, on: boolean) => (on ? [...all, v] : all.filter((x) => x !== v));

type Value = { countries: string; tiers: string[]; environments: string[] };

/** Where, on which plan and on which server something applies. Nothing chosen means everyone. */
export function Targets({ value, onChange, error }: { value: Value; onChange: (v: Value) => void; error: Error | null }) {
  const pick = (k: 'tiers' | 'environments', options: string[], label: string) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="row">
        {options.map((o) => (
          <Check key={o} checked={value[k].includes(o)} onChange={(on) => onChange({ countries: value.countries, tiers: value.tiers, environments: value.environments, [k]: toggled(value[k], o, on) })}>
            {o[0]!.toUpperCase() + o.slice(1)}
          </Check>
        ))}
      </div>
    </fieldset>
  );
  return (
    <>
      <Field icon="globe" label="Only in these countries" hint="Two-letter codes such as NG, GH. Empty means everywhere." error={fieldError(error, 'countries')}>
        {(id, a) => <input id={id} {...a} value={value.countries} onChange={(e) => onChange({ countries: e.target.value, tiers: value.tiers, environments: value.environments })} />}
      </Field>
      {pick('tiers', TIERS, 'Only on these plans (none means all)')}
      {pick('environments', ENVIRONMENTS, 'Only on these servers (none means all)')}
    </>
  );
}

export function TargetSummary({ t, on }: { t: { rollout_percentage: number; countries: string[]; tiers: string[]; environments: string[] }; on: boolean }) {
  const parts = [
    t.rollout_percentage < 100 ? `${t.rollout_percentage}% of people` : null,
    t.countries.length ? `in ${t.countries.join(', ')}` : null,
    t.tiers.length ? `on ${t.tiers.join(' and ')}` : null,
    t.environments.length ? `on the ${t.environments.join(' and ')} server` : null,
  ].filter(Boolean);
  return <small>{on ? (parts.length ? `On for ${parts.join(', ')}` : 'On for everyone') : 'Off for everyone'}</small>;
}
