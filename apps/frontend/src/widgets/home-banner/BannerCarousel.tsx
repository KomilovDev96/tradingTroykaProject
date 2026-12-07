import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { useT } from '../../shared/i18n';
import { parseBannerLink } from '../../shared/lib/bannerLink';

export interface SlideData {
  title: string;
  text: string;
  buttonLabel: string;
  linkUrl: string;
  image: string;
}

const AUTOPLAY_MS = 6000;
const SWIPE_PX = 40;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/**
 * One slide: the picture (never cropped: it is shown whole on a navy background), optional title/text and a button.
 * A slide with only a picture renders no overlay at all (the text may be part of the picture). With a link the whole
 * slide is clickable; the button is then just a label inside it. `preview` renders everything inert (admin preview).
 */
export function BannerSlide({ slide, active = true, preview = false, alt }: { slide: SlideData; active?: boolean; preview?: boolean; alt?: string }) {
  const t = useT();
  const link = parseBannerLink(slide.linkUrl);
  const hasText = Boolean(slide.title || slide.text || (slide.buttonLabel && link));
  const tab = active && !preview ? 0 : -1;
  const className = `banner-slide${hasText ? ' banner-slide--text' : ''}${link && !preview ? ' banner-slide--link' : ''}`;
  // The title is already on the slide as a heading; a picture-only slide needs a text alternative instead.
  const content = (
    <>
      <img className="banner-slide__img" src={slide.image} alt={slide.title ? '' : (alt ?? t('home.bannerAlt'))} draggable={false} />
      {hasText && (
        <div className="banner-slide__body">
          {slide.title && <h2 className="banner-slide__title">{slide.title}</h2>}
          {slide.text && <p className="banner-slide__text">{slide.text}</p>}
          {slide.buttonLabel && link && <span className="home-btn">{slide.buttonLabel}</span>}
        </div>
      )}
    </>
  );
  if (preview || !link) return <div className={className}>{content}</div>;
  if (link.kind === 'internal')
    return (
      <Link to={link.to} className={className} tabIndex={tab}>
        {content}
      </Link>
    );
  return (
    <a href={link.href} className={className} target="_blank" rel="noopener noreferrer" tabIndex={tab}>
      {content}
    </a>
  );
}

/** Built-in slide shown on the home page while the admin has no active banners (picture only, whole slide links to the strategies). */
export const DEFAULT_BANNER: SlideData = { title: '', text: '', buttonLabel: '', linkUrl: '/strategies', image: '/banners/hero-vantora-wide.webp' };

export function DefaultBanner() {
  const t = useT();
  return (
    <section className="banner-carousel" aria-label={t('home.carouselLabel')}>
      <BannerSlide slide={DEFAULT_BANNER} alt={t('home.defaultBannerAlt')} />
    </section>
  );
}

/** Same-size placeholder while the banner list loads, so the page does not jump. */
export function BannerSkeleton() {
  return <div className="banner-carousel banner-carousel--skeleton" aria-hidden="true" />;
}

/** Slider with autoplay (paused on hover/focus/touch, off with prefers-reduced-motion), arrows, dots and swipe. */
export function BannerCarousel({ slides }: { slides: (SlideData & { id: string })[] }) {
  const t = useT();
  const reduced = usePrefersReducedMotion();
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [hold, setHold] = useState(false);
  const touchX = useRef<number | null>(null);

  const current = Math.min(index, Math.max(count - 1, 0));
  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (count < 2 || hold || reduced) return;
    const id = window.setTimeout(() => go(current + 1), AUTOPLAY_MS);
    return () => window.clearTimeout(id);
  }, [count, hold, reduced, current, go]);

  if (count === 0) return null;

  return (
    <section
      className="banner-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label={t('home.carouselLabel')}
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={() => setHold(false)}
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX ?? null;
        setHold(true);
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        const end = e.changedTouches[0]?.clientX;
        if (start !== null && end !== undefined && Math.abs(end - start) > SWIPE_PX) go(current + (end < start ? 1 : -1));
        setHold(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(current - 1);
        if (e.key === 'ArrowRight') go(current + 1);
      }}
    >
      <div className={`banner-track${reduced ? ' banner-track--still' : ''}`} style={{ transform: `translateX(-${current * 100}%)` }} aria-live={hold ? 'polite' : 'off'}>
        {slides.map((s, i) => (
          <div key={s.id} className="banner-cell" role="group" aria-roledescription="slide" aria-label={t('home.slideOf', { n: i + 1, total: count })} aria-hidden={i !== current}>
            <BannerSlide slide={s} active={i === current} />
          </div>
        ))}
      </div>
      {count > 1 && (
        <>
          <button type="button" className="banner-arrow banner-arrow--prev" aria-label={t('home.prev')} onClick={() => go(current - 1)}>
            <LeftOutlined />
          </button>
          <button type="button" className="banner-arrow banner-arrow--next" aria-label={t('home.next')} onClick={() => go(current + 1)}>
            <RightOutlined />
          </button>
          <div className="banner-dots">
            {slides.map((s, i) => (
              <button key={s.id} type="button" className={`banner-dot${i === current ? ' banner-dot--on' : ''}`} aria-label={t('home.slideOf', { n: i + 1, total: count })} aria-current={i === current} onClick={() => go(i)} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
