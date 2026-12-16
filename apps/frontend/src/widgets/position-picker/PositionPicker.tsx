import { Segmented } from 'antd';
import type { TradeDTO } from '../../entities/trade/model/types';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';

/** One button per open position: «#2 SELL 3703.65». Renders nothing for fewer than two positions. */
export function PositionPicker({ list, picked, onPick }: { list: TradeDTO[]; picked: TradeDTO | null; onPick: (id: string) => void }) {
  const t = useT();
  if (list.length < 2 || !picked) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 6 }}>{t('multi.positions', { n: list.length })}</div>
      <Segmented
        block
        value={picked.id}
        onChange={(v) => onPick(String(v))}
        options={list.map((x, i) => ({
          value: x.id,
          label: (
            <span style={{ display: 'inline-flex', flexDirection: 'column', lineHeight: 1.25, padding: '2px 0' }}>
              <b style={{ color: x.direction === 'BUY' ? 'var(--pos)' : 'var(--neg)' }}>#{i + 1} {x.direction}</b>
              <small>{priceText(x.entryPrice, x.symbol)}</small>
            </span>
          ),
        }))}
      />
    </div>
  );
}
