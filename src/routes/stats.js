const express = require('express');
const router  = express.Router();
const db      = require('../config/db');

// GET /api/stats — Resumen general para el dashboard
router.get('/', async (req, res) => {
  try {
    const [totales, hoy, campanas_activas, ultimas] = await Promise.all([
      // Totales históricos
      db.query(`
        SELECT
          COUNT(*)                                    AS total_envios,
          SUM(CASE WHEN status = 'entregado' THEN 1 ELSE 0 END) AS entregados,
          SUM(CASE WHEN status = 'fallido'   THEN 1 ELSE 0 END) AS fallidos,
          SUM(CASE WHEN status = 'enviado'   THEN 1 ELSE 0 END) AS enviados
        FROM envios
      `),

      // Hoy
      db.query(`
        SELECT
          COUNT(*) AS total_hoy,
          SUM(CASE WHEN status = 'entregado' THEN 1 ELSE 0 END) AS entregados_hoy
        FROM envios WHERE created_at >= CURRENT_DATE
      `),

      // Campañas activas
      db.query(`SELECT COUNT(*) AS activas FROM campanas WHERE status = 'activa'`),

      // Últimas 5 campañas
      db.query(`
        SELECT id, nombre, status, total, enviados, entregados, fallidos, created_at
        FROM campanas ORDER BY created_at DESC LIMIT 5
      `),
    ]);

    res.json({
      totales:          totales.rows[0],
      hoy:              hoy.rows[0],
      campanas_activas: parseInt(campanas_activas.rows[0].activas),
      ultimas_campanas: ultimas.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
