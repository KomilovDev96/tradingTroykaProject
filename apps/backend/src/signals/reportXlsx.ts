import ExcelJS from 'exceljs';
import { pairTitle, strategyTitle, type Language } from './messages';
import type { ReportKind, ReportTrade } from './report';

/** One closed signal of the period, with everything the sheet shows. */
export interface ReportRow extends ReportTrade {
  direction: string;
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number | null;
  exitPrice: number | null;
  result: string | null;
  targetsHit: number;
  openedAt: number;
  closedAt: number | null;
}

const TEXT = {
  uz: {
    day: 'Kunlik hisobot', week: 'Haftalik hisobot', month: 'Oylik hisobot', summary: 'Xulosa', deals: 'Bitimlar', strategy: 'Strategiya', pair: 'Juft',
    trades: 'Bitimlar', wins: 'Foydali', losses: 'Zararli', winRate: 'Foydali, %', points: 'Punkt', r: 'R', total: 'Jami', opened: 'Ochilgan', closed: 'Yopilgan',
    dir: 'Yo\'nalish', buy: 'Sotib olish', sell: 'Sotish', entry: 'Kirish', stop: 'Stop', tp: 'Teyk-profit', exit: 'Chiqish', result: 'Natija', note: 'Virtual bitimlar. O\'tgan natija kelajakni kafolatlamaydi.',
  },
  ru: {
    day: 'Итоги дня', week: 'Итоги недели', month: 'Итоги месяца', summary: 'Сводка', deals: 'Сделки', strategy: 'Стратегия', pair: 'Пара',
    trades: 'Сделок', wins: 'Прибыльных', losses: 'Убыточных', winRate: 'Прибыльных, %', points: 'Пункты', r: 'R', total: 'Всего', opened: 'Открыта', closed: 'Закрыта',
    dir: 'Направление', buy: 'Покупка', sell: 'Продажа', entry: 'Вход', stop: 'Стоп', tp: 'Тейк-профит', exit: 'Выход', result: 'Результат', note: 'Виртуальные сделки. Прошлый результат не гарантирует будущий.',
  },
} as const;

const OFFSET = 5 * 3600_000;
/** Tashkent time, as text. */
const local = (ms: number | null) => (ms === null ? '' : new Date(ms + OFFSET).toISOString().slice(0, 16).replace('T', ' '));

/** The report of one period as an Excel file: a summary per strategy and pair, and every closed signal. Pure: no network, no database. */
export async function reportXlsx(kind: ReportKind, label: string, rows: readonly ReportRow[], lang: Language): Promise<Buffer> {
  const t = TEXT[lang];
  const book = new ExcelJS.Workbook();
  book.creator = 'VantoraFX';
  const head = (sheet: ExcelJS.Worksheet) => {
    const row = sheet.getRow(1);
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1220' } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
  };
  const r = (x: ReportTrade) => (x.risk ? (x.pnlPoints ?? 0) / x.risk : 0);

  const summary = book.addWorksheet(t.summary);
  summary.columns = [
    { header: t.strategy, width: 30 }, { header: t.pair, width: 14 }, { header: t.trades, width: 10 }, { header: t.wins, width: 12 },
    { header: t.losses, width: 12 }, { header: t.winRate, width: 14 }, { header: t.points, width: 12 }, { header: t.r, width: 10 },
  ];
  head(summary);
  const groups = new Map<string, ReportRow[]>();
  for (const x of rows) groups.set(`${x.strategy}\u0000${x.symbol}`, [...(groups.get(`${x.strategy}\u0000${x.symbol}`) ?? []), x]);
  const line = (name: string, pair: string, list: readonly ReportRow[]) => {
    const wins = list.filter((x) => (x.pnlPoints ?? 0) > 0).length;
    const losses = list.filter((x) => (x.pnlPoints ?? 0) < 0).length;
    return [name, pair, list.length, wins, losses, list.length ? Math.round((wins / list.length) * 100) : 0, +list.reduce((s, x) => s + (x.pnlPoints ?? 0), 0).toFixed(2), +list.reduce((s, x) => s + r(x), 0).toFixed(2)];
  };
  for (const [key, list] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const [strategy, symbol] = key.split('\u0000') as [string, string];
    summary.addRow(line(strategyTitle(strategy, lang), pairTitle(symbol), list));
  }
  const total = summary.addRow(line(t.total, '', rows));
  total.font = { bold: true };
  summary.addRow([]);
  summary.addRow([`${t[kind]} · ${label}`]);
  summary.addRow([t.note]);

  const deals = book.addWorksheet(t.deals);
  deals.columns = [
    { header: t.opened, width: 18 }, { header: t.closed, width: 18 }, { header: t.strategy, width: 28 }, { header: t.pair, width: 14 }, { header: t.dir, width: 13 },
    { header: t.entry, width: 12 }, { header: t.stop, width: 12 }, { header: t.tp, width: 12 }, { header: t.exit, width: 12 }, { header: t.result, width: 12 }, { header: t.points, width: 12 }, { header: t.r, width: 10 },
  ];
  head(deals);
  for (const x of rows) {
    const row = deals.addRow([
      local(x.openedAt), local(x.closedAt), strategyTitle(x.strategy, lang), pairTitle(x.symbol), x.direction === 'BUY' ? t.buy : t.sell,
      x.entryPrice, x.stopLoss, x.takeProfit1 ?? '', x.exitPrice ?? '', x.result ?? '', +(x.pnlPoints ?? 0).toFixed(2), +r(x).toFixed(2),
    ]);
    row.getCell(11).font = { color: { argb: (x.pnlPoints ?? 0) > 0 ? 'FF2EA043' : (x.pnlPoints ?? 0) < 0 ? 'FFD1242F' : 'FF888888' }, bold: true };
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
