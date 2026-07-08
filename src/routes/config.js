const express = require('express');
const router  = express.Router();
const db      = require('../config/db');

// GET /api/config — Lee toda la configuración (valores sensibles enmascarados)
router.get('/', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT clave, valor, updated_at FROM configuracion');
    const config = {};
    for (const row of rows) {
      // Enmascara la API key para no exponerla en el frontend
      if (row.clave === 'mocean_api_token' && row.valor) {
        config[row.clave] = {
          valor:      row.valor.slice(0, 6) + '••••••••••••••••' + row.valor.slice(-4),
          configurado: row.valor.length > 0,
          updated_at:  row.updated_at,
        };
      } else {
        config[row.clave] = { valor: row.valor, updated_at: row.updated_at };
      }
    }
    res.json(config);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/config — Guarda un valor de configuración
router.post('/', async (req, res) => {
  const { clave, valor } = req.body;
  if (!clave || valor === undefined) {
    return res.status(400).json({ error: 'Faltan clave o valor' });
  }

  try {
    await db.query(
      `INSERT INTO configuracion (clave, valor, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, updated_at = NOW()`,
      [clave, valor]
    );
    res.json({ ok: true, mensaje: 'Configuración guardada.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Helper exportable para que el worker lea la API key
async function getConfig(clave) {
  const { rows } = await db.query(
    'SELECT valor FROM configuracion WHERE clave = $1', [clave]
  );
  return rows[0]?.valor || null;
}

module.exports = router;
module.exports.getConfig = getConfig;
