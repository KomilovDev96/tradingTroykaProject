/**
 * Builds what users download: for every robot a .set file (mt5/sets) and an archive with the compiled robot,
 * the settings, the installation guide and the strategy rules (apps/backend/robots). The server uploads these
 * archives to the site on start (apps/backend/src/db/robotSeed.ts).
 *
 * First compile the robots with MetaEditor (.ex5 next to each .mq5), then: node mt5/package.mjs
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const MT5 = fileURLToPath(new URL('./', import.meta.url));
const OUT = fileURLToPath(new URL('../apps/backend/robots/', import.meta.url));
const GUIDE = fileURLToPath(new URL('../apps/frontend/public/robot-guide.html', import.meta.url));

/** Strategy on the site → robot file. */
const ROBOTS = {
  TROYKA: 'Troyka',
  TROYKA_H1: 'TroikaH1',
  FIBO_QM: 'FiboQM',
  SR_ZONE: 'SrZone',
  ZONA_SHAM: 'ZonaSham',
  TREND_FIBO: 'TrendFibo',
  KUNLIK_BIAS: 'KunlikBias',
  SNR_KVAZIMODO: 'SnrKvazimodo',
  BIAS_SNR: 'BiasSnr',
  MONTH_MID: 'MonthMid',
  BANK_SWEEP: 'BankSweep',
  TR_FIBO: 'TrFibo',
  ZONA_TROYKA: 'ZonaTroyka',
  HOURLY_TROIKA: 'HourlyTroika',
  BRAT_30: 'Brat30',
  TROYKA_30: 'Troyka30',
  SNR_STRATEGY: 'SnrStrategy',
};

const TIMEFRAMES = { PERIOD_M1: 1, PERIOD_M5: 5, PERIOD_M15: 15, PERIOD_M30: 30, PERIOD_H1: 16385, PERIOD_H4: 16388, PERIOD_D1: 16408 };

const read = (path) => readFileSync(path, 'utf8').replace(/^﻿/, '').replace(/\r/g, '');
const defines = (source) => Object.fromEntries([...source.matchAll(/^#define[ \t]+(BK_\w+)[ \t]+(\S+)/gm)].map((m) => [m[1], m[2]]));
const inputs = (source) => [...source.matchAll(/^input[ \t]+(?!group)(\w+)[ \t]+(\w+)[ \t]*=[ \t]*([^;]+);/gm)].map(([, type, name, value]) => ({ type, name, value: value.trim() }));

/** The .set file MetaTrader loads in the robot's «Inputs» tab: UTF-16 with BOM, one name=value per line. */
function settings(robot, source, base) {
  const own = defines(source);
  const all = { ...defines(base), ...own };
  const lines = [`; Brokers Killers · ${(own.BK_NAME ?? robot).replace(/"/g, '')} — настройки как у стратегии на сайте`];
  for (const { type, name, value } of [...inputs(base), ...inputs(source)]) {
    let v = all[value] ?? value;
    if (type === 'string') v = v.replace(/^"|"$/g, '');
    if (type === 'ENUM_TIMEFRAMES') v = String(TIMEFRAMES[v]);
    if (v === 'undefined' || /^BK_/.test(v)) throw new Error(`${robot}: no value for ${name}`);
    lines.push(`${name}=${v}`);
  }
  return Buffer.from(`﻿${lines.join('\r\n')}\r\n`, 'utf16le');
}

/** The comment block at the top of the robot: what the strategy does. */
function about(robot, source) {
  const header = source
    .slice(0, source.indexOf('#property'))
    .split('\n')
    .filter((l) => l.startsWith('//') && !l.startsWith('//+') && !l.startsWith('//|'))
    .map((l) => l.replace(/^\/\/ ?/, ''))
    .join('\r\n')
    .trim();
  const name = defines(source).BK_NAME.replace(/"/g, '');
  return Buffer.from(
    `﻿${name}\r\nФайл робота: BrokerKillers_${robot}.ex5, настройки: BrokerKillers_${robot}.set\r\nУстановка: откройте «Инструкция.html».\r\n\r\n${header}\r\n\r\nРобот открывает настоящие сделки. Сначала проверьте его в тестере и на демо-счёте. Прибыль не гарантируется.\r\n`,
    'utf8',
  );
}

/** A plain zip with a fixed date, so that the same files always give the same archive. */
function zip(files) {
  const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, data] of files) {
    const file = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data, { level: 9 });
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // names are UTF-8
    head.writeUInt16LE(8, 8);
    head.writeUInt16LE(DATE, 12);
    head.writeUInt32LE(crc32(data), 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(file.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    head.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(offset, 42);
    parts.push(head, file, packed);
    directory.push(entry, file);
    offset += head.length + file.length + packed.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

/** Newest change of the shared code: an .ex5 older than it was not compiled from the current sources. */
function newest(dir) {
  return Math.max(...readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? newest(`${dir}${e.name}/`) : statSync(dir + e.name).mtimeMs)));
}

const base = read(`${MT5}include/BkBase.mqh`);
const guide = readFileSync(GUIDE);
const shared = newest(`${MT5}include/`);
mkdirSync(`${MT5}sets/`, { recursive: true });
mkdirSync(OUT, { recursive: true });
const manifest = {};

for (const [strategy, robot] of Object.entries(ROBOTS)) {
  const file = `BrokerKillers_${robot}`;
  const source = read(`${MT5}${file}.mq5`);
  const compiled = `${MT5}${file}.ex5`;
  if (!existsSync(compiled)) throw new Error(`${file}.ex5 is missing: compile it in MetaEditor first`);
  if (statSync(compiled).mtimeMs < Math.max(shared, statSync(`${MT5}${file}.mq5`).mtimeMs)) throw new Error(`${file}.ex5 is older than its sources: compile it again`);
  const set = settings(robot, source, base);
  writeFileSync(`${MT5}sets/${file}.set`, set);
  writeFileSync(
    `${OUT}${file}.zip`,
    zip([
      [`${file}.ex5`, readFileSync(compiled)],
      [`${file}.set`, set],
      ['Инструкция.html', guide],
      ['О роботе.txt', about(robot, source)],
    ]),
  );
  manifest[strategy] = `${file}.zip`;
}

writeFileSync(`${OUT}manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Packed ${Object.keys(manifest).length} robots into ${OUT}`);
