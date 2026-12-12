import { useEffect, useState } from 'react';
import { Button, Empty, Space, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useInstrumentsQuery } from '../../entities/instrument/api/instruments';
import { SCALPING } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { GOLD } from '../../shared/lib/instrument';
import { PageTitle } from '../../shared/ui/PageTitle';
import { MultiChartCard, SIZE_SPAN, TIMEFRAMES, type ChartCardState, type Size, type Tf, type WatchStrategy } from '../../widgets/multi-chart/MultiChartCard';

const MAX = 8;
const STORAGE = 'bkx-signals.multi.v2';
const newId = () => Math.random().toString(36).slice(2, 10);
const fresh = (symbol: string, strategy: WatchStrategy = 'NONE'): ChartCardState => ({ id: newId(), symbol, tf: 'M15', size: 's', strategy });

function load(): ChartCardState[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE) ?? '[]') as Partial<ChartCardState>[];
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((c) => typeof c?.symbol === 'string')
      .slice(0, MAX)
      .map((c) => ({
        id: c.id ?? newId(),
        symbol: c.symbol!,
        tf: TIMEFRAMES.includes(c.tf as Tf) ? (c.tf as Tf) : 'M15',
        size: (['s', 'm', 'l'] as Size[]).includes(c.size as Size) ? (c.size as Size) : 's',
        strategy: (c.strategy as WatchStrategy) ?? 'NONE',
      }));
  } catch {
    return [];
  }
}

/** A wall of up to 8 universal charts: any pair, any timeframe, any size, a strategy's signals optional. */
export function MultiChartPage() {
  const t = useT();
  const instruments = useInstrumentsQuery().data;
  const [cards, setCards] = useState<ChartCardState[]>(() => {
    const saved = load();
    return saved.length > 0 ? saved : [fresh(GOLD, SCALPING)];
  });
  useEffect(() => localStorage.setItem(STORAGE, JSON.stringify(cards)), [cards]);

  const live = (instruments ?? []).filter((x) => x.enabled && x.live);
  // A new chart prefers a pair that is not on the wall yet, but any pair may repeat (e.g. gold on two timeframes).
  const add = () => {
    const onWall = new Set(cards.map((c) => c.symbol));
    const pick = live.find((x) => !onWall.has(x.id)) ?? live[0];
    setCards([...cards, fresh(pick?.id ?? GOLD)]);
  };

  return (
    <div className="page">
      <PageTitle>{t('nav.multi')}</PageTitle>
      <Typography.Paragraph type="secondary">{t('multi.hint')}</Typography.Paragraph>
      <div className="mc-wall">
        {cards.map((c) => (
          <div key={c.id} style={{ gridColumn: `span ${SIZE_SPAN[c.size]}` }} className={`mc-slot mc-slot--${c.size}`}>
            <MultiChartCard
              card={c}
              onChange={(next) => setCards(cards.map((x) => (x.id === c.id ? next : x)))}
              onRemove={() => setCards(cards.filter((x) => x.id !== c.id))}
            />
          </div>
        ))}
      </div>
      {cards.length === 0 && <Empty description={t('multi.empty')} />}
      <Space style={{ marginTop: 16 }} wrap>
        <Button type="primary" icon={<PlusOutlined />} disabled={cards.length >= MAX} onClick={add}>
          {t('multi.add')} ({cards.length}/{MAX})
        </Button>
      </Space>
    </div>
  );
}
