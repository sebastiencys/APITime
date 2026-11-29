import React from 'react';

interface EndpointDoc {
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  params: string;
  example: string;
}

const ENDPOINT_DOCS: EndpointDoc[] = [
  {
    method: 'GET',
    path: '/api/v1/time',
    summary: 'Retourne l’heure exacte, le décalage UTC, l’état DST, la prochaine transition et les éphémérides solaires.',
    params: 'tz (IANA ou ville, ex: Europe/Paris) · city (optionnel) · at (ISO 8601 ou Unix optionnel)',
    example: '/api/v1/time?tz=Europe/Paris',
  },
  {
    method: 'GET',
    path: '/api/v1/convert',
    summary: 'Convertit une date/heure locale d’un fuseau source vers un fuseau cible avec écart net.',
    params: 'from (requis) · to (requis) · dt (ISO 8601 locale ou Unix, défaut : maintenant)',
    example: '/api/v1/convert?from=Europe/Paris&to=America/New_York&dt=2026-12-01T14:30:00',
  },
  {
    method: 'GET',
    path: '/api/v1/zones',
    summary: 'Recherche et liste les villes référencées ainsi que l’ensemble des fuseaux horaires IANA supportés.',
    params: 'q (terme de recherche optionnel) · limit (1 à 200, défaut 50)',
    example: '/api/v1/zones?q=tokyo&limit=10',
  },
  {
    method: 'POST',
    path: '/api/v1/batch',
    summary: 'Interroge jusqu’à 50 fuseaux horaires simultanément en une seule requête JSON pour vos workflows.',
    params: 'Corps JSON : { "zones": ["Europe/Paris", "Asia/Tokyo"], "at": "optionnel" }',
    example: '/api/v1/batch',
  },
  {
    method: 'GET',
    path: '/api/v1/sync',
    summary: 'Renvoie l’horodatage serveur UTC haute précision en millisecondes et l’en-tête X-Server-Time.',
    params: 'Aucun paramètre requis',
    example: '/api/v1/sync',
  },
];

interface ApiDocumentationProps {
  onTryEndpoint: (endpointId: 'time' | 'convert' | 'zones' | 'batch' | 'sync') => void;
}

export const ApiDocumentation: React.FC<ApiDocumentationProps> = ({ onTryEndpoint }) => {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://votre-domaine';

  return (
    <section aria-label="Documentation de l'API" className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Documentation API REST
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          API JSON sans clé d’accès, compatible CORS, basée sur la base IANA officielle pour automatiser vos scripts, webhooks, n8n, Make ou tâches cron.
        </p>
      </div>

      {/* Base URL & Standards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">URL de base</div>
          <div className="mt-1.5 truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
            {origin}/api/v1
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Format &amp; Cache</div>
          <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
            application/json · no-store
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Codes HTTP</div>
          <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
            200 OK · 400 Paramètre invalide · 404
          </div>
        </div>
      </div>

      {/* Endpoints Reference Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <th className="px-5 py-3.5">Endpoint</th>
                <th className="px-5 py-3.5">Description &amp; paramètres</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ENDPOINT_DOCS.map((doc) => {
                const epId = doc.path.split('/').pop() as 'time' | 'convert' | 'zones' | 'batch' | 'sync';
                return (
                  <tr key={doc.path} className="align-top">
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
                        onClick={() => onTryEndpoint(epId)}
                        className="text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                      >
                        Tester
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Automation Example Block */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900/70">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Exemple d’automatisation (script shell &amp; JSON)
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Vérifier si les bureaux de New York sont en heure d’été ou récupérer l’heure ISO exacte dans un pipeline CI/CD :
        </p>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
{`# Récupérer l'heure ISO et le statut DST pour New York
curl -s "${origin}/api/v1/time?tz=America/New_York" | jq '{timezone, datetimeIso, utcOffset, isDst}'

# Requête batch multi-fuseaux pour un rapport automatisé
curl -s -X POST "${origin}/api/v1/batch" \\
  -H "Content-Type: application/json" \\
  -d '{"zones": ["Europe/Paris", "America/New_York", "Asia/Tokyo"]}'`}
        </pre>
      </div>
    </section>
  );
};
