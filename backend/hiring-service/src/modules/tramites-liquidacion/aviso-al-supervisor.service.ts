import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';

import { Campana } from '../notificaciones/campana';
import { avisoQueToca } from './aviso-al-supervisor';
import { claseDelContrato, finDelPlazo } from './reglas';

/** Lo que rige si la 158 no está aplicada. */
const POR_DEFECTO = { meses_aviso_liquidacion: 1, meses_fin_aviso_liquidacion: 30, hora_aviso: 7 };

export interface ContratoPorLiquidar {
  contratoId: string;
  numero: string;
  radicado: string;
  causal: string | null;
  modalidad: string | null;
  contratistaTipo: string | null;
  contratistaNombre: string | null;
  fechaInicio: string | null;
  plazoDias: number | null;
  plazoFechaFin: string | null;
  terminacionAnticipada: string | null;
  supervisor: string | null;
  email: string | null;
}

/**
 * El recordatorio al supervisor para que inicie la liquidación (158, Nota 2
 * del documento de flujos): el día de la terminación y luego cada mes
 * (AJUSTE-007 de QA, 172), mientras la
 * liquidación proceda y nadie la haya radicado.
 *
 * El supervisor no tiene cuenta en la plataforma (136): le llega por correo,
 * al que quedó registrado en la 8.2.
 */
@Injectable()
export class AvisoAlSupervisorService {
  private readonly logger = new Logger(AvisoAlSupervisorService.name);
  private readonly campana: Campana;

  constructor(private readonly dataSource: DataSource) {
    this.campana = new Campana(dataSource, this.logger);
  }

  /** Corre cada hora y avisa a la hora del aviso diario de Alertas. */
  @Cron('5 * * * *', { name: 'contratacion-aviso-liquidacion-supervisor', timeZone: 'America/Bogota' })
  async alaHora(): Promise<void> {
    try {
      const { hora_aviso } = await this.parametros();
      const hora =
        Number(new Date().toLocaleString('en-US', { timeZone: 'America/Bogota', hour: 'numeric', hour12: false })) % 24;
      if (hora !== hora_aviso) return;
      const r = await this.avisar();
      this.logger.log(`Aviso de liquidación al supervisor: ${r.enviados} enviados, ${r.sinCorreo} sin correo del supervisor`);
    } catch (error: any) {
      // Mañana vuelve a intentarlo; tumbar el planificador apagaría los demás avisos.
      this.logger.error(`No se pudieron enviar los avisos de liquidación: ${error.message}`);
    }
  }

  /** Manda los avisos que tocan hoy. */
  async avisar(hoy = this.hoy()): Promise<{ enviados: number; sinCorreo: number; detalle: { contrato: string; numero: number }[] }> {
    const { meses_aviso_liquidacion: cada, meses_fin_aviso_liquidacion: hasta } = await this.parametros();
    const contratos = await this.porLiquidar();
    const yaAvisados: { contrato_id: string; numero: number }[] = contratos.length
      ? await this.dataSource.query(
          `SELECT contrato_id::text, numero FROM hiring.avisos_liquidacion_supervisor WHERE contrato_id = ANY($1::uuid[])`,
          [contratos.map((c) => c.contratoId)],
        )
      : [];

    let enviados = 0;
    let sinCorreo = 0;
    const detalle: { contrato: string; numero: number }[] = [];
    for (const c of contratos) {
      // Los PSPAG se cierran, no se liquidan (151).
      if (claseDelContrato(c.causal, c.contratistaTipo, c.modalidad) !== 'LIQUIDACION') continue;
      const termino = c.terminacionAnticipada ?? finDelPlazo(c.fechaInicio, c.plazoDias, c.plazoFechaFin);
      if (!termino) continue;
      const aviso = avisoQueToca(termino, hoy, cada, hasta);
      if (!aviso || yaAvisados.some((y) => y.contrato_id === c.contratoId && Number(y.numero) === aviso.numero)) continue;
      if (!c.email) {
        sinCorreo++;
        continue;
      }

      const salio = await this.campana.correoConAdjuntos(
        c.email,
        { titulo: `Recordatorio: liquidación del contrato ${c.numero}`, mensaje: mensajeDelAviso(c, termino, aviso.numero * cada, hasta) },
        [],
        'contratacion_aviso_liquidacion_supervisor',
      );
      if (!salio) continue;
      await this.dataSource.query(
        `INSERT INTO hiring.avisos_liquidacion_supervisor (contrato_id, numero, termino, para)
         VALUES ($1, $2, $3, $4) ON CONFLICT (contrato_id, numero) DO NOTHING`,
        [c.contratoId, aviso.numero, termino, c.email],
      );
      enviados++;
      detalle.push({ contrato: c.numero, numero: aviso.numero });
    }
    return { enviados, sinCorreo, detalle };
  }

  /**
   * Los contratos que ya terminaron o pueden haber terminado —el plazo vence
   * sin que el estado cambie— y no tienen liquidación radicada.
   */
  private porLiquidar(): Promise<ContratoPorLiquidar[]> {
    return this.dataSource.query(
      `SELECT c.id::text AS "contratoId", c.numero, p.radicado, p.causal, p.modalidad,
              c.contratista_tipo AS "contratistaTipo", c.contratista_nombre AS "contratistaNombre",
              to_char(ai.fecha_inicio, 'YYYY-MM-DD') AS "fechaInicio", c.plazo_dias AS "plazoDias",
              to_char(c.plazo_fecha_fin, 'YYYY-MM-DD') AS "plazoFechaFin",
              to_char(m.terminacion_el, 'YYYY-MM-DD') AS "terminacionAnticipada",
              s.nombre AS supervisor, s.email
         FROM hiring.contratos c
         JOIN hiring.procesos p ON p.id = c.proceso_id
         LEFT JOIN hiring.actas_inicio ai ON ai.contrato_id = c.id
         LEFT JOIN LATERAL (
           SELECT terminacion_el FROM hiring.modificaciones_contrato
            WHERE contrato_id = c.id AND tipo = 'TERMINACION_ANTICIPADA' AND estado = 'APROBADA'
            ORDER BY terminacion_el DESC LIMIT 1
         ) m ON true
         LEFT JOIN LATERAL (
           SELECT nombre, email FROM hiring.supervisiones_contrato
            WHERE contrato_id = c.id AND estado = 'VIGENTE'
            ORDER BY created_at DESC LIMIT 1
         ) s ON true
        WHERE c.estado IN ('EJECUCION', 'TERMINADO')
          AND NOT EXISTS (
            SELECT 1 FROM hiring.tramites_liquidacion t
             WHERE t.contrato_id = c.id AND t.estado NOT IN ('DESISTIDA', 'NO_VALIDA'))`,
    );
  }

  private async parametros(): Promise<typeof POR_DEFECTO> {
    try {
      const filas: { clave: string; valor: number }[] = await this.dataSource.query(
        `SELECT clave, valor FROM hiring.parametros_alerta WHERE clave = ANY($1::text[])`,
        [Object.keys(POR_DEFECTO)],
      );
      return { ...POR_DEFECTO, ...Object.fromEntries(filas.map((f) => [f.clave, Number(f.valor)])) };
    } catch {
      return POR_DEFECTO;
    }
  }

  private hoy() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  }
}

/** El correo, en palabras del área. */
export function mensajeDelAviso(c: Pick<ContratoPorLiquidar, 'numero' | 'radicado' | 'contratistaNombre' | 'supervisor'>, termino: string, meses: number, hasta: number) {
  const [a, m, d] = termino.split('-');
  // El del día de la terminación (AJUSTE-007): todavía no hay demora que contar.
  if (meses === 0) {
    return (
      `${c.supervisor ? `${c.supervisor}: ` : ''}el plazo de ejecución del contrato ${c.numero} (proceso ${c.radicado})` +
      `${c.contratistaNombre ? ` con ${c.contratistaNombre}` : ''} terminó el ${d}/${m}/${a}. Como supervisor, radique ` +
      'los soportes para iniciar el trámite de liquidación: de común acuerdo se liquida dentro de los cuatro meses ' +
      `siguientes a la terminación, y la entidad conserva la facultad de hacerlo hasta ${hasta} meses después. ` +
      'Se le seguirá recordando mientras no se radique.'
    );
  }
  return (
    `${c.supervisor ? `${c.supervisor}: ` : ''}el contrato ${c.numero} (proceso ${c.radicado})` +
    `${c.contratistaNombre ? ` con ${c.contratistaNombre}` : ''} terminó el ${d}/${m}/${a} y lleva ${meses} ${meses === 1 ? 'mes' : 'meses'} sin que se haya ` +
    'radicado su liquidación. Como supervisor, inicie el trámite de liquidación con el área técnica: de común acuerdo ' +
    'se liquida dentro de los cuatro meses siguientes a la terminación, y la entidad conserva la facultad de hacerlo ' +
    `hasta ${hasta} meses después. Si la liquidación ya se adelanta por fuera de la plataforma, ignore este mensaje.`
  );
}
