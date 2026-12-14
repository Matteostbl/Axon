import { useEffect, useState } from 'react';

export function useClock(use24h = true): string {
  const format = (h24: boolean) =>
    new Date().toLocaleTimeString(h24 ? 'fr-FR' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: !h24,
    });

  const [time, setTime] = useState(() => format(use24h));

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (id) return;
      setTime(format(use24h));
      id = setInterval(() => setTime(format(use24h)), 15000);
    };

    const stop = () => {
      if (id) {
        clearInterval(id);
        id = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stop();
      } else {
        start();
      }
    };

    if (document.visibilityState !== 'hidden') {
      start();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [use24h]);

  return time;
}
