-- Cerberos SMS Platform — Schema PostgreSQL
-- Ejecutar: psql -U cerberos_sms -d cerberos_sms -f setup.sql

CREATE TABLE IF NOT EXISTS clientes (
  id        SERIAL PRIMARY KEY,
  nombre    VARCHAR(255),
  numero    VARCHAR(20) NOT NULL UNIQUE,
  opt_out   BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campanas (
  id           SERIAL PRIMARY KEY,
  nombre       VARCHAR(255) NOT NULL,
  mensaje      TEXT NOT NULL,
  status       VARCHAR(20) DEFAULT 'borrador',
  total        INTEGER DEFAULT 0,
  enviados     INTEGER DEFAULT 0,
  entregados   INTEGER DEFAULT 0,
  fallidos     INTEGER DEFAULT 0,
  pendientes   INTEGER DEFAULT 0,
  rate_pm      INTEGER DEFAULT 100,
  created_at   TIMESTAMP DEFAULT NOW(),
  started_at   TIMESTAMP,
  completed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS campana_contactos (
  campana_id INTEGER REFERENCES campanas(id) ON DELETE CASCADE,
  cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
  PRIMARY KEY (campana_id, cliente_id)
);

CREATE TABLE IF NOT EXISTS envios (
  id            SERIAL PRIMARY KEY,
  campana_id    INTEGER REFERENCES campanas(id) ON DELETE SET NULL,
  cliente_id    INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
  numero        VARCHAR(20) NOT NULL,
  mensaje       TEXT NOT NULL,
  status        VARCHAR(20) DEFAULT 'pendiente',
  twilio_sid    VARCHAR(100),
  error_code    VARCHAR(20),
  error_message TEXT,
  enviado_at    TIMESTAMP,
  entregado_at  TIMESTAMP,
  created_at    TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_envios_campana    ON envios(campana_id);
CREATE INDEX IF NOT EXISTS idx_envios_twilio_sid ON envios(twilio_sid);
CREATE INDEX IF NOT EXISTS idx_envios_status     ON envios(status);
CREATE INDEX IF NOT EXISTS idx_clientes_numero   ON clientes(numero);

CREATE TABLE IF NOT EXISTS configuracion (
  clave      VARCHAR(100) PRIMARY KEY,
  valor      TEXT,
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO configuracion (clave, valor)
VALUES ('mocean_api_token', ''), ('mocean_from', 'Cerberos')
ON CONFLICT (clave) DO NOTHING;
