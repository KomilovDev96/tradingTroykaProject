import { Button, Switch, Tag } from 'antd';
import { GOLD, instrumentName } from '../../shared/lib/instrument';
import { useStrategyActivation } from '../../entities/strategy/api/activation';
import { useT } from '../../shared/i18n';

/** Pulsing «Работает» (on) / muted «Выключена» (off) status; colours come from the theme variables. */
export function ActivationStatus({ enabled }: { enabled: boolean }) {
  const t = useT();
  return (
    <span className={`act-status ${enabled ? 'act-status--on' : 'act-status--off'}`}>
      <span className="act-dot" aria-hidden />
      {enabled ? t('act.on') : t('act.offShort')}
    </span>
  );
}

/** Compact: status + labelled switch (44px touch target). For strategy cards and the detail page header. */
export function StrategySwitch({ strategy, disabled, symbol }: { strategy: string; disabled?: boolean; symbol?: string }) {
  const t = useT();
  const a = useStrategyActivation(strategy, symbol);
  return (
    <div className="act-switch">
      {a.enabled !== undefined && <ActivationStatus enabled={a.enabled} />}
      {a.pair !== GOLD && <Tag style={{ margin: 0 }}>{instrumentName(a.pair)}</Tag>}
      <label className="act-switch__hit">
        <span className="act-switch__label">{t('act.switchLabel')}</span>
        <Switch
          checked={a.enabled === true}
          loading={a.loading || a.pending}
          disabled={disabled}
          aria-label={t('act.switchLabel')}
          onChange={a.set}
        />
      </label>
    </div>
  );
}

/** Banner for the live panels: «Работает» + switch, or the «Стратегия выключена» explanation with a primary «Включить». */
export function StrategyActivationBanner({ strategy }: { strategy: string }) {
  const t = useT();
  const a = useStrategyActivation(strategy);
  if (a.enabled === undefined) return null;

  if (!a.enabled) {
    return (
      <div className="act-banner act-banner--off" role="status">
        <div className="act-banner__text">
          <strong className="act-banner__title">{t('act.off.title')}</strong>
          <span>{t('act.off.text')}</span>
        </div>
        <Button type="primary" size="large" loading={a.pending} onClick={() => a.set(true)} className="act-banner__btn">
          {t('act.enable')}
        </Button>
      </div>
    );
  }
  return (
    <div className="act-banner act-banner--on" role="status">
      <div className="act-banner__text">
        <ActivationStatus enabled />
        <span>{t('act.on.text')}</span>
      </div>
      <label className="act-switch__hit">
        <span className="act-switch__label">{t('act.switchLabel')}</span>
        <Switch checked loading={a.pending} aria-label={t('act.switchLabel')} onChange={a.set} />
      </label>
    </div>
  );
}
