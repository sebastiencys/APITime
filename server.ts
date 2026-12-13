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
  convertInstantFormat,
  InstantUnitOption,
  searchTimezones,
  parseDateInTimezone,
  findCommonMeetingWindows,
} from './src/lib/timeEngine.ts';
import {
  getCalendarInfo,
  computeDateDiff,
  addToCalendarDate,
  getYearEvents,
  computeEasterSunday,
  formatIsoDate,
  isLeapYear,
  parseHolidayCountry,
  buildIcsEvent,
  HOLIDAY_COUNTRY_LABELS,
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
  app.get('/api/v1/converttz', (req: Request, res: Response) => {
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

  // 4b. Convert between timestamp formats (Unix s/ms, ISO 8601, RFC 2822, SQL)
  app.get('/api/v1/convert', (req: Request, res: Response) => {
    const rawValue =
      typeof req.query.value === 'string'
        ? req.query.value
        : typeof req.query.input === 'string'
          ? req.query.input
          : typeof req.query.q === 'string'
            ? req.query.q
            : undefined;
    const tzParam = typeof req.query.tz === 'string' ? req.query.tz.trim() : undefined;
    const rawUnit = typeof req.query.unit === 'string' ? req.query.unit.trim().toLowerCase() : 'auto';

    if ((rawValue && rawValue.length > 80) || (tzParam && tzParam.length > 80)) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Paramètre value ou tz trop long (max 80 caractères).',
      });
      return;
    }

    if (rawUnit !== 'auto' && rawUnit !== 'seconds' && rawUnit !== 'millis') {
      res.status(400).json({
        error: 'INVALID_UNIT',
        message: 'Le paramètre "unit" doit être "auto", "seconds" ou "millis".',
      });
      return;
    }

    if (tzParam && !resolveLocationQuery({ tz: tzParam })) {
      res.status(400).json({
        error: 'INVALID_TIMEZONE',
        message: `Fuseau horaire ou ville introuvable : "${tzParam}".`,
      });
      return;
    }

    const result = convertInstantFormat(
      rawValue,
      { tz: tzParam, unit: rawUnit as InstantUnitOption },
      new Date()
    );

    if (!result) {
      res.status(400).json({
        error: 'INVALID_VALUE',
        message:
          'Format de date ou timestamp invalide. Exemples acceptés : 1700000000, 1700000000000, 2026-12-01T14:30:00Z, 2026-12-01 14:30:00 ou "now".',
      });
      return;
    }

    res.json({
      ...result,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        source: 'iana-tzdb',
      },
    });
  });

  // 4c. Batch convert multiple timestamps / dates in one JSON request
  app.post('/api/v1/convert/batch', (req: Request, res: Response) => {
    const body = req.body as
      | { values?: unknown; tz?: unknown; unit?: unknown }
      | undefined;

    if (!body || !Array.isArray(body.values) || body.values.length === 0) {
      res.status(400).json({
        error: 'INVALID_BODY',
        message:
          'Le corps JSON doit contenir un tableau non vide "values" (max 50 valeurs).',
      });
      return;
    }

    if (body.values.length > 50) {
      res.status(400).json({
        error: 'BATCH_LIMIT_EXCEEDED',
        message: 'Maximum 50 valeurs par requête batch.',
      });
      return;
    }

    const tzParam =
      typeof body.tz === 'string' && body.tz.trim() ? body.tz.trim() : undefined;
    if (tzParam && tzParam.length > 80) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Le paramètre "tz" dépasse 80 caractères.',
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

    const rawUnit =
      typeof body.unit === 'string' ? body.unit.trim().toLowerCase() : 'auto';
    if (rawUnit !== 'auto' && rawUnit !== 'seconds' && rawUnit !== 'millis') {
      res.status(400).json({
        error: 'INVALID_UNIT',
        message: 'Le paramètre "unit" doit être "auto", "seconds" ou "millis".',
      });
      return;
    }

    const now = new Date();
    const results = body.values.map((item) => {
      const rawStr =
        typeof item === 'string'
          ? item.trim()
          : typeof item === 'number' && Number.isFinite(item)
            ? String(item)
            : '';

      if (!rawStr || rawStr.length > 80) {
        return {
          query: String(item),
          ok: false,
          error: 'Valeur de date ou timestamp invalide',
        };
      }

      const converted = convertInstantFormat(
        rawStr,
        { tz: resolvedTz, unit: rawUnit as InstantUnitOption },
        now
      );

      if (!converted) {
        return {
          query: rawStr,
          ok: false,
          error: 'Format de date ou timestamp non reconnu',
        };
      }

      return {
        query: rawStr,
        ok: true,
        data: converted,
      };
    });

    res.json({
      timezone: resolvedTz,
      unit: rawUnit,
      count: results.length,
      results,
      meta: {
        requestedAtUtc: now.toISOString(),
        source: 'iana-tzdb',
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
    const country = parseHolidayCountry(
      typeof req.query.country === 'string' ? req.query.country : undefined
    );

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

    const info = getCalendarInfo(dateParam, resolvedTz, new Date(), country);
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
        country,
        rule: HOLIDAY_COUNTRY_LABELS[country].rule,
      },
    });
  });

  // 8. Compute delay & business days between a source date and a target date
  app.get('/api/v1/calendar/diff', (req: Request, res: Response) => {
    const fromParam = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const toParam = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const inclusiveParam = typeof req.query.inclusive === 'string' ? req.query.inclusive.trim().toLowerCase() : '';
    const country = parseHolidayCountry(
      typeof req.query.country === 'string' ? req.query.country : undefined
    );

    if (!fromParam || !toParam) {
      res.status(400).json({
        error: 'MISSING_PARAMETERS',
        message: 'Les paramètres "from" et "to" (AAAA-MM-JJ ou AAAA-MM-JJTHH:MM:SS) sont requis.',
      });
      return;
    }

    if (fromParam.length > 32 || toParam.length > 32) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Format de date ou d’heure invalide.',
      });
      return;
    }

    const inclusive = inclusiveParam === 'true' || inclusiveParam === '1';
    const diff = computeDateDiff(fromParam, toParam, inclusive, country);
    if (!diff) {
      res.status(400).json({
        error: 'INVALID_DATE',
        message: 'Les paramètres "from" et "to" doivent être valides au format AAAA-MM-JJ ou AAAA-MM-JJTHH:MM:SS (1900–2100).',
      });
      return;
    }

    res.json({
      ...diff,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        country,
        businessDaysRule: HOLIDAY_COUNTRY_LABELS[country].rule,
      },
    });
  });

  // 9. Add/subtract days, weeks, months, years, or country business days to a date
  app.get('/api/v1/calendar/add', (req: Request, res: Response) => {
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const country = parseHolidayCountry(
      typeof req.query.country === 'string' ? req.query.country : undefined
    );
    const baseDate = rawDate || getCalendarInfo(undefined, 'UTC', new Date(), country)!.date;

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

    const result = addToCalendarDate(
      baseDate,
      {
        years: years.value,
        months: months.value,
        weeks: weeks.value,
        days: days.value,
        businessDays: businessDays.value,
      },
      country
    );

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
        country,
        businessDaysRule: HOLIDAY_COUNTRY_LABELS[country].rule,
      },
    });
  });

  // 10. List official public holidays (FR, BE, CH, CA, US, GB), DST changes & astronomical seasons for a given year
  app.get('/api/v1/calendar/holidays', (req: Request, res: Response) => {
    const rawYear = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const year = rawYear ? Number(rawYear) : new Date().getUTCFullYear();
    const country = parseHolidayCountry(
      typeof req.query.country === 'string' ? req.query.country : undefined
    );

    if (!Number.isInteger(year) || year < 1900 || year > 2100) {
      res.status(400).json({
        error: 'INVALID_YEAR',
        message: 'Le paramètre "year" doit être un entier compris entre 1900 et 2100.',
      });
      return;
    }

    const events = getYearEvents(year, country);
    const holidays = events.filter((ev) => ev.isPublicHoliday);
    const easter = computeEasterSunday(year);

    res.json({
      year,
      country,
      countryName: HOLIDAY_COUNTRY_LABELS[country].name,
      isLeapYear: isLeapYear(year),
      easterSunday: formatIsoDate(easter.year, easter.month, easter.day),
      publicHolidaysCount: holidays.length,
      holidays,
      events,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        country,
        rule: HOLIDAY_COUNTRY_LABELS[country].rule,
      },
    });
  });

  // 10b. Find common office-hours meeting windows across multiple timezones
  app.get('/api/v1/meeting', (req: Request, res: Response) => {
    const rawZones = typeof req.query.zones === 'string' ? req.query.zones.trim() : '';
    if (!rawZones) {
      res.status(400).json({
        error: 'MISSING_PARAMETERS',
        message: 'Le paramètre "zones" (fuseaux ou villes séparés par des virgules) est requis.',
      });
      return;
    }

    const zoneList = rawZones
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    if (zoneList.length === 0) {
      res.status(400).json({
        error: 'INVALID_PARAMETER',
        message: 'Veuillez fournir au moins un fuseau horaire valide.',
      });
      return;
    }

    const dateParam = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
    const startHour = req.query.startHour !== undefined ? Number(req.query.startHour) : 9;
    const endHour = req.query.endHour !== undefined ? Number(req.query.endHour) : 18;

    if (
      !Number.isFinite(startHour) ||
      !Number.isFinite(endHour) ||
      startHour < 0 ||
      startHour > 23 ||
      endHour < 1 ||
      endHour > 24 ||
      startHour >= endHour
    ) {
      res.status(400).json({
        error: 'INVALID_WORK_HOURS',
        message: 'startHour (0-23) doit être strictement inférieur à endHour (1-24).',
      });
      return;
    }

    const result = findCommonMeetingWindows(zoneList, dateParam, startHour, endHour, new Date());
    if (!result) {
      res.status(400).json({
        error: 'INVALID_PARAMETERS',
        message: 'Impossible de calculer les créneaux : vérifiez "zones" et "date" (AAAA-MM-JJ).',
      });
      return;
    }

    res.json({
      ...result,
      meta: {
        requestedAtUtc: new Date().toISOString(),
        source: 'iana-tzdb',
      },
    });
  });

  // 10c. Generate downloadable RFC 5545 .ics calendar file via HTTP
  app.get('/api/v1/calendar/ics', (req: Request, res: Response) => {
    const dateParam =
      typeof req.query.date === 'string' && req.query.date.trim()
        ? req.query.date.trim()
        : getCalendarInfo(undefined, 'UTC', new Date(), 'FR')!.date;
    const timeParam = typeof req.query.time === 'string' ? req.query.time.trim() : undefined;
    const titleParam =
      typeof req.query.title === 'string' && req.query.title.trim()
        ? req.query.title.trim().slice(0, 120)
        : `Repère APITime (${dateParam})`;
    const descriptionParam =
      typeof req.query.description === 'string'
        ? req.query.description.trim().slice(0, 500)
        : undefined;
    const durationRaw = Number(req.query.durationMinutes);
    const durationMinutes = Number.isFinite(durationRaw) ? durationRaw : 60;

    if (timeParam && !/^\d{2}:\d{2}(?::\d{2})?$/.test(timeParam)) {
      res.status(400).json({
        error: 'INVALID_TIME',
        message: 'Le paramètre "time" doit être au format HH:MM ou HH:MM:SS.',
      });
      return;
    }

    const ics = buildIcsEvent({
      uid: `api-${dateParam}-${Date.now()}`,
      summary: titleParam,
      description: descriptionParam,
      date: dateParam,
      time: timeParam,
      durationMinutes,
    });

    if (!ics) {
      res.status(400).json({
        error: 'INVALID_DATE',
        message: 'Le paramètre "date" doit être au format AAAA-MM-JJ (1900–2100).',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="apitime-${dateParam}.ics"`);
    res.send(ics);
  });

  // 11. OpenAPI 3.1.0 machine-readable schema
  app.get('/api/v1/openapi.json', (req: Request, res: Response) => {
    const host = req.get('host');
    const serverUrl = host ? `${req.protocol}://${host}` : '/';
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'APITime REST API',
        version: '1.1.0',
        description:
          'API JSON publique pour l’heure exacte IANA, la conversion de fuseaux, le calendrier ISO 8601, les jours fériés (FR, BE, CH, CA, US, GB) et le calcul d’échéances ouvrées.',
      },
      servers: [{ url: serverUrl }],
      paths: {
        '/api/v1/time': {
          get: {
            summary: 'Heure exacte, décalage UTC, état DST et éphémérides solaires',
            parameters: [
              { name: 'tz', in: 'query', schema: { type: 'string', example: 'Europe/Paris' } },
              { name: 'city', in: 'query', schema: { type: 'string', example: 'paris' } },
              { name: 'at', in: 'query', schema: { type: 'string' } },
            ],
            responses: { '200': { description: 'Instantané horaire IANA' }, '400': { description: 'Paramètre invalide' } },
          },
        },
        '/api/v1/converttz': {
          get: {
            summary: 'Convertit une date/heure d’un fuseau source vers un fuseau cible',
            parameters: [
              { name: 'from', in: 'query', required: true, schema: { type: 'string', example: 'Europe/Paris' } },
              { name: 'to', in: 'query', required: true, schema: { type: 'string', example: 'America/New_York' } },
              { name: 'dt', in: 'query', schema: { type: 'string', example: '2026-12-01T14:30:00' } },
            ],
            responses: { '200': { description: 'Résultat de conversion de fuseaux' }, '400': { description: 'Paramètres manquants ou invalides' } },
          },
        },
        '/api/v1/convert': {
          get: {
            summary: 'Convertit un timestamp Unix (s/ms), une date ISO 8601, RFC 2822 ou SQL entre formats',
            parameters: [
              { name: 'value', in: 'query', schema: { type: 'string', example: '1700000000' } },
              { name: 'tz', in: 'query', schema: { type: 'string', default: 'UTC', example: 'Europe/Paris' } },
              { name: 'unit', in: 'query', schema: { type: 'string', enum: ['auto', 'seconds', 'millis'], default: 'auto' } },
            ],
            responses: { '200': { description: 'Représentation multi-formats de l’instant' }, '400': { description: 'Valeur, unité ou fuseau invalide' } },
          },
        },
        '/api/v1/convert/batch': {
          post: {
            summary: 'Convertit jusqu’à 50 timestamps Unix, dates ISO 8601, RFC 2822 ou SQL en une seule requête JSON',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['values'],
                    properties: {
                      values: { type: 'array', items: { type: 'string' }, maxItems: 50 },
                      tz: { type: 'string', default: 'UTC', example: 'Europe/Paris' },
                      unit: { type: 'string', enum: ['auto', 'seconds', 'millis'], default: 'auto' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'Résultats multi-formats agrégés' }, '400': { description: 'Corps JSON, unité ou fuseau invalide' } },
          },
        },
        '/api/v1/calendar': {
          get: {
            summary: 'Informations calendaires ISO 8601 et événements du jour',
            parameters: [
              { name: 'date', in: 'query', schema: { type: 'string', format: 'date' } },
              { name: 'tz', in: 'query', schema: { type: 'string', default: 'UTC' } },
              { name: 'country', in: 'query', schema: { type: 'string', enum: ['FR', 'BE', 'CH', 'CA', 'US', 'GB'], default: 'FR' } },
            ],
            responses: { '200': { description: 'Fiche calendaire' } },
          },
        },
        '/api/v1/calendar/diff': {
          get: {
            summary: 'Délai exact (jours, heures, minutes, secondes, jours ouvrés) entre deux dates/heures',
            parameters: [
              { name: 'from', in: 'query', required: true, schema: { type: 'string', example: '2026-11-29T09:00:00' } },
              { name: 'to', in: 'query', required: true, schema: { type: 'string', example: '2026-12-25T18:30:00' } },
              { name: 'inclusive', in: 'query', schema: { type: 'boolean', default: false } },
              { name: 'country', in: 'query', schema: { type: 'string', enum: ['FR', 'BE', 'CH', 'CA', 'US', 'GB'], default: 'FR' } },
            ],
            responses: { '200': { description: 'Délai calculé' } },
          },
        },
        '/api/v1/calendar/add': {
          get: {
            summary: 'Ajoute ou retranche jours, semaines, mois, années ou jours ouvrés',
            parameters: [
              { name: 'date', in: 'query', schema: { type: 'string', format: 'date' } },
              { name: 'days', in: 'query', schema: { type: 'integer' } },
              { name: 'businessDays', in: 'query', schema: { type: 'integer' } },
              { name: 'weeks', in: 'query', schema: { type: 'integer' } },
              { name: 'months', in: 'query', schema: { type: 'integer' } },
              { name: 'years', in: 'query', schema: { type: 'integer' } },
              { name: 'country', in: 'query', schema: { type: 'string', enum: ['FR', 'BE', 'CH', 'CA', 'US', 'GB'], default: 'FR' } },
            ],
            responses: { '200': { description: 'Date d’échéance calculée' } },
          },
        },
        '/api/v1/calendar/holidays': {
          get: {
            summary: 'Jours fériés officiels, changements d’heure et saisons astronomiques d’une année',
            parameters: [
              { name: 'year', in: 'query', schema: { type: 'integer', minimum: 1900, maximum: 2100 } },
              { name: 'country', in: 'query', schema: { type: 'string', enum: ['FR', 'BE', 'CH', 'CA', 'US', 'GB'], default: 'FR' } },
            ],
            responses: { '200': { description: 'Liste des événements et jours fériés' } },
          },
        },
        '/api/v1/meeting': {
          get: {
            summary: 'Trouve les créneaux ouvrés communs entre plusieurs fuseaux horaires',
            parameters: [
              { name: 'zones', in: 'query', required: true, schema: { type: 'string', example: 'Europe/Paris,America/New_York' } },
              { name: 'date', in: 'query', schema: { type: 'string', format: 'date' } },
              { name: 'startHour', in: 'query', schema: { type: 'integer', default: 9 } },
              { name: 'endHour', in: 'query', schema: { type: 'integer', default: 18 } },
            ],
            responses: { '200': { description: 'Créneaux horaires communs et grille complète 24h' } },
          },
        },
        '/api/v1/calendar/ics': {
          get: {
            summary: 'Génère un événement calendrier RFC 5545 (.ics) téléchargeable',
            parameters: [
              { name: 'date', in: 'query', schema: { type: 'string', format: 'date' } },
              { name: 'time', in: 'query', schema: { type: 'string', example: '14:30' } },
              { name: 'title', in: 'query', schema: { type: 'string', example: 'Point équipe' } },
              { name: 'description', in: 'query', schema: { type: 'string' } },
              { name: 'durationMinutes', in: 'query', schema: { type: 'integer', default: 60 } },
            ],
            responses: { '200': { description: 'Fichier text/calendar (.ics)' } },
          },
        },
        '/api/v1/zones': {
          get: {
            summary: 'Recherche et liste des villes et fuseaux IANA',
            parameters: [
              { name: 'q', in: 'query', schema: { type: 'string' } },
              { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
            ],
            responses: { '200': { description: 'Liste de fuseaux horaires' } },
          },
        },
        '/api/v1/batch': {
          post: {
            summary: 'Interroge jusqu’à 50 fuseaux horaires en une seule requête JSON',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['zones'],
                    properties: {
                      zones: { type: 'array', items: { type: 'string' }, maxItems: 50 },
                      at: { type: 'string' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'Résultats agrégés' } },
          },
        },
        '/api/v1/sync': {
          get: {
            summary: 'Horodatage serveur UTC en millisecondes pour calibration d’horloge',
            responses: { '200': { description: 'Horodatage UTC' } },
          },
        },
        '/api/v1/health': {
          get: {
            summary: 'Vérification de disponibilité du service',
            responses: { '200': { description: 'Service opérationnel' } },
          },
        },
        '/api/v1/openapi.json': {
          get: {
            summary: 'Schéma OpenAPI 3.1.0 complet de l’API APITime',
            responses: { '200': { description: 'Spécification OpenAPI JSON' } },
          },
        },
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
