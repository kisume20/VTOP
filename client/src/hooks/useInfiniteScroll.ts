import { useEffect, useRef } from 'react';

/**
 * Native IntersectionObserver infinite-scroll sentinel hook.
 * Triggers `onLoadMore` when the sentinel enters within 400px of the viewport.
 */
export function useInfiniteScroll(
  onLoadMore: () => void,
  enabled: boolean,
) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const cbRef = useRef(onLoadMore);
  cbRef.current = onLoadMore;

  useEffect(() => {
    if (!enabled || !sentinelRef.current || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          cbRef.current();
        }
      },
      { rootMargin: '400px 0px' },
    );
    obs.observe(sentinelRef.current);
    return () => obs.disconnect();
  }, [enabled]);

  return sentinelRef;
}
