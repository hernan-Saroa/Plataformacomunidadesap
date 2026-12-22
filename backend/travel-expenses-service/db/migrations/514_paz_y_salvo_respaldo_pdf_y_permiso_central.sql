SET client_encoding = 'UTF8';

-- ============================================================================
-- Migration: 514_paz_y_salvo_respaldo_pdf_y_permiso_central.sql
-- Created: 2026-12-17
-- Description: EFDS-1311 / RF-LEG-003 (Paz y Salvo de Viaticos):
--   1. Agrega respaldo binario `archivo_pdf` (BYTEA) en travel_expenses.paz_y_salvos
--      para que los PDFs firmados sobrevivan a redespliegues sin depender de
--      volumenes adicionales en Docker (siempre validados contra archivo_sha256).
--   2. Asegura que tanto COORDINADOR_COMISIONES_VIATICOS como
--      COORDINADOR_GRUPO_COMISIONES tengan los permisos travel_expenses:paz_y_salvo.manage
--      y travel_expenses:paz_y_salvo.central en auth.role_permissions.
-- ============================================================================

DO $$
DECLARE
    v_module_id UUID;
    v_perm_manage_id UUID;
    v_perm_central_id UUID;
    v_role_id UUID;
    v_role_code TEXT;
BEGIN
    -- 1. Columna de respaldo PDF en travel_expenses.paz_y_salvos
    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'travel_expenses'
          AND table_name = 'paz_y_salvos'
    ) THEN
        ALTER TABLE travel_expenses.paz_y_salvos
            ADD COLUMN IF NOT EXISTS archivo_pdf BYTEA;
    END IF;

    -- 2. Asegurar permisos de emision central para roles de Coordinacion de Comisiones
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'module')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'permission')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'role')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'role_permissions')
    THEN
        SELECT id_module INTO v_module_id
        FROM auth.module
        WHERE code = 'viaticos'
        LIMIT 1;

        IF v_module_id IS NULL THEN
            SELECT id_module INTO v_module_id
            FROM auth.module
            WHERE code ILIKE '%viatico%'
            LIMIT 1;
        END IF;

        IF v_module_id IS NOT NULL THEN
            INSERT INTO auth.permission (id_permission, code, name, description, id_module, is_active, created_at, updated_at)
            VALUES (
                gen_random_uuid(),
                'travel_expenses:paz_y_salvo.manage',
                U&'Emitir paz y salvo de Vi\00e1ticos',
                U&'Consultar pendientes, firmar por OTP y descargar paz y salvos con trazabilidad',
                v_module_id,
                TRUE,
                NOW(),
                NOW()
            )
            ON CONFLICT (code) DO NOTHING;

            INSERT INTO auth.permission (id_permission, code, name, description, id_module, is_active, created_at, updated_at)
            VALUES (
                gen_random_uuid(),
                'travel_expenses:paz_y_salvo.central',
                'Paz y salvo: central',
                U&'Emisi\00f3n restringida por la territorial de la persona; no concede alcance nacional.',
                v_module_id,
                TRUE,
                NOW(),
                NOW()
            )
            ON CONFLICT (code) DO NOTHING;

            SELECT id_permission INTO v_perm_manage_id
            FROM auth.permission
            WHERE code = 'travel_expenses:paz_y_salvo.manage';

            SELECT id_permission INTO v_perm_central_id
            FROM auth.permission
            WHERE code = 'travel_expenses:paz_y_salvo.central';

            FOREACH v_role_code IN ARRAY ARRAY[
                'COORDINADOR_COMISIONES_VIATICOS',
                'COORDINADOR_GRUPO_COMISIONES'
            ]
            LOOP
                SELECT id INTO v_role_id
                FROM auth.role
                WHERE code = v_role_code
                LIMIT 1;

                IF v_role_id IS NOT NULL THEN
                    IF v_perm_manage_id IS NOT NULL AND NOT EXISTS (
                        SELECT 1 FROM auth.role_permissions
                        WHERE id_rol = v_role_id AND id_permission = v_perm_manage_id
                    ) THEN
                        INSERT INTO auth.role_permissions (id_rol, id_permission)
                        VALUES (v_role_id, v_perm_manage_id);
                    END IF;

                    IF v_perm_central_id IS NOT NULL AND NOT EXISTS (
                        SELECT 1 FROM auth.role_permissions
                        WHERE id_rol = v_role_id AND id_permission = v_perm_central_id
                    ) THEN
                        INSERT INTO auth.role_permissions (id_rol, id_permission)
                        VALUES (v_role_id, v_perm_central_id);
                    END IF;
                END IF;
            END LOOP;
        END IF;
    END IF;
END $$;
