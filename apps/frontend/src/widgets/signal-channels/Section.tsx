import type { ReactNode } from 'react';

/** A block of a settings page: what it is for, then the controls. `n` is its number; `icon` replaces the number. */
export function Section({ n, icon, title, hint, children }: { n?: number; icon?: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="cf__section">
      <header>
        <span className="cf__n">{icon ?? n}</span>
        <div>
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
      </header>
      <div className="cf__body">{children}</div>
    </section>
  );
}
