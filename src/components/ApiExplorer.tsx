import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Play, Copy, Check } from 'lucide-react';

export type ApiEndpointId = 'time' | 'convert' | 'zones' | 'batch' | 'sync';

export interface ExplorerPreset {
  endpoint: ApiEndpointId;
  tz?: string;
  from?: string;
  to?: string;
  dt?: string;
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
}

type CodeLang = 'curl' | 'fetch' | 'python';

export const ApiExplorer: React.FC<ApiExplorerProps> = ({ preset }) => {
  const [endpoint, setEndpoint] = useState<ApiEndpointId>('time');
  const [tzInput, setTzInput] = useState('Europe/Paris');
  const [atInput, setAtInput] = useState('');
  const [fromInput, setFromInput] = useState('Europe/Paris');
  const [toInput, setToInput] = useState('America/New_York');
  const [dtInput, setDtInput] = useState('2026-12-01T14:30:00');
  const [zonesQuery, setZonesQuery] = useState('paris');
  const [zonesLimit, setZonesLimit] = useState('10');
  const [batchText, setBatchText] = useState('Europe/Paris, America/New_York, Asia/Tokyo, Europe/London');

  const [codeLang, setCodeLang] = useState<CodeLang>('curl');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<ApiResponseState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const buildRequestSpec = useCallback(
    (
      ep: ApiEndpointId,
      opts: {
        tz: string;
        at: string;
        from: string;
        to: string;
        dt: string;
        q: string;
        limit: string;
        batch: string;
      }
    ): { method: 'GET' | 'POST'; path: string; body?: string } => {
      if (ep === 'time') {
        const params = new URLSearchParams();
        if (opts.tz.trim()) params.set('tz', opts.tz.trim());
        if (opts.at.trim()) params.set('at', opts.at.trim());
        return { method: 'GET', path: `/api/v1/time?${params.toString()}` };
      }
      if (ep === 'convert') {
        const params = new URLSearchParams({
          from: opts.from.trim(),
          to: opts.to.trim(),
        });
        if (opts.dt.trim()) params.set('dt', opts.dt.trim());
        return { method: 'GET', path: `/api/v1/convert?${params.toString()}` };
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
        if (opts.at.trim()) payload.at = opts.at.trim();
        return {
          method: 'POST',
          path: '/api/v1/batch',
          body: JSON.stringify(payload, null, 2),
        };
      }
      return { method: 'GET', path: '/api/v1/sync' };
    },
    []
  );

  const executeSpec = useCallback(
    async (spec: { method: 'GET' | 'POST'; path: string; body?: string }) => {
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
        const rawText = await res.text();
        let pretty = rawText;
        try {
          pretty = JSON.stringify(JSON.parse(rawText), null, 2);
        } catch {
          // keep raw text
        }
        setResponse({
          status: res.status,
          statusText: res.statusText || (res.ok ? 'OK' : 'Error'),
          durationMs,
          body: pretty,
          ok: res.ok,
        });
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
    if (preset.tz !== undefined) setTzInput(preset.tz);
    if (preset.from !== undefined) setFromInput(preset.from);
    if (preset.to !== undefined) setToInput(preset.to);
    if (preset.dt !== undefined) setDtInput(preset.dt);

    const spec = buildRequestSpec(preset.endpoint, {
      tz: nextTz,
      at: atInput,
      from: nextFrom,
      to: nextTo,
      dt: nextDt,
      q: zonesQuery,
      limit: zonesLimit,
      batch: batchText,
    });
    executeSpec(spec);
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
        q: 'paris',
        limit: '10',
        batch: 'Europe/Paris, America/New_York, Asia/Tokyo, Europe/London',
      });
      executeSpec(spec);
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
        q: zonesQuery,
        limit: zonesLimit,
        batch: batchText,
      }),
    [endpoint, tzInput, atInput, fromInput, toInput, dtInput, zonesQuery, zonesLimit, batchText, buildRequestSpec]
  );

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://votre-domaine';
  const fullUrl = `${origin}${currentSpec.path}`;

  const codeSnippet = useMemo(() => {
    if (codeLang === 'curl') {
      if (currentSpec.method === 'POST') {
        return `curl -X POST "${fullUrl}" \\\n  -H "Content-Type: application/json" \\\n  -d '${currentSpec.body?.replace(/\n\s*/g, ' ')}'`;
      }
      return `curl -s "${fullUrl}" | jq .`;
    }
    if (codeLang === 'fetch') {
      if (currentSpec.method === 'POST') {
        return `const res = await fetch("${fullUrl}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(${currentSpec.body?.replace(/\n\s*/g, ' ')})\n});\nconst data = await res.json();\nconsole.log(data);`;
      }
      return `const res = await fetch("${fullUrl}");\nconst data = await res.json();\nconsole.log(data.datetimeIso, data.utcOffset);`;
    }
    if (currentSpec.method === 'POST') {
      return `import requests\n\nr = requests.post("${fullUrl}", json=${currentSpec.body?.replace(/\n\s*/g, ' ')})\nprint(r.json())`;
    }
    return `import requests\n\nr = requests.get("${fullUrl}")\ndata = r.json()\nprint(data["datetimeIso"], data["utcOffset"])`;
  }, [codeLang, currentSpec, fullUrl]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSpec(currentSpec);
  };

  const ENDPOINTS: { id: ApiEndpointId; method: string; label: string }[] = [
    { id: 'time', method: 'GET', label: '/api/v1/time' },
    { id: 'convert', method: 'GET', label: '/api/v1/convert' },
    { id: 'zones', method: 'GET', label: '/api/v1/zones' },
    { id: 'batch', method: 'POST', label: '/api/v1/batch' },
    { id: 'sync', method: 'GET', label: '/api/v1/sync' },
  ];

  return (
    <section aria-label="Explorateur API JSON" className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Explorateur API &amp; Bac à sable JSON
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Interrogez directement l’API REST derrière le site, testez vos paramètres et copiez le code prêt pour vos scripts (cURL, Node.js, Python, n8n).
        </p>
      </div>

      {/* Endpoint Selector Tabs */}
      <div
        role="tablist"
        aria-label="Sélection de l'endpoint API"
        className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900"
      >
        {ENDPOINTS.map((ep) => {
          const active = endpoint === ep.id;
          return (
            <button
              key={ep.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setEndpoint(ep.id);
                const nextSpec = buildRequestSpec(ep.id, {
                  tz: tzInput,
                  at: atInput,
                  from: fromInput,
                  to: toInput,
                  dt: dtInput,
                  q: zonesQuery,
                  limit: zonesLimit,
                  batch: batchText,
                });
                executeSpec(nextSpec);
              }}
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
              <span>{ep.label}</span>
            </button>
          );
        })}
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
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Paramètre <code className="font-mono">tz</code> (fuseau IANA ou ville)
                  </label>
                  <input
                    id="api-tz"
                    type="text"
                    value={tzInput}
                    onChange={(e) => setTzInput(e.target.value)}
                    placeholder="Europe/Paris, tokyo, nyc…"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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

            {endpoint === 'convert' && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="api-from"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Fuseau source (<code className="font-mono">from</code>)
                  </label>
                  <input
                    id="api-from"
                    type="text"
                    value={fromInput}
                    onChange={(e) => setFromInput(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="api-to"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Fuseau cible (<code className="font-mono">to</code>)
                  </label>
                  <input
                    id="api-to"
                    type="text"
                    value={toInput}
                    onChange={(e) => setToInput(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
              </div>
            )}

            {endpoint === 'sync' && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Renvoie l’horodatage serveur haute précision en millisecondes pour calculer la latence réseau et l’écart d’horloge.
              </p>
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
                {copiedKey === 'snippet' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'snippet' ? 'Copié' : 'Copier'}
              </button>
            </div>
            <pre className="mt-2.5 whitespace-pre-wrap break-all rounded-lg bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100">
              {codeSnippet}
            </pre>
          </div>
        </div>

        {/* Right: Live JSON Response */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-950 text-slate-100 lg:col-span-7 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3">
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="text-slate-400">Réponse JSON</span>
              {response && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span
                    data-testid="api-status-badge"
                    className={
                      response.ok ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'
                    }
                  >
                    HTTP {response.status} {response.statusText}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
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
                    JSON copié
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copier JSON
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
    </section>
  );
};
