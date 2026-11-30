import {useLayoutEffect, useRef} from 'react';
import {lightweightMotion, reducedMotion} from '../lib/navigation-feedback';

export function PageLoading({label}: {label: string}) {
  return <div className="workspace-loading" role="status" aria-busy="true">
    <span>{label}</span>
    <div className="workspace-loading-track" aria-hidden="true"><span /></div>
  </div>;
}

type Reveal = 'rise' | 'settle' | 'fade';
const pageDetails: Record<string, {selector: string; reveal: Reveal}> = {
  pos: {selector: '.register-controls, .catalog-tools, .catalog-title', reveal: 'rise'},
  orders: {selector: '.operation-stat', reveal: 'rise'},
  'sales-history': {selector: '.operations-toolbar, .order-card', reveal: 'fade'},
  'held-bills': {selector: '.operations-toolbar, .held-bills-grid .order-card', reveal: 'settle'},
  products: {selector: '.product-summary-card, .products-toolbar', reveal: 'settle'},
  overview: {selector: '.management-stats > *', reveal: 'rise'},
  tables: {selector: '.floor-table', reveal: 'settle'},
  kitchen: {selector: '.kitchen-column-heading', reveal: 'rise'},
  inventory: {selector: '.management-stats > *, .management-card-heading', reveal: 'rise'},
  production: {selector: '.management-card-heading', reveal: 'settle'},
  purchases: {selector: '.management-stats > *, .management-card-heading', reveal: 'fade'},
  customers: {selector: '.management-stats > *, .retail-section-heading', reveal: 'settle'},
  team: {selector: '.staff-metrics > *, .management-stats > *', reveal: 'rise'},
  finance: {selector: '.management-stats > *, .cash-shift-banner, .cash-drawer-movement-title', reveal: 'rise'},
  reports: {selector: '.management-card-heading', reveal: 'fade'},
  settings: {selector: '.preference-heading, .settings-card h2', reveal: 'fade'},
  devices: {selector: '.staff-metrics > *', reveal: 'settle'},
  repairs: {selector: '.staff-metrics > *', reveal: 'rise'},
};

const detailFrames: Record<Reveal, Keyframe[]> = {
  rise: [{opacity: .36, translate: '0 14px'}, {opacity: 1, translate: '0 0'}],
  settle: [{opacity: .42, scale: .965}, {opacity: 1, scale: 1}],
  fade: [{opacity: .2}, {opacity: 1}],
};

export function PageReveal({page}: {page: string}) {
  const marker = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const workspace = marker.current?.parentElement;
    if (!workspace || reducedMotion()) return;

    const compact = lightweightMotion();
    const title = workspace.querySelector('h1');
    const {selector, reveal} = pageDetails[page] ?? {selector: '.management-card-heading', reveal: 'fade'};
    const details = Array.from(workspace.querySelectorAll<HTMLElement>(selector))
      .filter(node => !node.contains(title) && !node.parentElement?.closest(selector))
      .slice(0, compact ? 2 : 3);
    const options = {
      duration: compact ? 250 : 290,
      easing: 'cubic-bezier(.24, .68, .34, 1)',
      fill: 'backwards',
    } satisfies KeyframeAnimationOptions;
    // Limit composited elements to the heading and a few small sections.
    const animations = [
      title?.animate?.([{opacity: .35, translate: '0 7px'}, {opacity: 1, translate: '0 0'}], options),
      ...details.map((detail, index) => detail.animate?.(detailFrames[reveal],
        {...options, delay: 26 + index * (compact ? 22 : 34)})),
    ];

    return () => animations.forEach(animation => animation?.cancel());
  }, [page]);

  return <span ref={marker} hidden aria-hidden="true" />;
}
