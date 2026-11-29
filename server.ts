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
import {
  getCalendarInfo,
  computeDateDiff,
  addToCalendarDate,
  getYearEvents,
  computeEasterSunday,
  formatIsoDate,
  isLeapYear,
} from './src/lib/calendarEngine.ts';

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

  // 7. Calendar info for today or any given date (ISO week, day of year, events)
  app.get('/api/v1/calendar', (req: Request, res: Response) => {
    const dateParam = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
    const tzParam = typeof req.query.tz === 'string' ? req.query.tz.trim() : undefined;

    if ((dateParam && dateParam.length > 32) || (tzParam && tzParam.length > 80)) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Paramètre date ou tz trop long.',
      });
      return;
    }

    let resolvedTz = 'UTC';
    if (tzParam) {
      const resolved = resolveLocationQuery({ tz: tzParam });
      if (!resolved) {
        res.status(400).json({
          error: 'INVALID_TIMEZONE',
          message: `Fuseau horaire ou ville introuvable : "${tzParam}".`,
        });
        return;
      }
      resolvedTz = resolved.timezone;
    }

    const info = getCalendarInfo(dateParam, resolvedTz, new Date());
    if (!info) {
      res.status(400).json({
        error: 'INVALID_DATE',
        message: 'Le paramètre "date" doit être au format AAAA-MM-JJ entre 1900 et 2100 (ex: 2026-11-29).',
      });
      return;
    }

    res.json({
      ...info,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        source: 'gregorian-iso8601',
      },
    });
  });

  // 8. Compute delay & business days between a source date and a target date
  app.get('/api/v1/calendar/diff', (req: Request, res: Response) => {
    const fromParam = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const toParam = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const inclusiveParam = typeof req.query.inclusive === 'string' ? req.query.inclusive.trim().toLowerCase() : '';

    if (!fromParam || !toParam) {
      res.status(400).json({
        error: 'MISSING_PARAMETERS',
        message: 'Les paramètres "from" et "to" (format AAAA-MM-JJ) sont requis.',
      });
      return;
    }

    if (fromParam.length > 32 || toParam.length > 32) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Format de date invalide.',
      });
      return;
    }

    const inclusive = inclusiveParam === 'true' || inclusiveParam === '1';
    const diff = computeDateDiff(fromParam, toParam, inclusive);
    if (!diff) {
      res.status(400).json({
        error: 'INVALID_DATE',
        message: 'Les dates "from" et "to" doivent être des dates valides au format AAAA-MM-JJ (1900–2100).',
      });
      return;
    }

    res.json({
      ...diff,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        businessDaysRule: 'france-l3133-1',
      },
    });
  });

  // 9. Add/subtract days, weeks, months, years, or French business days to a date
  app.get('/api/v1/calendar/add', (req: Request, res: Response) => {
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const baseDate = rawDate || getCalendarInfo(undefined, 'UTC', new Date())!.date;

    if (baseDate.length > 32) {
      res.status(400).json({
        error: 'INVALID_DATE',
        message: 'Paramètre "date" invalide.',
      });
      return;
    }

    const parseIntParam = (val: unknown): { ok: boolean; value: number } => {
      if (val === undefined || val === null || val === '') return { ok: true, value: 0 };
      if (typeof val !== 'string' || !/^-?\d{1,5}$/.test(val.trim())) {
        return { ok: false, value: 0 };
      }
      return { ok: true, value: Number(val.trim()) };
    };

    const years = parseIntParam(req.query.years);
    const months = parseIntParam(req.query.months);
    const weeks = parseIntParam(req.query.weeks);
    const days = parseIntParam(req.query.days);
    const businessDays = parseIntParam(req.query.businessDays);

    if (!years.ok || !months.ok || !weeks.ok || !days.ok || !businessDays.ok) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Les paramètres years, months, weeks, days et businessDays doivent être des entiers.',
      });
      return;
    }

    const result = addToCalendarDate(baseDate, {
      years: years.value,
      months: months.value,
      weeks: weeks.value,
      days: days.value,
      businessDays: businessDays.value,
    });

    if (!result) {
      res.status(400).json({
        error: 'CALCULATION_FAILED',
        message: 'Date source invalide (AAAA-MM-JJ entre 1900 et 2100) ou décalage hors limites.',
      });
      return;
    }

    res.json({
      ...result,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        businessDaysRule: 'france-l3133-1',
      },
    });
  });

  // 10. List official French holidays, DST changes & astronomical seasons for a given year
  app.get('/api/v1/calendar/holidays', (req: Request, res: Response) => {
    const rawYear = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const year = rawYear ? Number(rawYear) : new Date().getUTCFullYear();

    if (!Number.isInteger(year) || year < 1900 || year > 2100) {
      res.status(400).json({
        error: 'INVALID_YEAR',
        message: 'Le paramètre "year" doit être un entier compris entre 1900 et 2100.',
      });
      return;
    }

    const events = getYearEvents(year);
    const holidays = events.filter((ev) => ev.isPublicHoliday);
    const easter = computeEasterSunday(year);

    res.json({
      year,
      isLeapYear: isLeapYear(year),
      easterSunday: formatIsoDate(easter.year, easter.month, easter.day),
      publicHolidaysCount: holidays.length,
      holidays,
      events,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        country: 'FR',
        rule: 'Code du travail L3133-1',
      },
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
