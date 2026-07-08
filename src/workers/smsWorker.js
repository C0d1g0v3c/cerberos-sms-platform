require('dotenv').config();
const Bull          = require('bull');
const db            = require('../config/db');
const { getConfig } = require('../routes/config');

// Cache de credenciales de Mocean para no golpear la DB en cada mensaje
let apiKeyCache    = null;
let senderCache    = null;
let cachedAt       = 0;
const CACHE_TTL    = 60 * 1000; // 60 segundos

async function getApiKey() {
  const now = Date.now();
  if (apiKeyCache && (now - cachedAt) < CACHE_TTL) return apiKeyCache;
  const keyFromDB  = await getConfig('mocean_api_token');
  const key        = keyFromDB || process.env.MOCEAN_API_TOKEN || '';
  apiKeyCache    = key;
  cachedAt       = now;
  return key;
}

async function getSender() {
  const now = Date.now();
  if (senderCache && (now - cachedAt) < CACHE_TTL) return senderCache;
  const senderFromDB = await getConfig('mocean_from');
  const sender       = senderFromDB || process.env.MOCEAN_FROM || 'Cerberos';
  senderCache = sender;
  return sender;
}

// Invalida el cache cuando se actualiza la config desde el dashboard
function invalidateApiKeyCache() {
  apiKeyCache = null;
  senderCache = null;
  cachedAt    = 0;
}

const smsQueue = new Bull('sms-queue', {
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT) || 6379,
  },
  limiter: {
    max:      100,
    duration: 60000,
  },
  defaultJobOptions: {
    attempts: 3,
    backoff:  { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail:     200,
  },
});

// ── Procesador principal ──────────────────────────────────────────
smsQueue.process(async (job) => {
  const { envioId, numero, mensaje, campanaId } = job.data;

  const apiKey = await getApiKey();
  if (!apiKey) throw new Error('API Token de Mocean no configurado. Ve a Ajustes en el dashboard.');
  const sender = await getSender();

  // Mocean espera el número con código de país SIN el prefijo "+"
  const destino = String(numero).replace(/^\+/, '');

  // URL pública para que Mocean notifique el delivery report (DLR)
  const dlrUrl = process.env.WEBHOOK_BASE_URL
    ? `${process.env.WEBHOOK_BASE_URL.replace(/\/$/, '')}/api/webhooks/mocean`
    : undefined;

  try {
    const params = new URLSearchParams({
      'mocean-from':        sender,
      'mocean-to':          destino,
      'mocean-text':        mensaje,
      'mocean-resp-format': 'json',
    });
    if (dlrUrl) {
      params.set('mocean-dlr-mask', '1');
      params.set('mocean-dlr-url',  dlrUrl);
    }

    const resp = await fetch('https://rest.moceanapi.com/rest/2/sms', {
      method:  'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type':  'application/x-www-form-urlencoded',
        'Accept':        'application/json',
      },
      body: params.toString(),
    });

    const result = await resp.json();
    const msg0   = result.messages && result.messages[0];

    // status 0 = aceptado por Mocean; cualquier otro valor es error
    if (!resp.ok || !msg0 || Number(msg0.status) !== 0) {
      throw new Error(msg0?.err_msg || result.err_msg || `Error ${resp.status}`);
    }

    const msgId = msg0.msgid ? String(msg0.msgid) : null;

    await db.query(
      `UPDATE envios
         SET status = 'enviado', twilio_sid = $1, enviado_at = NOW()
       WHERE id = $2`,
      [msgId, envioId]
    );

    if (campanaId) {
      await db.query(
        'UPDATE campanas SET enviados = enviados + 1, pendientes = pendientes - 1 WHERE id = $1',
        [campanaId]
      );
    }

    return { id: msgId };
  } catch (err) {
    await db.query(
      `UPDATE envios SET status = 'fallido', error_code = 'ERR', error_message = $1 WHERE id = $2`,
      [err.message, envioId]
    );

    if (campanaId) {
      await db.query(
        'UPDATE campanas SET fallidos = fallidos + 1, pendientes = pendientes - 1 WHERE id = $1',
        [campanaId]
      );
    }

    throw err;
  }
});

smsQueue.on('completed', (job) =>
  console.log(`[SMS] ✓ Job ${job.id} — ${job.data.numero}`)
);
smsQueue.on('failed', (job, err) =>
  console.error(`[SMS] ✗ Job ${job.id} — ${job.data.numero} — ${err.message}`)
);

module.exports = smsQueue;
module.exports.invalidateApiKeyCache = invalidateApiKeyCache;
