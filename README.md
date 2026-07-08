# 🐺 Cerberos SMS Platform

Plataforma de envío de **SMS masivos** construida sobre Node.js/Express, con cola de
procesamiento (Bull + Redis), persistencia en PostgreSQL y un dashboard web para
crear campañas, cargar contactos y monitorear entregas.

El envío de SMS se realiza a través de la API transaccional de **[MoceanAPI](https://dashboard.moceanapi.com)**.

## Características

- 📤 Envío individual y por **campañas masivas** (carga de contactos vía CSV).
- ⚙️ Cola de trabajos con **reintentos automáticos** (3 intentos, backoff exponencial).
- 📡 **Delivery reports (DLR)** vía webhook de Mocean: actualiza el estado de cada envío
  (`entregado` / `fallido`) y los contadores de la campaña.
- 📊 Estadísticas y estado de envíos en tiempo real.
- 🔐 Configuración del API Token de Mocean desde la interfaz de **Ajustes** (o vía `.env`).

## Stack

| Componente   | Tecnología                        |
|--------------|-----------------------------------|
| Backend      | Node.js 22 + Express              |
| Cola         | Bull (Redis)                      |
| Base de datos| PostgreSQL                        |
| Frontend     | React (sin build, vía CDN)        |
| SMS          | MoceanAPI (REST, Bearer token)    |

## Requisitos

- Node.js 22+
- PostgreSQL 14+
- Redis 6+

## Instalación

```bash
# 1. Dependencias
npm install

# 2. Configuración
cp .env.example .env
#   → edita .env con tus credenciales de BD y (opcionalmente) tu MOCEAN_API_TOKEN

# 3. Esquema de base de datos
psql -d cerberos_sms -f setup.sql

# 4. Arranque
npm start          # producción
npm run dev        # desarrollo (nodemon)
```

En un servidor Ubuntu limpio puedes usar el instalador automatizado:

```bash
chmod +x setup.sh && sudo ./setup.sh
```

## Configuración de Mocean

El API Token puede configurarse de dos formas:

1. **Desde el dashboard** → pestaña **Ajustes** → pega el token en *"Mocean — API Token"*.
   Se guarda en la base de datos y el caché de credenciales se invalida al instante.
2. **Vía `.env`** → define `MOCEAN_API_TOKEN=...` y reinicia la app.

`MOCEAN_FROM` define el *Sender ID* que verá el destinatario (debe cumplir las reglas de tu cuenta Mocean).

## Variables de entorno

Ver [`.env.example`](.env.example). Las credenciales (`.env`) **nunca** se versionan.

| Variable            | Descripción                                        |
|---------------------|----------------------------------------------------|
| `MOCEAN_API_TOKEN`  | Bearer token de MoceanAPI                          |
| `MOCEAN_FROM`       | Sender ID / remitente                              |
| `DB_*`              | Conexión a PostgreSQL                              |
| `REDIS_*`           | Conexión a Redis                                   |
| `PORT`              | Puerto HTTP (default `3000`)                       |
| `WEBHOOK_BASE_URL`  | URL pública para el DLR (`{URL}/api/webhooks/mocean`) |

## Endpoints principales

| Método | Ruta                       | Descripción                          |
|--------|----------------------------|--------------------------------------|
| `GET`  | `/api/health`              | Health check                         |
| `POST` | `/api/sms/send`            | Enviar un SMS                        |
| `*`    | `/api/campanas`            | Gestión de campañas                  |
| `*`    | `/api/contactos`           | Gestión de contactos                 |
| `*`    | `/api/config`              | Configuración (Mocean, remitente)    |
| `GET`  | `/api/stats`               | Estadísticas                         |
| `PUT`  | `/api/webhooks/mocean`     | Delivery report (DLR) de Mocean      |

## Licencia

Uso interno — Cerberos Security.
