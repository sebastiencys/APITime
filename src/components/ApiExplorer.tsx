import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Play, Copy, Check, BookOpen, Terminal, Download, History } from 'lucide-react';
import { HOLIDAY_COUNTRY_LABELS, HolidayCountry } from '../lib/calendarEngine.ts';
import { InstantUnitOption } from '../lib/timeEngine.ts';
import { TimezoneAutocomplete } from './TimezoneAutocomplete.tsx';

export type ApiEndpointId =
  | 'time'
  | 'converttz'
  | 'convert'
  | 'convert_batch'
  | 'calendar'
  | 'calendar_diff'
  | 'calendar_add'
  | 'calendar_holidays'
  | 'calendar_ics'
  | 'meeting'
  | 'zones'
  | 'batch'
  | 'sync'
  | 'openapi';

export type CalendarAddUnit = 'days' | 'businessDays' | 'weeks' | 'months' | 'years';

export interface ExplorerPreset {
  endpoint: ApiEndpointId;
  tz?: string;
  from?: string;
  to?: string;
  dt?: string;
  value?: string;
  unit?: InstantUnitOption;
  date?: string;
  inclusive?: boolean;
  addUnit?: CalendarAddUnit;
  addAmount?: string;
  year?: string;
  country?: HolidayCountry;
  nonce: number;
}

interface ApiExplorerProps {
  preset?: ExplorerPreset | null;
}

interface ApiResponseState {
  status: number;
  statusText: string;
  durationMs: number;
  body: string;
  ok: boolean;
  isJson: boolean;
}

interface RecentApiRequest {
  id: string;
  endpoint: ApiEndpointId;
  method: 'GET' | 'POST';
  path: string;
  body?: string;
  status: number;
  ok: boolean;
  durationMs: number;
  timestampMs: number;
}

const API_HISTORY_STORAGE_KEY = 'apitime:api_history:v1';

function readStoredApiHistory(): RecentApiRequest[] {
  try {
    const raw = window.localStorage.getItem(API_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentApiRequest[];
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

interface EndpointDoc {
  id: ApiEndpointId;
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  params: string;
  example: string;
}

type CodeLang = 'curl' | 'fetch' | 'python';

const ENDPOINT_DOCS: EndpointDoc[] = [
  {
    id: 'time',
    method: 'GET',
    path: '/api/v1/time',
    summary:
      'Retourne l’heure exacte, le décalage UTC, l’état DST, la prochaine transition et les éphémérides solaires.',
    params:
      'tz (IANA ou ville, ex: Europe/Paris) · city (optionnel) · at (ISO 8601 ou Unix optionnel)',
    example: '/api/v1/time?tz=Europe/Paris',
  },
  {
    id: 'converttz',
    method: 'GET',
    path: '/api/v1/converttz',
    summary:
      'Convertit une date/heure locale d’un fuseau source vers un fuseau cible avec écart net.',
    params:
      'from (requis) · to (requis) · dt (ISO 8601 locale ou Unix, défaut : maintenant)',
    example: '/api/v1/converttz?from=Europe/Paris&to=America/New_York&dt=2026-12-01T14:30:00',
  },
  {
    id: 'convert',
    method: 'GET',
    path: '/api/v1/convert',
    summary:
      'Convertit un timestamp Unix (s/ms), une date ISO 8601, RFC 2822 ou SQL entre formats standards.',
    params:
      'value (Unix s/ms, ISO 8601, RFC 2822, SQL ou "now") · tz (défaut UTC) · unit (auto|seconds|millis)',
    example: '/api/v1/convert?value=1700000000&tz=Europe/Paris',
  },
  {
    id: 'convert_batch',
    method: 'POST',
    path: '/api/v1/convert/batch',
    summary:
      'Convertit jusqu’à 50 timestamps Unix, dates ISO 8601, RFC 2822 ou SQL en une seule requête JSON.',
    params:
      'Corps JSON : { "values": ["1700000000", "2026-12-01T14:30:00Z"], "tz": "Europe/Paris", "unit": "auto" }',
    example: '/api/v1/convert/batch',
  },
  {
    id: 'calendar',
    method: 'GET',
    path: '/api/v1/calendar',
    summary:
      'Fournit les informations calendaires complètes : semaine ISO, jour de l’année, trimestre, année bissextile et événements du jour.',
    params:
      'date (AAAA-MM-JJ optionnel) · tz (fuseau IANA ou ville) · country (FR|BE|CH|CA|US|GB)',
    example: '/api/v1/calendar?date=2026-11-29&tz=Europe/Paris&country=FR',
  },
  {
    id: 'calendar_diff',
    method: 'GET',
    path: '/api/v1/calendar/diff',
    summary:
      'Calcule le délai exact à la seconde près (jours, heures, minutes, secondes, mois/années et jours ouvrés) entre deux dates/heures.',
    params:
      'from (requis) · to (requis) · inclusive (true|false) · country (FR|BE|CH|CA|US|GB)',
    example: '/api/v1/calendar/diff?from=2026-11-29T09:00:00&to=2026-12-25T18:30:00&country=FR',
  },
  {
    id: 'calendar_add',
    method: 'GET',
    path: '/api/v1/calendar/add',
    summary:
      'Calcule une date d’échéance en ajoutant ou retranchant des jours, semaines, mois, années ou jours ouvrés.',
    params:
      'date (AAAA-MM-JJ) · days · businessDays · weeks · months · years · country (FR|BE|CH|CA|US|GB)',
    example: '/api/v1/calendar/add?date=2026-11-29&businessDays=10&country=FR',
  },
  {
    id: 'calendar_holidays',
    method: 'GET',
    path: '/api/v1/calendar/holidays',
    summary:
      'Liste les jours fériés officiels (FR, BE, CH, CA, US, GB), les changements d’heure et les équinoxes/solstices d’une année.',
    params: 'year (1900–2100 optionnel) · country (FR|BE|CH|CA|US|GB, défaut : FR)',
    example: '/api/v1/calendar/holidays?year=2026&country=FR',
  },
  {
    id: 'calendar_ics',
    method: 'GET',
    path: '/api/v1/calendar/ics',
    summary:
      'Génère un événement calendrier RFC 5545 (.ics) téléchargeable directement par vos outils ou automatisations.',
    params: 'date (AAAA-MM-JJ) · time (HH:MM optionnel) · title · description · durationMinutes',
    example: '/api/v1/calendar/ics?date=2026-12-01&time=14:30&title=Point%20equipe',
  },
  {
    id: 'meeting',
    method: 'GET',
    path: '/api/v1/meeting',
    summary:
      'Trouve les créneaux ouvrés communs entre plusieurs fuseaux horaires et retourne la grille horaire 24 h.',
    params: 'zones (requis, séparés par virgules) · date (optionnel) · startHour (défaut 9) · endHour (défaut 18)',
    example: '/api/v1/meeting?zones=Europe/Paris,America/New_York&startHour=9&endHour=18',
  },
  {
    id: 'zones',
    method: 'GET',
    path: '/api/v1/zones',
    summary:
      'Recherche et liste les villes référencées ainsi que l’ensemble des fuseaux horaires IANA supportés.',
    params: 'q (terme de recherche optionnel) · limit (1 à 200, défaut 50)',
    example: '/api/v1/zones?q=tokyo&limit=10',
  },
  {
    id: 'batch',
    method: 'POST',
    path: '/api/v1/batch',
    summary:
      'Interroge jusqu’à 50 fuseaux horaires simultanément en une seule requête JSON pour vos workflows.',
    params: 'Corps JSON : { "zones": ["Europe/Paris", "Asia/Tokyo"], "at": "optionnel" }',
    example: '/api/v1/batch',
  },
  {
    id: 'sync',
    method: 'GET',
    path: '/api/v1/sync',
    summary:
      'Renvoie l’horodatage serveur UTC haute précision en millisecondes et l’en-tête X-Server-Time.',
    params: 'Aucun paramètre requis',
    example: '/api/v1/sync',
  },
  {
    id: 'openapi',
    method: 'GET',
    path: '/api/v1/openapi.json',
    summary:
      'Spécification OpenAPI 3.1.0 complète pour importer APITime dans Postman, Insomnia, n8n ou Swagger.',
    params: 'Aucun paramètre requis',
    example: '/api/v1/openapi.json',
  },
];

export const ApiExplorer: React.FC<ApiExplorerProps> = ({ preset }) => {
  const [endpoint, setEndpoint] = useState<ApiEndpointId>('time');
  const [tzInput, setTzInput] = useState('Europe/Paris');
  const [atInput, setAtInput] = useState('');
  const [fromInput, setFromInput] = useState('Europe/Paris');
  const [toInput, setToInput] = useState('America/New_York');
  const [dtInput, setDtInput] = useState('2026-12-01T14:30:00');
  const [convertValueInput, setConvertValueInput] = useState('1700000000');
  const [convertTzInput, setConvertTzInput] = useState('Europe/Paris');
  const [convertUnitInput, setConvertUnitInput] = useState<InstantUnitOption>('auto');
  const [convertBatchText, setConvertBatchText] = useState(
    '1700000000\n2026-12-01T14:30:00Z\nnow'
  );
  const [zonesQuery, setZonesQuery] = useState('paris');
  const [zonesLimit, setZonesLimit] = useState('10');
  const [batchText, setBatchText] = useState(
    'Europe/Paris, America/New_York, Asia/Tokyo, Europe/London'
  );
  const [batchAtInput, setBatchAtInput] = useState('');

  const [meetingZones, setMeetingZones] = useState('Europe/Paris, America/New_York');
  const [meetingDate, setMeetingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [meetingStartHour, setMeetingStartHour] = useState('9');
  const [meetingEndHour, setMeetingEndHour] = useState('18');

  const [icsDateInput, setIcsDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [icsTimeInput, setIcsTimeInput] = useState('14:30');
  const [icsTitleInput, setIcsTitleInput] = useState('Point équipe APITime');
  const [icsDescriptionInput, setIcsDescriptionInput] = useState('');
  const [icsDurationInput, setIcsDurationInput] = useState('60');

  const [calDateInput, setCalDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [diffFromInput, setDiffFromInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [diffToInput, setDiffToInput] = useState(() => {
    const year = new Date().getUTCFullYear();
    return `${year}-12-25`;
  });
  const [diffInclusive, setDiffInclusive] = useState(false);
  const [addDateInput, setAddDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [addUnit, setAddUnit] = useState<CalendarAddUnit>('businessDays');
  const [addAmount, setAddAmount] = useState('10');
  const [holidaysYearInput, setHolidaysYearInput] = useState(() =>
    String(new Date().getUTCFullYear())
  );
  const [countryInput, setCountryInput] = useState<HolidayCountry>('FR');

  const [codeLang, setCodeLang] = useState<CodeLang>('curl');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<ApiResponseState | null>(null);
  const [history, setHistory] = useState<RecentApiRequest[]>(() => readStoredApiHistory());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sandboxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(API_HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // ignore
    }
  }, [history]);

  const buildRequestSpec = useCallback(
    (
      ep: ApiEndpointId,
      opts: {
        tz: string;
        at: string;
        from: string;
        to: string;
        dt: string;
        convertValue: string;
        convertTz: string;
        convertUnit: InstantUnitOption;
        convertBatchValues: string;
        q: string;
        limit: string;
        batch: string;
        batchAt: string;
        meetingZones: string;
        meetingDate: string;
        meetingStartHour: string;
        meetingEndHour: string;
        icsDate: string;
        icsTime: string;
        icsTitle: string;
        icsDescription: string;
        icsDuration: string;
        calDate: string;
        diffFrom: string;
        diffTo: string;
        diffInclusive: boolean;
        addDate: string;
        addUnit: CalendarAddUnit;
        addAmount: string;
        holidaysYear: string;
        country: HolidayCountry;
      }
    ): { method: 'GET' | 'POST'; path: string; body?: string } => {
      if (ep === 'time') {
        const params = new URLSearchParams();
        if (opts.tz.trim()) params.set('tz', opts.tz.trim());
        if (opts.at.trim()) params.set('at', opts.at.trim());
        return { method: 'GET', path: `/api/v1/time?${params.toString()}` };
      }
      if (ep === 'converttz') {
        const params = new URLSearchParams({
          from: opts.from.trim(),
          to: opts.to.trim(),
        });
        if (opts.dt.trim()) params.set('dt', opts.dt.trim());
        return { method: 'GET', path: `/api/v1/converttz?${params.toString()}` };
      }
      if (ep === 'convert') {
        const params = new URLSearchParams();
        if (opts.convertValue.trim()) params.set('value', opts.convertValue.trim());
        if (opts.convertTz.trim() && opts.convertTz.trim() !== 'UTC') {
          params.set('tz', opts.convertTz.trim());
        }
        if (opts.convertUnit !== 'auto') params.set('unit', opts.convertUnit);
        const qs = params.toString();
        return { method: 'GET', path: qs ? `/api/v1/convert?${qs}` : '/api/v1/convert' };
      }
      if (ep === 'convert_batch') {
        const values = opts.convertBatchValues
          .split(/[\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const payload: {
          values: string[];
          tz?: string;
          unit?: InstantUnitOption;
        } = { values };
        if (opts.convertTz.trim() && opts.convertTz.trim() !== 'UTC') {
          payload.tz = opts.convertTz.trim();
        }
        if (opts.convertUnit !== 'auto') {
          payload.unit = opts.convertUnit;
        }
        return {
          method: 'POST',
          path: '/api/v1/convert/batch',
          body: JSON.stringify(payload, null, 2),
        };
      }
      if (ep === 'calendar') {
        const params = new URLSearchParams();
        if (opts.calDate.trim()) params.set('date', opts.calDate.trim());
        if (opts.tz.trim()) params.set('tz', opts.tz.trim());
        if (opts.country !== 'FR') params.set('country', opts.country);
        const qs = params.toString();
        return { method: 'GET', path: qs ? `/api/v1/calendar?${qs}` : '/api/v1/calendar' };
      }
      if (ep === 'calendar_diff') {
        const params = new URLSearchParams({
          from: opts.diffFrom.trim(),
          to: opts.diffTo.trim(),
        });
        if (opts.diffInclusive) params.set('inclusive', 'true');
        if (opts.country !== 'FR') params.set('country', opts.country);
        return { method: 'GET', path: `/api/v1/calendar/diff?${params.toString()}` };
      }
      if (ep === 'calendar_add') {
        const params = new URLSearchParams();
        if (opts.addDate.trim()) params.set('date', opts.addDate.trim());
        params.set(opts.addUnit, opts.addAmount.trim() || '0');
        if (opts.country !== 'FR') params.set('country', opts.country);
        return { method: 'GET', path: `/api/v1/calendar/add?${params.toString()}` };
      }
      if (ep === 'calendar_holidays') {
        const params = new URLSearchParams();
        if (opts.holidaysYear.trim()) params.set('year', opts.holidaysYear.trim());
        if (opts.country !== 'FR') params.set('country', opts.country);
        const qs = params.toString();
        return {
          method: 'GET',
          path: qs ? `/api/v1/calendar/holidays?${qs}` : '/api/v1/calendar/holidays',
        };
      }
      if (ep === 'calendar_ics') {
        const params = new URLSearchParams();
        if (opts.icsDate.trim()) params.set('date', opts.icsDate.trim());
        if (opts.icsTime.trim()) params.set('time', opts.icsTime.trim());
        if (opts.icsTitle.trim()) params.set('title', opts.icsTitle.trim());
        if (opts.icsDescription.trim()) params.set('description', opts.icsDescription.trim());
        if (opts.icsDuration.trim()) params.set('durationMinutes', opts.icsDuration.trim());
        const qs = params.toString();
        return {
          method: 'GET',
          path: qs ? `/api/v1/calendar/ics?${qs}` : '/api/v1/calendar/ics',
        };
      }
      if (ep === 'meeting') {
        const params = new URLSearchParams();
        if (opts.meetingZones.trim()) params.set('zones', opts.meetingZones.trim());
        if (opts.meetingDate.trim()) params.set('date', opts.meetingDate.trim());
        if (opts.meetingStartHour.trim()) params.set('startHour', opts.meetingStartHour.trim());
        if (opts.meetingEndHour.trim()) params.set('endHour', opts.meetingEndHour.trim());
        return { method: 'GET', path: `/api/v1/meeting?${params.toString()}` };
      }
      if (ep === 'zones') {
        const params = new URLSearchParams();
        if (opts.q.trim()) params.set('q', opts.q.trim());
        if (opts.limit.trim()) params.set('limit', opts.limit.trim());
        return { method: 'GET', path: `/api/v1/zones?${params.toString()}` };
      }
      if (ep === 'batch') {
        const list = opts.batch
          .split(/[\n,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const payload: { zones: string[]; at?: string } = { zones: list };
        if (opts.batchAt.trim()) payload.at = opts.batchAt.trim();
        return {
          method: 'POST',
          path: '/api/v1/batch',
          body: JSON.stringify(payload, null, 2),
        };
      }
      if (ep === 'openapi') {
        return { method: 'GET', path: '/api/v1/openapi.json' };
      }
      return { method: 'GET', path: '/api/v1/sync' };
    },
    []
  );

  const executeSpec = useCallback(
    async (
      spec: { method: 'GET' | 'POST'; path: string; body?: string },
      epId?: ApiEndpointId,
      recordHistory = true
    ) => {
      setLoading(true);
      const t0 = performance.now();
      try {
        const res = await fetch(spec.path, {
          method: spec.method,
          headers: spec.body ? { 'Content-Type': 'application/json' } : undefined,
          body: spec.body,
          cache: 'no-store',
        });
        const durationMs = Math.max(1, Math.round(performance.now() - t0));
        const contentType = res.headers.get('content-type') || '';
        const rawText = await res.text();
        let pretty = rawText;
        let isJson = contentType.includes('application/json');
        try {
          const parsed = JSON.parse(rawText);
          pretty = JSON.stringify(parsed, null, 2);
          isJson = true;
        } catch {
          isJson = false;
        }
        setResponse({
          status: res.status,
          statusText: res.statusText || (res.ok ? 'OK' : 'Error'),
          durationMs,
          body: pretty,
          ok: res.ok,
          isJson,
        });
        if (recordHistory && epId) {
          const item: RecentApiRequest = {
            id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            endpoint: epId,
            method: spec.method,
            path: spec.path,
            body: spec.body,
            status: res.status,
            ok: res.ok,
            durationMs,
            timestampMs: Date.now(),
          };
          setHistory((prev) => {
            const filtered = prev.filter(
              (h) => !(h.method === item.method && h.path === item.path && h.body === item.body)
            );
            return [item, ...filtered].slice(0, 5);
          });
        }
      } catch (err) {
        setResponse({
          status: 0,
          statusText: 'Network Error',
          durationMs: Math.round(performance.now() - t0),
          body: JSON.stringify(
            {
              error: 'NETWORK_ERROR',
              message: err instanceof Error ? err.message : 'Erreur réseau',
            },
            null,
            2
          ),
          ok: false,
          isJson: true,
        });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Sync preset updates from other views
  useEffect(() => {
    if (!preset) return;
    setEndpoint(preset.endpoint);
    const nextTz = preset.tz ?? tzInput;
    const nextFrom = preset.from ?? fromInput;
    const nextTo = preset.to ?? toInput;
    const nextDt = preset.dt ?? dtInput;
    const nextConvertValue = preset.value ?? convertValueInput;
    const nextConvertTz = preset.tz ?? convertTzInput;
    const nextConvertUnit = preset.unit ?? convertUnitInput;
    const nextCalDate = preset.date ?? calDateInput;
    const nextDiffFrom = preset.from ?? diffFromInput;
    const nextDiffTo = preset.to ?? diffToInput;
    const nextDiffInclusive = preset.inclusive ?? diffInclusive;
    const nextAddDate = preset.date ?? addDateInput;
    const nextAddUnit = preset.addUnit ?? addUnit;
    const nextAddAmount = preset.addAmount ?? addAmount;
    const nextHolidaysYear = preset.year ?? holidaysYearInput;
    const nextCountry = preset.country ?? countryInput;

    if (preset.tz !== undefined) {
      setTzInput(preset.tz);
      setConvertTzInput(preset.tz);
    }
    if (preset.from !== undefined) {
      setFromInput(preset.from);
      setDiffFromInput(preset.from);
    }
    if (preset.to !== undefined) {
      setToInput(preset.to);
      setDiffToInput(preset.to);
    }
    if (preset.dt !== undefined) setDtInput(preset.dt);
    if (preset.value !== undefined) setConvertValueInput(preset.value);
    if (preset.unit !== undefined) setConvertUnitInput(preset.unit);
    if (preset.date !== undefined) {
      setCalDateInput(preset.date);
      setAddDateInput(preset.date);
    }
    if (preset.inclusive !== undefined) setDiffInclusive(preset.inclusive);
    if (preset.addUnit !== undefined) setAddUnit(preset.addUnit);
    if (preset.addAmount !== undefined) setAddAmount(preset.addAmount);
    if (preset.year !== undefined) setHolidaysYearInput(preset.year);
    if (preset.country !== undefined) setCountryInput(preset.country);

    const spec = buildRequestSpec(preset.endpoint, {
      tz: nextTz,
      at: atInput,
      from: nextFrom,
      to: nextTo,
      dt: nextDt,
      convertValue: nextConvertValue,
      convertTz: nextConvertTz,
      convertUnit: nextConvertUnit,
      convertBatchValues: convertBatchText,
      q: zonesQuery,
      limit: zonesLimit,
      batch: batchText,
      batchAt: batchAtInput,
      meetingZones,
      meetingDate,
      meetingStartHour,
      meetingEndHour,
      icsDate: icsDateInput,
      icsTime: icsTimeInput,
      icsTitle: icsTitleInput,
      icsDescription: icsDescriptionInput,
      icsDuration: icsDurationInput,
      calDate: nextCalDate,
      diffFrom: nextDiffFrom,
      diffTo: nextDiffTo,
      diffInclusive: nextDiffInclusive,
      addDate: nextAddDate,
      addUnit: nextAddUnit,
      addAmount: nextAddAmount,
      holidaysYear: nextHolidaysYear,
      country: nextCountry,
    });
    executeSpec(spec, preset.endpoint, true);
  }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps

  // Initial execution on mount
  useEffect(() => {
    if (!preset) {
      const spec = buildRequestSpec('time', {
        tz: 'Europe/Paris',
        at: '',
        from: 'Europe/Paris',
        to: 'America/New_York',
        dt: '2026-12-01T14:30:00',
        convertValue: '1700000000',
        convertTz: 'Europe/Paris',
        convertUnit: 'auto',
        convertBatchValues: convertBatchText,
        q: 'paris',
        limit: '10',
        batch: 'Europe/Paris, America/New_York, Asia/Tokyo, Europe/London',
        batchAt: '',
        meetingZones,
        meetingDate,
        meetingStartHour,
        meetingEndHour,
        icsDate: icsDateInput,
        icsTime: icsTimeInput,
        icsTitle: icsTitleInput,
        icsDescription: icsDescriptionInput,
        icsDuration: icsDurationInput,
        calDate: calDateInput,
        diffFrom: diffFromInput,
        diffTo: diffToInput,
        diffInclusive: false,
        addDate: addDateInput,
        addUnit: 'businessDays',
        addAmount: '10',
        holidaysYear: holidaysYearInput,
        country: countryInput,
      });
      executeSpec(spec, 'time', false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const currentSpec = useMemo(
    () =>
      buildRequestSpec(endpoint, {
        tz: tzInput,
        at: atInput,
        from: fromInput,
        to: toInput,
        dt: dtInput,
        convertValue: convertValueInput,
        convertTz: convertTzInput,
        convertUnit: convertUnitInput,
        convertBatchValues: convertBatchText,
        q: zonesQuery,
        limit: zonesLimit,
        batch: batchText,
        batchAt: batchAtInput,
        meetingZones,
        meetingDate,
        meetingStartHour,
        meetingEndHour,
        icsDate: icsDateInput,
        icsTime: icsTimeInput,
        icsTitle: icsTitleInput,
        icsDescription: icsDescriptionInput,
        icsDuration: icsDurationInput,
        calDate: calDateInput,
        diffFrom: diffFromInput,
        diffTo: diffToInput,
        diffInclusive,
        addDate: addDateInput,
        addUnit,
        addAmount,
        holidaysYear: holidaysYearInput,
        country: countryInput,
      }),
    [
      endpoint,
      tzInput,
      atInput,
      fromInput,
      toInput,
      dtInput,
      convertValueInput,
      convertTzInput,
      convertUnitInput,
      convertBatchText,
      zonesQuery,
      zonesLimit,
      batchText,
      batchAtInput,
      meetingZones,
      meetingDate,
      meetingStartHour,
      meetingEndHour,
      icsDateInput,
      icsTimeInput,
      icsTitleInput,
      icsDescriptionInput,
      icsDurationInput,
      calDateInput,
      diffFromInput,
      diffToInput,
      diffInclusive,
      addDateInput,
      addUnit,
      addAmount,
      holidaysYearInput,
      countryInput,
      buildRequestSpec,
    ]
  );

  const activeDoc = useMemo(
    () => ENDPOINT_DOCS.find((d) => d.id === endpoint) ?? ENDPOINT_DOCS[0],
    [endpoint]
  );

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://votre-domaine';
  const fullUrl = `${origin}${currentSpec.path}`;

  const codeSnippet = useMemo(() => {
    if (codeLang === 'curl') {
      if (currentSpec.method === 'POST') {
        return `curl -X POST "${fullUrl}" \\\n  -H "Content-Type: application/json" \\\n  -d '${currentSpec.body?.replace(/\n\s*/g, ' ')}'`;
      }
      if (endpoint === 'calendar_ics') {
        return `curl -s "${fullUrl}" -o evenement.ics`;
      }
      return `curl -s "${fullUrl}" | jq .`;
    }
    if (codeLang === 'fetch') {
      if (currentSpec.method === 'POST') {
        return `const res = await fetch("${fullUrl}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(${currentSpec.body?.replace(/\n\s*/g, ' ')})\n});\nconst data = await res.json();\nconsole.log(data);`;
      }
      if (endpoint === 'calendar_ics') {
        return `const res = await fetch("${fullUrl}");\nconst icsText = await res.text();\nconsole.log(icsText);`;
      }
      return `const res = await fetch("${fullUrl}");\nconst data = await res.json();\nconsole.log(data);`;
    }
    if (currentSpec.method === 'POST') {
      return `import requests\n\nr = requests.post("${fullUrl}", json=${currentSpec.body?.replace(/\n\s*/g, ' ')})\nprint(r.json())`;
    }
    if (endpoint === 'calendar_ics') {
      return `import requests\n\nr = requests.get("${fullUrl}")\nprint(r.text)`;
    }
    return `import requests\n\nr = requests.get("${fullUrl}")\nprint(r.json())`;
  }, [codeLang, currentSpec, fullUrl, endpoint]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const selectAndRunEndpoint = (epId: ApiEndpointId, scrollIntoSandbox = false) => {
    setEndpoint(epId);
    const nextSpec = buildRequestSpec(epId, {
      tz: tzInput,
      at: atInput,
      from: fromInput,
      to: toInput,
      dt: dtInput,
      convertValue: convertValueInput,
      convertTz: convertTzInput,
      convertUnit: convertUnitInput,
      convertBatchValues: convertBatchText,
      q: zonesQuery,
      limit: zonesLimit,
      batch: batchText,
      batchAt: batchAtInput,
      meetingZones,
      meetingDate,
      meetingStartHour,
      meetingEndHour,
      icsDate: icsDateInput,
      icsTime: icsTimeInput,
      icsTitle: icsTitleInput,
      icsDescription: icsDescriptionInput,
      icsDuration: icsDurationInput,
      calDate: calDateInput,
      diffFrom: diffFromInput,
      diffTo: diffToInput,
      diffInclusive,
      addDate: addDateInput,
      addUnit,
      addAmount,
      holidaysYear: holidaysYearInput,
      country: countryInput,
    });
    executeSpec(nextSpec, epId, true);
    if (scrollIntoSandbox) {
      sandboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSpec(currentSpec, endpoint, true);
  };

  return (
    <section aria-label="API REST et Explorateur JSON" className="space-y-8">
      {/* Header + API Standards */}
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
            API REST &amp; Explorateur JSON
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Testez chaque route en direct, consultez les paramètres attendus et copiez les exemples prêts pour vos scripts, webhooks, n8n, Make ou tâches cron.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              URL de base (sans clé · CORS)
            </div>
            <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
              {origin}/api/v1
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Format &amp; Cache
            </div>
            <div className="mt-1 font-mono text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
              application/json · no-store
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Spécification OpenAPI 3.1
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => selectAndRunEndpoint('openapi', true)}
                className="font-mono text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
              >
                /api/v1/openapi.json
              </button>
              <a
                href="/api/v1/openapi.json"
                download="apitime-openapi.json"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                Télécharger
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Live Sandbox */}
      <div ref={sandboxRef} id="api-sandbox" className="scroll-mt-24 space-y-4">
        {/* Endpoint Selector Tabs */}
        <div
          role="tablist"
          aria-label="Sélection de l'endpoint API"
          className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900"
        >
          {ENDPOINT_DOCS.map((ep) => {
            const active = endpoint === ep.id;
            return (
              <button
                key={ep.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectAndRunEndpoint(ep.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className={
                    ep.method === 'POST'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-blue-600 dark:text-sky-400'
                  }
                >
                  {ep.method}
                </span>
                <span>{ep.path}</span>
              </button>
            );
          })}
        </div>

        {/* Active endpoint quick documentation strip */}
        <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-6 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-slate-700 dark:text-slate-200">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {activeDoc.method} {activeDoc.path}
            </span>{' '}
            — {activeDoc.summary}
          </div>
          <div className="font-mono text-[11px] text-slate-500 sm:text-right dark:text-slate-400">
            {activeDoc.params}
          </div>
        </div>

        {/* Asymmetric Split Console: Parameters & Code on Left, Live JSON Response on Right */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Request Builder & Snippets */}
          <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900/70">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="min-w-0 font-mono text-xs text-slate-700 truncate dark:text-slate-300">
                  <span className="font-semibold text-blue-600 dark:text-sky-400">
                    {currentSpec.method}
                  </span>{' '}
                  {currentSpec.path}
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 disabled:opacity-60 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  <Play aria-hidden="true" className="h-3.5 w-3.5" />
                  {loading ? 'Envoi…' : 'Exécuter la requête'}
                </button>
              </div>

              {endpoint === 'time' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-tz"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Paramètre <code className="font-mono">tz</code> (fuseau IANA ou ville)
                    </label>
                    <TimezoneAutocomplete
                      id="api-tz"
                      value={tzInput}
                      onChange={setTzInput}
                      placeholder="Europe/Paris, tokyo, nyc…"
                      commitOnBlur
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-at"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Paramètre optionnel <code className="font-mono">at</code> (ISO 8601 ou Unix)
                    </label>
                    <input
                      id="api-at"
                      type="text"
                      value={atInput}
                      onChange={(e) => setAtInput(e.target.value)}
                      placeholder="Laisser vide pour l’instant présent"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {endpoint === 'converttz' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-from"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Fuseau source (<code className="font-mono">from</code>)
                    </label>
                    <TimezoneAutocomplete
                      id="api-from"
                      value={fromInput}
                      onChange={setFromInput}
                      commitOnBlur
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-to"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Fuseau cible (<code className="font-mono">to</code>)
                    </label>
                    <TimezoneAutocomplete
                      id="api-to"
                      value={toInput}
                      onChange={setToInput}
                      commitOnBlur
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-dt"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Date/heure locale (<code className="font-mono">dt</code>)
                    </label>
                    <input
                      id="api-dt"
                      type="text"
                      value={dtInput}
                      onChange={(e) => setDtInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {endpoint === 'convert' && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="api-convert-value"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Valeur (<code className="font-mono">value</code>, Unix ou ISO 8601)
                      </label>
                      <button
                        type="button"
                        onClick={() => setConvertValueInput(String(Math.floor(Date.now() / 1000)))}
                        className="text-[11px] font-medium text-blue-600 hover:underline dark:text-sky-400"
                      >
                        Maintenant
                      </button>
                    </div>
                    <input
                      id="api-convert-value"
                      type="text"
                      value={convertValueInput}
                      onChange={(e) => setConvertValueInput(e.target.value)}
                      placeholder="1700000000, 2026-12-01T14:30:00Z, now…"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-convert-unit"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Unité numérique (<code className="font-mono">unit</code>)
                    </label>
                    <select
                      id="api-convert-unit"
                      value={convertUnitInput}
                      onChange={(e) => setConvertUnitInput(e.target.value as InstantUnitOption)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="auto">auto (détection s / ms)</option>
                      <option value="seconds">seconds (secondes Unix)</option>
                      <option value="millis">millis (millisecondes Unix)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="api-convert-tz"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Fuseau horaire local (<code className="font-mono">tz</code>)
                    </label>
                    <TimezoneAutocomplete
                      id="api-convert-tz"
                      value={convertTzInput}
                      onChange={setConvertTzInput}
                      commitOnBlur
                    />
                  </div>
                </div>
              )}

              {endpoint === 'convert_batch' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-convert-batch-values"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Valeurs à convertir (une par ligne, max 50)
                    </label>
                    <textarea
                      id="api-convert-batch-values"
                      rows={4}
                      value={convertBatchText}
                      onChange={(e) => setConvertBatchText(e.target.value)}
                      placeholder={'1700000000\n2026-12-01T14:30:00Z\nnow'}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="api-convert-batch-unit"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Unité (<code className="font-mono">unit</code>)
                      </label>
                      <select
                        id="api-convert-batch-unit"
                        value={convertUnitInput}
                        onChange={(e) => setConvertUnitInput(e.target.value as InstantUnitOption)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="auto">auto (s / ms)</option>
                        <option value="seconds">seconds</option>
                        <option value="millis">millis</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="api-convert-batch-tz"
                        className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Fuseau (<code className="font-mono">tz</code>)
                      </label>
                      <TimezoneAutocomplete
                        id="api-convert-batch-tz"
                        value={convertTzInput}
                        onChange={setConvertTzInput}
                        commitOnBlur
                      />
                    </div>
                  </div>
                </div>
              )}

              {endpoint === 'zones' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-q"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Filtre de recherche (<code className="font-mono">q</code>)
                    </label>
                    <input
                      id="api-q"
                      type="text"
                      value={zonesQuery}
                      onChange={(e) => setZonesQuery(e.target.value)}
                      placeholder="paris, america, asia…"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-limit"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Nombre maximal (<code className="font-mono">limit</code>, 1–200)
                    </label>
                    <input
                      id="api-limit"
                      type="number"
                      min={1}
                      max={200}
                      value={zonesLimit}
                      onChange={(e) => setZonesLimit(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {endpoint === 'batch' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-batch-zones"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Fuseaux ou villes séparés par des virgules (max 50)
                    </label>
                    <textarea
                      id="api-batch-zones"
                      rows={3}
                      value={batchText}
                      onChange={(e) => setBatchText(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-batch-at"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Instant optionnel (<code className="font-mono">at</code>, ISO 8601 ou Unix)
                    </label>
                    <input
                      id="api-batch-at"
                      type="text"
                      value={batchAtInput}
                      onChange={(e) => setBatchAtInput(e.target.value)}
                      placeholder="Ex. 2026-12-01T14:30:00Z (vide = maintenant)"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {endpoint === 'meeting' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-meeting-zones"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Fuseaux ou villes (<code className="font-mono">zones</code>, séparés par des virgules)
                    </label>
                    <input
                      id="api-meeting-zones"
                      type="text"
                      value={meetingZones}
                      onChange={(e) => setMeetingZones(e.target.value)}
                      placeholder="Europe/Paris, America/New_York, Asia/Tokyo"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-meeting-date"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Date de référence (<code className="font-mono">date</code>)
                    </label>
                    <input
                      id="api-meeting-date"
                      type="date"
                      value={meetingDate}
                      onChange={(e) => setMeetingDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="api-meeting-start"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Début bureau (<code className="font-mono">startHour</code>)
                      </label>
                      <input
                        id="api-meeting-start"
                        type="number"
                        min={0}
                        max={23}
                        value={meetingStartHour}
                        onChange={(e) => setMeetingStartHour(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="api-meeting-end"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Fin bureau (<code className="font-mono">endHour</code>)
                      </label>
                      <input
                        id="api-meeting-end"
                        type="number"
                        min={1}
                        max={24}
                        value={meetingEndHour}
                        onChange={(e) => setMeetingEndHour(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              )}

              {endpoint === 'calendar_ics' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="api-ics-date"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Date (<code className="font-mono">date</code>)
                      </label>
                      <input
                        id="api-ics-date"
                        type="date"
                        value={icsDateInput}
                        onChange={(e) => setIcsDateInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="api-ics-time"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Heure (<code className="font-mono">time</code>, optionnel)
                      </label>
                      <input
                        id="api-ics-time"
                        type="time"
                        value={icsTimeInput}
                        onChange={(e) => setIcsTimeInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label
                        htmlFor="api-ics-title"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Titre (<code className="font-mono">title</code>)
                      </label>
                      <input
                        id="api-ics-title"
                        type="text"
                        value={icsTitleInput}
                        onChange={(e) => setIcsTitleInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="api-ics-duration"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Durée (min)
                      </label>
                      <input
                        id="api-ics-duration"
                        type="number"
                        min={5}
                        max={1440}
                        value={icsDurationInput}
                        onChange={(e) => setIcsDurationInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="api-ics-desc"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Description (<code className="font-mono">description</code>, optionnel)
                    </label>
                    <input
                      id="api-ics-desc"
                      type="text"
                      value={icsDescriptionInput}
                      onChange={(e) => setIcsDescriptionInput(e.target.value)}
                      placeholder="Notes ou lien visio…"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <a
                    href={currentSpec.path}
                    download={`apitime-${icsDateInput || 'evenement'}.ics`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Download aria-hidden="true" className="h-3.5 w-3.5" />
                    Télécharger le fichier .ics
                  </a>
                </div>
              )}

              {endpoint === 'calendar' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-cal-date"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Date (<code className="font-mono">date</code>, AAAA-MM-JJ, défaut : aujourd’hui)
                    </label>
                    <input
                      id="api-cal-date"
                      type="date"
                      value={calDateInput}
                      onChange={(e) => setCalDateInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-cal-tz"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Fuseau horaire (<code className="font-mono">tz</code>, optionnel)
                    </label>
                    <TimezoneAutocomplete
                      id="api-cal-tz"
                      value={tzInput}
                      onChange={setTzInput}
                      placeholder="Europe/Paris"
                      commitOnBlur
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-cal-country"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Pays des jours fériés (<code className="font-mono">country</code>)
                    </label>
                    <select
                      id="api-cal-country"
                      value={countryInput}
                      onChange={(e) => setCountryInput(e.target.value as HolidayCountry)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {(Object.keys(HOLIDAY_COUNTRY_LABELS) as HolidayCountry[]).map((code) => (
                        <option key={code} value={code}>
                          {code} — {HOLIDAY_COUNTRY_LABELS[code].name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {endpoint === 'calendar_diff' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-diff-from"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Date/heure source (<code className="font-mono">from</code>, AAAA-MM-JJ ou AAAA-MM-JJTHH:MM:SS)
                    </label>
                    <input
                      id="api-diff-from"
                      type="text"
                      value={diffFromInput}
                      onChange={(e) => setDiffFromInput(e.target.value)}
                      placeholder="2026-11-29T09:00:00"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-diff-to"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Date/heure cible (<code className="font-mono">to</code>, AAAA-MM-JJ ou AAAA-MM-JJTHH:MM:SS)
                    </label>
                    <input
                      id="api-diff-to"
                      type="text"
                      value={diffToInput}
                      onChange={(e) => setDiffToInput(e.target.value)}
                      placeholder="2026-12-25T18:30:00"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="api-diff-country"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Référentiel jours ouvrés (<code className="font-mono">country</code>)
                    </label>
                    <select
                      id="api-diff-country"
                      value={countryInput}
                      onChange={(e) => setCountryInput(e.target.value as HolidayCountry)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {(Object.keys(HOLIDAY_COUNTRY_LABELS) as HolidayCountry[]).map((code) => (
                        <option key={code} value={code}>
                          {code} — {HOLIDAY_COUNTRY_LABELS[code].name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={diffInclusive}
                      onChange={(e) => setDiffInclusive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Inclure le jour de fin (<code className="font-mono">inclusive=true</code>)
                  </label>
                </div>
              )}

              {endpoint === 'calendar_add' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="api-add-date"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Date de départ (<code className="font-mono">date</code>)
                    </label>
                    <input
                      id="api-add-date"
                      type="date"
                      value={addDateInput}
                      onChange={(e) => setAddDateInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="api-add-unit"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Unité
                      </label>
                      <select
                        id="api-add-unit"
                        value={addUnit}
                        onChange={(e) => setAddUnit(e.target.value as CalendarAddUnit)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="businessDays">businessDays</option>
                        <option value="days">days</option>
                        <option value="weeks">weeks</option>
                        <option value="months">months</option>
                        <option value="years">years</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="api-add-amount"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Décalage (+ / -)
                      </label>
                      <input
                        id="api-add-amount"
                        type="number"
                        value={addAmount}
                        onChange={(e) => setAddAmount(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="api-add-country"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Pays jours ouvrés (<code className="font-mono">country</code>)
                    </label>
                    <select
                      id="api-add-country"
                      value={countryInput}
                      onChange={(e) => setCountryInput(e.target.value as HolidayCountry)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {(Object.keys(HOLIDAY_COUNTRY_LABELS) as HolidayCountry[]).map((code) => (
                        <option key={code} value={code}>
                          {code} — {HOLIDAY_COUNTRY_LABELS[code].name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {endpoint === 'calendar_holidays' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="api-holidays-year"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Année (<code className="font-mono">year</code>)
                      </label>
                      <input
                        id="api-holidays-year"
                        type="number"
                        min={1900}
                        max={2100}
                        value={holidaysYearInput}
                        onChange={(e) => setHolidaysYearInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="api-holidays-country"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Pays (<code className="font-mono">country</code>)
                      </label>
                      <select
                        id="api-holidays-country"
                        value={countryInput}
                        onChange={(e) => setCountryInput(e.target.value as HolidayCountry)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {(Object.keys(HOLIDAY_COUNTRY_LABELS) as HolidayCountry[]).map((code) => (
                          <option key={code} value={code}>
                            {code} — {HOLIDAY_COUNTRY_LABELS[code].name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {endpoint === 'sync' && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Renvoie l’horodatage serveur haute précision en millisecondes pour calculer la latence réseau et l’écart d’horloge.
                </p>
              )}

              {endpoint === 'openapi' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Téléchargez le schéma OpenAPI 3.1.0 complet pour importer toutes les routes APITime dans vos outils API.
                  </p>
                  <a
                    href="/api/v1/openapi.json"
                    download="apitime-openapi.json"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Download aria-hidden="true" className="h-3.5 w-3.5" />
                    Télécharger openapi.json
                  </a>
                </div>
              )}
            </form>

            {/* Code Snippet Generator */}
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                  {(['curl', 'fetch', 'python'] as CodeLang[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setCodeLang(lang)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        codeLang === lang
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {lang === 'curl' ? 'cURL' : lang === 'fetch' ? 'JS fetch' : 'Python'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => copyText('snippet', codeSnippet)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  {copiedKey === 'snippet' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === 'snippet' ? 'Copié' : 'Copier'}
                </button>
              </div>
              <pre className="mt-2.5 whitespace-pre-wrap break-all rounded-lg bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100">
                {codeSnippet}
              </pre>
            </div>

            {/* Recent Requests History */}
            {history.length > 0 && (
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <History aria-hidden="true" className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                    <span>Historique des requêtes récentes</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    Effacer
                  </button>
                </div>
                <ul
                  data-testid="api-recent-history"
                  className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
                >
                  {history.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setEndpoint(item.endpoint);
                          executeSpec(
                            { method: item.method, path: item.path, body: item.body },
                            item.endpoint,
                            false
                          );
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-[11px] transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">
                          <span
                            className={
                              item.method === 'POST'
                                ? 'font-semibold text-amber-600 dark:text-amber-400'
                                : 'font-semibold text-blue-600 dark:text-sky-400'
                            }
                          >
                            {item.method}
                          </span>{' '}
                          {item.path}
                        </span>
                        <span className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span
                            className={
                              item.ok
                                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                : 'font-semibold text-rose-600 dark:text-rose-400'
                            }
                          >
                            {item.status}
                          </span>
                          <span className="text-slate-400">{item.durationMs} ms</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Right: Live Response */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-950 text-slate-100 lg:col-span-7 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3">
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="text-slate-400">
                  {response && !response.isJson ? 'Réponse .ics / texte' : 'Réponse JSON'}
                </span>
                {response && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span
                      data-testid="api-status-badge"
                      className={
                        response.ok
                          ? 'font-semibold text-emerald-400'
                          : 'font-semibold text-rose-400'
                      }
                    >
                      HTTP {response.status} {response.statusText}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-slate-400 tabular-nums">{response.durationMs} ms</span>
                  </>
                )}
              </div>

              {response && (
                <button
                  type="button"
                  onClick={() => copyText('json', response.body)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
                >
                  {copiedKey === 'json' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copié
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      {response.isJson ? 'Copier JSON' : 'Copier'}
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-auto p-5">
              {loading && !response ? (
                <div className="font-mono text-xs text-slate-400">Chargement de la réponse…</div>
              ) : response ? (
                <pre
                  data-testid="api-json-output"
                  className="font-mono text-xs leading-relaxed text-slate-100"
                >
                  {response.body}
                </pre>
              ) : (
                <div className="font-mono text-xs text-slate-400">
                  Cliquez sur « Exécuter la requête » pour inspecter la réponse JSON.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Reference Documentation Table */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen aria-hidden="true" className="h-4 w-4 text-blue-600 dark:text-sky-400" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Référence complète des routes
          </h2>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  <th className="px-5 py-3.5">Endpoint</th>
                  <th className="px-5 py-3.5">Description &amp; paramètres</th>
                  <th className="px-5 py-3.5 text-right">Bac à sable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ENDPOINT_DOCS.map((doc) => {
                  const isActive = endpoint === doc.id;
                  return (
                    <tr
                      key={doc.path}
                      className={`align-top transition-colors ${
                        isActive ? 'bg-blue-50/50 dark:bg-sky-950/20' : ''
                      }`}
                    >
                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold">
                          <span
                            className={
                              doc.method === 'POST'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-blue-600 dark:text-sky-400'
                            }
                          >
                            {doc.method}
                          </span>{' '}
                          <span className="text-slate-900 dark:text-slate-100">{doc.path}</span>
                        </div>
                        <div className="mt-1 font-mono text-xs text-slate-400">{doc.example}</div>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-sm text-slate-800 dark:text-slate-200">{doc.summary}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Paramètres : {doc.params}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => selectAndRunEndpoint(doc.id, true)}
                          className="text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                        >
                          {isActive ? 'Recharger' : 'Tester'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Automation Examples */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex items-center gap-2">
          <Terminal aria-hidden="true" className="h-4 w-4 text-blue-600 dark:text-sky-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Exemples d’automatisation (script shell &amp; JSON)
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Récupérer la semaine ISO, le jour de l’année, le délai à la seconde près ou calculer une échéance ouvrée :
        </p>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
{`# Convertir un timestamp Unix en ISO 8601 (UTC & heure locale Paris)
curl -s "${origin}/api/v1/convert?value=1700000000&tz=Europe/Paris" | jq '{utcIso, iso8601, unixSeconds}'

# Convertir une heure précise d'un fuseau source vers un fuseau cible
curl -s "${origin}/api/v1/converttz?from=Europe/Paris&to=America/New_York&dt=2026-12-01T14:30:00" | jq '{from: .from.time, to: .to.time, offsetDeltaFormatted}'

# Numéro de semaine, jour de l'année et événements du jour
curl -s "${origin}/api/v1/calendar?tz=Europe/Paris" | jq '{date, isoWeek, dayOfYear, events}'

# Calculer une date d'échéance à +10 jours ouvrés (hors week-ends et jours fériés FR)
curl -s "${origin}/api/v1/calendar/add?date=2026-11-29&businessDays=10" | jq '{resultDate, calendar: .calendar.formattedDate}'`}
        </pre>
      </div>
    </section>
  );
};
