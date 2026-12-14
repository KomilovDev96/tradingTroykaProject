import { App, Button, Switch, Tag } from 'antd';
import { useAiStatus, useAiToggle } from '../../entities/ai/api/ai';
import { useAiLongStatus, useAiLongToggle } from '../../entities/ai-long/api/aiLong';
import { ApiError } from '../../shared/api/httpClient';
import { GOLD, instrumentName } from '../../shared/lib/instrument';
import { useStrategyActivation } from '../../entities/strategy/api/activation';
import { translateError, useT } from '../../shared/i18n';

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

interface Power {
  enabled: boolean | undefined;
  loading: boolean;
  pending: boolean;
  disabled?: boolean;
  set: (enabled: boolean) => void;
}

function SwitchRow({ power, pair }: { power: Power; pair: string }) {
  const t = useT();
  return (
    <div className="act-switch">
      {power.enabled !== undefined && <ActivationStatus enabled={power.enabled} />}
      {pair !== GOLD && <Tag style={{ margin: 0 }}>{instrumentName(pair)}</Tag>}
      <label className="act-switch__hit">
        <span className="act-switch__label">{t('act.switchLabel')}</span>
        <Switch
          checked={power.enabled === true}
          loading={power.loading || power.pending}
          disabled={power.disabled}
          aria-label={t('act.switchLabel')}
          onChange={power.set}
        />
      </label>
    </div>
  );
}

/**
 * An AI strategy needs two things: its module running on the server and the switch of this account.
 * The page shows one switch for both (AI strategies are super-admin only, so the module calls are allowed).
 */
function useAiPower(strategy: 'AI' | 'AI_LONG', status: { enabled: boolean; configured: boolean } | undefined, toggle: { isPending: boolean; mutateAsync: (enabled: boolean) => Promise<unknown> }): Power {
  const t = useT();
  const { message } = App.useApp();
  const account = useStrategyActivation(strategy);
  const enabled = status && account.enabled !== undefined ? status.enabled && account.enabled : undefined;
  const set = async (next: boolean) => {
    account.set(next);
    try {
      await toggle.mutateAsync(next);
    } catch (err) {
      message.error(err instanceof ApiError ? translateError(t, err.code, err.status) : t('ai.toggleFailed'));
    }
  };
  return {
    enabled,
    loading: enabled === undefined,
    pending: account.pending || toggle.isPending,
    disabled: status !== undefined && !status.configured && !status.enabled,
    set: (next) => void set(next),
  };
}

function AiSwitch() {
  const { data } = useAiStatus();
  return <SwitchRow pair={GOLD} power={useAiPower('AI', data, useAiToggle())} />;
}

function AiLongSwitch() {
  const { data } = useAiLongStatus();
  return <SwitchRow pair={GOLD} power={useAiPower('AI_LONG', data, useAiLongToggle())} />;
}

function PairStrategySwitch({ strategy }: { strategy: string }) {
  const a = useStrategyActivation(strategy);
  return <SwitchRow pair={a.pair} power={a} />;
}

/** The one switch of a strategy: status + labelled switch (44px touch target) at the top of its page. */
export function StrategySwitch({ strategy }: { strategy: string }) {
  if (strategy === 'AI') return <AiSwitch />;
  if (strategy === 'AI_LONG') return <AiLongSwitch />;
  return <PairStrategySwitch strategy={strategy} />;
}

/** Status without a switch, for the strategy lists. */
export function StrategyState({ strategy, symbol }: { strategy: string; symbol?: string }) {
  const a = useStrategyActivation(strategy, symbol);
  return <div className="act-switch">{a.enabled !== undefined && <ActivationStatus enabled={a.enabled} />}</div>;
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
