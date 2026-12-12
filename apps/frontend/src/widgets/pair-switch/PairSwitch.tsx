import { useEffect } from 'react';
import { Select, Space, Typography } from 'antd';
import { useInstrumentsQuery } from '../../entities/instrument/api/instruments';
import { useMarketStore } from '../../entities/market/model/store';
import { useT } from '../../shared/i18n';
import { GOLD } from '../../shared/lib/instrument';

/** Keeps the chosen pair valid: it falls back to gold when the pair is switched off. Mounted once, in the layout. */
export function useValidPair() {
  const list = useInstrumentsQuery().data;
  const symbol = useMarketStore((s) => s.symbol);
  const setSymbol = useMarketStore((s) => s.setSymbol);
  useEffect(() => {
    if (list && !list.some((x) => x.id === symbol && x.enabled)) setSymbol(GOLD);
  }, [list, symbol, setSymbol]);
}

/** AI modules trade gold only: opening their pages shows gold. */
export function useGoldOnly(active = true) {
  const setSymbol = useMarketStore((s) => s.setSymbol);
  useEffect(() => {
    if (active) setSymbol(GOLD);
  }, [active, setSymbol]);
}

/** The pair picker. Shown only when more than one pair is switched on. */
export function PairSwitch() {
  const t = useT();
  const list = (useInstrumentsQuery().data ?? []).filter((x) => x.enabled);
  const symbol = useMarketStore((s) => s.symbol);
  const setSymbol = useMarketStore((s) => s.setSymbol);
  if (list.length < 2) return null;
  return (
    <Space size={8} wrap>
      <Typography.Text type="secondary">{t('pair.label')}</Typography.Text>
      <Select
        value={symbol}
        onChange={setSymbol}
        style={{ minWidth: 150 }}
        options={list.map((x) => ({ value: x.id, label: x.name, disabled: !x.live }))}
      />
    </Space>
  );
}
