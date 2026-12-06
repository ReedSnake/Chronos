# Operations

Production deployment is not planned. This guide covers local development only.

## Environment files

- Docker Compose reads the repository-root `.env`. Create it from `.env.example`.
- The frontend has no `.env` file. Its public API URL is passed from the root `.env` to the container at runtime.
- The default URLs and ports target local development. Change `PORT`, `FRONTEND_PORT`, `MONGODB_HOST_PORT`, `PUBLIC_API_URL`, `FRONTEND_API_URL`, and `CORS_ORIGIN` only when your local ports or addresses differ.
- Set `LOG_LEVEL` to `TRACE`, `DEBUG`, `INFO`, `WARNING`, `ERROR`, `FATAL`, or `SILENT`. Backend JSON logs display these readable severity names instead of numeric levels.
- Before startup, replace the sample values for `JWT_SECRET`, `MONGODB_ROOT_USERNAME`, `MONGODB_ROOT_PASSWORD`, `API_KEY_HASH_SECRET`, `CALENDAR_SHARE_HASH_SECRET`, and `CALENDAR_INVITATION_HASH_SECRET` in the root `.env`. Compose requires these values; keep the secrets server-side.
- Do not put a password, JWT, or client secret in a frontend runtime configuration: browser-visible values are public.

```powershell
Copy-Item .env.example .env
```

## Local development with Docker Compose

```powershell
# Build and start MongoDB, the backend, and the Vite development server.
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build

# Start one service together with the dependencies it needs
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d mongo
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d backend
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d frontend

# Start exactly one already-configured service without its dependencies
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --no-deps backend
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --no-deps frontend

# Restart or stop one service
docker compose -f docker-compose.yml -f docker-compose.dev.yml restart mongo
docker compose -f docker-compose.yml -f docker-compose.dev.yml restart backend
docker compose -f docker-compose.yml -f docker-compose.dev.yml restart frontend
docker compose -f docker-compose.yml -f docker-compose.dev.yml stop mongo
docker compose -f docker-compose.yml -f docker-compose.dev.yml stop backend
docker compose -f docker-compose.yml -f docker-compose.dev.yml stop frontend

# Follow logs
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs -f backend
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs -f frontend
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs -f mongo
```

### Reading logs without healthcheck noise

Docker captures server logs from standard output. Use the service name to view only the backend:

```powershell
# Last 100 backend records, then follow new records
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs --tail 100 -f backend

# Only backend warnings, errors, and fatal events
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs --no-log-prefix -f backend |
  Select-String '"level":"(WARNING|ERROR|FATAL)"'

# Backend messages from the last ten minutes
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs --since 10m backend
```

Development readiness checks are internal only: the backend healthcheck requests `GET /api/health` and succeeds only when MongoDB is connected; the frontend healthcheck requests `/health` from the Vite development server. Neither endpoint has a page or navigation item in the application. MongoDB runs with `--quiet`, which suppresses routine connection-accepted/closed records while preserving useful startup and failure output.

## Database commands

```powershell
# Run inside the local development backend container
docker compose -f docker-compose.yml -f docker-compose.dev.yml exec backend node src/scripts/database.js init
docker compose -f docker-compose.yml -f docker-compose.dev.yml exec backend node src/scripts/database.js seed
docker compose -f docker-compose.yml -f docker-compose.dev.yml exec backend node src/scripts/database.js reset
docker compose -f docker-compose.yml -f docker-compose.dev.yml exec backend node src/scripts/database.js drop
```

`docker compose -f docker-compose.yml -f docker-compose.dev.yml down` preserves MongoDB data. Adding `-v`, or running `db:reset` or `db:drop`, is destructive.

MongoDB root credentials are created only when the `mongo-data` volume is first initialized. Changing those values later does not change an existing database volume.

## Development containers and rebuilds

```powershell
# Source folders are mounted and the Node/Vite watchers reload on code changes.
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

In development mode, ordinary edits in `backend/src` and `frontend/src` do not require a rebuild. Rebuild the affected service after changing a `package.json`, lockfile, Dockerfile, or Compose configuration.
