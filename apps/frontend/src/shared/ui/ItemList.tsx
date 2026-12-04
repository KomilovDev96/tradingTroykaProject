import { Listy, Pagination, Spin, theme } from 'antd';
import { useState } from 'react';

type PaginationConfig = {
  pageSize: number;
  /** Controlled (server-side) paging: `items` is already the current page. Omit for client-side paging. */
  current?: number;
  total?: number;
  onChange?: (page: number) => void;
  showTotal?: (total: number) => string;
  hideOnSinglePage?: boolean;
};

type Props<T> = {
  items: T[];
  rowKey: (item: T) => React.Key;
  renderItem: (item: T, index: number) => React.ReactNode;
  /** Shown on the right of a row (buttons, …). */
  renderActions?: (item: T) => React.ReactNode;
  emptyText?: React.ReactNode;
  loading?: boolean;
  size?: 'small' | 'default';
  bordered?: boolean;
  header?: React.ReactNode;
  pagination?: PaginationConfig;
  itemStyle?: (item: T) => React.CSSProperties | undefined;
};

/** Replacement for the deprecated antd `List`: antd `Listy` (non-virtual) plus loading, empty text, header and paging. */
export function ItemList<T>({
  items,
  rowKey,
  renderItem,
  renderActions,
  emptyText,
  loading,
  size = 'default',
  bordered,
  header,
  pagination,
  itemStyle,
}: Props<T>) {
  const { token } = theme.useToken();
  const [localPage, setLocalPage] = useState(1);
  const padding = size === 'small' ? '8px 0' : '12px 0';

  const serverSide = pagination?.total !== undefined;
  const page = serverSide ? (pagination?.current ?? 1) : localPage;
  const total = serverSide ? (pagination?.total ?? 0) : items.length;
  const visible = pagination && !serverSide ? items.slice((page - 1) * pagination.pageSize, page * pagination.pageSize) : items;
  const showPager = pagination && !(pagination.hideOnSinglePage && total <= pagination.pageSize);

  return (
    <Spin spinning={Boolean(loading)}>
      <div style={bordered ? { border: `1px solid ${token.colorBorderSecondary}`, borderRadius: token.borderRadius, padding: '0 16px' } : undefined}>
        {header && <div style={{ padding, fontWeight: 600, borderBottom: `1px solid ${token.colorSplit}` }}>{header}</div>}
        {visible.length === 0 ? (
          <div style={{ padding: '16px 0', textAlign: 'center', color: token.colorTextDescription }}>{emptyText}</div>
        ) : (
          <Listy<T>
            items={visible}
            virtual={false}
            rowKey={rowKey}
            itemRender={(item, index) => (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding,
                  borderBottom: index === visible.length - 1 ? undefined : `1px solid ${token.colorSplit}`,
                  ...itemStyle?.(item),
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>{renderItem(item, index)}</div>
                {renderActions && <div style={{ flexShrink: 0 }}>{renderActions(item)}</div>}
              </div>
            )}
          />
        )}
      </div>
      {showPager && pagination && (
        <Pagination
          style={{ marginTop: 16, textAlign: 'end' }}
          current={page}
          pageSize={pagination.pageSize}
          total={total}
          showSizeChanger={false}
          showTotal={pagination.showTotal}
          onChange={(p) => (serverSide ? pagination.onChange?.(p) : setLocalPage(p))}
        />
      )}
    </Spin>
  );
}
