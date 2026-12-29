# Carga masiva de docentes RUND

## Despliegue

1. Aplicar `db/migrations/699_rund_carga_asincrona.sql` con el usuario de migraciones de PostgreSQL. La creación de los índices de búsqueda sobre Personas y Usuarios puede bloquear escrituras mientras termina. Programar el cambio de acuerdo con el volumen del ambiente.
2. Desplegar `academic-work-plan-service` en todas las réplicas. El usuario de PTA necesita permisos de lectura, inserción, actualización y borrado sobre `academic_work_plan."RundCargaTrabajo"`. El procesador usa una conexión para la transacción y otra para publicar el progreso. Dejar capacidad adicional para las consultas HTTP. Todas las réplicas deben compartir la base de escritura.
3. Desplegar el microfrontend `mfe-pta` con la versión actualizada del cliente HTTP de Shell. Mantener el paso de multipart y las rutas GET y POST de PTA en el proxy. El archivo de importación admite hasta 15 MB en PTA. Verificar también el límite del proxy, incluido el contenedor multipart.
4. Comprobar la recepción HTTP 202 y consultar el avance usando el mismo usuario. Conservar el endpoint anterior `POST bulk` para integraciones síncronas. La pantalla nueva usa las rutas de trabajos.

### Orden de despliegue en preproducción

En `deploy.pre.sh`, `rebuild-changed` ejecuta las migraciones globales después de iniciar los servicios. Para evitar que la nueva versión consulte una tabla inexistente, aplicar primero la migración 699 desde la raíz de la versión nueva en el servidor PRE. El siguiente comando usa el contenedor y la base definidos en ese script. El archivo puede volver a ejecutarse durante el despliegue porque utiliza `IF NOT EXISTS`.

```bash
docker exec -i superapp-db-pre psql -U postgres -d esap_db -v ON_ERROR_STOP=1 --single-transaction < db/migrations/699_rund_carga_asincrona.sql
docker exec superapp-db-pre psql -U postgres -d esap_db -v ON_ERROR_STOP=1 -c 'SELECT id, estado, procesadas, total FROM academic_work_plan."RundCargaTrabajo" LIMIT 0'
```

Continuar con el despliegue si ambos comandos terminan sin error. Comprobar en PRE la vista previa, la confirmación y el reintento con datos autorizados antes de promover a producción.

## Resultado y recuperación

La vista previa y la confirmación son operaciones distintas. Cada una envía el archivo una vez a `POST /pta/api/v1/pta/banco-docentes/bulk/trabajos/{uuid}`. El cliente consulta `GET` en la misma ruta sin caché. La respuesta de recepción solo acredita que el servidor guardó la solicitud.

- **Pendiente o procesando**. El avance cuenta filas revisadas. Los cambios todavía no se han confirmado. Si se pierde una respuesta, usar **Consultar estado**. Al regresar a Carga Masiva en la misma pestaña y período se recupera la importación definitiva pendiente mediante su identificador.
- **Completada**. La simulación siempre revierte sus cambios. La confirmación muestra nuevos, actualizados, sin cambios y errores. Si se solicitó omitir errores, solo se guardan las filas válidas. Las filas rechazadas siguen disponibles en el reporte. Cuando se exige la carga íntegra, revisar también `importacionBloqueada`.
- **Fallida**. Un error técnico revierte el trabajo. La interfaz diferencia este caso de los errores de estructura del archivo. Un corte de red por sí solo deja el resultado por confirmar. Consultar la trazabilidad del período antes de iniciar otra importación.

El bloqueo transaccional de PostgreSQL permite un procesador activo entre réplicas. Si el proceso cae antes de confirmar, PostgreSQL revierte la operación y el trabajo vuelve a procesarse completo. La confirmación incluye los perfiles, el soporte, la auditoría de cambios y el recibo. Las bienvenidas y la reinterpretación de núcleos se ejecutan después y requieren supervisión independiente si el servicio se reinicia en ese momento.

El contenido temporal de la cola se retira al finalizar. La limpieza horaria retira recibos de más de 24 horas. Durante esa ventana, repetir el mismo identificador con el mismo archivo y parámetros devuelve la operación original. Para otra importación, la clave funcional sigue siendo documento y período. El soporte definitivo y su historial se conservan en `RundCargaMasiva`.

## Plantilla y corrección de filas

La plantilla por período mantiene las 38 columnas oficiales y los dos ejemplos de las filas 3 y 4. Los datos empiezan en la fila 5. El documento usa formato de texto para conservar ceros iniciales. Las listas y la validación de horas cubren las primeras 10.000 filas de datos. El servidor sigue validando al cargar incluso fuera de ese rango o si Excel permitió pegar datos inválidos.

La carga en segundo plano consulta los límites de Personas una vez por archivo. Verifica el documento, tipo, nombre y apellidos, género, correo y teléfono después de normalizarlos. En el reporte se indica la fila y la columna de origen. Se puede continuar solo con las filas válidas. La descarga incluye todos los errores aunque la pantalla los muestre de 100 en 100.

Si aparece «Ejemplo Masculino» o «Ejemplo Femenino» en `GENERO`, confirme primero los datos con la fuente. **Preparar correcciones de género** propone quitar únicamente ese prefijo para esos dos valores en todas las páginas. Se respetan las ediciones individuales. Revise las propuestas y use **Validar cambios** para generar una nueva vista previa o **Descartar cambios** para regresar. Solo se escribe al confirmar la importación. El archivo original en disco se conserva. El soporte de la importación es la versión enviada al confirmar.

## Diagnóstico del 504

El flujo anterior esperaba la simulación completa dentro de la petición HTTP. Ejecutaba las consultas de cada fila de forma secuencial y calculaba credenciales para cuentas nuevas incluso cuando se revertía la simulación. La confirmación también podía esperar los correos de bienvenida.

En la prueba aislada con el servicio original, la vista previa de 1.881 filas acumuló 59.589 consultas y tardó 67,4 segundos. La ruta general de `nginx-ssl-proxy.pre.conf` no establece `proxy_read_timeout`. Si no hereda otro valor, se aplica el [límite de 60 segundos entre lecturas de NGINX](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout). El proxy interno de `nginx.frontend.gateway.conf` establece 300 segundos. Para atribuir el incidente a un salto concreto hay que verificar la configuración efectiva y los tiempos de respuesta en los registros del despliegue. El diagnóstico local explica el riesgo y no identifica por sí solo el servidor que emitió el 504.

## Prueba local

Con PostgreSQL local y el esquema RUND instalado, ejecutar desde la raíz del repositorio en PowerShell.

```powershell
node scripts/verify-rund-bulk-postgres.cjs "ruta\al\archivo.xlsx" 2026-1
node scripts/verify-rund-bulk-postgres.cjs --sintetico 2026-1
# Solo para una plantilla de prueba con los dos textos de ejemplo en GENERO
node scripts/verify-rund-bulk-postgres.cjs "ruta\al\archivo.xlsx" 2026-1 --verificar-correcciones
```

La prueba utiliza tablas temporales inicialmente vacías, una secuencia temporal y el catálogo de seccionales. Verifica la simulación, importación, repetición del mismo identificador y una segunda importación del mismo período. Omite correos y la reinterpretación de núcleos. No imprime filas del archivo. Las tablas temporales no reproducen los disparadores, las claves externas ni los conflictos con personas ya presentes en preproducción.

Para verificar el despliegue, cargar una plantilla autorizada en el período de prueba, dejar la convocatoria vacía, confirmar, interrumpir la red y recuperar el resultado. Comprobar el resumen, la trazabilidad y que la repetición no cree un segundo docente para la misma persona y período. Repetir con una cédula inválida y verificar el número de fila en el reporte.
