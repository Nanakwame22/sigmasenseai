import { useEffect, useRef, useState } from 'react';

/**
 * Decorative background video. Rendered only on screens ≥ 768px, without
 * reduced motion or Save-Data, so phones never download it; whatever sits
 * underneath (gradient, color) shows meanwhile and as the fallback.
 * Fades in once a frame is available.
 */
export default function BackgroundVideo({ src, className = '' }: { src: string; className?: string }) {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference)');
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    const update = () => setEnabled(mq.matches && !saveData);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!enabled || !v) return;
    const mark = () => setReady(true);
    if (v.readyState >= 2) mark();
    v.addEventListener('loadeddata', mark);
    v.addEventListener('playing', mark);
    return () => {
      v.removeEventListener('loadeddata', mark);
      v.removeEventListener('playing', mark);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <video
      ref={ref}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${ready ? 'opacity-100' : 'opacity-0'} ${className}`}
      src={src}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      tabIndex={-1}
      data-bg-video
    />
  );
}
