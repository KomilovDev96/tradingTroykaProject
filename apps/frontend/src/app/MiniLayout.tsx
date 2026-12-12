import { useEffect, useState } from 'react';
import { Button, Drawer, Typography } from 'antd';
import { AppstoreOutlined, EllipsisOutlined, FundOutlined, HomeOutlined, SwapOutlined } from '@ant-design/icons';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLogout, useMeQuery } from '../entities/session/api/session';
import { useMarketSocket } from '../features/market-data/model/useMarketSocket';
import { LanguageSelect } from '../features/switch-language/ui/LanguageSelect';
import { useT } from '../shared/i18n';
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
  const logout = useLogout();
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
    { to: '/analytics', label: t('nav.analytics') },
    { to: '/settings', label: t('nav.settings') },
    ...(isSuper ? [{ to: '/news', label: t('nav.news') }, { to: '/admin', label: t('nav.admin') }] : []),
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
      <Drawer placement="bottom" size="auto" open={more} onClose={() => setMore(false)} title={me.data?.name} styles={{ body: { paddingBottom: 'max(16px, env(safe-area-inset-bottom))' } }}>
        <div className="mini-more">
          {moreLinks.map((x) => (
            <Link key={x.to} to={x.to} className="mini-more__link" onClick={() => setMore(false)}>
              {x.label}
            </Link>
          ))}
          <LanguageSelect style={{ width: '100%' }} />
          <Button onClick={() => logout.mutate(undefined, { onSettled: () => { setMore(false); navigate('/login', { replace: true }); } })} loading={logout.isPending}>
            {t('auth.logout')}
          </Button>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('mini.hint')}</Typography.Text>
        </div>
      </Drawer>
    </div>
  );
}
