const express  = require('express');
const { body, validationResult } = require('express-validator');
const router   = express.Router();
const db       = require('../config/db');
const smsQueue = require('../workers/smsWorker');

// GET /api/campanas — Lista todas las campañas
router.get('/', async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT id, nombre, mensaje, status, total, enviados, entregados, fallidos, pendientes, created_at, started_at, completed_at
       FROM campanas ORDER BY created_at DESC LIMIT 100`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/campanas/:id — Detalle de campaña
router.get('/:id', async (req, res) => {
  try {
    const { rows: [campana] } = await db.query(
      'SELECT * FROM campanas WHERE id = $1', [req.params.id]
    );
    if (!campana) return res.status(404).json({ error: 'Campaña no encontrada' });

    const { rows: envios } = await db.query(
      `SELECT e.id, c.nombre, e.numero, e.status, e.enviado_at, e.entregado_at, e.error_message
       FROM envios e LEFT JOIN clientes c ON c.id = e.cliente_id
       WHERE e.campana_id = $1 ORDER BY e.id DESC LIMIT 200`,
      [req.params.id]
    );

    res.json({ ...campana, envios });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campanas — Crear campaña con contactos
router.post('/',
  [
    body('nombre').notEmpty().withMessage('Nombre requerido'),
    body('mensaje').notEmpty().isLength({ max: 1600 }).withMessage('Mensaje requerido'),
    body('contactos').isArray({ min: 1 }).withMessage('Se necesita al menos un contacto'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { nombre, mensaje, contactos } = req.body;
    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const { rows: [campana] } = await client.query(
        `INSERT INTO campanas (nombre, mensaje, total, pendientes) VALUES ($1, $2, $3, $3) RETURNING id`,
        [nombre, mensaje, contactos.length]
      );

      for (const clienteId of contactos) {
        await client.query(
          'INSERT INTO campana_contactos (campana_id, cliente_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [campana.id, clienteId]
        );
      }

      await client.query('COMMIT');
      res.status(201).json({ id: campana.id, mensaje: 'Campaña creada. Listo para iniciar.' });
    } catch (err) {
      await client.query('ROLLBACK');
      res.status(500).json({ error: err.message });
    } finally {
      client.release();
    }
  }
);

// POST /api/campanas/:id/iniciar — Encola todos los mensajes
router.post('/:id/iniciar', async (req, res) => {
  const client = await db.connect();
  try {
    const { rows: [campana] } = await client.query(
      'SELECT * FROM campanas WHERE id = $1', [req.params.id]
    );
    if (!campana) return res.status(404).json({ error: 'Campaña no encontrada' });
    if (!['borrador', 'pausada'].includes(campana.status)) {
      return res.status(400).json({ error: `No se puede iniciar una campaña en status "${campana.status}"` });
    }

    // Obtiene contactos que aún no tienen envío registrado en esta campaña
    const { rows: contactos } = await client.query(
      `SELECT c.id AS cliente_id, c.numero
       FROM campana_contactos cc
       JOIN clientes c ON c.id = cc.cliente_id
       WHERE cc.campana_id = $1
         AND c.opt_out = FALSE
         AND NOT EXISTS (
           SELECT 1 FROM envios e
           WHERE e.campana_id = $1 AND e.cliente_id = c.id
         )`,
      [campana.id]
    );

    await client.query(
      `UPDATE campanas SET status = 'activa', started_at = COALESCE(started_at, NOW()) WHERE id = $1`,
      [campana.id]
    );

    // Crea registros de envío y encola jobs
    let encolados = 0;
    for (const { cliente_id, numero } of contactos) {
      const { rows: [envio] } = await client.query(
        `INSERT INTO envios (campana_id, cliente_id, numero, mensaje, status)
         VALUES ($1, $2, $3, $4, 'pendiente') RETURNING id`,
        [campana.id, cliente_id, numero, campana.mensaje]
      );

      await smsQueue.add({
        envioId:    envio.id,
        numero,
        mensaje:    campana.mensaje,
        campanaId:  campana.id,
      });

      encolados++;
    }

    res.json({ ok: true, encolados, mensaje: `${encolados} mensajes encolados para envío.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// POST /api/campanas/:id/pausar
router.post('/:id/pausar', async (req, res) => {
  try {
    const { rows: [c] } = await db.query('SELECT status FROM campanas WHERE id = $1', [req.params.id]);
    if (!c) return res.status(404).json({ error: 'Campaña no encontrada' });
    if (c.status !== 'activa') return res.status(400).json({ error: 'Solo se puede pausar una campaña activa' });

    await smsQueue.pause();
    await db.query("UPDATE campanas SET status = 'pausada' WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campanas/:id/cancelar
router.post('/:id/cancelar', async (req, res) => {
  try {
    await db.query(
      "UPDATE campanas SET status = 'cancelada', completed_at = NOW() WHERE id = $1",
      [req.params.id]
    );
    // Marca pendientes como fallidos
    await db.query(
      "UPDATE envios SET status = 'fallido', error_message = 'Campaña cancelada' WHERE campana_id = $1 AND status = 'pendiente'",
      [req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
