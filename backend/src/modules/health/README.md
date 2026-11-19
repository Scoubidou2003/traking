# Health module

Liveness and readiness answer two different questions. This module keeps them apart.

## Routes

Every route is served under the global prefix **and** the URI version — `main.ts` calls
`setGlobalPrefix(API_PREFIX)` (default `api`) and `enableVersioning({ type: URI, defaultVersion:
API_VERSION })`, and the app listens on `PORT` (default `3000`). With the defaults:

| Route                      | Indicators                                                 | Consumer                                        | On failure            |
| -------------------------- | ---------------------------------------------------------- | ----------------------------------------------- | --------------------- |
| `GET /api/v1/health/live`  | `memory_heap`, `memory_rss`                                | k8s `livenessProbe`, Docker `HEALTHCHECK`       | `503` → restart       |
| `GET /api/v1/health/ready` | `database`                                                 | k8s `readinessProbe`, load balancer, **paging** | `503` → out of the LB |
| `GET /api/v1/health`       | `database`, `memory_heap`, `memory_rss`, `storage`, `smtp` | humans, dashboards, uptime monitors             | `503` → diagnose      |

`GET /health` kept its original path and remains the full check — something is probably already
pointed at it.

## Why liveness touches nothing external

The response to a failed liveness probe is a **restart**, and a restart does not fix an
unreachable database. It takes down every replica in lockstep while the database is already
struggling. `live()` therefore checks the process and nothing else, and
`health.controller.spec.ts` asserts that property explicitly so it cannot regress when someone
adds a check.

## Critical vs optional

| Service        | Class                   | Reasoning                                                                                                                                                                                                  |
| -------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL     | **critical**            | Every authenticated request reads the user, the role and the permission set. No database, no request.                                                                                                      |
| Process memory | **critical (liveness)** | The one failure a restart genuinely fixes.                                                                                                                                                                 |
| S3 storage     | optional                | Down degrades uploads and log archival. The rest of the API serves normally, so this must never pull the instance out of the load balancer.                                                                |
| SMTP           | optional                | Same. Mail is asynchronous to every request that sends it.                                                                                                                                                 |
| Twilio SMS     | _no indicator_          | Feature-flagged: `SmsModule` falls back to `NullSmsProvider` when credentials are absent, so an indicator would report down in every environment where SMS is off and train people to ignore the endpoint. |

## Alerting: page on `/health/ready`, not `/health`

Terminus returns `503` when **any** registered indicator is down. A dead mail provider therefore
turns `/health` red while the API is serving traffic perfectly. `/health` is for diagnosis;
`/health/ready` is the route that answers "can this instance serve a request".

## Configuration

All optional — the defaults in `HEALTH_DEFAULTS` (`src/config/configuration.ts`) apply when unset.

| Variable                    | Default | Purpose                                                   |
| --------------------------- | ------- | --------------------------------------------------------- |
| `HEALTH_CHECK_ENABLED`      | `true`  | Reserved switch; the routes are always mounted today.     |
| `HEALTH_MEMORY_HEAP_MB`     | `512`   | Heap ceiling before `memory_heap` reports down.           |
| `HEALTH_MEMORY_RSS_MB`      | `768`   | RSS ceiling before `memory_rss` reports down.             |
| `HEALTH_DB_TIMEOUT_MS`      | `1500`  | Budget for `SELECT 1`.                                    |
| `HEALTH_STORAGE_TIMEOUT_MS` | `2000`  | Budget for the S3 `HeadBucket`.                           |
| `HEALTH_SMTP_TIMEOUT_MS`    | `5000`  | Budget for SMTP connect + authenticate.                   |
| `HEALTH_SMTP_CACHE_MS`      | `60000` | How long an SMTP verdict is reused before dialling again. |

**Do not put thresholds back as literals in the controller.** The previous version hardcoded a
`150 * 1024 * 1024` heap _and_ RSS ceiling; with Prisma, four winston transports and the AWS SDK
loaded, a healthy process sits above that and the endpoint flaps.

## Response shape

Both outcomes return the same two keys.

```jsonc
// 200
{ "status": "ok", "details": { "database": { "status": "up", "responseTime": 3 } } }

// 503
{ "status": "error", "details": { "database": { "status": "down", "message": "server unreachable", "responseTime": 1502 } } }
```

Terminus's native result is `{ status, info, error, details }`, where `info` is the up indicators
and `error` the down ones — both are `details` partitioned on a field each entry already carries,
so a healthy instance ships the same payload three times. Each entry's own `status` says which
half it belongs to.

`HealthCheckService.check()` signals failure by **throwing** `ServiceUnavailableException`. Left to
propagate, the global `AllExceptionsFilter` rewrites the body and the 503 comes back shaped
differently from the 200, with the health data destroyed. `HealthController.run()` catches it, sets
the status on a passthrough response and returns normally. `health.boot.spec.ts` registers the real
filter and asserts the wire shape of both outcomes.

## Implementation notes

- **Connections are borrowed, never opened.** The database indicator uses the injected
  `PrismaService`; storage goes through `StorageProvider.ping()` (a `HeadBucket` on the client
  `S3StorageProvider` already holds); SMTP goes through `EmailService.verifyConnection()`. A probe
  that dials a new TCP connection every second becomes the outage.
- **Every check is bounded** by `withTimeout`. An unbounded indicator hangs the whole response and
  the probe then reports a useless transport timeout instead of `{ storage: down }`.
- **SMTP is cached and single-flighted.** `transporter.verify()` opens a real connection _and_
  authenticates; providers rate-limit a host that does that every few seconds, and one dashboard on
  a 5s refresh is enough to trigger it. The verdict is reused for `HEALTH_SMTP_CACHE_MS` and
  concurrent probes share one dial.
- **Responses are redacted.** Driver errors read `getaddrinfo ENOTFOUND smtp.ionos.de` or
  ``Can't reach database server at `db.internal:5432` `` — hostname disclosure on a route with no
  auth and no throttle. `sanitise-error.util.ts` maps the driver's _error code_ to a fixed safe
  string for the body; `describeError` sends the real thing to `LoggerService`. Each indicator spec
  asserts `JSON.stringify(result)` contains no host.
- **`PrismaHealthIndicator` is deliberately not used.** It calls `$runCommandRaw` first and only
  falls back to SQL when the thrown message contains the literal `'Use the mongodb provider'`, so
  every probe pays for a guaranteed exception and readiness silently reports down the day Prisma
  rewords that error. `SELECT 1` is issued directly. Do not "fix" this back.
- **No disk/storage-space indicator.** Terminus's `DiskHealthIndicator` delegates to
  `check-disk-space`, which shells out to `df`. The production stage of this repo's `Dockerfile` is
  `gcr.io/distroless/nodejs20`, which has no `df` — every probe would die with `spawn df ENOENT`,
  and because that is a plain `Error` rather than a `HealthCheckError`, Terminus re-throws it and
  the route answers **500** instead of naming the indicator. It passed every local test because dev
  machines and CI do have `df`. Disk usage is a property of the host; leave it to infrastructure
  monitoring.

## Guards

The controller carries `@Public()` (clearing the global `JwtAuthGuard` from `AuthModule`) and
`@SkipThrottle()` (clearing the global `ThrottlerGuard` from `AppModule`). A probe that gets a
`401` or a `429` reads as an outage. Any new global `APP_GUARD` must be given the same escape
hatch here.

## Deployment

`Dockerfile` carries a `HEALTHCHECK` against `/api/v1/health/live`, and `docker-compose.prod.yml`
repeats it on the `app` service. Both use the exec form with the absolute `node` path, because the
distroless production image has no shell for `CMD-SHELL`, and `127.0.0.1` rather than `localhost`,
because on a dual-stack container `localhost` can resolve to `::1` while the app listens on IPv4
only.

The repo ships no k8s manifests. If you add them:

```yaml
livenessProbe:
  httpGet: { path: /api/v1/health/live, port: 3000 }
  initialDelaySeconds: 15
  periodSeconds: 20
  failureThreshold: 3
readinessProbe:
  httpGet: { path: /api/v1/health/ready, port: 3000 }
  initialDelaySeconds: 5
  periodSeconds: 10
```

Liveness gets the longer period and a `failureThreshold` above 1 — a restart is the most
destructive response available, so make it hard to trigger by accident.

## Tests

```bash
npx jest src/modules/health
```

| Spec                                                                         | Defends                                                                                                                                                                                              |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `health.controller.spec.ts`                                                  | Which indicators each route registers, that `live()` touches nothing external, that thresholds come from config, and that both outcomes return the same two keys.                                    |
| `database.health.spec.ts` / `storage.health.spec.ts` / `smtp.health.spec.ts` | Up, down, host redaction, and the timeout — plus cache reuse and single-flight for SMTP.                                                                                                             |
| `health.boot.spec.ts`                                                        | Wiring: real Nest DI, the real global exception filter, and the routes hit over HTTP. Catches a wrong path, a missing provider, a `ConfigModule` without `load`, and a filter that rewrites the 503. |
