import { useEffect, useState } from 'react';
import type { Bounds } from '../call-panel.geometry';

const MARGIN = 10;

/** Usable area for floating call UI: below the app header, above the phone tab bar, inside safe areas. */
function measure(): Bounds {
  const header = document.querySelector('[data-app-header]')?.getBoundingClientRect();
  const tabBar = document.querySelector('[data-app-tabbar]')?.getBoundingClientRect();
  const viewport = window.visualViewport;
  const width = viewport?.width ?? window.innerWidth;
  const height = viewport?.height ?? window.innerHeight;
  const tabBarVisible = tabBar && tabBar.height > 0 && tabBar.top < height;
  return {
    left: MARGIN,
    top: Math.max(header ? header.bottom : 0, 0) + MARGIN,
    right: width - MARGIN,
    bottom: (tabBarVisible ? tabBar.top : height) - MARGIN,
  };
}

export function usePanelBounds(): Bounds {
  const [bounds, setBounds] = useState<Bounds>(measure);
  useEffect(() => {
    const update = () => setBounds(measure());
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    // The tab bar appears/disappears at the md breakpoint and the header height can change.
    const observer = new ResizeObserver(update);
    const header = document.querySelector('[data-app-header]');
    const tabBar = document.querySelector('[data-app-tabbar]');
    if (header) observer.observe(header);
    if (tabBar) observer.observe(tabBar);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      observer.disconnect();
    };
  }, []);
  return bounds;
}
