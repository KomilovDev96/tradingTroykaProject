import { Typography } from 'antd';

/** One heading style for every page, so none of them starts abruptly with a card. */
export function PageTitle({ children }: { children: React.ReactNode }) {
  return (
    <Typography.Title level={3} style={{ margin: 0 }}>
      {children}
    </Typography.Title>
  );
}
