import { useEffect, useState } from 'react';
import { serverNow } from '../utilities/server-time';

/** Whole seconds left until `deadline` (server epoch ms), ticking every 250ms. */
export function useCountdown(deadline: number | null): number | null {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (deadline === null) return;
    setNow(serverNow());
    const timer = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}
