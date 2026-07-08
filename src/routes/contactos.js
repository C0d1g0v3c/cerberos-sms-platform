const express  = require('express');
const multer   = require('multer');
const { parse } = require('csv-parse');
const router   = express.Router();
const db       = require('../config/db');
const { normalizePhone } = require('../utils/phone');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// GET /api/contactos
router.get('/', async (req, res) => {
  try {
    const page  = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;
    const search = req.query.q ? `%${req.query.q}%` : '%';

    const { rows } = await db.query(
      `SELECT id, nombre, numero, opt_out, created_at
       FROM clientes
       WHERE (numero ILIKE $1 OR nombre ILIKE $1)
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [search, limit, offset]
    );

    const { rows: [{ count }] } = await db.query(
      `SELECT COUNT(*) FROM clientes WHERE (numero ILIKE $1 OR nombre ILIKE $1)`,
      [search]
    );

    res.json({ data: rows, total: parseInt(count), page, limit });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/contactos — Agregar uno
router.post('/', async (req, res) => {
  const { numero, nombre = null } = req.body;
  if (!numero) return res.status(400).json({ error: 'Número requerido' });

  const e164 = normalizePhone(numero);
  if (!e164) return res.status(400).json({ error: 'Número inválido' });

  try {
    const { rows: [c] } = await db.query(
      `INSERT INTO clientes (numero, nombre) VALUES ($1, $2)
       ON CONFLICT (numero) DO UPDATE SET nombre = COALESCE(EXCLUDED.nombre, clientes.nombre)
       RETURNING *`,
      [e164, nombre]
    );
    res.status(201).json(c);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/contactos/:id (opt-out)
router.delete('/:id', async (req, res) => {
  try {
    await db.query('UPDATE clientes SET opt_out = TRUE WHERE id = $1', [req.params.id]);
    res.json({ ok: true, mensaje: 'Contacto marcado como opt-out.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/contactos/csv — Subida masiva
router.post('/csv', upload.single('archivo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No se recibió ningún archivo' });

  const results = { importados: 0, duplicados: 0, invalidos: 0, errores: [] };

  const records = await new Promise((resolve, reject) => {
    parse(req.file.buffer, {
      columns:           true,
      skip_empty_lines:  true,
      trim:              true,
      bom:               true,
    }, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
  });

  for (const row of records) {
    // Detecta columnas flexibles
    const rawNum  = row.numero || row.telefono || row.phone || row.cel || Object.values(row)[0];
    const rawNom  = row.nombre || row.name || row.cliente || Object.values(row)[1] || null;
    const e164    = normalizePhone(rawNum);

    if (!e164) {
      results.invalidos++;
      if (results.errores.length < 10) results.errores.push(`Inválido: ${rawNum}`);
      continue;
    }

    try {
      const { rowCount } = await db.query(
        `INSERT INTO clientes (numero, nombre) VALUES ($1, $2)
         ON CONFLICT (numero) DO NOTHING`,
        [e164, rawNom]
      );
      if (rowCount > 0) results.importados++;
      else results.duplicados++;
    } catch (e) {
      results.invalidos++;
    }
  }

  res.json(results);
});

module.exports = router;
