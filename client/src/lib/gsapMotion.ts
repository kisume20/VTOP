import { useEffect, type RefObject } from 'react';
import gsap from 'gsap';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Refined page/section entrance animation (subtle vertical glide + opacity).
 */
export function usePageEnter(ref: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    if (!ref.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        ref.current,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.36, ease: 'power3.out', clearProps: 'transform' },
      );
    }, ref);
    return () => ctx.revert();
  }, deps);
}

/**
 * Staggered reveal for lists of cards, shortcuts, stories, or dashboard metrics.
 */
export function useStaggerReveal(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  deps: unknown[] = [],
) {
  useEffect(() => {
    if (!containerRef.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      const targets = containerRef.current?.querySelectorAll(selector);
      if (!targets || targets.length === 0) return;
      gsap.fromTo(
        targets,
        { opacity: 0, y: 16, scale: 0.985 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.42,
          stagger: 0.045,
          ease: 'power3.out',
          clearProps: 'transform',
        },
      );
    }, containerRef);
    return () => ctx.revert();
  }, deps);
}

/**
 * Tactile spring pop for reactions, likes, hearts, and active nav icons.
 */
export function animatePop(el: Element | null, scale = 1.24) {
  if (!el || prefersReducedMotion()) return;
  gsap.fromTo(
    el,
    { scale: 0.86 },
    { scale, duration: 0.16, ease: 'power2.out', yoyo: true, repeat: 1, clearProps: 'transform' },
  );
}

/**
 * Refined radial micro-burst particles when liking / reacting to a post.
 */
export function animateReactionBurst(anchor: HTMLElement | null, emoji = '❤️') {
  if (!anchor || prefersReducedMotion()) return;
  const rect = anchor.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  for (let i = 0; i < 6; i++) {
    const dot = document.createElement('span');
    dot.textContent = emoji;
    dot.style.cssText = `
      position: fixed;
      left: ${cx}px;
      top: ${cy}px;
      font-size: ${13 + (i % 3) * 3}px;
      pointer-events: none;
      z-index: 100;
      transform: translate(-50%, -50%);
      will-change: transform, opacity;
    `;
    document.body.appendChild(dot);

    const angle = (Math.PI * 2 * i) / 6 + (Math.random() * 0.4 - 0.2);
    const dist = 28 + Math.random() * 26;
    gsap.to(dot, {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - 18,
      scale: 0.4,
      opacity: 0,
      duration: 0.55 + Math.random() * 0.15,
      ease: 'power2.out',
      onComplete: () => dot.remove(),
    });
  }
}

/**
 * Smooth number counter roll (e.g., VTOP Coin balance updates).
 */
export function animateNumberRoll(
  el: HTMLElement | null,
  from: number,
  to: number,
  formatter: (n: number) => string,
) {
  if (!el) return;
  if (prefersReducedMotion() || from === to) {
    el.textContent = formatter(to);
    return;
  }
  const obj = { val: from };
  gsap.to(obj, {
    val: to,
    duration: 0.65,
    ease: 'power3.out',
    onUpdate: () => {
      el.textContent = formatter(Math.round(obj.val));
    },
  });
}

/**
 * Staggered pop-in for reaction emoji picker.
 */
export function animateReactionPopover(container: HTMLElement | null) {
  if (!container || prefersReducedMotion()) return;
  const items = container.querySelectorAll('button');
  gsap.fromTo(
    container,
    { opacity: 0, y: 8, scale: 0.94 },
    { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'power3.out', clearProps: 'transform' },
  );
  if (items.length > 0) {
    gsap.fromTo(
      items,
      { opacity: 0, y: 10, scale: 0.6 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.28,
        stagger: 0.032,
        ease: 'back.out(2)',
        clearProps: 'transform',
      },
    );
  }
}

export { gsap };
