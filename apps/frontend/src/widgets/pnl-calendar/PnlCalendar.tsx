import { useState } from 'react';
import { Button, Card, DatePicker, Spin, Tag } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useTradesQuery } from '../../entities/trade/api/queries';
import type { TradeDTO } from '../../entities/trade/model/types';
import { strategyNameKey } from '../../entities/strategy/model/types';
import { toPoints } from '../../shared/lib/instrument';
import { formatTime } from '../../shared/lib/time';
import { useT } from '../../shared/i18n';
import './pnlCalendar.css';

interface Day {
  profit: number;
  loss: number;
  trades: TradeDTO[];
}

const points = (x: TradeDTO) => toPoints(x.pnlPoints ?? 0, x.symbol);
const short = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
const signed = (v: number) => `${v > 0 ? '+' : ''}${short(v)}`;

/**
 * One month, day by day: what the closed trades earned and what they lost. A day is red when the losses were bigger
 * than the profits. Days are counted by the closing time in the time zone chosen in the settings.
 */
export function PnlCalendar({ symbol, strategies, timezone }: { symbol: string; strategies?: string[]; timezone: string }) {
  const t = useT();
  const [month, setMonth] = useState<Dayjs>(() => dayjs().startOf('month'));
  const [picked, setPicked] = useState<string | null>(null);
  const first = dayjs.tz(`${month.format('YYYY-MM')}-01`, timezone);
  const query = useTradesQuery({ from: first.valueOf(), to: first.endOf('month').valueOf(), symbol, strategies, closedOnly: true });

  const days = new Map<string, Day>();
  for (const trade of query.data ?? []) {
    if (trade.exitTime === null) continue;
    const key = formatTime(trade.exitTime, timezone, 'YYYY-MM-DD');
    // while another month is loading the previous answer is still here
    if (!key.startsWith(month.format('YYYY-MM'))) continue;
    const day = days.get(key) ?? { profit: 0, loss: 0, trades: [] };
    const value = points(trade);
    if (value >= 0) day.profit += value;
    else day.loss -= value;
    day.trades.push(trade);
    days.set(key, day);
  }
  const all = [...days.values()];
  const redDays = all.filter((d) => d.loss > d.profit).length;
  const greenDays = all.filter((d) => d.profit > d.loss).length;
  const net = all.reduce((sum, d) => sum + d.profit - d.loss, 0);

  const blanks = (month.day() + 6) % 7; // the week starts on Monday
  const open = picked ? days.get(picked) : undefined;
  const move = (step: number) => {
    setMonth((m) => m.add(step, 'month'));
    setPicked(null);
  };

  return (
    <Card
      title={t('cal.title')}
      extra={
        <div className="pnl-cal__nav">
          <Button size="small" icon={<LeftOutlined />} onClick={() => move(-1)} />
          <DatePicker picker="month" size="small" format="MM.YYYY" allowClear={false} value={month} onChange={(m) => m && (setMonth(m.startOf('month')), setPicked(null))} />
          <Button size="small" icon={<RightOutlined />} onClick={() => move(1)} />
        </div>
      }
    >
      <div className="pnl-cal__total">
        <Tag color="error">{t('cal.redDays')}: {redDays}</Tag>
        <Tag color="success">{t('cal.greenDays')}: {greenDays}</Tag>
        <Tag color={net < 0 ? 'error' : 'success'}>{t('cal.net')}: {signed(net)}</Tag>
      </div>
      <Spin spinning={query.isFetching}>
        <div className="pnl-cal">
          {t('cal.weekdays').split(',').map((name) => (
            <div key={name} className="pnl-cal__head">{name}</div>
          ))}
          {Array.from({ length: blanks }, (_, i) => <div key={`blank-${i}`} />)}
          {Array.from({ length: month.daysInMonth() }, (_, i) => {
            const key = month.date(i + 1).format('YYYY-MM-DD');
            const day = days.get(key);
            const tone = !day ? 'empty' : day.loss > day.profit ? 'red' : day.profit > day.loss ? 'green' : 'even';
            return (
              <button
                key={key}
                type="button"
                className={`pnl-cal__day pnl-cal__day--${tone}${picked === key ? ' is-picked' : ''}`}
                disabled={!day}
                aria-pressed={picked === key}
                onClick={() => setPicked(picked === key ? null : key)}
              >
                <span className="pnl-cal__date">{i + 1}</span>
                {day && <strong className="pnl-cal__net">{signed(day.profit - day.loss)}</strong>}
                {day && (
                  <span className="pnl-cal__parts">
                    <i className="pnl-cal__plus">+{short(day.profit)}</i> / <i className="pnl-cal__minus">−{short(day.loss)}</i>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Spin>
      {open && picked ? (
        <div className="pnl-cal__detail">
          <strong>
            {dayjs(picked).format('DD.MM.YYYY')} · {t('cal.profit')} +{short(open.profit)} · {t('cal.loss')} −{short(open.loss)}
          </strong>
          <ul>
            {[...open.trades].sort((a, b) => a.exitTime! - b.exitTime!).map((x) => (
              <li key={x.id}>
                <span>{formatTime(x.exitTime, timezone, 'HH:mm')}</span>
                <span className="pnl-cal__name">{t(strategyNameKey(x.strategy))}</span>
                <Tag color={x.direction === 'BUY' ? 'success' : 'error'}>{x.direction}</Tag>
                <b style={{ color: points(x) < 0 ? 'var(--neg)' : 'var(--pos)' }}>{signed(points(x))}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="pnl-cal__hint">{t('cal.hint')}</div>
      )}
    </Card>
  );
}
