import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { dibujarEncabezadoInstitucional, dibujarPieInstitucional } from './pdfESAPHeader';
import { filasFormalizacion } from './firmaAuditadoPlan';
import type { PlanMejoramientoDetalle } from './usePlanMejoramientoDetalle';

const ESTADOS: Record<string, string> = {
  BORRADOR: 'Borrador',
  REVISION: 'En revisión',
  FORMULACION: 'Formulación',
  APROBACION: 'Aprobado',
  EN_EJECUCION: 'En ejecución',
  EN_SEGUIMIENTO: 'En seguimiento',
  CUMPLIDO: 'Cumplido',
  RECHAZADO: 'Rechazado',
  VENCIDO: 'Vencido',
};

/**
 * Plan de Mejoramiento en PDF. Es el mismo documento para la OCI y para el
 * auditado, con la aprobación de la OCI y la firma del auditado (EFDS-1638).
 */
export function crearPlanMejoramientoPDF(plan: PlanMejoramientoDetalle): jsPDF {
  // Crear documento PDF
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;

  // Header institucional
  const alturaEncabezado = dibujarEncabezadoInstitucional(doc, {
    codigo: plan.codigo || 'PM-2026',
    version: 1,
    fecha: new Date().toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }),
    titulo: 'PLAN DE MEJORAMIENTO',
    proceso: 'EVALUACIÓN CONTROL Y MEJORA'
  });

  let currentY = alturaEncabezado + 5;

  // Título del plan
  doc.setTextColor(0, 61, 165);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(plan.nombre, pageWidth / 2, currentY, { align: 'center' });
  currentY += 10;

  // Información General
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('INFORMACIÓN GENERAL', margin, currentY);
  currentY += 6;

  const infoData = [
    ['Código', plan.codigo],
    ['Área Responsable', plan.area || '-'],
    ['Responsable General', plan.responsableGeneral || '-'],
    ['Auditoría Origen', plan.auditoria || '-'],
    ['Estado', ESTADOS[plan.estado] || plan.estado],
    ['Fecha Creación', plan.fechaCreacion],
    ['Fecha Vencimiento', plan.fechaVencimiento],
    ['Progreso Global', `${plan.progresoGlobal}%`]
  ];

  autoTable(doc, {
    startY: currentY,
    head: [],
    body: infoData,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 45, fillColor: [240, 240, 240] },
      1: { cellWidth: 'auto' }
    },
    margin: { left: margin, right: margin, bottom: 25 }
  });

  currentY = (doc as any).lastAutoTable.finalY + 10;

  // Hallazgos
  if (plan.hallazgos.length > 0) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 61, 165);
    doc.text('HALLAZGOS', margin, currentY);
    currentY += 6;

    const hallazgosData = plan.hallazgos.map((h, idx) => [
      (idx + 1).toString(),
      h.codigo,
      h.descripcion,
      h.criticidad,
      h.responsable,
      `${h.progreso}%`
    ]);

    autoTable(doc, {
      startY: currentY,
      head: [['#', 'Código', 'Descripción', 'Criticidad', 'Responsable', 'Avance']],
      body: hallazgosData,
      theme: 'striped',
      headStyles: {
        fillColor: [0, 61, 165],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8
      },
      styles: { fontSize: 7, cellPadding: 2 },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 20 },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 35 },
        5: { cellWidth: 15, halign: 'center' }
      },
      margin: { left: margin, right: margin, bottom: 25 }
    });

    currentY = (doc as any).lastAutoTable.finalY + 10;
  }

  // Verificar si necesita nueva página
  if (currentY > pageHeight - 60) {
    doc.addPage();
    currentY = margin + 10;
  }

  // Acciones Correctivas
  if (plan.acciones.length > 0) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 61, 165);
    doc.text('ACCIONES CORRECTIVAS', margin, currentY);
    currentY += 6;

    const accionesData = plan.acciones.map((a, idx) => {
      const estadoLabel = a.estado === 'COMPLETADA' ? 'Completada' :
                          a.estado === 'EN_EJECUCION' ? 'En Ejecución' :
                          a.estado === 'VENCIDA' ? 'Vencida' : 'Pendiente';
      return [
        (idx + 1).toString(),
        a.descripcion,
        a.responsable,
        a.fechaInicio,
        a.fechaVencimiento,
        estadoLabel,
        `${a.progreso}%`
      ];
    });

    autoTable(doc, {
      startY: currentY,
      head: [['#', 'Descripción', 'Responsable', 'Inicio', 'Vencimiento', 'Estado', 'Avance']],
      body: accionesData,
      theme: 'striped',
      headStyles: {
        fillColor: [0, 61, 165],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8
      },
      styles: { fontSize: 7, cellPadding: 2 },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 30 },
        3: { cellWidth: 20 },
        4: { cellWidth: 24 },
        5: { cellWidth: 22, halign: 'center' },
        6: { cellWidth: 15, halign: 'center' }
      },
      margin: { left: margin, right: margin, bottom: 25 }
    });

    currentY = (doc as any).lastAutoTable.finalY + 10;
  }

  // Resumen de avance
  if (currentY > pageHeight - 50) {
    doc.addPage();
    currentY = margin + 10;
  }

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 61, 165);
  doc.text('RESUMEN DE AVANCE', margin, currentY);
  currentY += 6;

  const completadas = plan.acciones.filter(a => a.estado === 'COMPLETADA').length;
  const enEjecucion = plan.acciones.filter(a => a.estado === 'EN_EJECUCION').length;
  const pendientes = plan.acciones.filter(a => a.estado === 'PENDIENTE').length;
  const vencidas = plan.acciones.filter(a => a.estado === 'VENCIDA').length;

  const resumenData = [
    ['Total Hallazgos', plan.hallazgos.length.toString()],
    ['Total Acciones', plan.acciones.length.toString()],
    ['Acciones Completadas', completadas.toString()],
    ['Acciones En Ejecución', enEjecucion.toString()],
    ['Acciones Pendientes', pendientes.toString()],
    ['Acciones Vencidas', vencidas.toString()],
    ['Progreso Global', `${plan.progresoGlobal}%`]
  ];

  autoTable(doc, {
    startY: currentY,
    head: [],
    body: resumenData,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 50, fillColor: [240, 240, 240] },
      1: { cellWidth: 30, halign: 'center' }
    },
    margin: { left: margin, right: margin, bottom: 25 }
  });

  currentY = (doc as any).lastAutoTable.finalY + 10;

  // Observaciones
  if (plan.observaciones) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 61, 165);
    doc.text('OBSERVACIONES', margin, currentY);
    currentY += 6;

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(9);
    const observacionesLines = doc.splitTextToSize(plan.observaciones, pageWidth - margin * 2);
    doc.text(observacionesLines, margin, currentY);
    currentY += observacionesLines.length * 4 + 8;
  }

  // Formalización: aprobación de la OCI y firma del auditado (EFDS-1638)
  const formalizacion = filasFormalizacion(plan);
  if (formalizacion.length > 0) {
    if (currentY > pageHeight - 95) {
      doc.addPage();
      currentY = margin + 10;
    }
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 61, 165);
    doc.text('FORMALIZACIÓN DEL PLAN', margin, currentY);
    currentY += 6;
    autoTable(doc, {
      startY: currentY,
      head: [],
      body: formalizacion,
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3, overflow: 'linebreak' },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 50, fillColor: [240, 240, 240] },
        1: { cellWidth: 'auto' },
      },
      rowPageBreak: 'avoid',
      margin: { left: margin, right: margin, bottom: 25 },
    });
  }

  // Footer institucional en todas las páginas
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    dibujarPieInstitucional(doc, i, true);
  }

  return doc;
}

/** Descarga el PDF y devuelve el nombre del archivo. */
export function descargarPlanMejoramientoPDF(plan: PlanMejoramientoDetalle): string {
  const nombreArchivo = `Plan-Mejoramiento-${plan.codigo}-${new Date().toISOString().split('T')[0]}.pdf`;
  crearPlanMejoramientoPDF(plan).save(nombreArchivo);
  return nombreArchivo;
}
