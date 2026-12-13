import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  ApiTimeBackupPayload,
  BackupSummary,
  parseAndValidateBackupJson,
} from '../lib/backupConfig.ts';

interface BackupModalProps {
  isOpen: boolean;
  currentBackup: ApiTimeBackupPayload;
  onClose: () => void;
  onApplyImport: (
    payload: ApiTimeBackupPayload,
    options: { includeTimers: boolean }
  ) => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  isOpen,
  currentBackup,
  onClose,
  onApplyImport,
}) => {
  const [copied, setCopied] = useState(false);
  const [rawImportText, setRawImportText] = useState('');
  const [includeTimers, setIncludeTimers] = useState(true);
  const [preview, setPreview] = useState<{
    payload: ApiTimeBackupPayload;
    summary: BackupSummary;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const formattedJson = JSON.stringify(currentBackup, null, 2);

  const handleDownloadBackup = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([formattedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apitime-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyBackup = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleValidateText = (text: string) => {
    setRawImportText(text);
    setImportSuccess(null);
    if (!text.trim()) {
      setPreview(null);
      setImportError(null);
      return;
    }
    const res = parseAndValidateBackupJson(text);
    if (res.ok) {
      setPreview({ payload: res.payload, summary: res.summary });
      setImportError(null);
    } else {
      setPreview(null);
      setImportError('error' in res ? res.error : 'Fichier invalide.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      handleValidateText(content);
    } catch {
      setImportError('Impossible de lire le fichier sélectionné.');
      setPreview(null);
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!preview) return;
    onApplyImport(preview.payload, { includeTimers });
    setImportSuccess('Configuration importée et appliquée avec succès.');
    setImportError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-modal-title"
        data-testid="backup-modal"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg border border-blue-200 bg-blue-50 p-2 text-blue-600 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-400">
              <FileJson aria-hidden="true" className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="backup-modal-title"
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Sauvegarde &amp; Import de configuration
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Exportez vos horloges, fuseaux comparés, notes calendrier, minuteurs et préférences en JSON pour les restaurer sur un autre navigateur.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre de sauvegarde"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {/* Section 1: Export */}
        <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. Exporter la configuration actuelle
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {currentBackup.preferences.pinnedSlugs.length} horloge(s) ·{' '}
                {currentBackup.preferences.comparatorTargets.length} fuseau(x) comparé(s) ·{' '}
                {currentBackup.calendarNotes.length} note(s) ·{' '}
                {currentBackup.timers.length} minuteur(s) ·{' '}
                {currentBackup.stopwatches.length} chrono(s)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="backup-copy-btn"
                onClick={handleCopyBackup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copied ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                {copied ? 'JSON copié' : 'Copier le JSON'}
              </button>

              <button
                type="button"
                data-testid="backup-download-btn"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                Télécharger (.json)
              </button>
            </div>
          </div>
        </div>

        {/* Section 2: Import */}
        <div className="mt-5 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Importer une sauvegarde JSON
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
              <Upload aria-hidden="true" className="h-3.5 w-3.5" />
              Choisir un fichier .json
              <input
                type="file"
                accept=".json,application/json"
                data-testid="backup-file-input"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <label
              htmlFor="backup-import-textarea"
              className="block text-xs text-slate-500 dark:text-slate-400"
            >
              Ou collez directement le contenu JSON ci-dessous pour vérifier l’aperçu avant application :
            </label>
            <textarea
              id="backup-import-textarea"
              data-testid="backup-import-textarea"
              rows={5}
              value={rawImportText}
              onChange={(e) => handleValidateText(e.target.value)}
              placeholder='{ "schema": "apitime-backup/v1", "preferences": { ... } }'
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-sky-400"
            />
          </div>

          {importError && (
            <div
              role="alert"
              data-testid="backup-import-error"
              className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
            >
              <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{importError}</span>
            </div>
          )}

          {importSuccess && (
            <div
              role="status"
              data-testid="backup-import-success"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{importSuccess}</span>
            </div>
          )}

          {preview && (
            <div
              data-testid="backup-import-preview"
              className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-sky-900/60 dark:bg-sky-950/20"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Aperçu valide ({preview.payload.schema})
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-3 dark:text-slate-300">
                <div>Horloges : {preview.summary.pinnedCount}</div>
                <div>Fuseaux comparés : {preview.summary.comparatorCount}</div>
                <div>Pays fériés : {preview.summary.holidayCountry}</div>
                <div>Notes calendrier : {preview.summary.notesCount}</div>
                <div>Minuteurs : {preview.summary.timersCount}</div>
                <div>Chronomètres : {preview.summary.stopwatchesCount}</div>
              </div>

              <div className="flex flex-col gap-3 border-t border-blue-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-sky-900/50">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeTimers}
                    onChange={(e) => setIncludeTimers(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Restaurer aussi les minuteurs et chronomètres
                </label>

                <button
                  type="button"
                  data-testid="backup-apply-btn"
                  onClick={handleConfirmImport}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  <Check aria-hidden="true" className="h-3.5 w-3.5" />
                  Appliquer l’import
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
