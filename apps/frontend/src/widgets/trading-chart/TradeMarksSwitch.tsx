import { Switch, Typography } from 'antd';
import { useChartPrefs } from '../../entities/chart/prefs';
import { useT } from '../../shared/i18n';

/** «Virtual trading on the chart» on/off. The words say it plainly: these are virtual trades, not real money. */
export function TradeMarksSwitch() {
  const t = useT();
  const on = useChartPrefs((s) => s.showTrades);
  const set = useChartPrefs((s) => s.setShowTrades);
  return (
    <label className="tm-switch">
      <Switch size="small" checked={on} onChange={set} aria-label={t('chart.virtual')} />
      <span>
        {t('chart.virtual')} <Typography.Text type="secondary">({t('chart.virtualHint')})</Typography.Text>
      </span>
    </label>
  );
}
