-- ============================================================
-- Migración 699: aviso "Informe ejecutivo aprobado" (EFDS-2521)
-- ============================================================
-- Cuando el Jefe OCI sube y aprueba el Informe Ejecutivo se avisa, con el
-- archivo adjunto, a los Jefes OCIG y a los roles que el administrador agregue
-- en Configuraciones > Notificaciones (por ejemplo, el Director Nacional).
-- Si el evento ya está configurado no se modifica: manda lo que dejó el
-- administrador.
-- ============================================================

INSERT INTO control_interno.preferencia_notificacion (usuario_id, tipos_notificacion)
VALUES ('GLOBAL_CONFIG', '{}'::jsonb)
ON CONFLICT (usuario_id) DO NOTHING;

UPDATE control_interno.preferencia_notificacion
SET tipos_notificacion = jsonb_build_object(
      'EVT-AUD-INF-EJECUTIVO', jsonb_build_object(
        'activo', true,
        'sistema', true,
        'email', true,
        'categoria', 'Auditorías',
        'nombre', 'Informe ejecutivo aprobado',
        'descripcion', 'Avisa a los Jefes OCIG, con el informe adjunto, cuando el Jefe OCI aprueba el Informe Ejecutivo. Agregue aquí los demás destinatarios, como el Director Nacional.',
        'roles', '[]'::jsonb
      )
    ) || COALESCE(tipos_notificacion, '{}'::jsonb)
WHERE usuario_id = 'GLOBAL_CONFIG';
