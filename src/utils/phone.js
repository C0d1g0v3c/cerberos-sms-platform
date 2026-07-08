const { parsePhoneNumber, isValidPhoneNumber } = require('libphonenumber-js');

/**
 * Normaliza un número a formato E.164
 * Acepta números mexicanos con o sin prefijo
 */
function normalizePhone(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/\s+/g, '').trim();

  try {
    // Intento directo con libphonenumber
    if (isValidPhoneNumber(cleaned, 'MX')) {
      const parsed = parsePhoneNumber(cleaned, 'MX');
      return parsed.format('E.164');
    }
    // Si viene con + ya
    if (cleaned.startsWith('+') && isValidPhoneNumber(cleaned)) {
      const parsed = parsePhoneNumber(cleaned);
      return parsed.format('E.164');
    }
    return null;
  } catch {
    return null;
  }
}

module.exports = { normalizePhone };
