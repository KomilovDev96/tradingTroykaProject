/**
 * Turns the calculation files of the MetaTrader robots (mt5/include/core/*.mqh) into JavaScript, so that their signals
 * can be compared with the engine. It understands only the plain subset of MQL5 those files are written in: structs,
 * functions, arrays and the Math / Array built-ins. A terminal call there would make the parity test fail to run.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const INCLUDE = fileURLToPath(new URL('../../../../mt5/include/', import.meta.url));

const PRIMITIVES: Record<string, string> = { int: '0', long: '0', double: '0', bool: 'false' };

const PRELUDE = `
const MathMax = Math.max, MathMin = Math.min, MathAbs = Math.abs, MathFloor = Math.floor;
const ArraySize = (a) => a.length;
function __arr(make, n = 0) { const a = []; a.make = make; ArrayResize(a, n); return a; }
function ArrayResize(a, n) {
  if (n < a.length) a.length = n;
  else while (a.length < n) a.push(a.make());
  return n;
}
`;

export function transpile(files: string[]): string {
  const source = files.map((f) => readFileSync(INCLUDE + f, 'utf8')).join('\n').replace(/\r/g, '').replace(/^﻿/, '');
  let code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  // Preprocessor: values become constants, guards and includes disappear.
  code = code.replace(/^[ \t]*#define[ \t]+(\w+)[ \t]+(\S.*)$/gm, 'const $1 = $2;');
  code = code.replace(/^[ \t]*#.*$/gm, '');

  const structs: string[] = [];
  const factory = (type: string) => (type in PRIMITIVES ? `() => ${PRIMITIVES[type]}` : `${type}__new`);
  code = code.replace(/^struct (\w+)\s*\{([^}]*)\};/gm, (_, name: string, body: string) => {
    structs.push(name);
    const fields = body
      .split(';')
      .map((f) => f.trim())
      .filter(Boolean)
      .map((f) => {
        const [type, field] = f.split(/\s+/);
        return `${field}: ${type in PRIMITIVES ? PRIMITIVES[type] : `${type}__new()`}`;
      });
    return `function ${name}__new() { return { ${fields.join(', ')} }; }`;
  });

  const types = [...Object.keys(PRIMITIVES), ...structs].join('|');

  // Function headers (they start at the beginning of a line).
  code = code.replace(new RegExp(`^(?:void|${types}) (\\w+)\\(([^)]*)\\)`, 'gm'), (_, name: string, params: string) => {
    const names = params
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => p.replace(new RegExp(`^(?:const )?(?:${types}) `), '').replace(/&/g, '').replace(/\[\d*\]/g, ''));
    return `function ${name}(${names.join(', ')})`;
  });

  // Declarations.
  code = code.replace(new RegExp(`(^|[{};(]|\\belse)(\\s*)(?:const )?(${types}) (\\w+)(\\[(\\d*)\\])?(\\s*)(=|;)`, 'gm'), (_, before, space, type, name, array, size, gap, end) => {
    if (array !== undefined) return `${before}${space}let ${name} = __arr(${factory(type)}, ${size || 0})${gap}${end}`;
    if (end === ';') return `${before}${space}let ${name} = ${type in PRIMITIVES ? PRIMITIVES[type] : `${type}__new()`};`;
    return `${before}${space}let ${name}${gap}=`;
  });

  code = code.replace(/\((?:double|long|int)\)(?=[\w(])/g, '');
  // Integer division of two longs is the one place where MQL5 and JavaScript differ.
  code = code.replace('return x / y;', 'return Math.trunc(x / y);');
  return PRELUDE + code;
}

/** The named functions and struct factories of the given files, ready to call. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function loadMql(files: string[], names: string[]): Record<string, any> {
  return new Function(`${transpile(files)}\nreturn { ${[...names, '__arr'].join(', ')} };`)();
}
