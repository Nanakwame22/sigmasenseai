import { useEffect } from 'react';

/**
 * Scrolls to the element named in the URL hash after the page renders.
 * The browser's own jump runs before React has drawn the page, so links like
 * /#contact or /use-cases#healthcare would otherwise land at the top.
 */
export function useScrollToHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      // Leave room for the sticky navigation bar.
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 88, behavior: 'smooth' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, []);
}
