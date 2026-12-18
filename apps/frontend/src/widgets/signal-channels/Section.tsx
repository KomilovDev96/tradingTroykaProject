import type { ReactNode } from 'react';

/** A numbered block of a settings page: what it is for, then the controls. */
export function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="cf__section">
      <header>
        <span className="cf__n">{n}</span>
        <div>
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
      </header>
      <div className="cf__body">{children}</div>
    </section>
  );
}
