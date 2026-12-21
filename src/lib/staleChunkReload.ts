// After a new deploy, a tab that loaded the previous build still references
// old hashed chunk files. Those no longer exist, and the SPA rewrite in
// vercel.json answers with index.html, so lazy-loaded pages fail with
// "Failed to fetch dynamically imported module" / a text/html MIME error.
// Reload once to pick up the new build; the timestamp guard prevents loops.

const STORAGE_KEY = 'ss:stale-chunk-reload-at';
const MIN_INTERVAL_MS = 30_000;

const STALE_CHUNK_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Expected a JavaScript-or-Wasm module script/i,
  /Unable to preload CSS/i,
];

export function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return STALE_CHUNK_PATTERNS.some((pattern) => pattern.test(message));
}

/** Reloads the page once per 30 s. Returns true if a reload was triggered. */
export function reloadForStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(STORAGE_KEY) || 0);
    if (Date.now() - last < MIN_INTERVAL_MS) return false;
    sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    // Storage unavailable (private mode etc.): still reload once.
  }
  window.location.reload();
  return true;
}

export function installStaleChunkReload(): void {
  // Vite fires this when a dynamic import's preload (JS or CSS) fails.
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForStaleChunk()) event.preventDefault();
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (isStaleChunkError(event.reason)) reloadForStaleChunk();
  });
}
