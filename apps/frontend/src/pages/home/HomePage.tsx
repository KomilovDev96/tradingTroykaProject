import { Link } from 'react-router-dom';
import {
  BarChartOutlined,
  CrownOutlined,
  FileTextOutlined,
  FundOutlined,
  RightOutlined,
  SettingOutlined,
  SwapOutlined,
  TeamOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { useBannersQuery } from '../../entities/banner/api/banners';
import { useMeQuery } from '../../entities/session/api/session';
import { useActivationQuery } from '../../entities/strategy/api/activation';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { FIBO_QM_VARIANT_IDS } from '../../entities/strategy/model/types';
import { useT, type TranslationKey } from '../../shared/i18n';
import { PageTitle } from '../../shared/ui/PageTitle';
import { MarketGlobe, SessionList, useCentres } from '../../widgets/depth/MarketGlobe';
import { LeaderCards } from '../../widgets/depth/LeaderCards';
import { ENOUGH } from '../../widgets/strategy-results/constants';
import { ResultsTape } from '../../widgets/live/ResultsTape';
import { StartGuide } from '../../widgets/start-guide/StartGuide';
import { NewsCarousel } from '../../widgets/news-carousel/NewsCarousel';
import { BannerCarousel, BannerSkeleton, DefaultBanner } from '../../widgets/home-banner/BannerCarousel';

interface Tile {
  to: string;
  icon: React.ReactNode;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  adminOnly?: boolean;
}

const TILES: Tile[] = [
  { to: '/strategies', icon: <FundOutlined />, titleKey: 'nav.strategies', descKey: 'home.tile.strategies.desc' },
  { to: '/trades', icon: <SwapOutlined />, titleKey: 'nav.trades', descKey: 'home.tile.trades.desc' },
  { to: '/analytics', icon: <BarChartOutlined />, titleKey: 'nav.analytics', descKey: 'home.tile.analytics.desc' },
  { to: '/strategies', icon: <TeamOutlined />, titleKey: 'home.tile.authors', descKey: 'home.tile.authors.desc' },
  { to: '/settings', icon: <SettingOutlined />, titleKey: 'nav.settings', descKey: 'home.tile.settings.desc' },
  { to: '/news', icon: <FileTextOutlined />, titleKey: 'nav.news', descKey: 'home.tile.news.desc', adminOnly: true },
  { to: '/admin', icon: <ToolOutlined />, titleKey: 'nav.admin', descKey: 'home.tile.admin.desc', adminOnly: true },
];

/** Landing page: the admin-managed banner carousel, a menu of the app's sections and the user's switched-on strategies. */
export function HomePage() {
  const t = useT();
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const banners = useBannersQuery();
  const activation = useActivationQuery();
  const centres = useCentres();

  const tiles = TILES.filter((x) => !x.adminOnly || isAdmin);
  // Only what the user really switched on; nothing is shown until the server has answered.
  const mine = CATALOG.filter((s) => (!s.adminOnly || isAdmin) && (activation.data?.[s.id] === true || (s.id === 'FIBO_QM' && FIBO_QM_VARIANT_IDS.some((v) => activation.data?.[v] === true))));

  return (
    <div className="page home-page">
      <PageTitle>{t('nav.home')}</PageTitle>
      {/* Loading: same-size skeleton. Done with no active banners (or the request failed): the built-in default banner. */}
      {banners.isPending ? <BannerSkeleton /> : banners.data && banners.data.length > 0 ? <BannerCarousel slides={banners.data} /> : <DefaultBanner />}

      <NewsCarousel />

      <ResultsTape linked />

      <StartGuide />

      <section aria-labelledby="home-results">
        <LeaderCards
          limit={6}
          linked
          frame={(cards) =>
            cards ? (
              <div className="home-stage">
                <div className="home-stage__top">
                  <div>
                    <h2 id="home-results">{t('lp.cards.title')}</h2>
                    <p className="home-stage__sub">{t('lp.cards.sub', { n: ENOUGH })}</p>
                    <SessionList states={centres} />
                    <p className="gl-hint">{t('globe.hint')}</p>
                  </div>
                  <MarketGlobe states={centres} />
                </div>
                {cards}
              </div>
            ) : (
              <h2 id="home-results" className="home-heading">
                {t('home.results')}
              </h2>
            )
          }
        />
      </section>

      <section aria-labelledby="home-sections">
        <h2 id="home-sections" className="home-heading">
          {t('home.sections')}
        </h2>
        <nav className="home-tiles" aria-labelledby="home-sections">
          {tiles.map((x) => (
            <Link key={x.titleKey} to={x.to} className="home-tile">
              <span className="home-tile__icon" aria-hidden="true">
                {x.icon}
              </span>
              <span className="home-tile__text">
                <span className="home-tile__title">{t(x.titleKey)}</span>
                <span className="home-tile__desc">{t(x.descKey)}</span>
              </span>
              <RightOutlined className="home-tile__go" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </section>

      {mine.length > 0 && (
        <section aria-labelledby="home-mine">
          <h2 id="home-mine" className="home-heading">
            {t('home.myStrategies')}
          </h2>
          <ul className="home-mine">
            {mine.map((s) => (
              <li key={s.id}>
                <Link to={`/strategies/${s.id}`} className="home-mine__item">
                  <CrownOutlined aria-hidden="true" />
                  <span>{t(s.nameKey)}</span>
                  <span className="home-mine__on">{t('home.on')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
