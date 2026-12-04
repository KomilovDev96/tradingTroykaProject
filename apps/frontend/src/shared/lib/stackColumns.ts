import type { ColumnsType } from 'antd/es/table';

/** Labels every cell with its column title so CSS can turn a row into a card on phones (see `.table-stack`). */
export function stackColumns<T>(columns: ColumnsType<T>): ColumnsType<T> {
  return columns.map((col) => {
    const label = typeof col.title === 'string' ? col.title : '';
    return { ...col, onCell: (record, index) => ({ ...(col.onCell?.(record, index) ?? {}), 'data-label': label }) };
  }) as ColumnsType<T>;
}
