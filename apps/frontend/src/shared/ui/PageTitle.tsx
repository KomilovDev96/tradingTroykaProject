import { Typography } from 'antd';
import { useT } from '../i18n';

/** One hero-like heading for every page: kicker pill with the live dot, then the title. */
export function PageTitle({ children, subtitle }: { children: React.ReactNode; subtitle?: React.ReactNode }) {
  const t = useT();
  return (
    <div className="page-hero">
      <span className="kicker">
        <span className="pulse-dot" />
        {t('strat.heroKicker')}
      </span>
      <Typography.Title level={1} style={{ margin: 0 }}>
        {children}
      </Typography.Title>
      {subtitle && <p className="page-sub">{subtitle}</p>}
    </div>
  );
}
