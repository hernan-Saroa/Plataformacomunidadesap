import { CheckCircle2, Clock } from 'lucide-react';
import { fechaHoraFirma, type DatosFormalizacion } from './services/firmaAuditadoPlan';

/** Estado de la firma del auditado en el resumen del plan (EFDS-1638). */
export function EstadoFirmaAuditado({ plan }: { plan: DatosFormalizacion }) {
  const { firmaAuditado: firma } = plan;

  if (firma) {
    return (
      <div
        data-testid="firma-auditado-firmada"
        className="flex items-start gap-3 p-4 rounded-xl bg-green-50 border border-green-200"
      >
        <CheckCircle2 className="w-5 h-5 text-green-700 flex-shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="text-sm font-medium text-green-700">Plan firmado por el auditado</div>
          <div className="text-sm text-gray-700 mt-1">
            {[firma.nombre, firma.cargo].filter(Boolean).join(' · ')} — {fechaHoraFirma(firma.fechaFirma)}
          </div>
          <div className="text-xs text-gray-600 mt-1">
            {firma.correo} · Código de verificación {firma.codigoVerificacion}
          </div>
        </div>
      </div>
    );
  }

  if (!plan.pendienteFirmaAuditado) return null;

  return (
    <div
      data-testid="firma-auditado-pendiente"
      className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-300"
    >
      <Clock className="w-5 h-5 text-amber-800 flex-shrink-0 mt-0.5" />
      <div>
        <div className="text-sm font-medium text-amber-900">Pendiente de firma del auditado</div>
        <div className="text-xs text-amber-800 mt-1">
          {plan.responsableArea || 'El responsable del área auditada'} debe firmar el plan desde su portal, en Mis
          auditorías. La ejecución de las acciones puede continuar.
        </div>
      </div>
    </div>
  );
}
