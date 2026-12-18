import { useEffect, useState } from 'react';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { useNewsFeed, type NewsFeedItem } from '../../entities/news/api/news';
import { useMarketStore } from '../../entities/market/model/store';
import { useT, type TranslationKey } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';

const AUTOPLAY_MS = 6000;

function Slide({ item, timezone }: { item: NewsFeedItem; timezone: string }) {
  const t = useT();
  const [broken, setBroken] = useState(false);
  const showImage = item.image && !broken;
  const body = (
    <>
      {showImage && <img className="news-slide__img" src={item.image!} alt="" referrerPolicy="no-referrer" loading="lazy" draggable={false} onError={() => setBroken(true)} />}
      <div className="news-slide__body">
        <div className="news-slide__tags">
          <span className={`news-level news-level--${item.level}`}>{t(`news.level.${item.level}` as TranslationKey)}</span>
          <span className="news-slide__cat">{t(`news.cat.${item.category}` as TranslationKey)}</span>
          {item.pairs.slice(0, 3).map((p) => (
            <span key={p} className="news-slide__pair">
              {p}
            </span>
          ))}
        </div>
        <h3 className="news-slide__title">{item.title}</h3>
        <div className="news-slide__meta">
          {item.source} · {formatTime(item.time, timezone, 'DD.MM HH:mm')}
        </div>
      </div>
    </>
  );
  const className = `news-slide news-slide--${item.level}${showImage ? ' news-slide--img' : ''}`;
  return item.link ? (
    <a className={className} href={item.link} target="_blank" rel="noopener noreferrer">
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** Home page: the day's strong and medium market headlines as a rotating carousel (picture when the feed has one). */
export function NewsCarousel() {
  const t = useT();
  const items = useNewsFeed().data ?? [];
  const timezone = useMarketStore((s) => s.timezone);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = items.length;
  const current = count > 0 ? index % count : 0;

  useEffect(() => {
    if (count < 2 || paused) return;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [count, paused]);

  if (count === 0) return null;
  const go = (i: number) => setIndex((i + count) % count);
  return (
    <section className="news-carousel" aria-label={t('home.news')} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <h2 className="home-heading">{t('home.news')}</h2>
      <div className="news-carousel__frame">
        <div className="news-carousel__track" style={{ transform: `translateX(-${current * 100}%)` }}>
          {items.map((item, i) => (
            <div key={`${item.time}-${item.title}`} className="news-carousel__cell" aria-hidden={i !== current}>
              <Slide item={item} timezone={timezone} />
            </div>
          ))}
        </div>
        {count > 1 && (
          <>
            <button type="button" className="news-carousel__nav news-carousel__nav--prev" aria-label={t('home.newsPrev')} onClick={() => go(current - 1)}>
              <LeftOutlined />
            </button>
            <button type="button" className="news-carousel__nav news-carousel__nav--next" aria-label={t('home.newsNext')} onClick={() => go(current + 1)}>
              <RightOutlined />
            </button>
            <div className="news-carousel__dots">
              {items.map((item, i) => (
                <button key={`${item.time}-${item.title}`} type="button" className={`news-carousel__dot${i === current ? ' is-on' : ''}`} aria-label={`${i + 1} / ${count}`} aria-current={i === current} onClick={() => go(i)} />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
