# Permiso de Configuración PTA

En Roles y Permisos, **Ver y editar configuración PTA** corresponde al código
`pta.backoffice.config_reglas`.

El permiso habilita la pestaña Configuración y permite editar, guardar,
bloquear, desbloquear, exportar y restaurar versiones. No concede Gestión,
Solicitudes PTA, Seguimiento, revisión, aprobación ni permisos de otros módulos.
Una cuenta con únicamente este permiso entra directamente a Configuración.

Sin el permiso, la pestaña y el editor no se muestran. `GET /pta/api/v1/configuracion`
y `POST /pta/api/v1/configuracion` verifican la sesión y los permisos activos de la
cuenta en la base de datos en cada solicitud. La revocación se aplica en el
siguiente acceso incluso con un token anterior. Se suman los permisos de todos los roles
activos de la cuenta. Si otro rol activo aún lo concede, la cuenta conserva el
acceso. SUPER_ADMIN conserva la excepción global existente del sistema. El nombre
de un rol administrativo no concede este acceso.

PTA consulta los permisos vigentes al entrar, al recuperar el foco o la conexión
y al recibir el evento de actualización de roles. Mientras Configuración esté
disponible y la página esté visible, vuelve a comprobarlos cada 30 segundos
para detectar retiradas desde otra sesión. Un rechazo 401 o 403 al consultar o
guardar oculta los controles y provoca una comprobación inmediata. Al perder
el permiso, el editor se desmonta y se cancela cualquier autoguardado pendiente.
La administración requiere conexión y los cambios no se encolan sin conexión.

Si la comprobación periódica falla por un corte de red o una caída del servicio,
se oculta Configuración hasta verificar el acceso de nuevo. Los formularios de
las otras vistas permanecen abiertos. Una denegación de la sesión sí bloquea
el módulo. Las consultas por cambio de rol tienen prioridad sobre el temporizador.

Los formularios docentes y los cálculos siguen leyendo las reglas operativas por
`GET /pta/api/v1/reglas`, sin historial, snapshots ni metadatos del bloqueo
administrativo. Esta consulta no permite modificar las reglas. No es necesario
asignar el nuevo permiso a docentes para que sus formularios sigan funcionando.
El cálculo de horas del plan de estudios en Programas Académicos consume también
esta ruta operativa, sin exigir el permiso de administración de PTA.

## Puesta en funcionamiento

1. Ejecutar `db/migrations/674_pta_manage_configuration_permission.sql` con el
   mecanismo habitual de migraciones. Es idempotente y no modifica asignaciones,
   PTAs ni valores de configuración.
2. Desplegar el servicio `academic-work-plan-service` y el frontend `mfe-pta`.
   Si es la primera instalación del permiso, verificar que `mfe-programas-academicos`
   ya consuma la ruta operativa `/reglas`.
3. En Roles y Permisos, módulo PTA, habilitar **Ver y editar configuración PTA** en
   los roles autorizados. No se asigna automáticamente a roles ordinarios.
4. Para recoger una asignación hecha desde otra sesión, volver a enfocar la
   ventana de PTA o pulsar «Refrescar permisos desde servidor».

## Regresión de Aprobador Docencia Posgrado

Usar una cuenta de prueba sin SUPER_ADMIN ni otro rol que conceda Configuración.
Con Gestión, Detalle y aprobación de Docencia Posgrado, comprobar que Gestión
sigue disponible y que Configuración no aparece en escritorio ni en el menú
«Más» de móvil. Una vista inicial `configuracion` debe volver a Gestión.

Habilitar el permiso y comprobar que el editor permite guardar, bloquear y
desbloquear. Retirar el permiso desde otra sesión con el editor abierto.
La API debe rechazar la siguiente consulta y escritura. Sin cambiar de
ventana, la siguiente comprobación periódica debe cerrar el editor, ocultar
la pestaña y mantener Gestión disponible.

Comprobar que consultar y guardar por API devuelven 403 sin el permiso y 401
sin sesión. Un docente sin el permiso debe seguir cargando las reglas de su PTA.
