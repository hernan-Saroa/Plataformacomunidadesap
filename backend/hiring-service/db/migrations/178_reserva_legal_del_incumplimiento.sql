-- ============================================================================
-- 178 · Reserva legal del incumplimiento: su permiso es siempre expreso
--
-- BUG-GC-SEG-01 de EFDS-1182 (QA, 24/12/2026). Desde esta entrega «todo el
-- módulo» deja de cubrir INC.1 (reporte) e INC.2 (trámite sancionatorio): quien
-- los trabaje necesita la casilla propia en Permisos por etapa.
--
-- Para que el trámite no se quede sin quien lo lleve, a los roles que hoy
-- editan, aprueban o deciden en todo el módulo, o que ya trabajan el INC.2, se
-- les escribe expreso lo que «todo el módulo» les daba. A los que solo VEN todo el módulo no: ese es el acceso que QA
-- reportó. Si alguno debe consultar los casos, se le marca en la pantalla.
--
-- Se mira cualquier fila, también las apagadas: si alguien le quita después el
-- permiso a un rol, reaplicar la migración no se lo devuelve. Idempotente.
-- ============================================================================

BEGIN;

INSERT INTO hiring.alcances_permiso (rol_id, accion, tramite, confirmado, created_by)
SELECT a.rol_id, a.accion, t.tramite, true, 'migracion-178'
  FROM hiring.alcances_permiso a
 CROSS JOIN (VALUES ('INC.1'), ('INC.2')) AS t(tramite)
 WHERE a.activo
   AND a.etapa IS NULL AND a.numeral IS NULL AND a.tramite IS NULL
   AND EXISTS (
     SELECT 1 FROM hiring.alcances_permiso b
      WHERE b.rol_id = a.rol_id AND b.activo AND b.accion <> 'ver'
        AND (b.tramite = 'INC.2'
             OR (b.etapa IS NULL AND b.numeral IS NULL AND b.tramite IS NULL)))
   AND NOT EXISTS (
     SELECT 1 FROM hiring.alcances_permiso c
      WHERE c.rol_id = a.rol_id AND c.accion = a.accion AND c.tramite = t.tramite);

COMMIT;
