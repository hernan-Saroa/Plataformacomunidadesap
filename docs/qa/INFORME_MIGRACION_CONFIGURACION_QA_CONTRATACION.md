# INFORME TÉCNICO Y MANUAL DE MIGRACIÓN ÚNICA — CONFIGURACIÓN MÓDULO DE CONTRATACIÓN (QA → DEV / PRE / PROD)

> **Propósito:** Documentar de forma exhaustiva toda la configuración vigente en el ambiente **QA ESAP** (`https://esap-qa.fabricasoftware.co/`) para el módulo de **Gestión de Contratación** (`hiring-service` + `auth-service`), contrastada contra la matriz oficial **v2** ([Matriz Flujo Gestion Contratacion_v2_20260701.xlsx](file:///c:/Users/juanc/Downloads/Matriz%20Flujo%20Gestion%20Contratacion_v2_20260701.xlsx)) y las migraciones existentes en el repositorio (`001`–`173`), con el fin de que el desarrollador construya **una sola migración SQL idempotente** (`174_sincronizar_configuracion_qa_contratacion.sql`) que replique todos los ajustes actuales de QA hacia **DEV** y el resto de ambientes.
>
> **Fecha de extracción en QA:** 2026-12-21 (inspección 100% solo lectura como `superuser@esap.edu.co`)  
> **Última migración en repositorio:** `backend/hiring-service/db/migrations/173_hora_y_responsable_en_el_cronograma.sql`  
> **Versión de flujo activa en QA:** Versión **9** (activada por `superuser@esap.edu.co` el `2026-12-15T22:01:24.905Z`, con 34 procesos en curso; sin borrador pendiente)

---

## 1. Resumen Ejecutivo: Qué cambió manualmente en QA (Delta vs Repo `173`)

Al auditar las 18 pestañas de **Contratación → Configuraciones** y el catálogo de **Seguridad → Roles y Permisos** en QA, se identificó que varios ajustes críticos fueron realizados directamente desde la interfaz de QA y **no existen en ninguna migración del repositorio** (por lo que faltan en DEV y ambientes nuevos):

| # | Componente / Tabla(s) | Estado en Repo (hasta mig. `173`) | Estado real vigente en QA (2026-12-21) | ¿Debe ir en la migración `174`? |
|---|---|---|---|---|
| 1 | **Matriz de actividades** (`hiring.actividades_excluidas`) | En `CONTRATACION_DIRECTA_PN` (`165`) las etapas 8, 9 y 10 aplican completas (igual que Excel v2). | En QA se marcaron manualmente como **`NO_APLICA`** (`motivo=NULL`) las actividades **`8.6`, `8.7`, `8.8` y `9.1`** para `CONTRATACION_DIRECTA_PN`. | **Sí, previa confirmación** (contradice Excel v2, ver §3.2). |
| 2 | **Puestos del proceso** (`hiring.puestos_proceso`) | Puesto `Revisor estudios de sector y de mercado` (`137`/`143`). | Creado en QA (`2026-12-15`): **`Análisis del sector y estudio de mercado`** (`obligatorio=false`, `orden=100`, rol `EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO`). El puesto viejo `Abogado del caso` sigue activo y obligatorio sin uso (genera alerta). | **Sí** (+ desactivar o quitar obligatoriedad a `Abogado del caso`). |
| 3 | **Cadenas de aprobación** (`hiring.cadenas_aprobacion`) | `Revisión del estudio previo` (`141`) con `DEVOLVER` en escalón 1; `Revisión del estudio previo – Persona Natural` (`166`) con 3 escalones. | Ambas editadas por `superuser@esap.edu.co`: la general usa `Análisis del sector y estudio de mercado`, quita `DEVOLVER` en escalón 1, activa `edicion=DOCUMENTOS` en escalón 3 y `devuelveAEscalones=[2,3]` en escalón 4; **Persona Natural pasa a 4 escalones** (agrega `Revisión inicial` con `Abogado estructurador`). | **Sí** (+ retirar rol inactivo `DIRECTOR_CONTRATACION` de las 2 cadenas de Visto Bueno). |
| 4 | **Flujo de trabajo activo** (`hiring.flujo_versiones`, `hiring.flujo_asignaciones`) | Versión sembrada por `141` + override `3.1` de `CONTRATACION_DIRECTA_PN` (`166`). | **Versión 9** activa (6 versiones manuales posteriores a la `141`), apuntando a las cadenas actualizadas y con reglas de secuencia exactas (§4.2). | **Sí** (crear nueva versión activa idempotente si difiere y migrar procesos vivos). |
| 5 | **Roles y permisos en Backoffice** (`auth.role`, `auth.role_permissions`) | 7 roles de `137` + `ESTRUCTURADOR_DE_APOYO` (`138`) + `ENTE_DE_CONTROL` + `SUPER_ADMIN`. | Creado en QA: **`ASIGNADOR_DE_LIQUIDACIONES`**. Editados: `ABOGADO_ESTRUCTURADOR` (+`plazo.terminar`, +`actividad.reabrir`), `GESTOR_DE_ARCHIVO_Y_SUPERVISION` (+`proceso.view-all`). Existen además 2 roles vacíos/incompletos (`RADICADOR_CONTRATACION`, `SUPERVISOR_CONTRATACION`) y 6 roles inactivos con permisos residuales. | **Sí** para roles operativos; **excluir o sanear** roles vacíos/residuales (§6.3). |
| 6 | **Permisos por etapa** (`hiring.alcances_permiso`) | Alcances de `137`/`138`/`142`/`150`/`151`/`157`. | Ajustes manuales en `ABOGADO_ESTRUCTURADOR`, `GESTOR_DE_ARCHIVO_Y_SUPERVISION`, `ASIGNADOR_DE_LIQUIDACIONES`, y **`DIRECTORA_DE_CONTRATACION` perdió el alcance `editar: TODO`** en QA. | **Sí** (confirmar con Contratación si `DIRECTORA_DE_CONTRATACION` debe quedar sin `editar: TODO`). |
| 7 | **Documentos requeridos** (`hiring.documentos_requeridos`) | Catálogo base (`085`/`150`/`151`/`156`/`165`), sin categorías asignadas ni vigencias. | En **`3.1`** se desactivaron los 7 documentos base y se crearon **38 documentos activos** (7 para `LICITACION_PUBLICA` y 31 para `CONTRATACION_DIRECTA`/`CONTRATACION_DIRECTA_PN`) con tipologías, **4 categorías ZIP** y **vigencias** (`20`, `80`, `1080` días). En `5.1` se agregó `MINUTA`. | **Sí** (excluyendo `PRUEBA_1`; revisar brecha de las otras 9 modalidades sin docs en `3.1`, §7.2). |
| 8 | **Plantillas SIG** (`hiring.plantillas`) | 4 formatos base (`BS-FO-046/047/048/061`). | **8 plantillas activas** (7 subidas en QA + `BS-FO-047` actualizada a `.docx`) y **7 inactivas**. Sus binarios viven en `HIRING_STORAGE_PATH` (`/files/<hash>`). | **Sí** (SQL + empaquetado/copia obligatoria de los 8 archivos físicos, §7.3). |
| 9 | **Cronograma predeterminado** (`hiring.cronograma_predeterminado*`) | Vacío (`140`/`144`). | Configurado en QA para **`LICITACION_PUBLICA`**: Etapa `5`, con **8 actividades incluidas** (`5.3, 5.4, 5.6, 5.6.1, 5.7, 5.12, 5.12.1, 5.13`). | **Sí**. |
| 10 | **Opciones de desarrollo / Alertas** (`hiring.parametros_alerta`) | `exigir_fin_plazo_para_liquidar = 1` (producción). | En QA está en **`0`** (permite radicar liquidación/cierre con contrato en ejecución). | **NO llevar `0` a PRE/PROD**; dejar `1` en migración global y activar `0` solo por ambiente de pruebas. |

---

## 2. Arquitectura de Tablas y Orden de Dependencias para la Migración `174`

Siguiendo la convención de `backend/hiring-service/db/migrations/` (migraciones SQL ejecutadas con `psql` en orden numérico, 100% idempotentes, sin hardcodear UUIDs generados por ambiente para puestos o cadenas —ver `137_roles_y_flujo_por_defecto.sql`, `141_flujo_v6_por_defecto.sql` y `157_cadenas_en_modificaciones_y_liquidacion.sql`—), la migración única **`174_sincronizar_configuracion_qa_contratacion.sql`** debe ejecutarse dentro de una única transacción `BEGIN; ... COMMIT;` en este orden exacto:

```mermaid
flowchart TD
    S1["1. Roles y Permisos (auth.role, auth.role_permissions)"] --> S2["2. Alcances por Etapa (hiring.alcances_permiso)"]
    S1 --> S3["3. Puestos del Proceso (hiring.puestos_proceso)"]
    S3 --> S4["4. Cadenas de Aprobación (hiring.cadenas_aprobacion)"]
    S4 --> S5["5. Flujo Activo v9 (hiring.flujo_versiones, hiring.flujo_asignaciones)"]
    S4 --> S6["6. Configuración de Trámites (hiring.configuracion_tramites)"]
    S5 --> S7["7. Matriz y Exclusiones (hiring.actividades_excluidas)"]
    S7 --> S8["8. Categorías, Plantillas y Documentos Requeridos"]
    S8 --> S9["9. Campos 3.1 y Cronograma Predeterminado"]
    S9 --> S10["10. Validación e Idempotencia"]
```

### Reglas de portabilidad entre ambientes (DEV / QA / PRE / PROD)
1. **Roles:** Identificar siempre por `auth.role.code` (`ON CONFLICT (code)`). Conservar los UUID fijos de QA solo al insertar donde el rol no exista.
2. **Puestos:** Identificar siempre por `lower(nombre)` con `activo = true` (cada ambiente tiene UUIDs distintos en `hiring.puestos_proceso`).
3. **Cadenas de aprobación:** Identificar por `nombre` con `activa = true`, y resolver el arreglo `puestos` dentro del JSONB `escalones` dinámicamente contra `hiring.puestos_proceso` del ambiente destino.
4. **Flujo de trabajo:** Comparar por `EXCEPT` (igual que `137`/`141`) la versión `ACTIVA` actual contra la especificación objetivo; solo crear una nueva versión y migrar procesos `EN_CURSO`/`ADJUDICADO` si existen diferencias reales. No tocar el borrador si algún ambiente tiene uno.
5. **Plantillas físicas:** Los registros de `hiring.plantillas` referencian rutas `/files/<hash>.<ext>`; la migración de datos debe acompañarse de la sincronización de los **8 archivos activos** en el volumen `HIRING_STORAGE_PATH` del servicio `hiring-service`.

---

## 3. Matriz de Etapas, Actividades y Modalidades (QA vs Matriz Excel v2 `20260701`)

### 3.1 Catálogo de las 12 modalidades (`hiring.modalidades`)

Todas están activas y coinciden 1:1 en orden y nombre con las columnas E–P de la matriz Excel v2:

| Orden | Código (`codigo`) | Nombre en QA | Columna Excel v2 |
|---:|---|---|---|
| 10 | `LICITACION_PUBLICA` | Licitación Pública | Licitación Pública |
| 20 | `ABREVIADA_MENOR_CUANTIA` | Selección Abreviada de Menor Cuantía | selección abreviada de menor cuantía |
| 30 | `ABREVIADA_SUBASTA_INVERSA` | Selección Abreviada por Subasta Inversa | Selección Abreviada por Subasta Inversa |
| 40 | `ENAJENACION_SUBASTA` | Enajenación de Bienes por Subasta | Enajenación de bienes por subasta |
| 50 | `ABREVIADA_TVEC` | Selección Abreviada por TVEC | Selección Abreviada por TVEC |
| 60 | `ABREVIADA_BOLSA_MERCANTIL` | Selección Abreviada por Bolsa Mercantil | Selección Abreviada por Bolsa Mercantil |
| 70 | `CONCURSO_MERITOS_ABIERTO` | Concurso de Méritos Abierto | Concurso de Méritos Abierto |
| 80 | `CONCURSO_MERITOS_PRECAL` | Concurso de Méritos con Precalificación | Concurso de Méritos pre- calificación |
| 90 | `MINIMA_CUANTIA` | Mínima Cuantía | Mínima Cuantía |
| 100 | `REGIMEN_ESPECIAL_092` | Régimen Especial Decreto 092 de 2017 | contratacion de regimen especial decreto 092/2017 |
| 110 | `CONTRATACION_DIRECTA` | Contratación Directa | Contratación Directa |
| 115 | `CONTRATACION_DIRECTA_PN` | Contratación Directa – Persona Natural | Contratación Directa PN |

### 3.2 Correspondencia estructural: 63 actividades en Excel v2 vs 59 actividades en QA

La diferencia de conteo (63 en Excel vs 59 en QA, de las cuales 51 pertenecen a las etapas operativas 3–10) está completamente justificada por las migraciones de diseño ya aplicadas en el repositorio:

| Cambio estructural | Excel v2 | Plataforma QA | Migración origen |
|---|---|---|---|
| **Fusionadas en `3.1`** | `3.2` (Análisis del sector y estudio de mercado) y `3.5` (Definir modalidad) | Integradas dentro de `3.1` (*Elaboración de estudios previos, análisis del sector y estudio de mercado*) | `090`, `094` |
| **Fusionadas en `4.2`** | `4.1` (Solicitud CDP), `4.3` (Expedición CDP), `4.4` (Adjuntar CDP) | Consolidadas en `4.2` (*Cargue del CDP*) porque el CDP se tramita en KLIC/SIIF por fuera | `096`, `103` |
| **Absorbida por parámetro** | `5.8` (CDP obligatorio / no obligatorio) | Reemplazada por la configuración `hiring.cdp_antes_de_radicar` + `4.2` | `100`, `104` |
| **Renumeraciones** | `3.5.1` → `3.6`; `3.6` → `3.7`; `5.1-0`..`5.1-3` → `5.10`..`5.13`; `6.7-1`..`6.8` → `6.8`..`6.10` | Numeración normalizada en `hiring.actividades` | `104`, `112`, `114` |
| **Agregadas en plataforma** | *(No figuran como fila en Excel)* | **`5.6.1`** (*Pliego definitivo y segunda sesión del Comité*) y **`5.12.1`** (*Observaciones al pliego definitivo*) — aplican **únicamente a `LICITACION_PUBLICA`** (excluidas en las otras 11 modalidades) | `113`, `127` |

> **Nota sobre Etapas 1 y 2:** Las 8 actividades de las etapas `1` (`1.1`–`1.4`) y `2` (`2.1`–`2.4`) existen en `hiring.actividades` como referencia (fuera de alcance operativo de Fase 1; `1.1`, `1.3`, `1.4`, `2.1`–`2.4` están en `NO_APLICA` para `ENAJENACION_SUBASTA` igual que en el Excel).

### 3.3 Brechas exactas de aplicabilidad (`SI` vs `NO_APLICA`) entre Excel v2 y QA

De todas las celdas comparables entre el Excel v2 y QA (57 numerales × 12 modalidades = 684 celdas), **673 celdas coinciden exactamente** y existen **únicamente 11 diferencias reales**:

| Numeral (Excel → QA) | Actividad | Modalidad | Excel v2 | Estado en QA | Origen / Acción recomendada para Migración `174` |
|---|---|---|---|---|---|
| `6.1` → `6.1` | Cierre del proceso y recepción de ofertas | `REGIMEN_ESPECIAL_092` | `si` | `NO_APLICA` | Ya sembrado por `migracion-123` (Decreto 092/2017 no adelanta evaluación ordinaria). **Conservar.** |
| `6.2` → `6.2` | Designación del comité evaluador | `REGIMEN_ESPECIAL_092` | `si` | `NO_APLICA` | Ya sembrado por `migracion-123`. **Conservar.** |
| `6.3` → `6.3` | Evaluación de las ofertas | `REGIMEN_ESPECIAL_092` | `si` | `NO_APLICA` | Ya sembrado por `migracion-123`. **Conservar.** |
| `6.4` → `6.4` | Publicación y traslado del informe preliminar | `REGIMEN_ESPECIAL_092` | `si` | `NO_APLICA` | Ya sembrado por `migracion-123`. **Conservar.** |
| `6.5` → `6.5` | Recepción de subsanaciones y observaciones | `REGIMEN_ESPECIAL_092` | `si` | `NO_APLICA` | Ya sembrado por `migracion-123`. **Conservar.** |
| `6.6` → `6.6` | Respuestas a las observaciones | `REGIMEN_ESPECIAL_092` | `si` | `NO_APLICA` | Ya sembrado por `migracion-123`. **Conservar.** |
| `7.2` → `7.2` | Informe de evaluación definitivo | `REGIMEN_ESPECIAL_092` | `si` | `NO_APLICA` | Ya sembrado por `migracion-123`. **Conservar.** |
| **`8.6` → `8.6`** | **Comunicación de inicio** | **`CONTRATACION_DIRECTA_PN`** | **`SI`** | **`NO_APLICA`** (`motivo=null`) | **AJUSTE MANUAL EN QA** (no está en `165`). Incluir en `174` para replicar QA; **validar con Contratación** frente a Excel v2. |
| **`8.7` → `8.7`** | **Acta de inicio** | **`CONTRATACION_DIRECTA_PN`** | **`SI`** | **`NO_APLICA`** (`motivo=null`) | **AJUSTE MANUAL EN QA** (no está en `165`). Incluir en `174` para replicar QA; **validar con Contratación** frente a Excel v2. |
| **`8.8` → `8.8`** | **Publicación en la página web de la ESAP** | **`CONTRATACION_DIRECTA_PN`** | **`si`** | **`NO_APLICA`** (`motivo=null`) | **AJUSTE MANUAL EN QA** (no está en `165`). Incluir en `174` para replicar QA; **validar con Contratación** frente a Excel v2. |
| **`9.1` → `9.1`** | **Reunión de inicio** | **`CONTRATACION_DIRECTA_PN`** | **`SI`** | **`NO_APLICA`** (`motivo=null`) | **AJUSTE MANUAL EN QA** (no está en `165`). Incluir en `174` para replicar QA; **validar con Contratación** frente a Excel v2. |

### 3.4 Celdas con reglas especiales (`CON_EXCEPCION`) y salvedades (`CON_SALVEDAD`) en QA

Estas celdas ya están reflejadas en QA y provienen de migraciones anteriores (`reglas_actividad` y `actividades_salvedad`), sin cambios manuales adicionales:
- **`3.1` (`CON_EXCEPCION`, 9 reglas: 8 generales + 1 propia):** `REGIMEN_ESPECIAL_092`, `CONTRATACION_DIRECTA` y `CONTRATACION_DIRECTA_PN` (causal normativa obligatoria). En las otras 9 modalidades `3.1` está en estado `APLICA` (8 reglas generales).
- **`5.3` (`CON_SALVEDAD`):**
  - `ABREVIADA_TVEC`: variante `"Se publica en la Tienda Virtual del Estado Colombiano"` (coincide con `"TVEC"` en Excel v2).
  - `ABREVIADA_BOLSA_MERCANTIL`: `CON_SALVEDAD` (coincide con `"si*"` en Excel v2).
- **Notas informativas del Excel v2 pendientes de modelado solo si Contratación solicita variantes de texto:** `3.5.1` (`CONTRATACION_DIRECTA`: *Numeral 4 Art. 2 Ley 1150/2007*), `5.1` (`CONTRATACION_DIRECTA`: *Justificación de contratación directa y minuta*), `7.3` (`MINIMA_CUANTIA`: *Comunicación de aceptación*; `REGIMEN_ESPECIAL_092`: *Acto administrativo de autorización para contratar*), `8.1` (`MINIMA_CUANTIA`: *Comunicación de aceptación*) y marcas `si*` de `ABREVIADA_BOLSA_MERCANTIL` (`5.1, 5.7, 5.13, 6.4, 6.5, 6.6`).

---

## 4. Flujo de Trabajo (Versión 9), Puestos del Proceso y Secuencia

### 4.1 Puestos del proceso (`hiring.puestos_proceso`)

En QA existen **5 puestos activos**:

| Nombre en QA (`nombre`) | Descripción | Rol asociado (`rol_id` → `code`) | `obligatorio` | `orden` | `en_procesos` | `en_tramites` | Origen en QA | Uso real en flujo v9 / trámites |
|---|---|---|---:|---:|---:|---:|---|---|
| **Abogado del caso** | Toma el caso cuando Contratación recibe el proceso y hace las actividades que se le asignen. | `NULL` | `true` | 1 | `true` | `false` | `migracion-109`/`110` | **Ninguno (huérfano)**. Genera alerta en `/configuracion/puestos/diagnostico`. |
| **Abogado estructurador** | Toma el caso cuando Contratación recibe el proceso y hace las actividades que se le asignen. | `ABOGADO_ESTRUCTURADOR` | `true` | 1 | `true` | `true` | `migracion-137`/`143`/`157` | HACE: `3.6`, `3.7`, `5.6.1`, `5.13`. APRUEBA: `3.1` (general y PN), `4.2`. Trámites: elabora `MOD`/`LIQ`/`CIE` y revisa `MOD`/`LIQ`. |
| **Abogado revisor** | Aprueba, devuelve o niega lo que se le pone a revisión. | `ABOGADO_REVISOR` | `true` | 2 | `true` | `true` | `migracion-110`/`143`/`157` | APRUEBA: `3.1` (general y PN), `5.6.1`. Trámites: revisa y da visto bueno en `MOD`. |
| **Líder de liquidaciones** | Revisa la liquidación después del abogado y da el primer visto bueno. La propone el asignador: suele ser él mismo. | `NULL` | `false` | 90 | `false` | `true` | `migracion-157` | Trámites: revisa y da visto bueno en `LIQ`. |
| **Análisis del sector y estudio de mercado** | `NULL` | `EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO` | `false` | 100 | `true` | `false` | **Manual QA** (`superuser@esap.edu.co`, `2026-12-15`) | APRUEBA: `3.1` (cadena general, escalón 1). **Reemplazó al puesto `Revisor estudios de sector y de mercado` (archivado/retirado en QA).** |

**Acciones obligatorias en Migración `174` sobre `hiring.puestos_proceso`:**
1. Crear/activar **`Análisis del sector y estudio de mercado`** vinculado al rol `EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO`, `obligatorio = false`, `orden = 100`, `en_procesos = true`, `en_tramites = false`.
2. Archivar (`activo = false`) el puesto antiguo **`Revisor estudios de sector y de mercado`** donde siga activo (para no duplicar puestos del mismo rol en la 3.3).
3. Saneamiento recomendado: desactivar (`activo = false`) o marcar `obligatorio = false` en **`Abogado del caso`** (no tiene ningún uso en flujo ni trámites y hoy produce advertencia en el diagnóstico de QA).

### 4.2 Versión 9 del Flujo (`hiring.flujo_versiones` y `hiring.flujo_asignaciones`)

En QA rige la **Versión 9** (`9d7fcdbe-5f66-4bc4-b5c1-158101df2a60`), activada el `2026-12-15T22:01:24.905Z` por `superuser@esap.edu.co`. No hay borrador pendiente.

#### A. Asignaciones con configuración explícita (Generales `modalidad IS NULL` + Override `CONTRATACION_DIRECTA_PN`)

Todas las demás actividades de las etapas 3–10 que no figuran en esta tabla corren con valores predeterminados (`la_hace = PERMISO`, `aprobacion = NINGUNA`, secuencia lineal `dependeDe = null, noBloquea = false` o su dependencia estructural de código en `5.5, 5.6, 5.12.1, 8.3, 8.4, 8.5, 9.2, 9.3`). Las filas que definen exactamente la **Versión 9 de QA** son:

| Numeral | Modalidad | `la_hace` | `aprobacion` | `secuencia` (`dependeDe` / `noBloquea`) |
|---|---|---|---|---|
| **`3.1`** | `NULL` (General) | *(Predeterminado: `PERMISO`)* | `CADENA`: **`Revisión del estudio previo`** | *(Predeterminado: `null` / `false`)* |
| **`3.1`** | **`CONTRATACION_DIRECTA_PN`** | `NULL` *(hereda general)* | `CADENA`: **`Revisión del estudio previo – Persona Natural`** | `NULL` *(hereda general)* |
| **`3.6`** | `NULL` (General) | `PUESTO`: **`Abogado estructurador`** | *(Predeterminado: `NINGUNA`)* | *(Predeterminado: `null` / `false`)* |
| **`3.7`** | `NULL` (General) | `PUESTO`: **`Abogado estructurador`** | *(Predeterminado: `NINGUNA`)* | *(Predeterminado: `null` / `false`)* |
| **`4.2`** | `NULL` (General) | `PERMISO` | `ESCALON`: `puestos: ["Abogado estructurador"]`, `roles: []`, `personas: []` | *(Predeterminado: `null` / `false`)* |
| **`5.1`** | `NULL` (General) | `PERMISO` | `NINGUNA` | *(Predeterminado: `null` / `false`)* |
| **`5.2`** | `NULL` (General) | `PERMISO` | `NINGUNA` | `{"dependeDe": ["4.2"], "noBloquea": true}` |
| **`5.3`** | `NULL` (General) | `PERMISO` | `NINGUNA` | `{"dependeDe": null, "noBloquea": true}` |
| **`5.4`** | `NULL` (General) | `PERMISO` | `NINGUNA` | `{"dependeDe": ["5.3"], "noBloquea": true}` |
| **`5.6.1`** | `NULL` (General) | `PUESTO`: **`Abogado estructurador`** | `CADENA`: **`Revisión del pliego definitivo`** | *(Predeterminado: `null` / `false`)* |
| **`5.12`** | `NULL` (General) | *(Predeterminado: `PERMISO`)* | *(Predeterminado: `NINGUNA`)* | `{"dependeDe": ["5.7"], "noBloquea": false}` |
| **`5.13`** | `NULL` (General) | `PUESTO`: **`Abogado estructurador`** | *(Predeterminado: `NINGUNA`)* | *(Código: `["5.3","5.7"]`, `noBloquea: true`)* |
| **`8.8`** | `NULL` (General) | *(Predeterminado: `PERMISO`)* | *(Predeterminado: `NINGUNA`)* | `{"dependeDe": ["8.1"], "noBloquea": false}` |
| **`9.1`** | `NULL` (General) | *(Predeterminado: `PERMISO`)* | *(Predeterminado: `NINGUNA`)* | `{"dependeDe": null, "noBloquea": true}` |
| **`9.5`** | `NULL` (General) | *(Predeterminado: `PERMISO`)* | *(Predeterminado: `NINGUNA`)* | `{"dependeDe": ["8.1"], "noBloquea": true}` |
| **`10.4`** | `NULL` (General) | *(Predeterminado: `PERMISO`)* | *(Predeterminado: `NINGUNA`)* | `{"dependeDe": ["10.2"], "noBloquea": false}` |

#### B. Overrides por modalidad verificados en las 12 modalidades
- **11 modalidades sin overrides:** `LICITACION_PUBLICA`, `ABREVIADA_MENOR_CUANTIA`, `ABREVIADA_SUBASTA_INVERSA`, `ENAJENACION_SUBASTA`, `ABREVIADA_TVEC`, `ABREVIADA_BOLSA_MERCANTIL`, `CONCURSO_MERITOS_ABIERTO`, `CONCURSO_MERITOS_PRECAL`, `MINIMA_CUANTIA`, `REGIMEN_ESPECIAL_092`, `CONTRATACION_DIRECTA`.
- **1 modalidad con override:** `CONTRATACION_DIRECTA_PN` únicamente en **`3.1`** (`aprobacion` → cadena **`Revisión del estudio previo – Persona Natural`**).

#### C. Validación del flujo en QA (`GET /configuracion/flujo-versiones/validacion`)
- **0 errores bloqueantes** (flujo 100% activable).
- **2 avisos informativos esperados** (gravedad `AVISO`):
  - `5.2` en `ENAJENACION_SUBASTA`: depende de `4.2`, que no aplica en esa modalidad (se da por cumplida automáticamente).
  - `5.13` en `MINIMA_CUANTIA` y `REGIMEN_ESPECIAL_092`: depende de `5.7`, que no aplica en esas modalidades (se da por cumplida automáticamente).

---

## 5. Cadenas de Aprobación (`hiring.cadenas_aprobacion`) y Trámites (`hiring.configuracion_tramites`)

### 5.1 Especificación completa de las 8 cadenas activas en QA

Todas las cadenas tienen `al_corregir = 'DIRECTO'` y `activa = true`. Se resaltan en **negrita** las 2 cadenas ajustadas manualmente en QA y los 2 puntos de saneamiento detectados:

#### 1. `Revisión del estudio previo` *(AJUSTADA MANUALMENTE EN QA el `2026-12-15`)*
- **Uso:** Actividad `3.1` (General).
- **Descripción:** `El abogado estructurador y el revisor de estudios de sector y de mercado, el abogado revisor y la Directora de Contratación (migración 137).`
- **`permite_mismo_aprobador`:** `true` | **`al_corregir`:** `DIRECTO`
- **Escalones (4):**

| # | Nombre | Puestos / Roles | `reglaDecision` | `acciones` | `edicion` | `devuelveAlArea` | `devuelveAEscalones` |
|---:|---|---|---|---|---|---:|---|
| 1 | `Estructurador y revisor estudios de sector y de mercado` | Puestos: **`Abogado estructurador`**, **`Análisis del sector y estudio de mercado`** | `TODOS` | `["APROBAR"]` *(en QA se quitó `DEVOLVER`)* | `NO` | `true` | `[]` |
| 2 | `Abogado revisor` | Puesto: `Abogado revisor` | `UNO` | `["APROBAR"]` | `NO` | `true` | `[]` |
| 3 | `Abogado estructurador` | Puesto: `Abogado estructurador` | `UNO` | `["APROBAR", "DEVOLVER"]` | **`DOCUMENTOS`** | `true` | `[]` |
| 4 | `Jefe` | Rol: `DIRECTORA_DE_CONTRATACION` | `UNO` | `["APROBAR", "DEVOLVER", "NEGAR"]` | `NO` | `true` | **`[2, 3]`** |

#### 2. `Revisión del estudio previo – Persona Natural` *(AJUSTADA MANUALMENTE EN QA el `2026-12-14`)*
- **Uso:** Actividad `3.1` (override de `CONTRATACION_DIRECTA_PN`).
- **Descripción:** `La revisión del estudio previo sin revisor de estudios de sector y de mercado: en Contratación Directa – Persona Natural no hay estudio de mercado que revisar (lote QA #6, MEJ-012).`
- **`permite_mismo_aprobador`:** `true` | **`al_corregir`:** `DIRECTO`
- **Escalones (4 — difiere de los 3 sembrados por `migracion-166`):**

| # | Nombre | Puestos / Roles | `reglaDecision` | `acciones` | `edicion` | `devuelveAlArea` | `devuelveAEscalones` |
|---:|---|---|---|---|---|---:|---|
| 1 | **`Revisión inicial`** *(agregado en QA)* | Puesto: **`Abogado estructurador`** | `UNO` | `["APROBAR"]` | `NO` | `true` | `[]` |
| 2 | `Abogado revisor` | Puesto: `Abogado revisor` | `UNO` | `["APROBAR"]` | `NO` | `true` | `[]` |
| 3 | `Abogado estructurador` | Puesto: `Abogado estructurador` | `UNO` | `["APROBAR", "DEVOLVER"]` | **`DOCUMENTOS`** | `true` | `[]` |
| 4 | `Jefe` | Rol: `DIRECTORA_DE_CONTRATACION` | `UNO` | `["APROBAR", "DEVOLVER", "NEGAR"]` | `NO` | `true` | **`[2, 3]`** |

#### 3. `Revisión del pliego definitivo` *(Igual a `migracion-137`)*
- **Uso:** Actividad `5.6.1` (General / `LICITACION_PUBLICA`).
- **`permite_mismo_aprobador`:** `true` | **`al_corregir`:** `DIRECTO`
- **Escalones (2):**
  1. `Abogado revisor` | Puesto `Abogado revisor` | `UNO` | `["APROBAR","DEVOLVER","NEGAR"]` | `NO` | `devuelveAlArea: true` | `[]`
  2. `Jefe` | Rol `DIRECTORA_DE_CONTRATACION` | `UNO` | `["APROBAR","DEVOLVER","NEGAR"]` | `NO` | `devuelveAlArea: true` | `[]`

#### 4. `Revisión de los documentos del proceso` *(Igual a `migracion-137`, actualmente sin uso asignado)*
- **Uso:** Ninguno en flujo v9 (conservada en catálogo).
- **`permite_mismo_aprobador`:** `false` | **`al_corregir`:** `DIRECTO`
- **Escalones (2):**
  1. `Abogado revisor` | Puesto `Abogado revisor` | `UNO` | `["APROBAR","DEVOLVER"]` | `NO` | `devuelveAlArea: true` | `[]`
  2. `Directora` | Rol `DIRECTORA_DE_CONTRATACION` | `UNO` | `["APROBAR","DEVOLVER"]` | `NO` | `devuelveAlArea: true` | `[]`

#### 5. `Revisión de la modificación` *(Igual a `migracion-157`)*
- **Uso:** Trámite `MOD` (revisión).
- **`permite_mismo_aprobador`:** `false` | **`al_corregir`:** `DIRECTO`
- **Escalones (2):**
  1. `Abogado` | Puesto `Abogado estructurador` | `UNO` | `["APROBAR","DEVOLVER","NEGAR"]` | `DOCUMENTOS` | `devuelveAlArea: true` | `[]`
  2. `Revisor` | Puesto `Abogado revisor` | `UNO` | `["APROBAR","DEVOLVER","NEGAR"]` | `DOCUMENTOS` | `devuelveAlArea: false` | `[1]`

#### 6. `Visto bueno de la modificación` *(De `migracion-157` — **con advertencia en QA**)*
- **Uso:** Trámite `MOD` (visto bueno).
- **`permite_mismo_aprobador`:** `false` | **`al_corregir`:** `DIRECTO`
- **Escalones (2):**
  1. `Revisor` | Puesto `Abogado revisor` | `UNO` | `["APROBAR","DEVOLVER"]` | `DOCUMENTOS` | `devuelveAlArea: true` | `[]`
  2. `Jefe` | Roles en QA: `["DIRECTORA_DE_CONTRATACION", "DIRECTOR_CONTRATACION"]` | `UNO` | `["APROBAR","DEVOLVER","NEGAR"]` | `NO` | `devuelveAlArea: true` | `[1]`
- **Corrección recomendada en `174`:** QA reporta el aviso *"Escalón 2 (Jefe): el rol DIRECTOR_CONTRATACION ya no existe o está inactivo"*. Dejar únicamente `["DIRECTORA_DE_CONTRATACION"]`.

#### 7. `Revisión de la liquidación` *(Igual a `migracion-157`)*
- **Uso:** Trámite `LIQ` (revisión).
- **`permite_mismo_aprobador`:** `false` | **`al_corregir`:** `DIRECTO`
- **Escalones (2):**
  1. `Abogado` | Puesto `Abogado estructurador` | `UNO` | `["APROBAR","DEVOLVER"]` | `DOCUMENTOS` | `devuelveAlArea: true` | `[]`
  2. `Líder` | Puesto `Líder de liquidaciones` | `UNO` | `["APROBAR","DEVOLVER"]` | `DOCUMENTOS` | `devuelveAlArea: false` | `[1]`

#### 8. `Visto bueno de la liquidación` *(De `migracion-157` — **con advertencia en QA**)*
- **Uso:** Trámite `LIQ` (visto bueno).
- **`permite_mismo_aprobador`:** `false` | **`al_corregir`:** `DIRECTO`
- **Escalones (2):**
  1. `Líder` | Puesto `Líder de liquidaciones` | `UNO` | `["APROBAR","DEVOLVER"]` | `NO` | `devuelveAlArea: true` | `[]`
  2. `Jefe` | Roles en QA: `["DIRECTORA_DE_CONTRATACION", "DIRECTOR_CONTRATACION"]` | `UNO` | `["APROBAR","DEVOLVER"]` | `NO` | `devuelveAlArea: true` | `[1]`
- **Corrección recomendada en `174`:** Retirar el rol legacy `DIRECTOR_CONTRATACION` y dejar únicamente `["DIRECTORA_DE_CONTRATACION"]`.

### 5.2 Configuración de Trámites (`hiring.configuracion_tramites`)

| `tramite` | Cadena revisión (`cadena_revision_id`) | Cadena visto bueno (`cadena_visto_bueno_id`) | Puesto que elabora (`puesto_elabora_id`) | Puestos pedidos al asignar | `confirmado` |
|---|---|---|---|---|---:|
| `MOD` | `Revisión de la modificación` | `Visto bueno de la modificación` | `Abogado estructurador` | Abogado estructurador, Abogado revisor | `false` |
| `LIQ` | `Revisión de la liquidación` | `Visto bueno de la liquidación` | `Abogado estructurador` | Abogado estructurador, Líder de liquidaciones | `false` |
| `CIE` | `NULL` | `NULL` | `Abogado estructurador` | Abogado estructurador | `false` |

---

## 6. Roles, Permisos de Backoffice (`auth`) y Permisos por Etapa (`hiring.alcances_permiso`)

### 6.1 Catálogo oficial de los 11 permisos del módulo (`auth.permission`)

La autorización opera en **dos capas** (`migracion-083`):
1. **Backoffice (`auth.role_permissions`) — Qué acciones / llaves transversales tiene el rol:**
   - **4 permisos de acción (requieren alcance en `hiring.alcances_permiso`):** `contratacion.ver`, `contratacion.editar`, `contratacion.aprobar`, `contratacion.decidir`.
   - **7 permisos transversales (aplican directo vía `@Permisos`):** `contratacion.proceso.view-all`, `contratacion.proceso.assign`, `contratacion.proceso.delete`, `contratacion.config.manage`, `contratacion.reporte.view`, `contratacion.plazo.terminar`, `contratacion.actividad.reabrir`.
2. **Permisos por etapa (`hiring.alcances_permiso`) — En qué etapa, numeral o trámite (`MOD`/`LIQ`/`CIE`/`INC.1`) aplica cada acción:**
   - `etapa IS NULL AND numeral IS NULL AND tramite IS NULL` representa **`TODO`** (todo el proceso).
   - `etapa = N` (`N` en 3..10) representa una etapa completa (`E5`, `E6`, `E7`, `E8`, `E9`, `E10`).
   - `numeral = 'X.Y'` (o `'INC.1'`) representa una actividad puntual.
   - `tramite IN ('MOD', 'LIQ', 'CIE')` representa un trámite transversal.

### 6.2 Matriz completa de los 13 roles activos de Contratación en QA

En la columna de alcances, `(pend)` marca filas con `confirmado = false`; el resto tiene `confirmado = true`.

| Código (`code`) / UUID referencia QA | Nombre | Permisos activos en `auth.role_permissions` | Alcances vigentes en `hiring.alcances_permiso` | Cambios vs Repo (`137`/`138`) |
|---|---|---|---|---|
| **`DIRECTORA_DE_CONTRATACION`**<br>`5220699f-243e-4147-b71b-ab9f14b0b043` | Directora De Contratación | **11 (todos):** `ver`, `editar`, `aprobar`, `decidir`, `proceso.view-all`, `proceso.assign`, `config.manage`, `reporte.view`, `plazo.terminar`, `proceso.delete`, `actividad.reabrir` | • `ver`: `TODO`, `CIE`(pend), `LIQ`(pend), `MOD`(pend)<br>• `aprobar`: `TODO`<br>• `decidir`: `TODO`, `CIE`(pend), `LIQ`(pend), `MOD`(pend)<br>• **`editar`: NINGUNO** *(ver alerta abajo)* | **ALERTA QA:** En QA se desactivó `editar: TODO` en `alcances_permiso` (aunque conserva `contratacion.editar` en `auth`). |
| **`SECRETARIO_DE_CONTRATACION`**<br>`caf12ae5-d87b-432d-809d-bb6736316eb6` | Secretario De Contratación | **7:** `ver`, `editar`, `aprobar`, `decidir`, `proceso.view-all`, `proceso.assign`, `reporte.view` | • `ver`: `TODO`, `CIE`(pend), `LIQ`(pend), `MOD`(pend)<br>• `editar`: `3.1`, `3.3`<br>• `decidir`: `CIE`(pend), `LIQ`(pend), `MOD`(pend) | Sin cambios manuales (trámites añadidos por `150`/`151`). |
| **`AREA_RADICADORA`**<br>`94d65eb8-30fb-47c2-bc67-f6d2d66254bb` | Gestor Área Radicadora | **2:** `ver`, `editar` | • `ver`: `TODO`, `CIE`(pend), `LIQ`(pend), `MOD`(pend)<br>• `editar`: `3.1`, `4.2`, `CIE`(pend), `LIQ`(pend), `MOD`(pend) | Sin cambios manuales (trámites añadidos por `150`/`151`). |
| **`ABOGADO_ESTRUCTURADOR`**<br>`dd537c28-8b4e-44d9-9393-ca60e0d573bd` | Abogado Estructurador | **6:** `ver`, `editar`, `aprobar`, `decidir`, **`plazo.terminar`**, **`actividad.reabrir`** | • `ver`: `TODO`, `CIE`, `LIQ`, `MOD`<br>• `editar`: `3.6`, `3.7`, `5.6.1`, `E5`, `E6`, `E7`, `E8`, `9.1`, `9.3`, `9.5`, `10.2`<br>• `aprobar`: `3.1`, `3.4`, `3.6`, `3.7`, `4.2`, `5.6.1`, `CIE`, `LIQ`, `MOD`<br>• `decidir`: `6.2`, **`7.3`**, `9.3`, **`E8`** | **AJUSTADO EN QA:** +`plazo.terminar`, +`actividad.reabrir`; +`editar` (`3.6`, `3.7`, `5.6.1`); +`decidir` (`7.3`, `E8`); confirmados `CIE`/`LIQ`/`MOD`. *(Evaluar si `plazo.terminar` debe ir a PROD).* |
| **`ABOGADO_REVISOR`**<br>`08fa0b9a-661f-4a89-8adb-1570e93825a9` | Abogado Revisor | **4:** `ver`, `editar`, `aprobar`, `decidir` | • `ver`: `TODO`, `CIE`(pend), `LIQ`(pend), `MOD`(pend)<br>• `aprobar`: `3.1`, `4.2`, `5.1`, `5.6.1`, `CIE`(pend), `LIQ`(pend), `MOD`(pend) | Sin cambios manuales (trámites añadidos por `150`/`151`). |
| **`GESTOR_DE_ARCHIVO_Y_SUPERVISION`**<br>`f1f525ef-a06b-43a0-bc23-13c16e15836c` | Gestor De Archivo Y Supervisión | **5:** `ver`, `editar`, `aprobar`, `decidir`, **`proceso.view-all`** | • `ver`: `E8`, `E9`, `E10`, **`CIE`**, **`LIQ`**, **`INC.1`**<br>• `editar`: **`9.1`**, `9.2`, `9.4`, `10.1`, **`10.2`**, `10.4`, **`INC.1`**<br>• `aprobar`: `9.4`<br>• `decidir`: `9.4`, `10.4` | **AJUSTADO EN QA:** +`proceso.view-all`; +`ver` (`CIE`, `LIQ`, `INC.1`); +`editar` (`9.1`, `10.2`, `INC.1`). |
| **`EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO`**<br>`2cf196e3-8e5c-47dd-ba6a-37a379fe9e4d` | Experto En Análisis Del Sector Y Del Mercado | **2:** `ver`, `aprobar` | • `ver`: `TODO`<br>• `aprobar`: `3.1`, `4.2` | Sin cambios manuales. |
| **`ASIGNADOR_DE_LIQUIDACIONES`**<br>`47311c58-247e-4d8e-bf7c-7763904ba22c` | Asignador de liquidaciones | **4:** `ver`, `decidir`, `proceso.view-all`, `proceso.assign` | • `ver`: **`CIE`**, **`LIQ`**<br>• `decidir`: **`CIE`**, **`LIQ`** | **ROL NUEVO CREADO EN QA** (`created_by = current_user`). **Debe crearse en la `174`.** |
| **`ESTRUCTURADOR_DE_APOYO`**<br>`b7c1e0a4-5d2f-4c8e-9a31-6e0f2d4b8c17` | Estructurador De Apoyo | **4:** `ver`, `editar`, `decidir`, `proceso.view-all` | • `ver`: `TODO`(pend)<br>• `editar`: `9.3`(pend)<br>• `decidir`: `9.3`(pend) | Creado por `migracion-138`. Sin cambios manuales. |
| **`ENTE_DE_CONTROL`**<br>`1e945667-d50e-4ffe-9bc4-c8028d57195f` | Ente u Organismo de Control | **1:** `ver` | • `ver`: `TODO`(pend) | Sin cambios manuales (solo consulta). |
| **`SUPER_ADMIN`**<br>`660e8400-e29b-41d4-a716-446655440001` | Super Administrador | **11 (todos)** | • `ver`, `editar`, `aprobar`, `decidir`: `TODO`(pend) | No tocar en migración (`SUPER_ADMIN` es transversal). |
| `RADICADOR_CONTRATACION`<br>`9460c2f0-c9ba-457f-8585-06099a6f9f03` | `Radicador Contratación ` *(con espacio final)* | **1:** `proceso.view-all` | *(Vacío — 0 alcances)* | **Higiene:** Rol borrador/incompleto en QA (`created_by=current_user`). **NO migrar** salvo instrucción expresa. |
| `SUPERVISOR_CONTRATACION`<br>`fa17f799-ce81-47d3-9911-368a9ef20efb` | `Supervisor Contratación ` *(con espacio final)* | **2:** `proceso.view-all`, `reporte.view` | *(Vacío — 0 alcances)* | **Higiene:** Rol borrador/incompleto en QA (`created_by=current_user`). **NO migrar** salvo instrucción expresa. |

> **Nota sobre `backend/hiring-service/src/auth/permisos.ts` (`ROLES_QUE_OTORGAN`):** El mapa de respaldo en código actualmente **no incluye** a `ASIGNADOR_DE_LIQUIDACIONES`, `GESTOR_DE_ARCHIVO_Y_SUPERVISION` ni `ABOGADO_ESTRUCTURADOR` en sus nuevos permisos transversales (`proceso.view-all`, `proceso.assign`, `actividad.reabrir`). Aunque `PermisosGuard` consulta `auth.role_permissions` (que es la fuente que manda), conviene alinear `ROLES_QUE_OTORGAN` si algún endpoint usa `tienePermiso()` fuera del guard.

### 6.3 Roles inactivos / legacy de Contratación detectados en QA (Higiene)

- **6 roles inactivos (`is_active = false`) que aún conservan filas activas en `auth.role_permissions`:**
  `ADMINISTRADOR_CONTRATACION` (`ver`), `DIRECTOR_CONTRATACION` (`ver`, `decidir`), `GESTOR_CONTRATACION` (`ver`, `aprobar`), `REVISOR_CONTRATACION` (`ver`, `aprobar`), `PROFESIONAL_CONTRATACION` (`proceso.view-all`, `reporte.view`, `editar`), `SECRETARIO_CONTRATACION` (`proceso.view-all`, `proceso.assign`, `config.manage`, `reporte.view`).
- **9 roles legacy inactivos con 0 permisos:** `EVALUADOR_FINANCIERO`, `EVALUADOR_JURIDICO`, `EVALUADOR_TECNICO`, `SUPERVISOR_CONTRATO`, `ORDENADOR_GASTO`, `ESTRUCTURADOR_TECNICO`, `APOYO_SUPERVISION`, `ARCHIVO_GESTION_DC`, `ESTRUCTURADOR_FINANCIERO`.
- **Acción en Migración `174`:** Asegurar `is_active = false` en `auth.role`, `auth.role_permissions` y `hiring.alcances_permiso` para los 14 códigos legacy de `137` + `PROFESIONAL_CONTRATACION` y `SECRETARIO_CONTRATACION`.

---

## 7. Documentos Requeridos, Categorías ZIP, Plantillas SIG y Campos Configurables

### 7.1 Categorías de documentos para descarga del expediente `.ZIP` (`hiring.categorias_documento`)

Ya sembradas por `migracion-168` y sin modificaciones adicionales en QA:
1. `ANTECEDENTES` (orden `1`, `activa = true`)
2. `CONFIDENCIALES` (orden `2`, `activa = true`)
3. `NO CONFIDENCIALES` (orden `3`, `activa = true`)
4. `DE LA ENTIDAD` (orden `4`, `activa = true`)

### 7.2 Catálogo completo de `hiring.documentos_requeridos` (68 filas en QA)

#### A. Actividad `3.1` — Documentos ACTIVOS configurados manualmente en QA (38 filas)

##### A.1 Licitación Pública (`modalidades = ["LICITACION_PUBLICA"]`, `tipologias = []`, `categoria = NULL`) — 7 documentos

| Orden | Código (`codigo`) | Nombre | Oblig. | Inf. | Plantilla (`plantilla_codigo`) |
|---:|---|---|---:|---:|---|
| 100 | `BS_FO_047_ESTUDIOS_PREVIOS_LP` | BS-FO-047 Estudios previos – LP | `true` | `false` | `BS-FO-047` |
| 110 | `BS_GU_001_GUIA_DE_ESTRUCTURACION_TECNICA_DE_ESTUDI` | BS-GU-001 Guía de estructuración técnica de estudios y documentos previos | `false` | `true` | `BS-GU-001` |
| 120 | `BS_DE_002_PLANTILLA_ANALISIS_DEL_SECTOR_Y_ESTUDIO_` | BS-DE-002 Plantilla Análisis del Sector | `true` | `false` | `Plantilla AS-EM` |
| 130 | `ESTUDIO_DE_MERCADO` | Estudio de Mercado | `true` | `false` | `NULL` |
| 140 | `MEMORANDO_DE_RADICACION_DEL_TRAMITE_A_TRAVES_DEL_A` | Memorando de radicación del trámite a través del aplicativo de gestión documental | `true` | `false` | `NULL` |
| 150 | `ANEXO_TECNICO` | Anexo Técnico | `true` | `false` | `NULL` |
| 160 | `MATRIZ_DE_RIESGOS_DEL_PROCESO` | Matriz de Riesgos del proceso | `true` | `false` | `NULL` |

##### A.2 Contratación Directa y Directa PN (`modalidades = ["CONTRATACION_DIRECTA", "CONTRATACION_DIRECTA_PN"]`) — 31 documentos

> Tipología abreviada: **PSPAG** = `"Prestación de servicios profesionales y de apoyo a la gestión"`; **PS** = `"Prestación de servicios"`.

| Orden | Código (`codigo`) | Nombre | Oblig. | Tipologías | Categoría ZIP | Vigencia (`dias` / tipo) | Plantilla |
|---:|---|---|---:|---|---|---|---|
| 170 | `CONSULTA_DE_ANTECEDENTES_JUDICIALES_POLICIA_NACION` | Consulta de antecedentes judiciales Policía Nacional de Colombia (D.A) | `true` | PSPAG | `ANTECEDENTES` | `20` CALENDARIO | `NULL` |
| 180 | `SISTEMA_REGISTRO_NACIONAL_DE_MEDIDAS_CORRECTIVAS_R` | Sistema Registro Nacional de Medidas Correctivas RNMC | `true` | PSPAG | `ANTECEDENTES` | `20` CALENDARIO | `NULL` |
| 190 | `CERTIFICADO_ANTECEDENTES_FISCALES_PERSONA_NATURAL_` | Certificado Antecedentes Fiscales Persona Natural - Contraloría General de la Nación | `true` | PSPAG | `ANTECEDENTES` | `20` CALENDARIO | `NULL` |
| 200 | `CERTIFICADO_ANTECEDENTES_DISCIPLINARIOS_PERSONA_NA` | Certificado Antecedentes Disciplinarios Persona Natural - Procuraduría General de la Nación | `true` | PSPAG | `ANTECEDENTES` | `20` CALENDARIO | `NULL` |
| 210 | `CONSULTA_DE_INHABILIDADES_DELITOS_SEXUALES_COMETID` | Consulta de Inhabilidades Delitos sexuales cometidos contra menores de 18 años Ley 1918 de 2018. | `true` | PSPAG | `ANTECEDENTES` | `20` CALENDARIO | `NULL` |
| 220 | `CERTIFICADO_REDAM_REGISTRO_DE_DEUDORES_ALIMENTARIO` | Certificado REDAM - Registro de Deudores Alimentarios Morosos | `true` | PSPAG | `ANTECEDENTES` | `20` CALENDARIO | `NULL` |
| 230 | `PANTALLAZO_DE_PROVEEDOR_DE_SECOP_II` | Pantallazo de proveedor de SECOP II (D.C) | `true` | PSPAG | `CONFIDENCIALES` | `false` | `NULL` |
| 240 | `CERTIFICADO_DE_EXAMEN_MEDICO_OCUPACIONAL_CON_ENFAS` | Certificado de examen médico ocupacional con énfasis Osteomuscular  y Visiometría | `true` | PSPAG | `CONFIDENCIALES` | `1080` CALENDARIO | `NULL` |
| 250 | `CERTIFICADO_DE_CUENTA_BANCARIA` | Certificado de cuenta bancaria | `true` | PSPAG | `CONFIDENCIALES` | `80` CALENDARIO | `NULL` |
| 260 | `REGISTRO_UNICO_TRIBUTARIO_RUT` | Registro Único Tributario (RUT) | `true` | PSPAG | `CONFIDENCIALES` | `false` | `NULL` |
| 270 | `HOJA_DE_VIDA_SISTEMA_DE_INFORMACION_Y_GESTION_DEL_` | Hoja de Vida Sistema de Información y Gestión del Empleo Público - SIGEP III | `true` | PSPAG | `CONFIDENCIALES` | `20` CALENDARIO | `NULL` |
| 280 | `DECLARACION_DE_BIENES_Y_RENTAS_Y_CONFLICTO_DE_INTE` | Declaración de Bienes y Rentas y Conflicto de Interés de la Función Publica | `true` | PSPAG | `CONFIDENCIALES` | `false` | `NULL` |
| 290 | `DOCUMENTO_DE_IDENTIFICACION_DEL_PROPONENTE` | Documento de Identificación del proponente | `true` | PS, PSPAG | `CONFIDENCIALES` | `false` | `NULL` |
| 300 | `CERTIFICADO_DE_SITUACION_MILITAR_O_COPIA_DE_LIBRET` | Certificado de Situación Militar o copia de Libreta Militar (SI APLICA) (DNC) | `false` | PSPAG | `NO CONFIDENCIALES` | `false` | `NULL` |
| 310 | `TARJETA_PROFESIONAL` | Tarjeta Profesional | `false` | PSPAG | `NO CONFIDENCIALES` | `false` | `NULL` |
| 320 | `CERTIFICADO_DE_ANTECEDENTES_PROFESIONALES` | Certificado de Antecedentes Profesionales | `false` | PSPAG | `NO CONFIDENCIALES` | `false` | `NULL` |
| 330 | `CERTIFICADO_DE_VIGENCIAS_PROFESIONALES` | Certificado de Vigencias Profesionales | `false` | PSPAG | `NO CONFIDENCIALES` | `false` | `NULL` |
| 340 | `CERTIFICACIONES_EXPERIENCIA_PARA_ACREDITAR_LA_IDON` | Certificaciones Experiencia para acreditar la idoneidad del contratista. | `true` | PSPAG | `NO CONFIDENCIALES` | `false` | `NULL` |
| 350 | `CERTIFICACIONES_DE_ESTUDIOS_PARA_ACREDITAR_LA_IDON` | Certificaciones de Estudios para acreditar la idoneidad del contratista. | `true` | PSPAG | `NO CONFIDENCIALES` | `false` | `NULL` |
| 360 | `CERTIFICADO_DE_AFILIACION_A_SALUD_Y_PENSIONES` | Certificado de Afiliación a Salud y Pensiones | `true` | PSPAG | `NO CONFIDENCIALES` | `20` CALENDARIO | `NULL` |
| 370 | `FORMATO_DE_AUTORIZACION_DE_TRATAMIENTO_DE_DATOS_ES` | Formato de Autorización de Tratamiento de Datos - ESAP (D.E) | `true` | PSPAG | `DE LA ENTIDAD` | `20` CALENDARIO | `Formato TD-FO-004` |
| 380 | `CERTIFICADO_DE_IDONEIDAD` | Certificado de Idoneidad | `true` | PSPAG | `DE LA ENTIDAD` | `false` | `Formato BS-FO-033` |
| 400 | `CERTIFICADO_DE_INEXISTENCIA_DE_PERSONAL_DE_PLANTA` | Certificado de inexistencia de personal de planta | `true` | PSPAG | `DE LA ENTIDAD` | `false` | `NULL` |
| 410 | `ESTUDIOS_PREVIOS_D_E` | Estudios previos (D.E) | `true` | PSPAG | `DE LA ENTIDAD` | `false` | `15-11-2024-BS-FO-046EPPSPAG-VFinal` |
| 420 | `ESTUDIOS_PREVIOS_CD` | Estudios Previos CD | `true` | PS | `DE LA ENTIDAD` | `false` | `BS-FO-048-EP-CD` |
| 430 | `APROBACION_VALIDACION_HOJA_DE_VIDA_SIGEP_II` | Aprobación Validación Hoja de Vida SIGEP III | `true` | PSPAG | `DE LA ENTIDAD` | `false` | `NULL` |
| 440 | `AUTORIZACION_DE_OBJETOS_IGUALES_CUANDO_APLIQUE` | Autorización de Objetos Iguales (cuando aplique) | `false` | PSPAG | `DE LA ENTIDAD` | `false` | `NULL` |
| 450 | `MEMORANDO_DE_RADICACION_DEL_TRAMITE` | Memorando de Radicación del trámite | `true` | PSPAG | `DE LA ENTIDAD` | `false` | `NULL` |
| 460 | `TABLA_DE_RIESGOS` | Tabla de Riesgos | `true` | PSPAG | `DE LA ENTIDAD` | `false` | `NULL` |
| 470 | `FORMATO_MANIDESTACION_ASEGURADORA_DE_RIESGOS_LABOR` | Formato Manidestacion Aseguradora de Riesgos Laborales (ARL) *(typo en QA)* | `true` | PSPAG | `DE LA ENTIDAD` | `false` | `Formato Manidestacion (ARL)` |

> **Observaciones críticas sobre `3.1`:**
> 1. **13 documentos de `3.1` fueron desactivados (`activo = false`) en QA:** los 7 base de migración (`BS-FO-046`, `BS-FO-047`, `BS-FO-048`, `BS-FO-061`, `MEMORANDO_SOLICITUD`, `LISTA_CHEQUEO`, `CERTIFICADO_IDONEIDAD`), el de prueba `PRUEBA_1`, 4 borradores antiguos de LP (`FORMATO_LISTA_DE_CHEQUEO...`, `FORMATO_ESTUDIOS_PREVIOS...`, `ANALISIS_DE_SECTOR...`, `FORMATO_CERTIFICADO_DE_IDONEIDAD`, `BS_FO_03307_CERT_IDONEIDAD_L_NUEVO`) y `CERTIFICADO_DE_DISPONIBILIDAD_PRESUPUESTAL` (reemplazado por la pestaña/sección nativa de CDP en `3.1`). **NO migrar `PRUEBA_1` ni los borradores inactivos.**
> 2. **Brecha funcional detectada:** Al desactivar `BS-FO-047`, `BS-FO-061`, `MEMORANDO_SOLICITUD` y `LISTA_CHEQUEO`, **las 9 modalidades restantes** (`ABREVIADA_*`, `ENAJENACION_SUBASTA`, `CONCURSO_MERITOS_*`, `MINIMA_CUANTIA`, `REGIMEN_ESPECIAL_092`) quedaron en QA con **0 documentos requeridos activos en `3.1`**. Confirmar con Contratación antes de apagar los base en esas modalidades.
> 3. **Typo en QA:** El ítem 470 dice `"Manidestacion"` tanto en `documentos_requeridos` como en `plantillas`; corregir ortografía a `"Manifestación"` si se conserva el código o alinear ambos códigos.

#### B. Actividades `5.1`, `9.5`, `10.1` y `10.2` (17 documentos activos)

| Numeral | Orden | Código | Nombre | Oblig. | Filtro (`modalidades` / `tiposModificacion` / `tramiteLiquidacion` / `contratoPasado`) | Origen |
|---|---:|---|---|---:|---|---|
| `5.1` | 10 | `AVISO_CONVOCATORIA` | Aviso de convocatoria | `true` | 9 modalidades competitivas (`LP..MC`) | Base |
| `5.1` | 20 | `PROYECTO_PLIEGO` | Proyecto de pliego de condiciones | `true` | 9 modalidades competitivas (`LP..MC`) | Base |
| `5.1` | 30 | `ACTO_JUSTIFICACION` | Acto administrativo de justificación | `true` | `CONTRATACION_DIRECTA`, `CONTRATACION_DIRECTA_PN` | Base + `165` |
| **`5.1`** | **40** | **`MINUTA`** | **Minuta** | **`true`** | **`LICITACION_PUBLICA`, `CONTRATACION_DIRECTA`, `CONTRATACION_DIRECTA_PN`** | **Manual QA** |
| `9.5` | 1 | `COPIA_CONTRATO` | Copia del contrato firmado | `true` | `contratoPasado = PASADO` | `156` |
| `9.5` | 10 | `SOLICITUD_MODIFICACION` | Solicitud de modificación firmada | `true` | Todas (`AMBOS`) | `150` |
| `9.5` | 20 | `CONCEPTO_SUPERVISOR` | Concepto del supervisor | `true` | Todas (`AMBOS`) | `150` |
| `9.5` | 30 | `CDP_ADICION` | CDP de la adición | `true` | `tiposModificacion = ["ADICION"]` | `150` |
| `9.5` | 40 | `DOCUMENTOS_CESIONARIO` | Documentos del cesionario | `true` | `tiposModificacion = ["CESION"]` | `150` |
| `10.1` | 50 | `ACTA_RECIBO` | Acta de recibo | `false` | Todas (`AMBOS`) | Base |
| `10.2` | 1 | `COPIA_CONTRATO` | Copia del contrato firmado | `true` | `contratoPasado = PASADO` | `156` |
| `10.2` | 5 | `MEMORANDO_SOLICITUD_CIERRE` | Memorando de solicitud de cierre | `true` | `tramiteLiquidacion = CIERRE` | `151` |
| `10.2` | 5 | `PROYECTO_ACTA_LIQUIDACION` | Proyecto de acta de liquidación (BS-FO-060) | `true` | `tramiteLiquidacion = LIQUIDACION`, `PLATAFORMA` | `151` |
| `10.2` | 10 | `MEMORANDO_RADICACION` | Memorando de radicación | `false` | `LIQUIDACION`, `PLATAFORMA` | Base |
| `10.2` | 20 | `VERIFICACION_ANTECEDENTES` | Verificación de antecedentes | `false` | `LIQUIDACION`, `PLATAFORMA` | Base |
| `10.2` | 30 | `INFORME_BALANCE_FINAL` | Informe o balance final | `false` | `LIQUIDACION`, `PLATAFORMA` | Base |
| `10.2` | 40 | `ACTA_RECIBO` | Acta de recibo | `false` | `LIQUIDACION`, `PLATAFORMA` | Base |

### 7.3 Plantillas SIG activas en QA (`hiring.plantillas` — 8 activas, 7 inactivas)

> **CRÍTICO PARA DEV / PRE / PROD:** Una migración SQL por sí sola crea los metadatos en `hiring.plantillas`, pero los archivos binarios deben copiarse del volumen de almacenamiento de QA (`HIRING_STORAGE_PATH`) a los demás ambientes (o versionarse en `backend/hiring-service/src/assets/plantillas/` y copiarse al desplegar).

| Código (`codigo`) | Nombre | Numeral | Ver. | Archivo en QA (`archivo_url`) | Modalidades |
|---|---|---|---:|---|---|
| `15-11-2024-BS-FO-046EPPSPAG-VFinal` | Estudios previos (D.E) | `""` | 1 | `/files/ebdbcffe2b91004dc5f76ed46a3e179a.docx` | `[]` |
| `BS-FO-048-EP-CD` | Estudios Previos CD | `""` | 1 | `/files/b723f72addc8e03944e6264c589b7b5b.docx` | `[]` |
| `BS-GU-001` | Guía de estructuración técnica de estudios y documentos previos | `""` | 1 | `/files/550184a90f43c150fb508c45e6373c07.pdf` | `[]` |
| `Formato BS-FO-033` | Certificado de Idoneidad | `""` | 1 | `/files/d0f5f25d0966f138d115b912a4f5a24a.xlsx` | `[]` |
| `Formato Manidestacion (ARL)` | Formato Manidestacion Aseguradora de Riesgos Laborales (ARL) | `""` | 1 | `/files/fadef352012b03884237ef6a27c4d40f.docx` | `[]` |
| `Formato TD-FO-004` | Formato de Autorización de Tratamiento de Datos - ESAP | `""` | 1 | `/files/1f7c66248edb564411f157573f0d106f.docx` | `[]` |
| `Plantilla AS-EM` | ANÁLISIS DE SECTOR Y ESTUDIO DE MERCADO | `""` | 1 | `/files/7c654cfb63468a2f3ea043b257f03f00.docx` | `[]` |
| `BS-FO-047` | FORMATO ESTUDIOS PREVIOS PARA PROCESOS DE CONTRATACIÓN... | `3.1` | 2 | `/files/b8cbcd4382518dc329e53ed4fdaefce2.docx` | 9 competitivas (`LP..RE092`) |

*(Las 7 inactivas en QA son: `BS-FO-033`, `BS-FO-0337`, `BS-FO-036`, `BS-FO-049`, `BS-FO-046` v2, `BS-FO-048` v2, `BS-FO-061` v1).*

### 7.4 Campos de formulario (`hiring.campos_formulario`), Firma OTP y Avisos

- **Campos configurados:** Solo la actividad **`3.1`** tiene campos (`13` totales; las otras 58 tienen `0`):
  - **Activos (9):** `objeto_contratar` (solo lectura, `obligatorio`), `area_solicitante`, `responsable_area`, `linea_paa`, `tipologia_contractual` (16 opciones alineadas al Excel v2), `fundamento_juridico`, `causal_normativa` (opcional global, obligatorio en CD/CDPN/RE092), `valor_estimado` (solo lectura), `plazo_ejecucion_dias`.
  - **Desactivados (`activo = false`, 4):** `modalidad_propuesta` (la modalidad se elige aparte, `094`), `lugar_ejecucion`, `requiere_interventoria`, `cargo_supervisor`.
- **Firma OTP (`EXIGE_FIRMA`):** **0 actividades** exigen firma en QA (`requiereFirma = false` en las 59).
- **Avisos / Notificaciones por actividad:** **0 actividades** tienen avisos personalizados ni `porCorreo = false` en QA (todas usan la configuración predeterminada del módulo).

---

## 8. Catálogos y Parámetros Complementarios en QA

### 8.1 Cronograma predeterminado (`hiring.cronograma_predeterminado*`) — **AJUSTE MANUAL EN QA**

Únicamente **`LICITACION_PUBLICA`** tiene configuración (creada/editada por `superuser@esap.edu.co`); las otras 11 modalidades tienen `0` etapas y `0` actividades:
- **`hiring.cronograma_predeterminado_etapas`:** `modalidad = 'LICITACION_PUBLICA'`, `etapa = 5`.
- **`hiring.cronograma_predeterminado` (8 actividades incluidas en Etapa 5):** `5.3`, `5.4`, `5.6`, `5.6.1`, `5.7`, `5.12`, `5.12.1`, `5.13`. (Excluidas: `5.1`, `5.2`, y todas las de etapas 6–10; `propias = []`).

### 8.2 Parámetros de Presupuesto, Comité, SMMLV, Plazos y MIPYME

| Tabla / Parámetro | Estado vigente en QA | ¿Modificado manual en QA? |
|---|---|---|
| **`hiring.cdp_antes_de_radicar`** | Solo `CONTRATACION_DIRECTA_PN` tiene `obligatorio = true, confirmado = true` (`migracion-167`). `ENAJENACION_SUBASTA` tiene `aplicaCdp = false`. Las otras 10 están en `obligatorio = false, confirmado = false`. | No (ya está en `167`). |
| **`hiring.umbrales_comite_contratacion`** | `CONTRATACION_DIRECTA`: `1000 SMMLV` (`confirmado = false`). Resto usa `cuantia_minima_comite = 1000 SMMLV`. | No (ya está en `126`). |
| **`hiring.smmlv`** | `2026 = $1.623.500` (`confirmado = false`), `2025 = $1.423.500` (`confirmado = false`). | No (pendiente confirmación oficial). |
| **`hiring.plazos_publicacion`** | `LICITACION_PUBLICA = 10 días` (`confirmado = true`); `SMC`, `SSI`, `BM`, `CMA`, `CMP = 5 días` (`confirmado = false`); `MINIMA_CUANTIA = 1 día` (`confirmado = false`); `ENA`, `TVEC`, `RE092`, `CD = NULL`; `CDPN = no aplica`. | No. |
| **`hiring.parametros_mipyme`** | `TOPE_VALOR = 511708497 PESOS` (`confirmado = true`, umbral CCE 2026); `MINIMO_MANIFESTACIONES = 2` (`confirmado = false`). | No (ya está en `126`). |

### 8.3 Tipologías, Pólizas, Amparos, Modificaciones y Contratos Pasados

- **`hiring.tipologias_contrato` (12 activas en QA — sin edición manual):** `PRESTACION_SERVICIOS_PN` (`exigeGarantias: false`), `PRESTACION_SERVICIOS_PJ`, `SUMINISTRO`, `COMPRAVENTA`, `OBRA_PUBLICA`, `CONSULTORIA`, `INTERVENTORIA`, `ARRENDAMIENTO`, `SEGUROS`, `CONVENIO_ASOCIACION` (`false`), `CONVENIO_INTERADMINISTRATIVO` (`false`), `COMODATO` (`false`).
  - **Brecha contra Excel v2 (filas 78–94):** El Excel v2 lista **16 tipologías** (que sí figuran en el desplegable `tipologia_contractual` de `3.1`), pero en `hiring.tipologias_contrato` **faltan**: `Contrato Interadministrativo`, `Mandato`, `Convenio Marco`, `Concesión`, `Asociación público-privada` y `Otros tipos de contrato` (mientras QA incluye `SEGUROS` y separa `CONSULTORIA` de `INTERVENTORIA`). Se recomienda validar con Contratación si se homologan en la `174` o en una migración posterior.
- **`hiring.tipos_poliza` (4 activas):** `CUMPLIMIENTO_ENTIDADES_ESTATALES`, `RESPONSABILIDAD_CIVIL`, `GARANTIA_BANCARIA`, `PATRIMONIO_AUTONOMO` (igual a `145`).
- **`hiring.tipos_amparo` (7 activos):** `CUMPLIMIENTO`, `BUEN_MANEJO_ANTICIPO`, `SALARIOS_PRESTACIONES`, `CALIDAD_SERVICIO` (`amparaTrasElContrato: true`), `CALIDAD_BIENES` (`true`), `ESTABILIDAD_OBRA` (`true`), `RESPONSABILIDAD_CIVIL` (igual a `145`).
- **`hiring.tipos_modificacion` (8 activos, todos `confirmado = false`):** `ADICION`, `PRORROGA`, `CESION`, `ACLARATORIO`, `SUSPENSION` (`vaSola: true`), `REANUDACION` (`vaSola: true`), `TERMINACION_ANTICIPADA` (`vaSola: true`), `OTRO` (coincide con Excel v2 filas 68–75; igual a `150`).
- **`hiring.campos_contrato_pasado` (9 activos, todos `confirmado = false`):** `contratista`, `documento_contratista`, `objeto`, `valor`, `plazo`, `fecha_suscripcion`, `fecha_terminacion` (solo liquidación), `supervisor`, `secopUrl` (igual a `156`).

### 8.4 Parámetros de Alertas, Opciones de Desarrollo y PAA

- **`hiring.parametros_alerta` (13 parámetros):** `anticipacion_amparo=30`, `anticipacion_cdp=30`, `anticipacion_rp=30`, `anticipacion_liquidacion=30`, `tolerancia_sin_abogado=2`, `plazo_acta_comite=10`, `plazo_memorando_comite=10`, `anticipacion_cronograma=5`, `hora_aviso=7`, `cuantia_minima_comite=1000`, `meses_aviso_liquidacion=1`, `meses_fin_aviso_liquidacion=30`, **`exigir_fin_plazo_para_liquidar=0`**.
  - **PRECAUCIÓN:** `exigir_fin_plazo_para_liquidar = 0` es una **opción de desarrollo/pruebas** (permite radicar liquidaciones y cierres sin esperar a que venza el plazo de ejecución). **NO incluir `= 0` en una migración que correrá en PRE/PROD**; dejarla en `1` por defecto y activarla manualmente solo en DEV/QA si el equipo de pruebas lo necesita.
- **PAA (`hiring.paa_regiones`, `hiring.paa_campos_visibles`):** 2 regiones (`SEDE_CENTRAL` prefijo `LINEA`, `CHOCO` prefijo `CHOCO`, de `migracion-097`) y 23 campos configurados (sin cambios manuales fuera de la carga operativa de líneas del PAA 2026/2027, que son datos transaccionales y no deben ir en migración).

---

## 9. Especificación Técnica y Blueprint SQL para la Migración Única (`174`)

**Archivo sugerido:** `backend/hiring-service/db/migrations/174_sincronizar_configuracion_qa_contratacion.sql`  
**Prerrequisito:** Haber ejecutado las migraciones `001`–`173` en el ambiente destino.

### 9.1 Decisiones a confirmar antes de correr la `174` en PRE/PROD (5 puntos)

1. **`CONTRATACION_DIRECTA_PN` (`8.6, 8.7, 8.8, 9.1`):** ¿Mantenerlas en `NO_APLICA` como hoy en QA, o reactivarlas para cumplir el Excel v2 (`SI`)?
2. **`DIRECTORA_DE_CONTRATACION` (`editar: TODO`):** ¿Dejarla sin alcance `editar` (como está hoy en QA) o restaurar `editar: TODO` (como la `137`)?
3. **`ABOGADO_ESTRUCTURADOR` (`contratacion.plazo.terminar`):** Es una llave de pruebas que acorta términos legales; en DEV/QA es útil, pero confirmar si debe retirarse antes de PROD.
4. **Documentos de `3.1` en las otras 9 modalidades:** Al desactivar `BS-FO-047`, `BS-FO-061`, `MEMORANDO_SOLICITUD` y `LISTA_CHEQUEO` igual que en QA, esas 9 modalidades quedan sin documentos en `3.1`. Se sugiere desactivarlos solo para `LICITACION_PUBLICA`, `CONTRATACION_DIRECTA` y `CONTRATACION_DIRECTA_PN` (o dejarlos activos para las otras 9 modalidades hasta que Contratación cargue sus listas).
5. **Typo `"Manidestacion"` y `Abogado del caso`:** Confirmar si se corrige a `"Manifestación"` y si se archiva el puesto huérfano `Abogado del caso`.

### 9.2 Estructura SQL idempotente de referencia (`174_sincronizar_configuracion_qa_contratacion.sql`)

```sql
-- ============================================================================
-- 174 · Sincronización de ajustes vigentes de QA de Contratación hacia DEV/PRE/PROD
--
-- Consolida en una sola migración idempotente todos los ajustes realizados
-- desde UI en QA hasta el 2026-12-21 sobre:
--   1. Roles y permisos (auth.role, auth.role_permissions) + saneamiento legacy
--   2. Alcances por etapa y trámite (hiring.alcances_permiso)
--   3. Puestos del proceso (hiring.puestos_proceso)
--   4. Cadenas de aprobación (hiring.cadenas_aprobacion) y Trámites
--   5. Versión activa del flujo (hiring.flujo_versiones, hiring.flujo_asignaciones)
--   6. Exclusiones de matriz en CONTRATACION_DIRECTA_PN (8.6, 8.7, 8.8, 9.1)
--   7. Documentos requeridos (3.1 y 5.1) y plantillas SIG activas
--   8. Cronograma predeterminado de LICITACION_PUBLICA
--
-- Prerrequisito: migraciones 001..173 + copia de los 8 binarios de plantillas
-- en HIRING_STORAGE_PATH (/files/...).
-- Idempotente.
-- ============================================================================

BEGIN;

-- =================================================== 1. ROLES Y PERMISOS ==

INSERT INTO auth.role (id, code, name, description, category, icon, color, type, is_active,
                       alcance, created_by, created_at, updated_at, sistema_destino)
VALUES (
  '47311c58-247e-4d8e-bf7c-7763904ba22c'::uuid,
  'ASIGNADOR_DE_LIQUIDACIONES',
  'Asignador de liquidaciones',
  'Asignador de trámites de liquidación y cierre',
  'sistema', 'Shield', '#003DA5', 'personalizado', true,
  '{"tipo": "Global", "cetap": "Todos", "programa": "Todos", "territorial": "Todas"}'::jsonb,
  'migracion-174', now(), now(), 'Backoffice'
)
ON CONFLICT (code) DO UPDATE
   SET name = EXCLUDED.name,
       is_active = true,
       updated_by = 'migracion-174',
       updated_at = now();

CREATE TEMP TABLE roles_174 (code varchar(60) PRIMARY KEY) ON COMMIT DROP;
INSERT INTO roles_174 VALUES
  ('DIRECTORA_DE_CONTRATACION'),
  ('SECRETARIO_DE_CONTRATACION'),
  ('AREA_RADICADORA'),
  ('ABOGADO_ESTRUCTURADOR'),
  ('ABOGADO_REVISOR'),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION'),
  ('EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO'),
  ('ASIGNADOR_DE_LIQUIDACIONES'),
  ('ESTRUCTURADOR_DE_APOYO');

CREATE TEMP TABLE permisos_174 (rol varchar(60), permiso varchar(100)) ON COMMIT DROP;
INSERT INTO permisos_174 VALUES
  -- Directora de Contratación (11)
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.ver'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.editar'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.aprobar'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.decidir'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.config.manage'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.proceso.view-all'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.proceso.assign'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.proceso.delete'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.plazo.terminar'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.reporte.view'),
  ('DIRECTORA_DE_CONTRATACION', 'contratacion.actividad.reabrir'),
  -- Secretario de Contratación (7)
  ('SECRETARIO_DE_CONTRATACION', 'contratacion.ver'),
  ('SECRETARIO_DE_CONTRATACION', 'contratacion.editar'),
  ('SECRETARIO_DE_CONTRATACION', 'contratacion.aprobar'),
  ('SECRETARIO_DE_CONTRATACION', 'contratacion.decidir'),
  ('SECRETARIO_DE_CONTRATACION', 'contratacion.proceso.view-all'),
  ('SECRETARIO_DE_CONTRATACION', 'contratacion.proceso.assign'),
  ('SECRETARIO_DE_CONTRATACION', 'contratacion.reporte.view'),
  -- Gestor Área Radicadora (2)
  ('AREA_RADICADORA', 'contratacion.ver'),
  ('AREA_RADICADORA', 'contratacion.editar'),
  -- Abogado Estructurador (6)
  ('ABOGADO_ESTRUCTURADOR', 'contratacion.ver'),
  ('ABOGADO_ESTRUCTURADOR', 'contratacion.editar'),
  ('ABOGADO_ESTRUCTURADOR', 'contratacion.aprobar'),
  ('ABOGADO_ESTRUCTURADOR', 'contratacion.decidir'),
  ('ABOGADO_ESTRUCTURADOR', 'contratacion.plazo.terminar'),
  ('ABOGADO_ESTRUCTURADOR', 'contratacion.actividad.reabrir'),
  -- Abogado Revisor (4)
  ('ABOGADO_REVISOR', 'contratacion.ver'),
  ('ABOGADO_REVISOR', 'contratacion.editar'),
  ('ABOGADO_REVISOR', 'contratacion.aprobar'),
  ('ABOGADO_REVISOR', 'contratacion.decidir'),
  -- Gestor de Archivo y Supervisión (5)
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'contratacion.ver'),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'contratacion.editar'),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'contratacion.aprobar'),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'contratacion.decidir'),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'contratacion.proceso.view-all'),
  -- Experto en Análisis del Sector y del Mercado (2)
  ('EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO', 'contratacion.ver'),
  ('EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO', 'contratacion.aprobar'),
  -- Asignador de Liquidaciones (4)
  ('ASIGNADOR_DE_LIQUIDACIONES', 'contratacion.ver'),
  ('ASIGNADOR_DE_LIQUIDACIONES', 'contratacion.decidir'),
  ('ASIGNADOR_DE_LIQUIDACIONES', 'contratacion.proceso.view-all'),
  ('ASIGNADOR_DE_LIQUIDACIONES', 'contratacion.proceso.assign'),
  -- Estructurador de Apoyo (4)
  ('ESTRUCTURADOR_DE_APOYO', 'contratacion.ver'),
  ('ESTRUCTURADOR_DE_APOYO', 'contratacion.editar'),
  ('ESTRUCTURADOR_DE_APOYO', 'contratacion.decidir'),
  ('ESTRUCTURADOR_DE_APOYO', 'contratacion.proceso.view-all');

INSERT INTO auth.role_permissions (id_rol, id_permission, is_active, created_at, updated_at)
SELECT r.id, p.id_permission, true, now(), now()
  FROM permisos_174 s
  JOIN auth.role r ON r.code = s.rol
  JOIN auth.permission p ON p.code = s.permiso
ON CONFLICT (id_rol, id_permission) DO UPDATE
   SET is_active = true, updated_at = now()
 WHERE auth.role_permissions.is_active IS DISTINCT FROM true;

UPDATE auth.role_permissions rp
   SET is_active = false, updated_at = now()
  FROM auth.role r, auth.permission p
 WHERE rp.id_rol = r.id AND rp.id_permission = p.id_permission
   AND r.code IN (SELECT code FROM roles_174)
   AND p.code LIKE 'contratacion.%'
   AND rp.is_active IS DISTINCT FROM false
   AND NOT EXISTS (SELECT 1 FROM permisos_174 s WHERE s.rol = r.code AND s.permiso = p.code);

-- Saneamiento: apagar permisos residuales en roles legacy inactivos
UPDATE auth.role_permissions rp
   SET is_active = false, updated_at = now()
  FROM auth.role r, auth.permission p
 WHERE rp.id_rol = r.id AND rp.id_permission = p.id_permission
   AND r.is_active = false
   AND p.code LIKE 'contratacion.%'
   AND rp.is_active = true;

-- ============================================== 2. ALCANCES POR ETAPA ==

CREATE TEMP TABLE alcances_174 (
  rol varchar(60), accion varchar(10), etapa smallint, numeral varchar(20),
  tramite varchar(10), confirmado boolean
) ON COMMIT DROP;

INSERT INTO alcances_174 VALUES
  -- Directora de Contratación (NOTA: si se aprueba restaurar editar=TODO, añadir ('DIRECTORA_DE_CONTRATACION','editar',NULL,NULL,NULL,true))
  ('DIRECTORA_DE_CONTRATACION', 'ver',     NULL, NULL, NULL,  true),
  ('DIRECTORA_DE_CONTRATACION', 'ver',     NULL, NULL, 'MOD', false),
  ('DIRECTORA_DE_CONTRATACION', 'ver',     NULL, NULL, 'LIQ', false),
  ('DIRECTORA_DE_CONTRATACION', 'ver',     NULL, NULL, 'CIE', false),
  ('DIRECTORA_DE_CONTRATACION', 'aprobar', NULL, NULL, NULL,  true),
  ('DIRECTORA_DE_CONTRATACION', 'decidir', NULL, NULL, NULL,  true),
  ('DIRECTORA_DE_CONTRATACION', 'decidir', NULL, NULL, 'MOD', false),
  ('DIRECTORA_DE_CONTRATACION', 'decidir', NULL, NULL, 'LIQ', false),
  ('DIRECTORA_DE_CONTRATACION', 'decidir', NULL, NULL, 'CIE', false),

  -- Secretario de Contratación
  ('SECRETARIO_DE_CONTRATACION', 'ver',     NULL, NULL, NULL,  true),
  ('SECRETARIO_DE_CONTRATACION', 'ver',     NULL, NULL, 'MOD', false),
  ('SECRETARIO_DE_CONTRATACION', 'ver',     NULL, NULL, 'LIQ', false),
  ('SECRETARIO_DE_CONTRATACION', 'ver',     NULL, NULL, 'CIE', false),
  ('SECRETARIO_DE_CONTRATACION', 'editar',  NULL, '3.1', NULL, true),
  ('SECRETARIO_DE_CONTRATACION', 'editar',  NULL, '3.3', NULL, true),
  ('SECRETARIO_DE_CONTRATACION', 'decidir', NULL, NULL, 'MOD', false),
  ('SECRETARIO_DE_CONTRATACION', 'decidir', NULL, NULL, 'LIQ', false),
  ('SECRETARIO_DE_CONTRATACION', 'decidir', NULL, NULL, 'CIE', false),

  -- Gestor Área Radicadora
  ('AREA_RADICADORA', 'ver',    NULL, NULL,  NULL,  true),
  ('AREA_RADICADORA', 'ver',    NULL, NULL,  'MOD', false),
  ('AREA_RADICADORA', 'ver',    NULL, NULL,  'LIQ', false),
  ('AREA_RADICADORA', 'ver',    NULL, NULL,  'CIE', false),
  ('AREA_RADICADORA', 'editar', NULL, '3.1', NULL,  true),
  ('AREA_RADICADORA', 'editar', NULL, '4.2', NULL,  true),
  ('AREA_RADICADORA', 'editar', NULL, NULL,  'MOD', false),
  ('AREA_RADICADORA', 'editar', NULL, NULL,  'LIQ', false),
  ('AREA_RADICADORA', 'editar', NULL, NULL,  'CIE', false),

  -- Abogado Estructurador
  ('ABOGADO_ESTRUCTURADOR', 'ver',     NULL, NULL,    NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'ver',     NULL, NULL,    'MOD', true),
  ('ABOGADO_ESTRUCTURADOR', 'ver',     NULL, NULL,    'LIQ', true),
  ('ABOGADO_ESTRUCTURADOR', 'ver',     NULL, NULL,    'CIE', true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  5,    NULL,    NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  6,    NULL,    NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  7,    NULL,    NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  8,    NULL,    NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  NULL, '3.6',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  NULL, '3.7',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  NULL, '5.6.1', NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  NULL, '9.1',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  NULL, '9.3',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  NULL, '9.5',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'editar',  NULL, '10.2',  NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, '3.1',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, '3.4',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, '3.6',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, '3.7',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, '4.2',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, '5.6.1', NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, NULL,    'MOD', true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, NULL,    'LIQ', true),
  ('ABOGADO_ESTRUCTURADOR', 'aprobar', NULL, NULL,    'CIE', true),
  ('ABOGADO_ESTRUCTURADOR', 'decidir', NULL, '6.2',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'decidir', NULL, '7.3',   NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'decidir', 8,    NULL,    NULL,  true),
  ('ABOGADO_ESTRUCTURADOR', 'decidir', NULL, '9.3',   NULL,  true),

  -- Abogado Revisor
  ('ABOGADO_REVISOR', 'ver',     NULL, NULL,    NULL,  true),
  ('ABOGADO_REVISOR', 'ver',     NULL, NULL,    'MOD', false),
  ('ABOGADO_REVISOR', 'ver',     NULL, NULL,    'LIQ', false),
  ('ABOGADO_REVISOR', 'ver',     NULL, NULL,    'CIE', false),
  ('ABOGADO_REVISOR', 'aprobar', NULL, '3.1',   NULL,  true),
  ('ABOGADO_REVISOR', 'aprobar', NULL, '4.2',   NULL,  true),
  ('ABOGADO_REVISOR', 'aprobar', NULL, '5.1',   NULL,  true),
  ('ABOGADO_REVISOR', 'aprobar', NULL, '5.6.1', NULL,  true),
  ('ABOGADO_REVISOR', 'aprobar', NULL, NULL,    'MOD', false),
  ('ABOGADO_REVISOR', 'aprobar', NULL, NULL,    'LIQ', false),
  ('ABOGADO_REVISOR', 'aprobar', NULL, NULL,    'CIE', false),

  -- Gestor de Archivo y Supervisión
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'ver',     8,    NULL,    NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'ver',     9,    NULL,    NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'ver',     10,   NULL,    NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'ver',     NULL, 'INC.1', NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'ver',     NULL, NULL,    'LIQ', true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'ver',     NULL, NULL,    'CIE', true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'editar',  NULL, '9.1',   NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'editar',  NULL, '9.2',   NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'editar',  NULL, '9.4',   NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'editar',  NULL, '10.1',  NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'editar',  NULL, '10.2',  NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'editar',  NULL, '10.4',  NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'editar',  NULL, 'INC.1', NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'aprobar', NULL, '9.4',   NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'decidir', NULL, '9.4',   NULL,  true),
  ('GESTOR_DE_ARCHIVO_Y_SUPERVISION', 'decidir', NULL, '10.4',  NULL,  true),

  -- Experto en Análisis del Sector y del Mercado
  ('EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO', 'ver',     NULL, NULL,  NULL, true),
  ('EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO', 'aprobar', NULL, '3.1', NULL, true),
  ('EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO', 'aprobar', NULL, '4.2', NULL, true),

  -- Asignador de Liquidaciones
  ('ASIGNADOR_DE_LIQUIDACIONES', 'ver',     NULL, NULL, 'LIQ', true),
  ('ASIGNADOR_DE_LIQUIDACIONES', 'ver',     NULL, NULL, 'CIE', true),
  ('ASIGNADOR_DE_LIQUIDACIONES', 'decidir', NULL, NULL, 'LIQ', true),
  ('ASIGNADOR_DE_LIQUIDACIONES', 'decidir', NULL, NULL, 'CIE', true),

  -- Estructurador de Apoyo
  ('ESTRUCTURADOR_DE_APOYO', 'ver',     NULL, NULL,  NULL, false),
  ('ESTRUCTURADOR_DE_APOYO', 'editar',  NULL, '9.3', NULL, false),
  ('ESTRUCTURADOR_DE_APOYO', 'decidir', NULL, '9.3', NULL, false);

UPDATE hiring.alcances_permiso ap
   SET activo = false, updated_at = now()
  FROM auth.role r
 WHERE r.id = ap.rol_id AND ap.activo
   AND r.code IN (SELECT code FROM roles_174)
   AND NOT EXISTS (
     SELECT 1 FROM alcances_174 s
      WHERE s.rol = r.code AND s.accion = ap.accion
        AND COALESCE(s.etapa, 0) = COALESCE(ap.etapa, 0)
        AND COALESCE(s.numeral, '') = COALESCE(ap.numeral, '')
        AND COALESCE(s.tramite, '') = COALESCE(ap.tramite, ''));

UPDATE hiring.alcances_permiso ap
   SET confirmado = s.confirmado, updated_at = now()
  FROM auth.role r, alcances_174 s
 WHERE r.id = ap.rol_id AND ap.activo
   AND s.rol = r.code AND s.accion = ap.accion
   AND COALESCE(s.etapa, 0) = COALESCE(ap.etapa, 0)
   AND COALESCE(s.numeral, '') = COALESCE(ap.numeral, '')
   AND COALESCE(s.tramite, '') = COALESCE(ap.tramite, '')
   AND ap.confirmado IS DISTINCT FROM s.confirmado;

INSERT INTO hiring.alcances_permiso (rol_id, accion, etapa, numeral, tramite, confirmado, created_by)
SELECT r.id, s.accion, s.etapa, s.numeral, s.tramite, s.confirmado, 'migracion-174'
  FROM alcances_174 s
  JOIN auth.role r ON r.code = s.rol
 WHERE NOT EXISTS (
   SELECT 1 FROM hiring.alcances_permiso ap
    WHERE ap.rol_id = r.id AND ap.accion = s.accion AND ap.activo
      AND COALESCE(ap.etapa, 0) = COALESCE(s.etapa, 0)
      AND COALESCE(ap.numeral, '') = COALESCE(s.numeral, '')
      AND COALESCE(ap.tramite, '') = COALESCE(s.tramite, ''));

-- ============================================== 3. PUESTOS DEL PROCESO ==

INSERT INTO hiring.puestos_proceso
  (nombre, descripcion, obligatorio, orden, rol_id, en_procesos, en_tramites, activo, created_by, updated_by)
SELECT 'Análisis del sector y estudio de mercado', NULL, false, 100,
       (SELECT id FROM auth.role WHERE code = 'EXPERTO_EN_ANALISIS_DEL_SECTOR_Y_DEL_MERCADO' LIMIT 1),
       true, false, true, 'migracion-174', 'migracion-174'
 WHERE NOT EXISTS (
   SELECT 1 FROM hiring.puestos_proceso
    WHERE lower(nombre) = lower('Análisis del sector y estudio de mercado') AND activo);

-- Retirar puesto antiguo reemplazado en QA (y opcionalmente 'Abogado del caso' si se aprueba saneamiento)
UPDATE hiring.puestos_proceso
   SET activo = false, updated_by = 'migracion-174', updated_at = now()
 WHERE activo AND lower(nombre) IN (
   lower('Revisor estudios de sector y de mercado')
   -- , lower('Abogado del caso')  -- descomentar tras confirmar saneamiento
 );

-- =========================================== 4. CADENAS DE APROBACIÓN ==

CREATE TEMP TABLE cadenas_174 (
  nombre varchar(160), descripcion text, permite_mismo boolean, al_corregir varchar(10), escalones jsonb
) ON COMMIT DROP;

INSERT INTO cadenas_174 VALUES
  ('Revisión del estudio previo',
   'El abogado estructurador y el revisor de estudios de sector y de mercado, el abogado revisor y la Directora de Contratación (migración 137).',
   true, 'DIRECTO',
   '[
     {"nombre":"Estructurador y revisor estudios de sector y de mercado","edicion":"NO","puestos":["Abogado estructurador","Análisis del sector y estudio de mercado"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR"],"reglaDecision":"TODOS","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Abogado revisor","edicion":"NO","puestos":["Abogado revisor"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Abogado estructurador","edicion":"DOCUMENTOS","puestos":["Abogado estructurador"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Jefe","edicion":"NO","puestos":[],"roles":["DIRECTORA_DE_CONTRATACION"],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER","NEGAR"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[2,3]}
   ]'::jsonb),
  ('Revisión del estudio previo – Persona Natural',
   'La revisión del estudio previo sin revisor de estudios de sector y de mercado: en Contratación Directa – Persona Natural no hay estudio de mercado que revisar (lote QA #6, MEJ-012).',
   true, 'DIRECTO',
   '[
     {"nombre":"Revisión inicial","edicion":"NO","puestos":["Abogado estructurador"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Abogado revisor","edicion":"NO","puestos":["Abogado revisor"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Abogado estructurador","edicion":"DOCUMENTOS","puestos":["Abogado estructurador"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Jefe","edicion":"NO","puestos":[],"roles":["DIRECTORA_DE_CONTRATACION"],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER","NEGAR"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[2,3]}
   ]'::jsonb),
  ('Visto bueno de la modificación',
   'Pasos 8 a 10: el revisor incorpora los últimos ajustes a la minuta y la jefe da el visto bueno. Devolver al que envió es devolverle la minuta al abogado.',
   false, 'DIRECTO',
   '[
     {"nombre":"Revisor","edicion":"DOCUMENTOS","puestos":["Abogado revisor"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Jefe","edicion":"NO","puestos":[],"roles":["DIRECTORA_DE_CONTRATACION"],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER","NEGAR"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[1]}
   ]'::jsonb),
  ('Visto bueno de la liquidación',
   'Pasos 8 a 10: la líder da el visto bueno y remite a la jefe. Devolver al que envió es devolverle el acta al abogado.',
   false, 'DIRECTO',
   '[
     {"nombre":"Líder","edicion":"NO","puestos":["Líder de liquidaciones"],"roles":[],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[]},
     {"nombre":"Jefe","edicion":"NO","puestos":[],"roles":["DIRECTORA_DE_CONTRATACION"],"personas":[],"papeles":[],"acciones":["APROBAR","DEVOLVER"],"reglaDecision":"UNO","devuelveAlArea":true,"devuelveAEscalones":[1]}
   ]'::jsonb);

-- Resolver nombres de puesto -> UUIDs del ambiente destino
UPDATE cadenas_174 c
   SET escalones = (
     SELECT jsonb_agg(
              e || jsonb_build_object('puestos', (
                SELECT COALESCE(jsonb_agg(p.id::text ORDER BY o.n), '[]'::jsonb)
                  FROM jsonb_array_elements_text(e -> 'puestos') WITH ORDINALITY o(nombre, n)
                  JOIN hiring.puestos_proceso p ON lower(p.nombre) = lower(o.nombre) AND p.activo))
              ORDER BY i)
       FROM jsonb_array_elements(c.escalones) WITH ORDINALITY x(e, i));

UPDATE hiring.cadenas_aprobacion ca
   SET descripcion = c.descripcion,
       escalones = c.escalones,
       permite_mismo_aprobador = c.permite_mismo,
       al_corregir = c.al_corregir,
       updated_by = 'migracion-174',
       updated_at = now()
  FROM cadenas_174 c
 WHERE ca.nombre = c.nombre AND ca.activa
   AND (ca.escalones IS DISTINCT FROM c.escalones
     OR ca.permite_mismo_aprobador <> c.permite_mismo
     OR ca.al_corregir IS DISTINCT FROM c.al_corregir);

INSERT INTO hiring.cadenas_aprobacion
  (nombre, descripcion, escalones, permite_mismo_aprobador, al_corregir, activa, created_by, updated_by)
SELECT c.nombre, c.descripcion, c.escalones, c.permite_mismo, c.al_corregir, true, 'migracion-174', 'migracion-174'
  FROM cadenas_174 c
 WHERE NOT EXISTS (SELECT 1 FROM hiring.cadenas_aprobacion ca WHERE ca.nombre = c.nombre AND ca.activa);

-- ============================================== 5. FLUJO ACTIVO (v9 QA) ==

CREATE TEMP TABLE flujo_174 (
  numeral varchar(10), modalidad varchar(60), la_hace text, puesto text,
  aprobacion text, cadena text, escalon text[], secuencia jsonb
) ON COMMIT DROP;

INSERT INTO flujo_174 VALUES
  ('3.1',   NULL,                      NULL,      NULL,                    'CADENA',  'Revisión del estudio previo',                  NULL, NULL),
  ('3.1',   'CONTRATACION_DIRECTA_PN', NULL,      NULL,                    'CADENA',  'Revisión del estudio previo – Persona Natural', NULL, NULL),
  ('3.6',   NULL,                      'PUESTO',  'Abogado estructurador', NULL,      NULL,                                           NULL, NULL),
  ('3.7',   NULL,                      'PUESTO',  'Abogado estructurador', NULL,      NULL,                                           NULL, NULL),
  ('4.2',   NULL,                      'PERMISO', NULL,                    'ESCALON', NULL, ARRAY['Abogado estructurador'],                 NULL),
  ('5.1',   NULL,                      'PERMISO', NULL,                    'NINGUNA', NULL,                                           NULL, NULL),
  ('5.2',   NULL,                      'PERMISO', NULL,                    'NINGUNA', NULL, NULL, '{"dependeDe": ["4.2"], "noBloquea": true}'),
  ('5.3',   NULL,                      'PERMISO', NULL,                    'NINGUNA', NULL, NULL, '{"dependeDe": null, "noBloquea": true}'),
  ('5.4',   NULL,                      'PERMISO', NULL,                    'NINGUNA', NULL, NULL, '{"dependeDe": ["5.3"], "noBloquea": true}'),
  ('5.6.1', NULL,                      'PUESTO',  'Abogado estructurador', 'CADENA',  'Revisión del pliego definitivo',               NULL, NULL),
  ('5.12',  NULL,                      NULL,      NULL,                    NULL,      NULL, NULL, '{"dependeDe": ["5.7"], "noBloquea": false}'),
  ('5.13',  NULL,                      'PUESTO',  'Abogado estructurador', NULL,      NULL,                                           NULL, NULL),
  ('8.8',   NULL,                      NULL,      NULL,                    NULL,      NULL, NULL, '{"dependeDe": ["8.1"], "noBloquea": false}'),
  ('9.1',   NULL,                      NULL,      NULL,                    NULL,      NULL, NULL, '{"dependeDe": null, "noBloquea": true}'),
  ('9.5',   NULL,                      NULL,      NULL,                    NULL,      NULL, NULL, '{"dependeDe": ["8.1"], "noBloquea": true}'),
  ('10.4',  NULL,                      NULL,      NULL,                    NULL,      NULL, NULL, '{"dependeDe": ["10.2"], "noBloquea": false}');

-- Aplicar la misma lógica idempotente de migracion-141 (comparación EXCEPT incluyendo modalidad)
-- para crear nueva versión ACTIVA solo si difiere y migrar procesos EN_CURSO / ADJUDICADO.

-- ================================= 6. EXCLUSIONES MATRIZ DIRECTA PN ==
-- (Validar decisión #1 del §9.1 antes de ejecutar en PRE/PROD)

INSERT INTO hiring.actividades_excluidas (numeral, modalidad, motivo)
VALUES
  ('8.6', 'CONTRATACION_DIRECTA_PN', 'Ajuste vigente en QA (2026-12): excluida en Contratación Directa – Persona Natural'),
  ('8.7', 'CONTRATACION_DIRECTA_PN', 'Ajuste vigente en QA (2026-12): excluida en Contratación Directa – Persona Natural'),
  ('8.8', 'CONTRATACION_DIRECTA_PN', 'Ajuste vigente en QA (2026-12): excluida en Contratación Directa – Persona Natural'),
  ('9.1', 'CONTRATACION_DIRECTA_PN', 'Ajuste vigente en QA (2026-12): excluida en Contratación Directa – Persona Natural')
ON CONFLICT (numeral, modalidad) DO NOTHING;

-- ======================= 7. DOCUMENTOS REQUERIDOS, PLANTILLAS Y CRONOGRAMA ==
-- a) Upsert de las 8 plantillas activas de §7.3 en hiring.plantillas (requiere copiar los 8 binarios en /files).
-- b) Upsert en hiring.documentos_requeridos de:
--      - Los 7 documentos activos de 3.1 para LICITACION_PUBLICA (§7.2 A.1)
--      - Los 31 documentos activos de 3.1 para CONTRATACION_DIRECTA y CONTRATACION_DIRECTA_PN (§7.2 A.2),
--        resolviendo categoria_id por nombre contra hiring.categorias_documento (ANTECEDENTES, CONFIDENCIALES,
--        NO CONFIDENCIALES, DE LA ENTIDAD) y fijando controla_vigencia / vigencia_dias / vigencia_tipo_dias.
--      - El documento MINUTA en 5.1 (orden 40, modalidades LP/CD/CDPN).
--      - Desactivación (activo = false) de los antiguos documentos de 3.1 reemplazados (ver decisión #4 de §9.1).
-- c) Cronograma predeterminado para LICITACION_PUBLICA:

INSERT INTO hiring.cronograma_predeterminado_etapas (modalidad, etapa, updated_by)
VALUES ('LICITACION_PUBLICA', 5, 'migracion-174')
ON CONFLICT (modalidad, etapa) DO NOTHING;

INSERT INTO hiring.cronograma_predeterminado (modalidad, numeral, etapa, orden, updated_by)
SELECT 'LICITACION_PUBLICA', v.numeral, 5, v.orden, 'migracion-174'
  FROM (VALUES
    ('5.3', 10), ('5.4', 20), ('5.6', 30), ('5.6.1', 40),
    ('5.7', 50), ('5.12', 60), ('5.12.1', 70), ('5.13', 80)
  ) AS v(numeral, orden)
 WHERE NOT EXISTS (
   SELECT 1 FROM hiring.cronograma_predeterminado c
    WHERE c.modalidad = 'LICITACION_PUBLICA' AND c.numeral = v.numeral);

COMMIT;
```

---

## 10. Checklist de Verificación Post-Migración (en DEV / PRE / PROD)

Tras aplicar `174_sincronizar_configuracion_qa_contratacion.sql` y copiar los 8 archivos de plantillas en `HIRING_STORAGE_PATH`, ejecutar estas verificaciones:

1. **Validación automática del flujo:** `GET /services/hiring/api/v1/configuracion/flujo-versiones/validacion` debe devolver **0 elementos con `gravedad: "ERROR"`** (solo los 2 avisos de secuencia esperados en `5.2` y `5.13`).
2. **Diagnóstico de puestos:** `GET /services/hiring/api/v1/configuracion/puestos/diagnostico` debe devolver `[]` (si se archivó `Abogado del caso`).
3. **Cadenas sin alertas:** `GET /services/hiring/api/v1/configuracion/cadenas-aprobacion` debe devolver `problemas: []` en las **8 cadenas** (verificando que ya no aparezca el rol inactivo `DIRECTOR_CONTRATACION`).
4. **Permisos por etapa y roles:** `GET /services/hiring/api/v1/alcance/roles` debe listar todos los roles operativos (incluyendo `ASIGNADOR_DE_LIQUIDACIONES`, `ABOGADO_ESTRUCTURADOR` y `GESTOR_DE_ARCHIVO_Y_SUPERVISION` actualizados) y ningún rol legacy activo.
5. **Descarga de plantillas SIG:** Probar descarga desde `Contratación → Configuraciones → Plantillas` para las 8 plantillas activas (HTTP 200, sin 404 de archivo faltante).
6. **Prueba humo end-to-end (PSPAG Persona Natural):** Crear un proceso en `CONTRATACION_DIRECTA_PN`, verificar que `3.1` exige los 30 documentos PSPAG agrupados en las 4 carpetas ZIP + CDP obligatorio + cadena de 4 escalones (`Revisión del estudio previo – Persona Natural`), y que al radicar en `3.3` solo solicita designar `Abogado estructurador` y `Abogado revisor` (no `Análisis del sector y estudio de mercado`).
