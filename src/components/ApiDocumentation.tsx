import React from 'react';
import { ApiEndpointId } from './ApiExplorer.tsx';

interface EndpointDoc {
  id: ApiEndpointId;
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  params: string;
  example: string;
}

const ENDPOINT_DOCS: EndpointDoc[] = [
  {
    id: 'time',
    method: 'GET',
    path: '/api/v1/time',
    summary: 'Retourne l’heure exacte, le décalage UTC, l’état DST, la prochaine transition et les éphémérides solaires.',
    params: 'tz (IANA ou ville, ex: Europe/Paris) · city (optionnel) · at (ISO 8601 ou Unix optionnel)',
    example: '/api/v1/time?tz=Europe/Paris',
  },
  {
    id: 'convert',
    method: 'GET',
    path: '/api/v1/convert',
    summary: 'Convertit une date/heure locale d’un fuseau source vers un fuseau cible avec écart net.',
    params: 'from (requis) · to (requis) · dt (ISO 8601 locale ou Unix, défaut : maintenant)',
    example: '/api/v1/convert?from=Europe/Paris&to=America/New_York&dt=2026-12-01T14:30:00',
  },
  {
    id: 'calendar',
    method: 'GET',
    path: '/api/v1/calendar',
    summary: 'Fournit les informations calendaires complètes : semaine ISO, jour de l’année, trimestre, année bissextile et événements du jour.',
    params: 'date (AAAA-MM-JJ optionnel, défaut : aujourd’hui) · tz (fuseau IANA ou ville optionnel)',
    example: '/api/v1/calendar?date=2026-11-29&tz=Europe/Paris',
  },
  {
    id: 'calendar_diff',
    method: 'GET',
    path: '/api/v1/calendar/diff',
    summary: 'Calcule le délai exact entre une date source et une date cible (jours, semaines, décomposition ans/mois/jours, jours ouvrés FR).',
    params: 'from (requis, AAAA-MM-JJ) · to (requis, AAAA-MM-JJ) · inclusive (true|false optionnel)',
    example: '/api/v1/calendar/diff?from=2026-11-29&to=2026-12-25',
  },
  {
    id: 'calendar_add',
    method: 'GET',
    path: '/api/v1/calendar/add',
    summary: 'Calcule une date d’échéance en ajoutant ou retranchant des jours, semaines, mois, années ou jours ouvrés français.',
    params: 'date (AAAA-MM-JJ optionnel) · days · businessDays · weeks · months · years (entiers signés)',
    example: '/api/v1/calendar/add?date=2026-11-29&businessDays=10',
  },
  {
    id: 'calendar_holidays',
    method: 'GET',
    path: '/api/v1/calendar/holidays',
    summary: 'Liste les 11 jours fériés officiels français (Code du travail), les changements d’heure UE et les équinoxes/solstices d’une année.',
    params: 'year (entier 1900–2100 optionnel, défaut : année en cours)',
    example: '/api/v1/calendar/holidays?year=2026',
  },
  {
    id: 'zones',
    method: 'GET',
    path: '/api/v1/zones',
    summary: 'Recherche et liste les villes référencées ainsi que l’ensemble des fuseaux horaires IANA supportés.',
    params: 'q (terme de recherche optionnel) · limit (1 à 200, défaut 50)',
    example: '/api/v1/zones?q=tokyo&limit=10',
  },
  {
    id: 'batch',
    method: 'POST',
    path: '/api/v1/batch',
    summary: 'Interroge jusqu’à 50 fuseaux horaires simultanément en une seule requête JSON pour vos workflows.',
    params: 'Corps JSON : { "zones": ["Europe/Paris", "Asia/Tokyo"], "at": "optionnel" }',
    example: '/api/v1/batch',
  },
  {
    id: 'sync',
    method: 'GET',
    path: '/api/v1/sync',
    summary: 'Renvoie l’horodatage serveur UTC haute précision en millisecondes et l’en-tête X-Server-Time.',
    params: 'Aucun paramètre requis',
    example: '/api/v1/sync',
  },
];

interface ApiDocumentationProps {
  onTryEndpoint: (endpointId: ApiEndpointId) => void;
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
                        onClick={() => onTryEndpoint(doc.id)}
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
          Exemples d’automatisation (script shell &amp; JSON)
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Récupérer la semaine ISO, le numéro de jour dans l’année, les jours ouvrés entre deux dates ou calculer une échéance :
        </p>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
{`# Numéro de semaine, jour de l'année et événements du jour
curl -s "${origin}/api/v1/calendar?tz=Europe/Paris" | jq '{date, isoWeek, dayOfYear, events}'

# Délai en jours calendaires et jours ouvrés français entre deux dates
curl -s "${origin}/api/v1/calendar/diff?from=2026-11-29&to=2026-12-25" | jq '{totalDays, frenchBusinessDays, breakdown}'

# Calculer une date d'échéance à +10 jours ouvrés (hors week-ends et jours fériés FR)
curl -s "${origin}/api/v1/calendar/add?date=2026-11-29&businessDays=10" | jq '{resultDate, calendar: .calendar.formattedDate}'`}
        </pre>
      </div>
    </section>
  );
};
