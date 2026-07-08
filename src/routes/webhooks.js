const express = require('express');
const router  = express.Router();
const db      = require('../config/db');

// PUT /api/webhooks/mocean
// Mocean llama a este endpoint (delivery report) cuando cambia el status de un SMS.
// Parámetros (form-urlencoded o query): mocean-msgid, mocean-to, mocean-from,
//   mocean-dlr-status (1=Success, 2=Failed, 3=Expired), mocean-error-code
const moceanDlr = async (req, res) => {
  const p       = { ...(req.query || {}), ...(req.body || {}) };
  const msgid   = p['mocean-msgid'];
  const dlr     = p['mocean-dlr-status'];
  const errCode = p['mocean-error-code'];

  if (!msgid) return res.sendStatus(200);

  try {
    const statusMap = {
      '1': 'entregado', // Success
      '2': 'fallido',   // Failed
      '3': 'fallido',   // Expired
    };

    const nuevoStatus = statusMap[String(dlr)] || 'fallido';

    const { rows: [envio] } = await db.query(
      `UPDATE envios
         SET status       = $1,
             error_code   = $2,
             error_message= $3,
             entregado_at = CASE WHEN $1 = 'entregado' THEN NOW() ELSE entregado_at END
       WHERE twilio_sid   = $4
       RETURNING campana_id, status`,
      [nuevoStatus, errCode || null, dlr ? `DLR status ${dlr}` : null, String(msgid)]
    );

    // Actualiza contadores en campaña
    if (envio?.campana_id) {
      if (nuevoStatus === 'entregado') {
        await db.query(
          'UPDATE campanas SET entregados = entregados + 1 WHERE id = $1',
          [envio.campana_id]
        );
      } else if (nuevoStatus === 'fallido') {
        await db.query(
          'UPDATE campanas SET fallidos = fallidos + 1 WHERE id = $1',
          [envio.campana_id]
        );
      }

      // Verifica si la campaña completó
      await db.query(
        `UPDATE campanas
           SET status = 'completada', completed_at = NOW()
         WHERE id = $1
           AND pendientes = 0
           AND status = 'activa'`,
        [envio.campana_id]
      );
    }
  } catch (err) {
    console.error('[Webhook]', err.message);
  }

  res.sendStatus(200);
};

// Mocean envía el DLR por PUT; aceptamos POST también por robustez.
const parseDlr = express.urlencoded({ extended: false });
router.put('/mocean',  parseDlr, moceanDlr);
router.post('/mocean', parseDlr, moceanDlr);

module.exports = router;
