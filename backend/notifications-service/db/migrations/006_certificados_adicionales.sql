INSERT INTO notifications.evento_notificacion (clave, codigo_modulo, nombre, descripcion, obligatorio, envia_correo)
VALUES
  ('certificados_adicional_radicada','certificados-laborales','Certificado adicional solicitado','Confirma la recepción y el número de radicado al solicitante.',false,true),
  ('certificados_adicional_gestores','certificados-laborales','Nuevo certificado por gestionar','Avisa a quienes gestionan certificados adicionales.',false,true),
  ('certificados_adicional_aprobada','certificados-laborales','Certificado adicional aprobado','Envía el PDF aprobado al solicitante.',false,true),
  ('certificados_adicional_rechazada','certificados-laborales','Solicitud adicional rechazada','Informa al solicitante el motivo del rechazo.',false,true)
ON CONFLICT (codigo_modulo, clave) DO NOTHING;
