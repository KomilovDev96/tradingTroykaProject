import { useEffect, useRef, type ReactNode } from 'react';
import { Grid } from 'antd';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle } from '../../entities/strategy/model/types';
import { useMarketStore } from '../../entities/market/model/store';
import { formatTime } from '../../shared/lib/time';
import { CHART_PALETTE, useThemeStore } from '../../shared/theme';

export interface ChartLevel {
  price: number | null;
  color: string;
  title: string;
  /** lightweight-charts LineStyle: 0 solid, 2 dashed (default). */
  lineStyle?: number;
}

interface TradingChartProps {
  candles: Candle[];
  /** Horizontal price lines; null prices are skipped. */
  levels: ChartLevel[];
  /** Rendered on top of the chart's top-left corner, e.g. the open position with its close button. */
  overlay?: ReactNode;
}

export function TradingChart(props: TradingChartProps) {
  const screens = Grid.useBreakpoint();
  const timezone = useMarketStore((s) => s.timezone);
  const themeName = useThemeStore((s) => s.theme);
  const paletteRef = useRef(CHART_PALETTE[themeName]);
  paletteRef.current = CHART_PALETTE[themeName];
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  useEffect(() => {
    if (!containerRef.current) return;

    const palette = paletteRef.current;
    const chart = createChart(containerRef.current, {
      layout: { background: { type: ColorType.Solid, color: palette.bg }, textColor: palette.text },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
      timeScale: { timeVisible: true, secondsVisible: false },
      autoSize: true,
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: palette.up,
      downColor: palette.down,
      borderVisible: false,
      wickUpColor: palette.up,
      wickDownColor: palette.down,
    });

    chartRef.current = chart;
    seriesRef.current = series;

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // Theme switch: recolor the existing chart instead of recreating it.
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;
    const p = CHART_PALETTE[themeName];
    chart.applyOptions({
      layout: { background: { type: ColorType.Solid, color: p.bg }, textColor: p.text },
      grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
    });
    series.applyOptions({ upColor: p.up, downColor: p.down, wickUpColor: p.up, wickDownColor: p.down });
  }, [themeName]);

  // The chart's time axis and crosshair follow the app-wide display timezone (it would show UTC otherwise).
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const at = (time: number) => time * 1000;
    chart.applyOptions({
      localization: { timeFormatter: (time: number) => formatTime(at(time), timezone, 'DD.MM HH:mm') },
      timeScale: {
        tickMarkFormatter: (time: number, tickMarkType: number) =>
          formatTime(at(time), timezone, tickMarkType <= 1 ? 'MMM YYYY' : tickMarkType === 2 ? 'DD.MM' : 'HH:mm'),
      },
    });
  }, [timezone]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    series.setData(
      props.candles.map((c) => ({
        time: Math.floor(c.time / 1000) as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );
  }, [props.candles]);

  // Keyed by content: the levels array is rebuilt on every tick, the lines only when a price/title changes.
  const levelsKey = JSON.stringify(props.levels);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) series.removePriceLine(line);
    priceLinesRef.current = [];

    for (const level of JSON.parse(levelsKey) as ChartLevel[]) {
      if (level.price === null) continue;
      const line = series.createPriceLine({
        price: level.price,
        color: level.color,
        lineWidth: 1,
        lineStyle: level.lineStyle ?? 2,
        axisLabelVisible: true,
        title: level.title,
      });
      priceLinesRef.current.push(line);
    }
  }, [levelsKey]);

  return (
    <div style={{ position: 'relative' }}>
      <div ref={containerRef} style={{ width: '100%', height: screens.md ? 420 : 300 }} />
      {props.overlay && <div style={{ position: 'absolute', top: 8, left: 8, zIndex: 3 }}>{props.overlay}</div>}
    </div>
  );
}
