import { useEffect, type RefObject } from 'react';
import gsap from 'gsap';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function usePageEnter(ref: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    if (!ref.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        ref.current,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.34, ease: 'power3.out', clearProps: 'transform' },
      );
    }, ref);
    return () => ctx.revert();
  }, deps);
}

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
        { opacity: 0, y: 14, scale: 0.985 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.4,
          stagger: 0.045,
          ease: 'power3.out',
          clearProps: 'transform',
        },
      );
    }, containerRef);
    return () => ctx.revert();
  }, deps);
}

export function animatePop(el: Element | null, scale = 1.24) {
  if (!el || prefersReducedMotion()) return;
  gsap.fromTo(
    el,
    { scale: 0.86 },
    { scale, duration: 0.16, ease: 'power2.out', yoyo: true, repeat: 1, clearProps: 'transform' },
  );
}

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
 * Instagram/TikTok-style big heart spring burst on double-click of an image.
 */
export function animateDoubleTapHeart(container: HTMLElement | null) {
  if (!container || prefersReducedMotion()) return;
  const heart = document.createElement('div');
  heart.textContent = '❤️';
  heart.style.cssText = `
    position: absolute;
    left: 50%;
    top: 50%;
    font-size: 76px;
    pointer-events: none;
    z-index: 30;
    transform: translate(-50%, -50%) scale(0);
    filter: drop-shadow(0 8px 24px rgba(244, 67, 94, 0.6));
    will-change: transform, opacity;
  `;
  container.appendChild(heart);

  const tl = gsap.timeline({ onComplete: () => heart.remove() });
  tl.to(heart, { scale: 1.25, opacity: 1, duration: 0.28, ease: 'back.out(2.2)' })
    .to(heart, { scale: 1.0, duration: 0.12, ease: 'power2.out' })
    .to(heart, { scale: 1.5, opacity: 0, y: -24, duration: 0.36, ease: 'power2.in', delay: 0.12 });
}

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

export function animateDropdownIn(el: HTMLElement | null) {
  if (!el || prefersReducedMotion()) return;
  gsap.fromTo(
    el,
    { opacity: 0, y: -8, scale: 0.98 },
    { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'power3.out', clearProps: 'transform' },
  );
}

export function handleSpotlightMove(e: React.MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

/**
 * 3D Perspective Tilt + Spotlight Sheen on hero/VIP cards (GSAP smooth tween).
 */
export function handle3DTiltMove(e: React.MouseEvent<HTMLElement>, maxDeg = 4.5) {
  handleSpotlightMove(e);
  if (prefersReducedMotion()) return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const px = (e.clientX - rect.left) / rect.width - 0.5;
  const py = (e.clientY - rect.top) / rect.height - 0.5;
  gsap.to(el, {
    rotateY: px * maxDeg * 2,
    rotateX: -py * maxDeg * 2,
    transformPerspective: 900,
    duration: 0.32,
    ease: 'power2.out',
  });
}

export function handle3DTiltLeave(e: React.MouseEvent<HTMLElement>) {
  if (prefersReducedMotion()) return;
  gsap.to(e.currentTarget, {
    rotateX: 0,
    rotateY: 0,
    duration: 0.5,
    ease: 'elastic.out(1, 0.5)',
    clearProps: 'transform',
  });
}

/**
 * Magnetic cursor pull for flagship primary buttons.
 */
export function handleMagneticMove(e: React.MouseEvent<HTMLElement>, strength = 0.22) {
  if (prefersReducedMotion()) return;
  const rect = e.currentTarget.getBoundingClientRect();
  const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
  const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
  gsap.to(e.currentTarget, { x: dx, y: dy, duration: 0.25, ease: 'power2.out' });
}

export function handleMagneticLeave(e: React.MouseEvent<HTMLElement>) {
  if (prefersReducedMotion()) return;
  gsap.to(e.currentTarget, { x: 0, y: 0, duration: 0.45, ease: 'elastic.out(1, 0.45)', clearProps: 'transform' });
}

/**
 * Punchy scale pop for live Gift Combo counters (x2, x5, x10...).
 */
export function animateComboPulse(el: HTMLElement | null) {
  if (!el || prefersReducedMotion()) return;
  gsap.fromTo(
    el,
    { scale: 1.45, rotate: -4 },
    { scale: 1, rotate: 0, duration: 0.3, ease: 'back.out(2.2)', clearProps: 'transform' },
  );
}

/**
 * Festive GSAP particle fireworks burst for PK Victory Overlay.
 */
export function animatePkVictoryFireworks(container: HTMLElement | null) {
  if (!container || prefersReducedMotion()) return;
  const symbols = ['✨', '🏆', '🎉', '⭐', '🔥'];
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('span');
    p.textContent = symbols[i % symbols.length];
    p.style.cssText = `
      position: absolute;
      left: 50%;
      top: 42%;
      font-size: ${18 + (i % 3) * 6}px;
      pointer-events: none;
      z-index: 40;
      transform: translate(-50%, -50%);
      will-change: transform, opacity;
    `;
    container.appendChild(p);
    const angle = (Math.PI * 2 * i) / 18 + (Math.random() * 0.25 - 0.125);
    const dist = 70 + Math.random() * 120;
    gsap.to(p, {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - 20,
      scale: 0.5,
      opacity: 0,
      rotation: Math.random() * 180 - 90,
      duration: 1.1 + Math.random() * 0.4,
      ease: 'power2.out',
      onComplete: () => p.remove(),
    });
  }
}

export { gsap };
