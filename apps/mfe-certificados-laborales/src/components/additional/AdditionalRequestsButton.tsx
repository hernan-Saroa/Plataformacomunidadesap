import { useCallback, useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { useCorrectionAutoRefresh } from '../../hooks/useCorrectionAutoRefresh';
import { additionalApi } from './api';
import './additional.css';

export function AdditionalRequestsButton({ onClick }: { onClick: () => void }) {
  const [counts, setCounts] = useState<Awaited<ReturnType<typeof additionalApi.openCounts>>>();
  const [syncFailed, setSyncFailed] = useState(false);

  const refresh = useCallback(async (isCurrent: () => boolean) => {
    try {
      const result = await additionalApi.openCounts();
      if (!isCurrent()) return;
      setCounts(result);
      setSyncFailed(false);
    } catch {
      if (isCurrent()) setSyncFailed(true);
    }
  }, []);
  useCorrectionAutoRefresh(refresh);

  const total = counts && counts.pending + counts.in_review;
  const description = counts
    ? `${counts.pending} pendiente${counts.pending === 1 ? '' : 's'} y ${counts.in_review} en revisión.${
        syncFailed ? ' Último conteo disponible. Reintentando actualizar.' : ''
      }`
    : syncFailed
      ? 'No se pudo consultar el total. Reintentando automáticamente.'
      : 'Consultando solicitudes sin finalizar…';

  return (
    <button
      type="button"
      className="additional-entry"
      data-pending={!!total}
      data-sync-failed={syncFailed}
      title={description}
      onClick={onClick}
    >
      <FilePlus2 size={17} aria-hidden="true" />
      Certificados adicionales
      <span className="additional-entry__count" aria-hidden="true">
        {total ?? (syncFailed ? '—' : '…')}
      </span>
      <span className="sr-only" role="status" aria-atomic="true">{description}</span>
    </button>
  );
}
