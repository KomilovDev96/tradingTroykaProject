import { useState, type ReactNode } from 'react';
import { Segmented, Typography } from 'antd';
import { useT, type TranslationKey } from '../../shared/i18n';
import { FibSeqSwing } from '../../widgets/indicators/FibSeqSwing';
import { TrTrendFibo } from '../../widgets/indicators/TrTrendFibo';

/** The indicators: drawings over the chart with no signals and no trades. Add an indicator here and it gets its own switch. */
const INDICATORS: { id: string; nameKey: TranslationKey; descKey: TranslationKey; render: () => ReactNode }[] = [
  { id: 'fibSeq', nameKey: 'ind.fib.name', descKey: 'ind.fib.desc', render: () => <FibSeqSwing /> },
  { id: 'trFibo', nameKey: 'ind.tr.name', descKey: 'ind.tr.desc', render: () => <TrTrendFibo /> },
];

export function IndicatorsPage() {
  const t = useT();
  const [id, setId] = useState(INDICATORS[0].id);
  const current = INDICATORS.find((i) => i.id === id) ?? INDICATORS[0];
  return (
    <div>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        {t('ind.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('ind.lead')}</Typography.Paragraph>
      {INDICATORS.length > 1 && <Segmented value={id} onChange={(v) => setId(String(v))} options={INDICATORS.map((i) => ({ value: i.id, label: t(i.nameKey) }))} style={{ marginBottom: 16 }} />}
      <Typography.Paragraph>{t(current.descKey)}</Typography.Paragraph>
      {current.render()}
    </div>
  );
}
