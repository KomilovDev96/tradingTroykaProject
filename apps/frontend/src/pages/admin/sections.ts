import type { useT } from '../../shared/i18n';

/** The super admin's pages: the menu links and the page titles come from this one list. */
export const ADMIN_SECTIONS = [
  { id: 'overview', path: '/admin', titleKey: 'admin.tabOverview' },
  { id: 'users', path: '/admin/users', titleKey: 'admin.users' },
  { id: 'telegram', path: '/admin/telegram', titleKey: null },
  { id: 'robots', path: '/admin/robots', titleKey: 'admin.tabRobots' },
  { id: 'authors', path: '/admin/authors', titleKey: 'admin.tabAuthors' },
  { id: 'instruments', path: '/admin/instruments', titleKey: 'admin.tabInstruments' },
  { id: 'banners', path: '/admin/banners', titleKey: 'admin.tabBanners' },
] as const;

/** 'Telegram' is a name, not translated. */
export const adminTitle = (t: ReturnType<typeof useT>, section: (typeof ADMIN_SECTIONS)[number]) => (section.titleKey ? t(section.titleKey) : 'Telegram');
