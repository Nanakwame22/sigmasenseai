import { useEffect, type RefObject } from 'react';

/**
 * Fade-up reveal for [data-reveal] elements inside `root`.
 * Content is visible by default; the hidden start state only applies after
 * this hook adds `.pm-reveal-ready`, and never with prefers-reduced-motion.
 * A safety timer reveals everything if the observer never fires.
 */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const items = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]'));
    el.classList.add('pm-reveal-ready');

    const io = new IntersectionObserver(
      entries => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    items.forEach(i => io.observe(i));

    const safety = window.setTimeout(() => items.forEach(i => i.classList.add('is-in')), 4000);
    return () => {
      io.disconnect();
      window.clearTimeout(safety);
      el.classList.remove('pm-reveal-ready');
      items.forEach(i => i.classList.add('is-in'));
    };
  }, [root]);
}
