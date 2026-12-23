import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Grid } from 'antd';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  type ISeriesMarkersPluginApi,
  type Time,
  type AutoscaleInfo,
  type Logical,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle } from '../../entities/strategy/model/types';
import { priceDecimals } from '../../shared/lib/instrument';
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

/** Maps candle numbers and prices to pixels of the chart pane, for drawings on top of the candles. */
/** A trade mark on the chart: `time` is in ms and is snapped to the candle it falls in. */
export interface ChartMarker {
  time: number;
  position: 'aboveBar' | 'belowBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle';
  color: string;
  text: string;
}

export interface Projector {
  x: (index: number) => number;
  y: (price: number) => number;
  width: number;
  height: number;
  /** Distance between two neighbouring candles. */
  step: number;
}

interface TradingChartProps {
  /** Pair to format prices for; defaults to the pair on screen. */
  symbol?: string;
  /** Entry and exit marks of trades. */
  markers?: ChartMarker[];
  /** Fixed height in pixels (the multi-chart wall); by default the chart sizes itself. */
  height?: number;
  candles: Candle[];
  /** Horizontal price lines; null prices are skipped. */
  levels: ChartLevel[];
  /** Rendered on top of the chart's top-left corner, e.g. the open position with its close button. */
  overlay?: ReactNode;
  /** SVG content drawn over the candles; it moves with them on zoom and scroll. */
  drawing?: (projector: Projector) => ReactNode;
  /** Prices the automatic price scale must keep in view (e.g. targets the price has not reached). */
  include?: number[];
  /** Initial visible range in candle numbers, applied once per `key`. */
  focus?: { key: number; from: number; to: number };
}

/** The chart's current linear mapping: pixel of candle 0, pixels per candle, pixel of `price`, pixels per price unit. */
interface View {
  width: number;
  height: number;
  x0: number;
  step: number;
  y0: number;
  price: number;
  perUnit: number;
}

export function TradingChart(props: TradingChartProps) {
  const screens = Grid.useBreakpoint();
  const timezone = useMarketStore((s) => s.timezone);
  const paletteRef = useRef(CHART_PALETTE[useThemeStore.getState().name]);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const includeRef = useRef<number[]>([]);
  const focusedRef = useRef<number | null>(null);
  const [view, setView] = useState<View | null>(null);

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
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original();
        const extra = includeRef.current;
        if (!info?.priceRange || extra.length === 0) return info;
        return {
          ...info,
          priceRange: { minValue: Math.min(info.priceRange.minValue, ...extra), maxValue: Math.max(info.priceRange.maxValue, ...extra) },
        };
      },
    });

    chartRef.current = chart;
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);

    return () => {
      chart.remove();
      focusedRef.current = null; // a new chart needs the initial range again
      chartRef.current = null;
      seriesRef.current = null;
      markersRef.current = null;
    };
  }, []);

  // the chart is drawn on a canvas: it is told the new colours when the theme is switched
  const themeName = useThemeStore((s) => s.name);
  useEffect(() => {
    const palette = CHART_PALETTE[themeName];
    paletteRef.current = palette;
    chartRef.current?.applyOptions({
      layout: { background: { type: ColorType.Solid, color: palette.bg }, textColor: palette.text },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
    });
    seriesRef.current?.applyOptions({ upColor: palette.up, downColor: palette.down, wickUpColor: palette.up, wickDownColor: palette.down });
  }, [themeName]);

  // Price scale precision follows the pair on screen (gold 2 decimals, EUR/USD 5).
  const symbol = useMarketStore((s) => s.symbol);
  useEffect(() => {
    const decimals = priceDecimals(props.symbol ?? symbol);
    seriesRef.current?.applyOptions({ priceFormat: { type: 'price', precision: decimals, minMove: 1 / 10 ** decimals } });
  }, [symbol, props.symbol]);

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
    includeRef.current = props.include ?? [];
    series.setData(
      props.candles.map((c) => ({
        time: Math.floor(c.time / 1000) as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );
  }, [props.candles]); // eslint-disable-line react-hooks/exhaustive-deps

  // Marks sit on the candle that contains the time; a mark outside the loaded candles is skipped.
  useEffect(() => {
    const plugin = markersRef.current;
    if (!plugin) return;
    const times = props.candles.map((c) => Math.floor(c.time / 1000));
    const first = times[0];
    const marks = (props.markers ?? [])
      .map((m) => {
        const sec = Math.floor(m.time / 1000);
        if (first === undefined || sec < first) return null;
        let lo = 0;
        let hi = times.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (times[mid] <= sec) lo = mid;
          else hi = mid - 1;
        }
        return { time: times[lo] as UTCTimestamp, position: m.position, shape: m.shape, color: m.color, text: m.text };
      })
      .filter((m): m is NonNullable<typeof m> => m !== null)
      .sort((a, b) => a.time - b.time);
    plugin.setMarkers(marks);
  }, [props.markers, props.candles]);

  const focusRef = useRef(props.focus);
  useEffect(() => {
    focusRef.current = props.focus;
  });

  // The library has no event for price-scale changes, so the mapping is re-read every frame and stored only when it moved.
  const drawn = !!props.drawing;
  const anchor = props.candles.at(-1)?.close ?? null;
  useEffect(() => {
    if (!drawn || anchor === null) return;
    let frame = 0;
    let last = '';
    const read = () => {
      frame = requestAnimationFrame(read);
      const chart = chartRef.current;
      const series = seriesRef.current;
      const el = containerRef.current;
      if (!chart || !series || !el) return;
      const scale = chart.timeScale();
      // Applied here because the chart has no width yet when the candles first arrive.
      const focus = focusRef.current;
      if (focus && focusedRef.current !== focus.key && scale.width() > 0) {
        scale.setVisibleLogicalRange({ from: focus.from, to: focus.to });
        focusedRef.current = focus.key;
        return;
      }
      const x0 = scale.logicalToCoordinate(0 as Logical);
      const x100 = scale.logicalToCoordinate(100 as Logical);
      const y0 = series.priceToCoordinate(anchor);
      const y1 = series.priceToCoordinate(anchor + 100);
      if (x0 === null || x100 === null || y0 === null || y1 === null) return;
      const next: View = {
        width: scale.width(),
        height: el.clientHeight - scale.height(),
        x0,
        step: (x100 - x0) / 100,
        y0,
        price: anchor,
        perUnit: (y0 - y1) / 100,
      };
      const key = JSON.stringify(next);
      if (key !== last) {
        last = key;
        setView(next);
      }
    };
    read();
    return () => cancelAnimationFrame(frame);
  }, [drawn, anchor]);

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
      <div ref={containerRef} style={{ width: '100%', height: props.height ?? (screens.md ? (props.drawing ? 540 : 420) : props.drawing ? 380 : 300) }} />
      {props.drawing && view && view.width > 0 && (
        <svg width={view.width} height={view.height} style={{ position: 'absolute', top: 0, left: 0, zIndex: 2, overflow: 'hidden', pointerEvents: 'none' }}>
          {props.drawing({
            x: (i) => view.x0 + i * view.step,
            y: (price) => view.y0 - (price - view.price) * view.perUnit,
            width: view.width,
            height: view.height,
            step: view.step,
          })}
        </svg>
      )}
      {props.overlay && <div style={{ position: 'absolute', top: 8, left: 8, zIndex: 3 }}>{props.overlay}</div>}
    </div>
  );
}
