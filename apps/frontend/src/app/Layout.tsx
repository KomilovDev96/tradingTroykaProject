import { useState } from 'react';
import { Layout as AntLayout, Button, Drawer, Grid, Menu, Typography } from 'antd';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLogout, useMeQuery } from '../entities/session/api/session';
import { useMarketSocket } from '../features/market-data/model/useMarketSocket';
import { LanguageSelect } from '../features/switch-language/ui/LanguageSelect';
import { useT } from '../shared/i18n';

export function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const [menuOpen, setMenuOpen] = useState(false);
  const t = useT();
  const me = useMeQuery();
  const logout = useLogout();
  useMarketSocket();

  const isSuper = me.data?.role === 'SUPERADMIN';
  const item = (path: string, label: string) => ({ key: path, label: <Link to={path}>{label}</Link> });
  const mainItems = [item('/strategies', t('nav.strategies')), item('/', t('nav.scalping')), item('/long-term', t('nav.longTerm')), item('/trades', t('nav.trades')), item('/analytics', t('nav.analytics')), item('/settings', t('nav.settings'))];
  // The super admin has too many sections for one row: they live in a side panel on the right, grouped.
  const navItems = isSuper
    ? [
        { type: 'group' as const, label: t('nav.groupMain'), children: mainItems },
        { type: 'group' as const, label: t('nav.groupAi'), children: [item('/ai', t('nav.ai')), item('/ai-long', t('nav.aiLong')), item('/news', t('nav.news'))] },
        { type: 'group' as const, label: t('nav.groupManage'), children: [item('/admin', t('nav.admin'))] },
      ]
    : mainItems;
  const currentLabel = [...mainItems, item('/ai', t('nav.ai')), item('/ai-long', t('nav.aiLong')), item('/news', t('nav.news'))].find((i) =>
    i.key === '/' ? location.pathname === '/' : location.pathname.startsWith(i.key),
  )?.label;

  const handleLogout = () => {
    setMenuOpen(false);
    logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });
  };

  const isPhone = !screens.sm;
  const accountInline = Boolean(screens.lg) && !isSuper;

  const accountControls = (
    <>
      <LanguageSelect />
      <Button size="small" onClick={handleLogout} loading={logout.isPending}>
        {t('auth.logout')}
      </Button>
    </>
  );

  return (
    <AntLayout style={{ minHeight: '100vh' }}>
      <AntLayout.Header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: isPhone ? 12 : 24,
          paddingInline: isPhone ? 16 : 24,
        }}
      >
        {!accountInline && (
          <Button type="text" aria-label={t('nav.menu')} onClick={() => setMenuOpen(true)} style={{ color: '#fff', fontSize: 22, flexShrink: 0, paddingInline: 8 }}>
            ☰
          </Button>
        )}
        <Link
          to="/"
          aria-label={t('app.name')}
          style={{
            display: 'flex',
            alignItems: 'center',
            flexShrink: 0,
            maxWidth: isPhone ? 150 : 205,
            height: 42,
          }}
        >
          <img
            src="/brand/bkx-signals-logo.png"
            alt={t('app.name')}
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'left center' }}
          />
        </Link>
        {!isPhone && !isSuper && (
          <Menu theme="dark" mode="horizontal" selectedKeys={[location.pathname.startsWith('/strategies') ? '/strategies' : location.pathname]} items={navItems} style={{ flex: 1, minWidth: 0 }} />
        )}
        {isSuper && !isPhone && <div style={{ flex: 1, color: '#fff', fontWeight: 600, fontSize: 16 }}>{currentLabel}</div>}
        {isPhone && <div style={{ flex: 1 }} />}
        {accountInline ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Typography.Text style={{ color: '#c9d1d9', whiteSpace: 'nowrap' }}>{me.data?.name}</Typography.Text>
            {accountControls}
          </div>
        ) : null}
      </AntLayout.Header>
      <Drawer
        title={me.data?.name ?? t('app.name')}
        placement="left"
        size={260}
        open={!accountInline && menuOpen}
        onClose={() => setMenuOpen(false)}
        styles={{ body: { padding: 0 } }}
      >
        {(isPhone || isSuper) && (
          <Menu mode="vertical" selectedKeys={[location.pathname.startsWith('/strategies') ? '/strategies' : location.pathname]} items={navItems} onClick={() => setMenuOpen(false)} style={{ borderInlineEnd: 'none' }} />
        )}
        <div style={{ display: 'flex', gap: 12, padding: 16, alignItems: 'center', flexWrap: 'wrap' }}>{accountControls}</div>
      </Drawer>
      <AntLayout.Content>
        <Outlet />
      </AntLayout.Content>
    </AntLayout>
  );
}
