const express    = require('express');
const { body, validationResult } = require('express-validator');
const router     = express.Router();
const db         = require('../config/db');
const smsQueue   = require('../workers/smsWorker');
const { normalizePhone } = require('../utils/phone');

// POST /api/sms/send — Envío individual
router.post('/send',
  [
    body('numero').notEmpty().withMessage('Número requerido'),
    body('mensaje').notEmpty().isLength({ max: 1600 }).withMessage('Mensaje requerido (máx 1600 chars)'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { numero, mensaje, nombre = null } = req.body;
    const e164 = normalizePhone(numero);

    if (!e164) {
      return res.status(400).json({ error: 'Número inválido. Usa formato mexicano (10 dígitos) o E.164 (+52...)' });
    }

    try {
      // Upsert contacto
      const { rows: [cliente] } = await db.query(
        `INSERT INTO clientes (numero, nombre)
         VALUES ($1, $2)
         ON CONFLICT (numero) DO UPDATE SET nombre = COALESCE(EXCLUDED.nombre, clientes.nombre)
         RETURNING id, opt_out`,
        [e164, nombre]
      );

      if (cliente.opt_out) {
        return res.status(400).json({ error: 'Este número ha solicitado no recibir mensajes (opt-out).' });
      }

      // Registra envío
      const { rows: [envio] } = await db.query(
        `INSERT INTO envios (cliente_id, numero, mensaje, status)
         VALUES ($1, $2, $3, 'pendiente') RETURNING id`,
        [cliente.id, e164, mensaje]
      );

      // Encola
      await smsQueue.add({ envioId: envio.id, numero: e164, mensaje, campanaId: null });

      res.json({ ok: true, envioId: envio.id, numero: e164 });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error interno al encolar el mensaje.' });
    }
  }
);

module.exports = router;
