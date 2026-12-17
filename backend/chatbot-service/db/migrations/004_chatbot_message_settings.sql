BEGIN;

CREATE TABLE IF NOT EXISTS chatbot.message_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  mensajes JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(mensajes) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth."user" (id_user) ON DELETE SET NULL
);

INSERT INTO chatbot.message_settings (singleton) VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

-- La administración de roles asigna este permiso a los roles autorizados de Planeación.
INSERT INTO auth.permission (id_permission, code, name, description, id_module, is_active, created_at, updated_at)
SELECT gen_random_uuid(), 'chatbot.mensajes.edit', 'Editar mensajes del chatbot',
       'Permite publicar el saludo, los textos de los menús, las guías y la despedida del chatbot institucional.',
       m.id_module, true, NOW(), NOW()
  FROM auth.module m WHERE m.code = 'chatbot'
ON CONFLICT (code) DO NOTHING;

COMMIT;
