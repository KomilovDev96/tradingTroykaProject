import { useEffect, useState } from 'react';
import { Drawer } from 'antd';
import { AppstoreOutlined, BarChartOutlined, EllipsisOutlined, FileTextOutlined, FundOutlined, HomeOutlined, RightOutlined, SettingOutlined, SwapOutlined, ToolOutlined } from '@ant-design/icons';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMeQuery } from '../entities/session/api/session';
import { useMarketSocket } from '../features/market-data/model/useMarketSocket';
import { ThemeSwitch } from '../features/switch-theme/ui/ThemeSwitch';
import { useT } from '../shared/i18n';
import { ADMIN_SECTIONS, adminTitle } from '../pages/admin/sections';
import { telegramBackButton, telegramTap } from '../shared/telegram/miniApp';
import { useValidPair } from '../widgets/pair-switch/PairSwitch';

/** Top-level screens of the Mini App: the bottom bar's own pages (no Back button there). */
const TOP = ['/', '/strategies', '/multi', '/trades'];

/**
 * The Telegram Mini App shell: a bottom tab bar instead of the sidebar, Telegram's own Back button on inner pages,
 * and a «More» sheet for the rest. The pages inside are the same responsive pages as on the site.
 */
export function MiniLayout() {
  const t = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const me = useMeQuery();
  const [more, setMore] = useState(false);
  useMarketSocket();
  useValidPair();

  const isSuper = me.data?.role === 'SUPERADMIN';
  const path = location.pathname;

  // Telegram's Back button on every screen that is not a tab root.
  useEffect(() => {
    const back = telegramBackButton();
    if (!back) return;
    const onBack = () => navigate(-1);
    if (TOP.includes(path)) back.hide();
    else {
      back.show();
      back.onClick(onBack);
    }
    return () => back.offClick(onBack);
  }, [path, navigate]);

  const tabs = [
    { to: '/', label: t('nav.home'), icon: <HomeOutlined />, active: path === '/' },
    { to: '/strategies', label: t('nav.strategies'), icon: <FundOutlined />, active: ['/strategies', '/scalping', '/long-term'].some((p) => path.startsWith(p)) },
    { to: '/multi', label: t('mini.charts'), icon: <AppstoreOutlined />, active: path.startsWith('/multi') },
    { to: '/trades', label: t('nav.trades'), icon: <SwapOutlined />, active: path.startsWith('/trades') },
  ];
  const moreLinks = [
    { to: '/analytics', label: t('nav.analytics'), icon: <BarChartOutlined /> },
    { to: '/settings', label: t('nav.settings'), icon: <SettingOutlined /> },
    ...(isSuper ? [{ to: '/news', label: t('nav.news'), icon: <FileTextOutlined /> }, ...ADMIN_SECTIONS.map((x) => ({ to: x.path, label: `${t('nav.admin')}: ${adminTitle(t, x)}`, icon: <ToolOutlined /> }))] : []),
  ];
  const moreActive = moreLinks.some((x) => path.startsWith(x.to));

  return (
    <div className="mini-shell">
      <header className="mini-head">
        <Link to="/" className="brand-lockup" aria-label={t('app.name')}>
          <img src="/brand/vantora-icon.png" alt="" className="brand-lockup__icon" />
          <span className="brand-lockup__text">
            VANTORA<span className="brand-lockup__fx">FX</span>
          </span>
        </Link>
        <span style={{ marginInlineStart: 'auto' }}>
          <ThemeSwitch />
        </span>
      </header>
      <main className="mini-main">
        <Outlet />
      </main>
      <nav className="mini-tabs" aria-label={t('nav.menu')}>
        {tabs.map((x) => (
          <Link key={x.to} to={x.to} className={`mini-tab${x.active ? ' mini-tab--on' : ''}`} onClick={telegramTap}>
            {x.icon}
            <span>{x.label}</span>
          </Link>
        ))}
        <button type="button" className={`mini-tab${moreActive ? ' mini-tab--on' : ''}`} onClick={() => { telegramTap(); setMore(true); }}>
          <EllipsisOutlined />
          <span>{t('mini.more')}</span>
        </button>
      </nav>
      <Drawer placement="bottom" size="auto" open={more} onClose={() => setMore(false)} title={t('mini.more')} styles={{ body: { paddingBottom: 'max(16px, env(safe-area-inset-bottom))' } }}>
        <div className="mini-more">
          {moreLinks.map((x) => (
            <Link key={x.to} to={x.to} className="mini-more__link" onClick={() => setMore(false)}>
              <span className="mini-more__icon">{x.icon}</span>
              <span className="mini-more__label">{x.label}</span>
              <RightOutlined className="mini-more__go" />
            </Link>
          ))}
        </div>
      </Drawer>
    </div>
  );
}
