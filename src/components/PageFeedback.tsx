import {useLayoutEffect, useRef} from 'react';
import type {Page} from '../../shared/types';
import {lightweightMotion, reducedMotion} from '../lib/navigation-feedback';

export function PageLoading({label}: {label: string}) {
  return <div className="workspace-loading" role="status" aria-busy="true">
    <span>{label}</span>
    <div className="workspace-loading-track" aria-hidden="true"><span /></div>
  </div>;
}

const headingSelector = '.page-heading, .management-page-heading, .management-heading';
const pageDetails: Partial<Record<Page, {selector: string; motion: 'slide' | 'rise' | 'fade'}>> = {
  pos: {selector: '.catalog-tools, .register-controls', motion: 'slide'},
  orders: {selector: '.operation-stat', motion: 'rise'},
  'sales-history': {selector: '.operations-toolbar', motion: 'slide'},
  'held-bills': {selector: '.operations-toolbar', motion: 'rise'},
  products: {selector: '.product-summary-card', motion: 'rise'},
  overview: {selector: '.management-stats .panel', motion: 'fade'},
  finance: {selector: '.cash-shift-banner, .cash-drawer-movement-title', motion: 'slide'},
  reports: {selector: '.management-card-heading', motion: 'rise'},
  settings: {selector: '.preference-heading, .settings-card h2', motion: 'fade'},
};

export function PageReveal({page}: {page: Page}) {
  const marker = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const workspace = marker.current?.parentElement;
    if (!workspace || reducedMotion()) return;
    const narrow = lightweightMotion();
    const heading = workspace.querySelector<HTMLElement>(headingSelector);
    const title = heading?.querySelector<HTMLElement>('h1') ?? workspace.querySelector<HTMLElement>('h1');
    const children = pageDetails[page];
    const details = children ? Array.from(workspace.querySelectorAll<HTMLElement>(children.selector)).slice(0, narrow ? 1 : 3) : [];
    const from = children?.motion === 'slide' ? 'translateX(-5px)' :
      children?.motion === 'rise' ? 'translateY(4px)' : 'translate(0)';
    const options = {duration: narrow ? 92 : 130, easing: 'cubic-bezier(.18,.72,.35,1)'};
    const animations = [
      title?.animate?.([{opacity: .72}, {opacity: 1}], {...options, duration: narrow ? 76 : 100}),
      ...details.map((detail, index) => detail.animate?.(
        [{opacity: .76, transform: from}, {opacity: 1, transform: 'translate(0)'}],
        {...options, delay: narrow ? 0 : index * 18},
      )),
    ];
    return () => animations.forEach(animation => animation?.cancel());
  }, [page]);

  return <span ref={marker} hidden aria-hidden="true" />;
}
