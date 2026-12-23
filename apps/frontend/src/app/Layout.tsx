import { useState } from 'react';
import { LogoutOutlined, UserOutlined } from '@ant-design/icons';
import { Layout as AntLayout, Button, Drawer, Dropdown, Grid, Menu, Typography } from 'antd';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLogout, useMeQuery } from '../entities/session/api/session';
import { useMarketSocket } from '../features/market-data/model/useMarketSocket';
import { ThemeSwitch } from '../features/switch-theme/ui/ThemeSwitch';
import { LanguageSelect } from '../features/switch-language/ui/LanguageSelect';
import { useT } from '../shared/i18n';
import { useThemeStore } from '../shared/theme';
import { isMiniApp } from '../shared/telegram/miniApp';
import { MiniLayout } from './MiniLayout';
import { ConsentGate } from './ConsentGate';
import { SubscriptionGate } from './SubscriptionGate';
import { ADMIN_SECTIONS, adminTitle } from '../pages/admin/sections';
import { useValidPair } from '../widgets/pair-switch/PairSwitch';

const SIDEBAR_WIDTH = 230;

/** Inside Telegram the app is a Mini App with its own shell; everywhere else it is the site. */
export function Layout() {
  return (
    <ConsentGate>
      <SubscriptionGate>{isMiniApp() ? <MiniLayout /> : <SiteLayout />}</SubscriptionGate>
    </ConsentGate>
  );
}

function SiteLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const [menuOpen, setMenuOpen] = useState(false);
  const t = useT();
  const me = useMeQuery();
  const logout = useLogout();
  useMarketSocket();
  useValidPair();

  const isSuper = me.data?.role === 'SUPERADMIN';
  const menuTheme = useThemeStore((s) => (s.name === 'light' ? 'light' : 'dark'));
  const item = (path: string, label: string) => ({ key: path, label: <Link to={path}>{label}</Link> });
  const mainItems = [
    item('/', t('nav.home')),
    item('/strategies', t('nav.strategies')),
    item('/trades', t('nav.trades')),
    item('/multi', t('nav.multi')),
    item('/indicators', t('nav.indicators')),
    item('/analytics', t('nav.analytics')),
    ...(isSuper || me.data?.cheatSheet ? [item('/cheatsheet', t('nav.cheatsheet'))] : []),
    item('/settings', t('nav.settings')),
  ];
  const navItems = isSuper
    ? [
        { type: 'group' as const, label: t('nav.groupMain'), children: mainItems },
        { type: 'group' as const, label: t('nav.groupAi'), children: [item('/news', t('nav.news'))] },
        { type: 'group' as const, label: t('nav.groupManage'), children: ADMIN_SECTIONS.map((x) => item(x.path, adminTitle(t, x))) },
      ]
    : mainItems;
  // The live trading panels are opened from a strategy page, so the "Strategies" item stays highlighted there.
  const inStrategies = ['/strategies', '/scalping', '/long-term'].some((p) => location.pathname.startsWith(p));
  // '/' is the home item and is highlighted only on the exact root path.
  const selected = inStrategies ? '/strategies' : location.pathname;

  const handleLogout = () => {
    setMenuOpen(false);
    logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });
  };

  // On wide screens clients have the menu across the top, the super admin (many more sections) a sidebar; the burger exists only on small ones.
  const wide = Boolean(screens.lg);
  const isPhone = !screens.sm;

  const logo = (
    <Link to="/" aria-label={t('app.name')} className="brand-lockup">
      <img src="/brand/vantora-icon.png" alt="" className="brand-lockup__icon" />
      <span className="brand-lockup__text">
        VANTORA<span className="brand-lockup__fx">FX</span>
      </span>
    </Link>
  );

  const account = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 16, borderTop: '1px solid var(--border)' }}>
      <Typography.Text style={{ color: 'var(--sider-text)' }} ellipsis>
        {me.data?.name}
      </Typography.Text>
      <div style={{ display: 'flex', gap: 8 }}>
        <LanguageSelect style={{ flex: 1 }} />
        <ThemeSwitch />
      </div>
      <Button size="small" onClick={handleLogout} loading={logout.isPending}>
        {t('auth.logout')}
      </Button>
    </div>
  );

  const menu = <Menu theme={menuTheme} mode="inline" selectedKeys={[selected]} items={navItems} onClick={() => setMenuOpen(false)} style={{ borderInlineEnd: 'none', flex: 1, overflowY: 'auto' }} />;

  if (wide && !isSuper) {
    return (
      <AntLayout style={{ minHeight: '100vh' }}>
        <AntLayout.Header className="topbar">
          {logo}
          <Menu theme={menuTheme} mode="horizontal" selectedKeys={[selected]} items={mainItems} className="topbar__menu" />
          <ThemeSwitch />
          <LanguageSelect />
          <Dropdown trigger={['click']} menu={{ items: [{ key: 'logout', icon: <LogoutOutlined />, label: t('auth.logout'), onClick: handleLogout }] }}>
            <Button type="text" icon={<UserOutlined />} loading={logout.isPending} className="topbar__account">
              <span>{me.data?.name}</span>
            </Button>
          </Dropdown>
        </AntLayout.Header>
        <AntLayout.Content className="site-container">
          <Outlet />
        </AntLayout.Content>
      </AntLayout>
    );
  }

  if (wide) {
    return (
      <AntLayout style={{ minHeight: '100vh' }}>
        <AntLayout.Sider width={SIDEBAR_WIDTH} theme={menuTheme} style={{ borderInlineEnd: '1px solid var(--border)', position: 'fixed', insetBlock: 0, insetInlineStart: 0, height: '100vh', zIndex: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <div style={{ padding: '16px 16px 8px' }}>{logo}</div>
            {menu}
            {account}
          </div>
        </AntLayout.Sider>
        <AntLayout style={{ marginInlineStart: SIDEBAR_WIDTH }}>
          <AntLayout.Content>
            <Outlet />
          </AntLayout.Content>
        </AntLayout>
      </AntLayout>
    );
  }

  return (
    <AntLayout style={{ minHeight: '100vh' }}>
      <AntLayout.Header style={{ display: 'flex', alignItems: 'center', gap: 12, paddingInline: isPhone ? 12 : 24 }}>
        <Button type="text" aria-label={t('nav.menu')} onClick={() => setMenuOpen(true)} style={{ color: 'var(--sider-text)', fontSize: 22, flexShrink: 0, paddingInline: 8 }}>
          ☰
        </Button>
        {logo}
        <span style={{ marginInlineStart: 'auto' }}>
          <ThemeSwitch />
        </span>
      </AntLayout.Header>
      <Drawer placement="left" size={260} open={menuOpen} onClose={() => setMenuOpen(false)} styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column', background: 'var(--sider-bg)' } }} title={null} closable={false}>
        <div style={{ padding: '16px 16px 8px' }}>{logo}</div>
        {menu}
        {account}
      </Drawer>
      <AntLayout.Content className={isSuper ? undefined : 'site-container'}>
        <Outlet />
      </AntLayout.Content>
    </AntLayout>
  );
}
