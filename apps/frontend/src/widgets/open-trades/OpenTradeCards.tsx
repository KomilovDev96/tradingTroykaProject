import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { Button, Empty, Tag } from 'antd';
import { strategyHex, strategyNameKey, type StrategyId } from '../../entities/strategy/model/types';
import type { TradeDTO } from '../../entities/trade/model/types';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { instrumentName, pointsText, priceText } from '../../shared/lib/instrument';
import { formatDuration, openPnl } from './openPnl';

interface Props {
  trades: TradeDTO[];
  priceFor: (symbol: string) => number | null;
  now: number;
  onOpen: (trade: TradeDTO) => void;
}

/** A client's running trades, one readable block each: which way, where it entered, where it stands now, where the stop is. */
export function OpenTradeCards({ trades, priceFor, now, onOpen }: Props) {
  const t = useT();
  if (trades.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><div>{t('trades.noOpen')}</div><div style={{ fontSize: 12 }}>{t('trades.noOpenHint')}</div></>} />;
  }
  return (
    <div className="feed-grid">
      {trades.map((trade) => {
        const price = priceFor(trade.symbol);
        const { pnl, half } = openPnl(trade, price);
        const tone = pnl === null || pnl === 0 ? 'zero' : pnl > 0 ? 'pos' : 'neg';
        const buy = trade.direction === 'BUY';
        const target = trade.takeProfit3 !== null ? { n: 3, v: trade.takeProfit3 } : trade.takeProfit2 !== null ? { n: 2, v: trade.takeProfit2 } : trade.takeProfit1 !== null ? { n: 1, v: trade.takeProfit1 } : null;
        return (
          <article key={trade.id} className={`feed-card feed-card--${tone}`}>
            <header className="feed-card__head">
              <span className={`feed-dir feed-dir--${buy ? 'buy' : 'sell'}`}>
                {buy ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
                {t(buy ? 'feed.buy' : 'feed.sell')}
              </span>
              <span className="feed-card__strategy" style={{ color: strategyHex(trade.strategy) }}>
                {t(strategyNameKey(trade.strategy))} · {instrumentName(trade.symbol)}
              </span>
            </header>
            <div className="feed-card__result">
              <div className={`feed-pnl feed-pnl--${tone} display-font`}>{pnl === null ? '—' : pointsText(pnl, trade.symbol, true)}
                {pnl !== null && <span className="feed-pnl__unit">{t('stats.pt')}</span>}
              </div>
              {half && <Tag color="success" style={{ margin: 0 }}>TP1 · 50%</Tag>}
            </div>
            <dl className="open-prices">
              <div>
                <dt>{t('feed.entry')}</dt>
                <dd>{priceText(trade.entryPrice, trade.symbol)}</dd>
              </div>
              <div>
                <dt>{t('trades.colCurrent')}</dt>
                <dd>{price === null ? '—' : priceText(price, trade.symbol)}</dd>
              </div>
              <div>
                <dt>Stop Loss</dt>
                <dd>{priceText(trade.stopLoss, trade.symbol)}</dd>
              </div>
              {target && (
                <div>
                  <dt>TP{target.n}</dt>
                  <dd>{priceText(target.v, trade.symbol)}</dd>
                </div>
              )}
            </dl>
            <footer className="open-foot">
              <span>
                {t('trades.colDuration')}: {formatDuration(now - trade.confirmationTime)}
              </span>
              <span className="open-foot__actions">
                <Button size="small" onClick={() => onOpen(trade)}>
                  {t('open.details')}
                </Button>
                <ClosePositionButton strategy={trade.strategy as StrategyId} symbol={trade.symbol} signalId={trade.signalId} size="small" />
              </span>
            </footer>
          </article>
        );
      })}
    </div>
  );
}
