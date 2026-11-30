import {useEffect, useRef} from 'react';
import {lightweightMotion, reducedMotion} from './navigation-feedback';

export function useOverviewRing(enabled: boolean) {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ring.current;
    if (!enabled || !element || reducedMotion() || !('IntersectionObserver' in window)) return;

    const animations: Animation[] = [];
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .25)) return;
      observer.disconnect();
      const svg = element.querySelector('svg');
      const track = svg?.querySelector<SVGCircleElement>('circle:first-child');
      if (!svg?.animate || !track) return;
      const duration = lightweightMotion() ? 560 : 680;
      const timing = {duration, easing: 'cubic-bezier(.22,.61,.36,1)'};
      // The temporary accent shows the sweep even when there are no sales yet.
      // The final segment sizes and track color come from the real chart.
      const accent = getComputedStyle(element).getPropertyValue('--mint').trim() || '#8bcf56';
      animations.push(
        track.animate([
          {stroke: accent, strokeOpacity: .66, strokeDasharray: '377 377', strokeDashoffset: 377},
          {stroke: accent, strokeOpacity: .56, strokeDasharray: '377 377', strokeDashoffset: 45, offset: .7},
          {stroke: track.getAttribute('stroke') ?? accent, strokeOpacity: 1, strokeDasharray: '377 377', strokeDashoffset: 0},
        ], timing),
        svg.animate([{rotate: '-80deg', opacity: .38}, {rotate: '0deg', opacity: 1}], timing),
      );
    }, {threshold: .25});
    observer.observe(element);
    return () => {
      observer.disconnect();
      animations.forEach(animation => animation.cancel());
    };
  }, [enabled]);

  return ring;
}
