require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const path       = require('path');
const rateLimit  = require('express-rate-limit');

// Arranca el worker de SMS
require('./workers/smsWorker');

const app = express();

// ── Seguridad ─────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());

// ── Rate limiting API ─────────────────────────────────────────────
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max:      500,
  standardHeaders: true,
  legacyHeaders:   false,
}));

// ── Body parsers ──────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ── Logging ───────────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('[:date[clf]] :method :url :status :response-time ms'));
}

// ── Rutas API ─────────────────────────────────────────────────────
app.use('/api/sms',       require('./routes/sms'));
app.use('/api/campanas',  require('./routes/campanas'));
app.use('/api/contactos', require('./routes/contactos'));
app.use('/api/webhooks',  require('./routes/webhooks'));
app.use('/api/stats',     require('./routes/stats'));

// Invalida cache de credenciales de Mocean al guardar desde el dashboard
// (debe ir ANTES del router de config para poder llamar a next())
const smsWorker = require('./workers/smsWorker');
app.post('/api/config', (req, res, next) => { smsWorker.invalidateApiKeyCache(); next(); });
app.use('/api/config',    require('./routes/config'));

// Health check
app.get('/api/health', (req, res) => res.json({ ok: true, ts: new Date() }));

// ── Frontend estático ─────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../public')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ── Arranque ──────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🐺 Cerberos SMS Platform corriendo en http://localhost:${PORT}`);
  console.log(`   Entorno: ${process.env.NODE_ENV || 'development'}`);
  console.log(`   Mocean:  remitente "${process.env.MOCEAN_FROM || 'Cerberos'}"${process.env.MOCEAN_API_TOKEN ? '' : ' (API token desde dashboard)'}\n`);
});
