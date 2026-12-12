import { useEffect, useRef, useState } from 'react';
import { Button, Empty, Space, Typography } from 'antd';
import { FullscreenExitOutlined, FullscreenOutlined, PlusOutlined } from '@ant-design/icons';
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
  const rootRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  // Real browser full screen where it exists; the fixed-position class is the fallback (iPhone Safari has no such API).
  const toggleFull = () => {
    const next = !full;
    setFull(next);
    if (next) void rootRef.current?.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const drop = (targetId: string) => {
    const from = cards.findIndex((x) => x.id === dragId);
    const to = cards.findIndex((x) => x.id === targetId);
    if (from >= 0 && to >= 0 && from !== to) {
      const next = [...cards];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      setCards(next);
    }
    setDragId(null);
    setOverId(null);
  };
  const add = () => {
    const onWall = new Set(cards.map((c) => c.symbol));
    const pick = live.find((x) => !onWall.has(x.id)) ?? live[0];
    setCards([...cards, fresh(pick?.id ?? GOLD)]);
  };

  return (
    <div className={`page mc-root${full ? ' mc-root--full' : ''}`} ref={rootRef}>
      <div className="mc-bar">
        <PageTitle>{t('nav.multi')}</PageTitle>
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />} disabled={cards.length >= MAX} onClick={add}>
            {t('multi.add')} ({cards.length}/{MAX})
          </Button>
          <Button icon={full ? <FullscreenExitOutlined /> : <FullscreenOutlined />} onClick={toggleFull}>
            {full ? t('multi.exitFull') : t('multi.full')}
          </Button>
        </Space>
      </div>
      {!full && <Typography.Paragraph type="secondary">{t('multi.hint')}</Typography.Paragraph>}
      <div className="mc-wall">
        {cards.map((c) => (
          <div
            key={c.id}
            style={{ gridColumn: `span ${SIZE_SPAN[c.size]}` }}
            className={`mc-slot mc-slot--${c.size}${dragId === c.id ? ' mc-slot--drag' : ''}${overId === c.id && dragId !== c.id ? ' mc-slot--over' : ''}`}
            onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverId(c.id); } }}
            onDrop={(e) => { e.preventDefault(); drop(c.id); }}
          >
            <MultiChartCard
              card={c}
              onChange={(next) => setCards(cards.map((x) => (x.id === c.id ? next : x)))}
              onRemove={() => setCards(cards.filter((x) => x.id !== c.id))}
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); setDragId(c.id); }}
              onDragEnd={() => { setDragId(null); setOverId(null); }}
            />
          </div>
        ))}
      </div>
      {cards.length === 0 && <Empty description={t('multi.empty')} />}
    </div>
  );
}
