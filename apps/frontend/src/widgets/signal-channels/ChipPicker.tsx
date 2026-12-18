import { CheckOutlined } from '@ant-design/icons';
import { useT } from '../../shared/i18n';

export interface PickOption<V extends string> {
  value: V;
  label: string;
  /** A dot in front of the label (the strategy's colour). */
  color?: string;
}

/** Many-of-many as toggle chips, with "all" and "none" links when `bulk`. A Form control: `value` / `onChange`. */
export function ChipPicker<V extends string>({ value = [], onChange, options, bulk }: { value?: V[]; onChange?: (next: V[]) => void; options: readonly PickOption<V>[]; bulk?: boolean }) {
  const t = useT();
  const toggle = (v: V) => onChange?.(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="pick">
      {bulk && (
        <div className="pick__bar">
          <span>{t('signals.picked', { n: value.length, m: options.length })}</span>
          <button type="button" onClick={() => onChange?.(options.map((o) => o.value))}>
            {t('signals.pickAll')}
          </button>
          <button type="button" onClick={() => onChange?.([])}>
            {t('signals.pickNone')}
          </button>
        </div>
      )}
      <div className="pick__chips">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <button key={o.value} type="button" aria-pressed={on} className={`pick__chip${on ? ' is-on' : ''}`} onClick={() => toggle(o.value)}>
              {o.color ? <i style={{ background: o.color }} /> : on && <CheckOutlined />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
