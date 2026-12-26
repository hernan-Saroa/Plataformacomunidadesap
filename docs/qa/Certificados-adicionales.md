# Certificados adicionales

## Puesta en marcha

1. Aplicar `db/migrations/697_additional_certificate_requests.sql` en la base con los esquemas `auth` y `certification`. Crea el permiso `certificados-laborales.additional.manage` y lo asigna inicialmente a `ADMIN` y `SUPER_ADMIN`. A continuación aplicar `db/migrations/698_additional_certificate_qr.sql` en la misma base, antes de actualizar el servicio. Añade el identificador de verificación, la fecha de emisión y el registro de consultas. Los certificados anteriores conservan su PDF y siguen sin QR.
2. Aplicar `backend/notifications-service/db/migrations/006_certificados_adicionales.sql` en la base de notificaciones. Registrar los cuatro avisos antes de probar los envíos. Las tres migraciones se pueden repetir.
3. Desplegar `auth-service`, `api-gateway`, `certification-service`, `shell`, `mfe-gestion-personas` y `mfe-certificados-laborales`. Ambos trámites comparten el transporte de correo y el navegador para generar PDF.
4. En el editor de roles, activar **Certificados Laborales → Gestionar certificados adicionales** para los coordinadores autorizados. Comprobar el acceso al módulo y renovar la sesión. Gestionar correcciones por sí solo no habilita esta bandeja.
5. Solo se comparten el logo y la tipografía institucionales. Cada solicitud adicional tiene su propio título, firmante, cargo e imagen de firma. Los borradores anteriores sin datos de firma se abren con esos campos vacíos. Los PDF ya emitidos se conservan.

En DEV, QA, PRE y producción, Compose configura `ADDITIONAL_CERTIFICATES_EMAIL_SAFE_MODE=false`. El código, el acuse y la decisión se dirigen al correo registrado. El aviso de gestión se dirige a quienes tienen el permiso. Para entrega real, Notificaciones necesita un proveedor configurado, `MAIL_TEST_INBOX` vacío y los avisos habilitados sin desvíos. Ejecutar `node scripts/verify-mail-env.cjs` para verificar la configuración de Compose con valores de prueba. La variable `CERTIFICATION_EMAIL_SAFE_MODE` conserva su efecto sobre el flujo laboral y sirve de valor predeterminado si falta la opción de adicionales.

## Prueba local de aislamiento

Para probar el envío desde el portal sin Docker, sigue la [configuración de Mailpit](../../DEPLOY_LOCAL_NO_DOCKER.md#correo-de-prueba-con-mailpit). Busca el asunto «[LOCAL] Código de validación · Certificados adicionales ESAP» en [la bandeja de pruebas](http://127.0.0.1:8025/). El código laboral y el adicional tienen asuntos distintos.

En el entorno local de Windows, añadir `APP_ENV=local` y `ADDITIONAL_CERTIFICATES_LOCAL_OTP=123456` al archivo privado `backend/certification-service/.env`. Mantener el modo seguro y la base de datos local. Con ambos servicios en `NODE_ENV=development`, solicitar un código nuevo desde el portal mediante el gateway local. El código fijo solo se genera para las solicitudes adicionales en esta configuración. Los contenedores con `NODE_ENV=production` y el trámite laboral conservan códigos aleatorios. Los códigos anteriores siguen vinculados a su solicitud original.

Desde `backend/certification-service`, ejecutar `npm run build` y luego `node --env-file=.env test/certificate-flows.local.cjs`. La prueba usa PostgreSQL en `127.0.0.1` con las migraciones aplicadas y necesita Chrome o Chromium para generar los PDF. Crea copias temporales de la estructura de las tablas, usa datos ficticios, simula el correo y desactiva la consulta externa a Oracle durante la prueba.

La prueba alterna ambos trámites para una misma cédula y compara las filas antes y después de cada operación. Verifica el código laboral pendiente, los borradores, la corrección, los reenvíos, el rechazo, la consulta por QR, la inclusión del salario y los consecutivos. Al terminar revierte la transacción y cierra la conexión.

## Edición y revisión

1. En **Certificados adicionales**, abre **Gestionar** y pulsa **Ver solicitud** para consultar el requerimiento completo. Elige una plantilla y adapta el título y el texto. Cambiar o restablecer la plantilla conserva la información solicitada y pide confirmación si vas a reemplazar texto personalizado.
2. Coloca el cursor en **Título institucional**, **Título del certificado** o **Texto del certificado** y selecciona **Insertar variable**. El azul identifica datos automáticos, el violeta identifica `[DETALLE]` y el rojo señala variables desconocidas. Escribe los datos verificados en **Información solicitada** para completar `[DETALLE]`. El PDF conserva el formato del texto sin los colores de ayuda.
3. Selecciona texto para aplicar negrita, cursiva o subrayado. Las viñetas se aplican a las líneas seleccionadas. El tamaño, la alineación y el interlineado afectan a todo el cuerpo. Usa **Ctrl+Z** y **Ctrl+Y** para deshacer y rehacer antes de guardar.
4. Pulsa **Guardar borrador** o **Ctrl+S**. Puedes guardar con variables pendientes. En **Historial**, recupera una versión anterior y comprueba que conserva el formato. La recuperación queda en el editor hasta que guardes o apruebes. Si otro gestor guardó primero, copia los cambios que necesites conservar antes de cargar la última versión.
5. Abre **Vista previa del PDF** sin editar ni guardar la plantilla. Comprueba que el borrador muestra la marca de agua y que un `[DETALLE]` vacío aparece como «Información pendiente». Pulsa los avisos de la vista en vivo para completar los campos antes de aprobar.
6. En **Aprobar y enviar**, revisa el radicado, el destinatario y el contenido del PDF. Despliega **Membrete y verificación** para comprobar encabezado, pie y QR. El correo debe incluir el radicado y el PDF aprobado. Descarga el archivo guardado y compáralo con el adjunto. El reenvío usa este mismo archivo.
7. En **Rechazar y notificar**, escribe el motivo que recibirá la persona solicitante. Se requieren de 10 a 2000 caracteres, sin contar los espacios al principio y al final. Comprueba el motivo en el historial y en el mensaje recibido, sin PDF. El reenvío conserva la explicación original.
8. **Correo enviado** indica que Notificaciones confirmó el envío al proveedor. En caso de error o de envío omitido, revisa el estado y la configuración antes de pulsar **Reenviar correo**. En local usa Mailpit y conserva el modo seguro.

### Membrete y trazabilidad

- Edita el **Título institucional** que va encima de **HACE CONSTAR**. Admite saltos de línea y hasta 300 caracteres. Déjalo vacío para ocultarlo o pulsa **Restablecer título institucional** para volver al valor de la plantilla.
- Abre **Encabezado y pie de página**. Elige imágenes PNG o JPG de hasta 5 MB. Para el ancho máximo se recomiendan **1344 × 200 px** en el encabezado y **538 × 220 px** en el pie. El editor recalcula la recomendación según el ancho elegido y conserva las proporciones. El encabezado admite distintas alineaciones en la primera página.
- Edita **Texto del pie de página** hasta un máximo de siete líneas con 52 caracteres por línea. Vacía el campo para ocultar el texto o restablécelo para volver al contacto institucional. Comprueba que el contacto queda a la izquierda y la imagen en la esquina inferior derecha del área imprimible de la última hoja, sobre la numeración. Cambiar u ocultar la imagen conserva el texto.
- Compara el PDF de una y varias páginas con y sin imagen de pie. El cuerpo, la firma y el número de páginas deben coincidir.
- Guarda dos versiones, cambia el ancho de una imagen y abre **Historial**. Expande **Ver versión** y comprueba la fecha, el responsable, los textos y el membrete personalizado. Al recuperar una versión anterior, revisa la vista previa y guarda para registrar una nueva versión.
- El historial registra radicación, avisos, guardados, decisiones, reenvíos y resultados de envío. El texto en edición y la vista previa no generan versiones. La descarga y el reenvío usan el PDF emitido.

El formato y el membrete personalizado se guardan en los campos JSON de cada solicitud y su historial. Los borradores anteriores siguen disponibles. La verificación pública requiere la migración 698.

### Verificación opcional por QR

1. Configura `ADDITIONAL_CERTIFICATES_PUBLIC_ORIGINS` con los orígenes autorizados del portal, separados por comas, con protocolo y puerto si corresponde. Conserva la cabecera `Origin` del navegador en el proxy. El enlace usa el origen del gestor al aprobar. En ausencia de la cabecera se usa el primer origen configurado. Un origen no autorizado bloquea la emisión con QR. Comprueba que el portal sirve la ruta `/verificar-certificado-adicional` al abrirla directamente. Un teléfono externo no puede acceder al localhost del equipo.
2. Activa **Incluir QR de verificación** como único cambio, incluso con el detalle pendiente. En **Ubicar QR en el PDF**, elige la última hoja o una página concreta. Pulsa sobre la hoja, arrastra el código o usa las flechas y los controles de posición y tamaño. Pulsa **Aplicar posición**. El QR queda sobre el contenido. Al completar el texto revisa que no tape datos o firma. Si desaparece la página elegida, vuelve a ubicarlo.
3. En **Mostrar guías**, comprueba los contornos del texto, las imágenes y la firma. El recuadro del QR incluye 36 pt debajo del código para «Escanee el código QR para verificar el certificado». Prueba los tamaños de 64, 90 y 120 pt en los bordes de la página. Comprueba que el aviso aparece incluso cuando solo la leyenda cubre una guía. Puedes aplicar la posición aunque haya un aviso. Al abrir un borrador anterior revisa la ubicación, ya que el porcentaje vertical se aplica al espacio disponible para el bloque completo.
4. Comprueba que el PDF se muestra sin las guías y que el QR de la vista previa solo indica que es un borrador. Guarda el borrador, recarga y revisa la posición. Al aprobar se genera el enlace definitivo. El reenvío conserva el código y el archivo originales.
5. Escanea el QR emitido. La vista pública muestra el radicado y la fecha para contrastarlos con el certificado. Confirma la emisión registrada. No valida la integridad del archivo. Comprueba que un enlace inválido no muestre datos ni sume consultas.
6. Abre **Certificados adicionales**, busca el radicado y revisa el total y la última consulta. En el detalle pulsa **Actualizar consultas** para ver fechas y horas de Colombia en **Consultas del QR**. Se cuentan consultas válidas, incluidas las repetidas, sin identificar personas. Prueba otro radicado para verificar el aislamiento.

## Prueba funcional

- Abrir `/solicitar-certificado-laboral`, pulsar **Iniciar solicitud** en **¿Necesitas otro tipo de certificado?** y completar los datos de una persona activa con cédula de ciudadanía. Confirmar que solo admite certificados y que el cliente no permite definir el destinatario.
- Solicitar el código y comprobar la recepción. El plazo es de 15 minutos, con cinco intentos y una espera de un minuto entre solicitudes de código. Verificar que un código laboral y uno adicional pueden coexistir y que cada uno solo funciona en su trámite.
- Radicar, guardar el número que empieza por `AD-` y comprobar el acuse y la alerta al gestor. Verificar que el radicado aparece únicamente en **Certificados adicionales**.
- Buscar por radicado o documento, guardar un borrador y comprobar el cambio a **En revisión**. Volver a entrar y revisar el historial. En dos sesiones, intentar decidir sobre la misma versión y confirmar que la segunda acción se bloquea.
- En **Firma y datos del firmante**, escribir nombre y cargo, cargar una imagen de prueba y ajustar tamaño y alineación. Revisar la vista previa y las guías del QR. Guardar, volver a entrar, quitar la imagen y comprobar que el texto permanece. Recuperar la versión anterior y comprobar los tres datos. Abrir otra solicitud y confirmar que la firma no se comparte. Sin imagen o sin nombre, la confirmación avisa antes de emitir.
- Completar `[DETALLE]` y revisar la vista previa. Una variable desconocida o sin valor debe impedir la emisión. Aprobar y verificar el PDF adjunto, el número propio, el texto, el membrete y la firma de la solicitud. Estos documentos no se registran en el validador QR laboral.
- Rechazar otra solicitud con motivo y comprobar que el correo contiene la explicación sin PDF.
- Desactivar el aviso de aprobación en un entorno de prueba y comprobar que el sistema indica la omisión. Restaurar el aviso y reenviar. Comparar el adjunto con la descarga del documento aprobado. Confirmar que la decisión se conserva y el reenvío queda en el historial.
- Verificar que las solicitudes resueltas no se pueden editar y que un usuario sin el permiso no puede leer el detalle, descargar, editar, decidir ni reenviar.
- Ejecutar el autoservicio laboral y la solicitud de corrección existentes, y comprobar que mantienen sus códigos, plantillas, numeración e historiales independientes.
