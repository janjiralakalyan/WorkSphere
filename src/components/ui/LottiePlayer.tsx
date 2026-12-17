import { useEffect, useRef } from 'react';
import lottie, { type AnimationItem } from 'lottie-web/build/player/lottie_light';
import { cn } from '@/utils/cn';

interface LottiePlayerProps {
  animationData: object;
  loop?: boolean;
  autoplay?: boolean;
  speed?: number;
  className?: string;
}

export function LottiePlayer({
  animationData,
  loop = true,
  autoplay = true,
  speed = 1,
  className,
}: LottiePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const anim: AnimationItem = lottie.loadAnimation({
      container: el,
      renderer: 'svg',
      loop,
      autoplay: prefersReducedMotion ? false : autoplay,
      animationData,
    });

    anim.setSpeed(speed);

    return () => {
      anim.destroy();
    };
  }, [animationData, loop, autoplay, speed]);

  return <div ref={containerRef} className={cn('pointer-events-none select-none', className)} aria-hidden="true" />;
}
