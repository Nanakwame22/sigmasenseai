import { useCallback, useEffect, useState } from 'react';

/**
 * Light or dark appearance for the workspace (everything under /dashboard).
 *
 * The choice is kept in this browser. "system" follows the device setting.
 * Dark mode works by setting `dark` on <html>: the colour scales in
 * tailwind.config.ts are mirrored under that class. It is only set while the
 * workspace is open, so the public website always stays light.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_KEY = 'sigmasense-theme';
const CHANGED = 'sigmasense-theme-changed';

export function readThemeChoice(): ThemeChoice {
  try {
    const v = window.localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Private windows can refuse storage; the choice still applies until reload.
  }
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: choice }));
}

const systemDark = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): 'light' | 'dark' {
  return choice === 'system' ? (prefersDark ? 'dark' : 'light') : choice;
}

export function applyTheme(mode: 'light' | 'dark' | null) {
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
}

/** Applies the saved theme while the calling component (the workspace layout) is mounted. */
export function useWorkspaceTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice);
  const [prefersDark, setPrefersDark] = useState(systemDark);

  useEffect(() => {
    const onChange = (e: Event) => setChoice((e as CustomEvent<ThemeChoice>).detail);
    const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY) setChoice(readThemeChoice()); };
    window.addEventListener(CHANGED, onChange);
    window.addEventListener('storage', onStorage);
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const onMq = () => setPrefersDark(!!mq?.matches);
    mq?.addEventListener('change', onMq);
    return () => {
      window.removeEventListener(CHANGED, onChange);
      window.removeEventListener('storage', onStorage);
      mq?.removeEventListener('change', onMq);
    };
  }, []);

  const mode = resolveTheme(choice, prefersDark);
  useEffect(() => { applyTheme(mode); }, [mode]);
  // Leaving the workspace (e.g. back to the website) always returns to light.
  useEffect(() => () => applyTheme(null), []);

  const choose = useCallback((c: ThemeChoice) => { setChoice(c); saveThemeChoice(c); }, []);
  return { choice, mode, choose };
}
