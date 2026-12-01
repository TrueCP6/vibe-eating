import { registerSW } from 'virtual:pwa-register';

const HOUR = 60 * 60 * 1000;

/**
 * Keep the installed app up to date. With registerType 'autoUpdate', a new
 * version activates as soon as it has downloaded and the page reloads itself
 * onto it. We also check for updates while the app stays open (hourly, and
 * whenever it comes back to the foreground), since phones often keep a PWA
 * in memory for days without relaunching it.
 */
export function setupAutoUpdate() {
  registerSW({
    immediate: true,
    onRegisteredSW(swUrl, registration) {
      if (!registration) return;
      const check = async () => {
        if (!navigator.onLine || registration.installing) return;
        try {
          // Skip the HTTP cache so a fresh deploy is noticed straight away.
          const res = await fetch(swUrl, { cache: 'no-store', headers: { 'cache-control': 'no-cache' } });
          if (res.ok) await registration.update();
        } catch {
          /* offline or server hiccup: try again later */
        }
      };
      setInterval(check, HOUR);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    },
  });
}
