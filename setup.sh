#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# Cerberos SMS Platform — Setup Ubuntu Server
# Ejecutar con: chmod +x setup.sh && sudo ./setup.sh
# ═══════════════════════════════════════════════════════════════
set -e

GREEN='\033[0;32m'; TEAL='\033[0;36m'; RED='\033[0;31m'; NC='\033[0m'
ok()  { echo -e "${GREEN}✓ $1${NC}"; }
msg() { echo -e "${TEAL}→ $1${NC}"; }
err() { echo -e "${RED}✗ $1${NC}"; exit 1; }

echo ""
echo "🐺  Cerberos SMS Platform — Instalación"
echo "═══════════════════════════════════════"
echo ""

# ── 1. Sistema ────────────────────────────────────────────────
msg "Actualizando sistema..."
apt-get update -qq && apt-get upgrade -y -qq
ok "Sistema actualizado"

# ── 2. Node.js 22 ────────────────────────────────────────────
msg "Instalando Node.js 22..."
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - -qq
apt-get install -y -qq nodejs
ok "Node.js $(node -v) instalado"

# ── 3. PostgreSQL ─────────────────────────────────────────────
msg "Instalando PostgreSQL..."
apt-get install -y -qq postgresql postgresql-contrib
systemctl enable --now postgresql
ok "PostgreSQL instalado y activo"

# ── 4. Redis ──────────────────────────────────────────────────
msg "Instalando Redis..."
apt-get install -y -qq redis-server
# Configura Redis para producción
sed -i 's/^# maxmemory-policy.*/maxmemory-policy allkeys-lru/' /etc/redis/redis.conf
systemctl enable --now redis-server
ok "Redis instalado y activo"

# ── 5. PM2 ────────────────────────────────────────────────────
msg "Instalando PM2..."
npm install -g pm2 -q
ok "PM2 instalado"

# ── 6. Base de datos ──────────────────────────────────────────
msg "Creando base de datos y usuario..."
DB_PASS="${DB_PASSWORD:-CAMBIA_ESTA_PASSWORD}"
sudo -u postgres psql -c "CREATE USER cerberos_sms WITH PASSWORD '${DB_PASS}';" 2>/dev/null || true
sudo -u postgres psql -c "CREATE DATABASE cerberos_sms OWNER cerberos_sms;" 2>/dev/null || true
ok "Base de datos 'cerberos_sms' lista"

# ── 7. Dependencias npm ───────────────────────────────────────
msg "Instalando dependencias del proyecto..."
npm install --production
ok "Dependencias instaladas"

# ── 8. Schema SQL ─────────────────────────────────────────────
msg "Aplicando schema de base de datos..."
sudo -u postgres psql -d cerberos_sms -f setup.sql
ok "Schema aplicado"

# ── 9. .env ───────────────────────────────────────────────────
if [ ! -f .env ]; then
  cp .env.example .env
  msg "Archivo .env creado desde .env.example"
  echo ""
  echo -e "${RED}⚠  IMPORTANTE: Edita el archivo .env con tu API Token de Mocean (o configúralo en Ajustes):${NC}"
  echo "   nano .env"
  echo ""
fi

# ── 10. Logs ──────────────────────────────────────────────────
mkdir -p logs
ok "Directorio de logs creado"

# ── 11. Firewall ──────────────────────────────────────────────
msg "Configurando firewall (ufw)..."
ufw allow ssh    -q 2>/dev/null || true
ufw allow 3000/tcp -q 2>/dev/null || true
ufw allow 80/tcp -q 2>/dev/null || true
ufw allow 443/tcp -q 2>/dev/null || true
echo "y" | ufw enable 2>/dev/null || true
ok "Firewall configurado"

echo ""
echo "═══════════════════════════════════════"
echo -e "${GREEN}✓ Instalación completada${NC}"
echo ""
echo "Próximos pasos:"
echo "  1. Edita el archivo .env:         nano .env"
echo "  2. Arranca la plataforma:         pm2 start ecosystem.config.js"
echo "  3. Guarda el proceso en PM2:      pm2 save"
echo "  4. Activa PM2 en el arranque:     pm2 startup"
echo "  5. Accede al dashboard:           http://TU_IP:3000"
echo ""
echo "Comandos útiles:"
echo "  Ver logs en tiempo real:  pm2 logs cerberos-sms"
echo "  Reiniciar la app:         pm2 restart cerberos-sms"
echo "  Estado de la app:         pm2 status"
echo ""
