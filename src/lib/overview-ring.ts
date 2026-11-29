import {useEffect, useRef} from 'react';
import {lightweightMotion, reducedMotion} from './navigation-feedback';

export function useOverviewRing(enabled: boolean) {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ring.current;
    if (!enabled || !element || reducedMotion() || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      const svg = element.querySelector('svg');
      const track = svg?.querySelector<SVGCircleElement>('circle:first-child');
      const segments = svg?.querySelectorAll<SVGCircleElement>('circle:not(:first-child)');
      if (!svg || !track || !segments?.length) return;
      const duration = lightweightMotion() ? 300 : 460;
      // Draw the circular track first. Segments retain their true proportions.
      track.animate?.([{strokeDasharray: '377 377', strokeDashoffset: 377},
        {strokeDasharray: '377 377', strokeDashoffset: 0}], {duration, easing: 'ease-out'});
      svg.animate?.([
        {transform: 'rotate(-35deg)', opacity: .45},
        {transform: 'rotate(0)', opacity: 1},
      ], {duration, easing: 'cubic-bezier(.16,.72,.32,1)'});
    }, {threshold: .35});
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  return ring;
}
