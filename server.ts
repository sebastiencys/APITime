import 'dotenv/config';
import http from 'http';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  resolveLocationQuery,
  getTimeSnapshot,
  convertTimezone,
  searchTimezones,
  parseDateInTimezone,
} from './src/lib/timeEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

function parseInstantParam(raw: unknown): Date | null {
  if (raw === undefined || raw === null || raw === '') {
    return new Date();
  }
  if (typeof raw !== 'string' || raw.length > 64) {
    return null;
  }
  return parseDateInTimezone(raw, 'UTC');
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // Public read-only REST API CORS & cache headers under /api/v1
  app.use('/api/v1', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Server-Time', String(Date.now()));
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // 1. Health check
  app.get('/api/v1/health', (_req: Request, res: Response) => {
    const now = new Date();
    res.json({
      ok: true,
      service: 'APITime',
      utcIso: now.toISOString(),
      unixMillis: now.getTime(),
    });
  });

  // 2. High-precision clock sync endpoint (time.is style drift calibration)
  app.get('/api/v1/sync', (_req: Request, res: Response) => {
    const receivedAt = Date.now();
    const now = new Date(receivedAt);
    res.json({
      utcIso: now.toISOString(),
      unixSeconds: Math.floor(receivedAt / 1000),
      unixMillis: receivedAt,
      serverReceivedAtMs: receivedAt,
      serverSentAtMs: Date.now(),
    });
  });

  // 3. Get exact time & telemetry for a timezone or city
  app.get('/api/v1/time', (req: Request, res: Response) => {
    const tzParam = typeof req.query.tz === 'string' ? req.query.tz.trim() : undefined;
    const cityParam = typeof req.query.city === 'string' ? req.query.city.trim() : undefined;
    const atParam = req.query.at;

    if ((tzParam && tzParam.length > 80) || (cityParam && cityParam.length > 80)) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Le paramètre tz ou city dépasse la longueur maximale autorisée (80 caractères).',
      });
      return;
    }

    const resolved = resolveLocationQuery({
      tz: tzParam,
      city: cityParam,
    });

    if (!resolved) {
      res.status(400).json({
        error: 'INVALID_TIMEZONE',
        message: `Fuseau horaire ou ville introuvable : "${cityParam || tzParam}". Utilisez un identifiant IANA (ex: Europe/Paris) ou consultez /api/v1/zones.`,
      });
      return;
    }

    const instant = parseInstantParam(atParam);
    if (!instant) {
      res.status(400).json({
        error: 'INVALID_DATETIME',
        message: 'Le paramètre "at" doit être une date ISO 8601 valide ou un timestamp Unix.',
      });
      return;
    }

    const snapshot = getTimeSnapshot(resolved.timezone, instant, resolved.cityEntry, true);
    res.json({
      ...snapshot,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        source: 'iana-tzdb',
      },
    });
  });

  // 4. Convert a date/time between two timezones
  app.get('/api/v1/convert', (req: Request, res: Response) => {
    const fromParam = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const toParam = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const dtParam = typeof req.query.dt === 'string' ? req.query.dt.trim() : undefined;

    if (!fromParam || !toParam) {
      res.status(400).json({
        error: 'MISSING_PARAMETERS',
        message: 'Les paramètres "from" et "to" sont requis (ex: ?from=Europe/Paris&to=America/New_York).',
      });
      return;
    }

    if (fromParam.length > 80 || toParam.length > 80 || (dtParam && dtParam.length > 64)) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Longueur de paramètre invalide.',
      });
      return;
    }

    const result = convertTimezone(fromParam, toParam, dtParam, new Date());
    if (!result) {
      res.status(400).json({
        error: 'CONVERSION_FAILED',
        message: 'Impossible de convertir : vérifiez les fuseaux horaires ("from", "to") et le format de date ("dt", ex: 2026-12-01T14:30:00).',
      });
      return;
    }

    res.json({
      ...result,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        inputDt: dtParam ?? 'now',
      },
    });
  });

  // 5. Search & list supported cities and IANA timezones
  app.get('/api/v1/zones', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200)
      : 50;

    const zones = searchTimezones(q, new Date(), limit);
    res.json({
      count: zones.length,
      query: q,
      zones,
    });
  });

  // 6. Batch query multiple timezones in one JSON request
  app.post('/api/v1/batch', (req: Request, res: Response) => {
    const body = req.body as { zones?: unknown; at?: unknown } | undefined;
    if (!body || !Array.isArray(body.zones) || body.zones.length === 0) {
      res.status(400).json({
        error: 'INVALID_BODY',
        message: 'Le corps JSON doit contenir un tableau non vide "zones" (max 50 fuseaux).',
      });
      return;
    }

    if (body.zones.length > 50) {
      res.status(400).json({
        error: 'BATCH_LIMIT_EXCEEDED',
        message: 'Maximum 50 fuseaux horaires par requête batch.',
      });
      return;
    }

    const instant = parseInstantParam(body.at);
    if (!instant) {
      res.status(400).json({
        error: 'INVALID_DATETIME',
        message: 'Le champ "at" doit être une date ISO 8601 valide ou un timestamp Unix.',
      });
      return;
    }

    const results = body.zones.map((item) => {
      if (typeof item !== 'string' || !item.trim() || item.length > 80) {
        return {
          query: String(item),
          ok: false,
          error: 'Identifiant de fuseau invalide',
        };
      }
      const resolved = resolveLocationQuery({ tz: item.trim() });
      if (!resolved) {
        return {
          query: item,
          ok: false,
          error: 'Fuseau horaire ou ville introuvable',
        };
      }
      return {
        query: item,
        ok: true,
        data: getTimeSnapshot(resolved.timezone, instant, resolved.cityEntry, false),
      };
    });

    res.json({
      utcIso: instant.toISOString(),
      count: results.length,
      results,
    });
  });

  // Catch-all for unknown /api routes so they always return JSON
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'NOT_FOUND',
      message: 'Endpoint API introuvable. Consultez la documentation sur /api/v1/zones ou la page Documentation.',
    });
  });

  // Handle malformed JSON payloads cleanly without leaking stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({
        error: 'INVALID_JSON',
        message: 'Corps de requête JSON invalide.',
      });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        allowedHosts: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build introuvable. Exécutez npm run build.');
      }
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`APITime server listening on http://${HOST}:${PORT}`);
  });
}

createApp().catch((error) => {
  console.error('Failed to start APITime server:', error);
  process.exit(1);
});
