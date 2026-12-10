import { useEffect, useState } from 'react';

export const wakeLockSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;

type Status = 'off' | 'on' | 'pending' | 'failed';

/**
 * Keeps the screen on while `enabled`, using the Screen Wake Lock API.
 * Browsers drop the lock whenever the page is hidden (tab switch, screen lock),
 * so it is requested again each time the page becomes visible.
 */
export function useWakeLock(enabled: boolean): Status {
  const [status, setStatus] = useState<Status>('off');

  useEffect(() => {
    if (!enabled || !wakeLockSupported()) {
      setStatus('off');
      return;
    }
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      setStatus('pending');
      try {
        const l = await navigator.wakeLock.request('screen');
        if (cancelled) {
          l.release().catch(() => {});
          return;
        }
        lock = l;
        setStatus('on');
        l.addEventListener('release', () => {
          // Released by the browser (page hidden, power saving): show that until it is re-acquired.
          if (!cancelled) setStatus('pending');
        });
      } catch {
        // e.g. NotAllowedError when battery saver is on or the page isn't focused.
        if (!cancelled) setStatus('failed');
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      lock?.release().catch(() => {});
      lock = null;
    };
  }, [enabled]);

  return status;
}

/** "Cook mode" toggle: while on, the screen doesn't turn off. */
export function CookModeToggle() {
  const supported = wakeLockSupported();
  const [enabled, setEnabled] = useState(false);
  const status = useWakeLock(enabled);

  if (!supported) {
    return (
      <button className="btn ghost push-right" disabled title="This browser can't keep the screen on">
        Cook mode unavailable
      </button>
    );
  }

  const label = !enabled ? 'Cook mode' : status === 'failed' ? 'Cook mode: screen may sleep' : 'Cook mode on';
  return (
    <button
      className={`push-right ${enabled ? 'btn' : 'btn ghost'}`}
      aria-pressed={enabled}
      title={enabled ? 'Screen stays on. Tap to turn off.' : 'Keep the screen on while cooking'}
      onClick={() => setEnabled((e) => !e)}
    >
      {label}
    </button>
  );
}
