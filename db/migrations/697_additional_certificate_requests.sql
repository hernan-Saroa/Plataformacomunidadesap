-- Flujo independiente. No se reservan consecutivos ni se escriben certificados laborales.
BEGIN;

CREATE TABLE IF NOT EXISTS certification.additional_certificate_codes (
  document text PRIMARY KEY,
  challenge uuid NOT NULL UNIQUE,
  code_hash text NOT NULL,
  applicant jsonb NOT NULL,
  attempts smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS additional_codes_created ON certification.additional_certificate_codes(created_at);

CREATE TABLE IF NOT EXISTS certification.additional_certificate_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number text UNIQUE NOT NULL,
  kind text NOT NULL CHECK (kind IN ('CERTIFICATE','OTHER')),
  subject text NOT NULL,
  description text NOT NULL,
  applicant jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_REVIEW','APPROVED','REJECTED')),
  draft jsonb,
  reason text,
  pdf bytea,
  delivery text CHECK (delivery IN ('SENDING','SENT','FAILED','OMITTED')),
  history jsonb NOT NULL DEFAULT '[]',
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'APPROVED') = (pdf IS NOT NULL)),
  CHECK ((status = 'REJECTED') = (reason IS NOT NULL)),
  CHECK ((status IN ('APPROVED','REJECTED')) = (delivery IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS additional_requests_created ON certification.additional_certificate_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS additional_requests_status ON certification.additional_certificate_requests(status, created_at DESC);

INSERT INTO auth.permission (id_permission, code, name, description, id_module, is_active, created_at, updated_at)
VALUES (gen_random_uuid(), 'certificados-laborales.additional.manage', 'Gestionar certificados adicionales',
  'Revisar, editar, aprobar, rechazar, enviar y consultar el historial de certificados adicionales',
  (SELECT id_module FROM auth.module WHERE code='certificados-laborales'), TRUE, now(), now())
ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description, updated_at=now();

-- No heredar acceso por gestionar correcciones. Respetar revocaciones posteriores.
INSERT INTO auth.role_permissions (id_rol,id_permission,is_active,created_at,updated_at)
SELECT r.id,p.id_permission,TRUE,now(),now()
FROM auth.role r CROSS JOIN auth.permission p
WHERE r.code IN ('ADMIN','SUPER_ADMIN') AND p.code='certificados-laborales.additional.manage'
ON CONFLICT (id_rol,id_permission) DO NOTHING;

COMMIT;
