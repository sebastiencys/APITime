import { useState, useEffect, useCallback } from 'react';

export interface SyncMetrics {
  offsetMs: number;
  latencyMs: number;
  lastSyncedAt: number | null;
  syncing: boolean;
  error: string | null;
}

export function useServerClock() {
  const [sync, setSync] = useState<SyncMetrics>({
    offsetMs: 0,
    latencyMs: 0,
    lastSyncedAt: null,
    syncing: true,
    error: null,
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const calibrate = useCallback(async () => {
    setSync((prev) => ({ ...prev, syncing: true, error: null }));
    try {
      const t0 = performance.now();
      const clientBefore = Date.now();
      const res = await fetch('/api/v1/sync', { cache: 'no-store' });
      const t1 = performance.now();
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        unixMillis: number;
        serverReceivedAtMs: number;
        serverSentAtMs: number;
      };
      const rtt = Math.max(0, Math.round(t1 - t0));
      const estimatedServerNow = data.serverSentAtMs + rtt / 2;
      const clientAfter = clientBefore + rtt;
      const offsetMs = Math.round(estimatedServerNow - clientAfter);

      setSync({
        offsetMs,
        latencyMs: rtt,
        lastSyncedAt: Date.now(),
        syncing: false,
        error: null,
      });
    } catch (err) {
      setSync((prev) => ({
        ...prev,
        syncing: false,
        error: err instanceof Error ? err.message : 'Erreur de synchronisation',
      }));
    }
  }, []);

  useEffect(() => {
    calibrate();
    const resyncInterval = window.setInterval(calibrate, 60000);
    return () => window.clearInterval(resyncInterval);
  }, [calibrate]);

  useEffect(() => {
    let rafId = 0;
    let timerId = 0;

    const tick = () => {
      const corrected = Date.now() + sync.offsetMs;
      setNowMs(corrected);
      const msToNextSecond = 1000 - (corrected % 1000) + 12;
      timerId = window.setTimeout(() => {
        rafId = window.requestAnimationFrame(tick);
      }, msToNextSecond);
    };

    tick();
    return () => {
      window.clearTimeout(timerId);
      window.cancelAnimationFrame(rafId);
    };
  }, [sync.offsetMs]);

  return {
    now: new Date(nowMs),
    nowMs,
    sync,
    calibrate,
  };
}
