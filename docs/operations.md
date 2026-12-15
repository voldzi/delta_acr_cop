# Operations

## Messaging and report media

Web chat sends a read receipt for the latest readable event only while its
message row is visible in the foreground. An embedded panel hidden by the host
keeps synchronizing without acknowledging the event. The Matrix client checks
the event ID again after joining the room.

The web chat keeps its new readable timeline in memory. An older local
timeline can be read after the current Matrix session has established room
membership. The migration preserves those older copies because an individual
browser may still need them for recovery. The persistent bridge keeps only
the unread count. Conversation previews and call snapshots use the live
bridge, and account changes clear the bridge state on disk.

If report media initialization fails, the dependency check and attachment
routes can recover by verifying the configured bucket with a signed HEAD.
Concurrent requests share the probe and failures are retried at most once
every 30 seconds. Recovery cannot create a bucket and does not attest erasure
readiness. Use the individual `media-storage` dependency result to monitor it.

The [December 2026 Messaging recovery](deployment/messaging-recovery-20261215/README.md)
records the four Synapse cursor repairs, the startup failure detected during
the first restart and the successful forward-only sequence repair.

### Driver layers and catalog recovery

Use a comma-separated allowlist of exact IDs in `COP_DRIVER_LAYERS`. An empty value disables the driver menu. When absent, the default set excludes nowcasts and community reports. The [driver contract](integration/45_JIZDA_DRIVER_LAYERS.md) lists the supported IDs. Enabling a layer also requires an online provider, a selectable enabled entry and attribution. Winter separately requires the existing authenticated winter switch. Change the server configuration through the approved configuration path, refresh the catalog and verify the authenticated viewport. Restore the prior list to withdraw an overlay. Old clients need one update to understand this contract.

Catalog readers batch provider checks queued before a fresh durable observation begins. Calls arriving during verification wait for a separate observation. Recheck expired observations on health writes and retain the original five-second validity and rejection on a changed frontier. The API startup budget is 150 seconds. Verify after idle and with concurrent requests. For 503 responses distinguish the catalog response code from unrelated stream or history errors. Never restart a release whose pointer is still pending without first checking its actual container and readiness.

The [winter overlay release procedure](integration/44_JIZDA_WINTER_ROADS.md) covers the default-off COP flag, SIM prerequisites, staged checks and rollback.

The account-erasure completion candidate uses the explicit `database_v2` option
in [ADR0055](adr/0055_DATABASE_ACCOUNT_ERASURE_RECOVERY.md). Configure independent
`COP_ACCOUNT_SAFETY_GUARD_DATABASE_URL`, guard/store/incarnation IDs and verified
PostgreSQL TLS only after reviewed enrollment. Runtime cannot enroll a dataset.
Startup replays journaled fences and verifies actual local jobs before it can
advance the replay cursor. Restore must stop affected services and keep traffic
closed until COP and SIM replay and cleanup checks pass. Old images without this
gate are not rollback candidates after activation. This option is not deployed
or accepted merely because the schema or a container is healthy.

The isolated COP code health audit, release gates and deployment boundaries
are recorded in [runbook 20](runbooks/20_COP_CODE_HEALTH.md). Its candidate tests
do not activate AI, public analytics or a production service. Existing X5
preflight, dedicated builder and rollback requirements remain mandatory.

This is the standard operations entry point for COP. Detailed operational
documentation remains in:

- [Runbooks index](runbooks/00_INDEX.md)
- [Local development](runbooks/01_LOCAL_DEVELOPMENT.md)
- [Docker Compose](runbooks/02_DOCKER_COMPOSE.md)
- [Environment configuration](runbooks/03_ENVIRONMENT_CONFIGURATION.md)
- [Running Main COP](runbooks/04_RUNNING_MAIN_COP.md)
- [Running contract tests](runbooks/05_RUNNING_CONTRACT_TESTS.md)
- [DMZ publication](runbooks/07_DMZ_PUBLICATION_COP_ZELEZNALADY.md)
- [Keycloak COP](runbooks/08_KEYCLOAK_COP.md)
- [Postgres/Patroni temporal store](runbooks/09_POSTGRES_PATRONI_TEMPORAL_STORE.md)
- [Tile cache and map tiles](runbooks/10_TILE_CACHE_AND_MAP_TILES.md)
- [COP media S3](runbooks/17_COP_MEDIA_S3.md)
- [COP storage on X5: paths, retention and deployment gates](runbooks/19_COP_X5_STORAGE.md)
- [Automatic crisis notifications and ČT24 context](runbooks/21_COP_CRISIS_NOTIFICATIONS.md)
- [Standalone chat runtime release](runbooks/22_COP_CHAT_RELEASE_20261010.md)
- [API immutable image/runtime profile and scoped rollback](runbooks/24_COP_API_RUNTIME_PROFILE.md)

Local defaults:

- API: `http://localhost:4310`
- Web: `http://localhost:4311`
- Chat: `http://localhost:4314/chat/`

Pilot deployment runs from `/srv/cop` on `docker.home.cz`. Health and
readiness are exposed as `/health/live`, `/health/ready` and
`/health/dependencies`.

Dependency health starts its independent account-erasure-owner, messaging and AI
checks concurrently. Each retains its existing timeout, error fallback and status;
no readiness check is skipped and an unavailable owner remains unavailable. With
default limits (2.5 s, 2.5 s, 10 s), these checks contribute at most the slowest
limit rather than their former 15 s sequential sum. This prevents a cold owner
probe plus a slow AI health check from exceeding the release collector's 12 s
per-request budget by construction. It does not prove any particular historical
capture failure or make the live dependencies healthy. Owner health retains its
30 s cache/single-flight and deletion admission keeps its separate fresh checks.

## PostgreSQL routing and session operations

`COP_DATABASE_POOL_MODE=direct|session|transaction` declares the main
`COP_DATABASE_URL` path and defaults to `direct`. This is an administrator
assertion; a hostname or port does not establish the runtime broker mode.
Direct/session mode preserves the existing database path and TLS/authentication
rules when optional session URLs are absent. Dispatch keeps its dedicated
`max: 1` lease pool; Safety shares its ledger pool unless explicit
`COP_LEASE_DATABASE_URL` selects a separate `max: 1` lease pool.

Transaction mode requires explicit `COP_LEASE_DATABASE_URL` for the PostgreSQL
Dispatch/Safety factories and explicit `COP_STREAM_BUS_DATABASE_URL` for the
PostgreSQL stream bus (`LISTEN`). Both must provide direct/session affinity.
The main and relevant session URLs must be assessable PostgreSQL URIs with an
explicit host/port/database. The port is mandatory to avoid `PGPORT` and `pg`
default ambiguity. Fragments and query endpoint overrides (`host`, `hostaddr`,
`port`, `database`, `dbname`, `service`, case-insensitive keys) are rejected in
transaction mode. Missing or unassessable URLs, or a session URL with the
same normalized host/port/database endpoint as the main URL, fail before the
factory creates pools, without fallback. Different passwords, SSL query
parameters or `postgres`/`postgresql` aliases do not establish a different
endpoint. URI checks cannot prove DNS alias separation or the broker mode.
See [environment configuration](runbooks/03_ENVIRONMENT_CONFIGURATION.md#režim-postgresql-a-připojení-pro-session-operace).

The agreed additional transaction frontend uses protected Unix IPC, not a TCP
listener or public broker port. Its PostgreSQL URI contains an encoded absolute
socket-directory authority, explicit port (approved deployment `6432`), explicit
database and mandatory
`sslmode=disable`; only optional `application_name` may accompany that query
key. Endpoint overrides, duplicate/case-variant query keys, fragments and
malformed percent escapes and dot-segment paths are rejected. This is a narrowly permitted route, not a reason
to declare a transaction broker as `direct`.

For a Unix main route, the lease and enabled PostgreSQL stream routes must use
explicit TCP PostgreSQL host/port/database with exact `sslmode=verify-full` and
canonical absolute `sslrootcert` path. The approved deployment mounts
`/etc/vcode-cop-pgbouncer/postgres-ca.crt`; the source does not hardcode that path.
Reject endpoint overrides, alternate `ssl`, libpq compatibility and certificate
or key overrides. URI SSL parameters replace the complete inherited
`PoolConfig.ssl` object; preserve the historical global `COP_DATABASE_SSL=false`
and configure verified remote TLS explicitly in each session URI. Infrastructure
owns actual secret values, socket permissions, runtime GID and the read-only
single-file CA mount, and must also prove the broker-to-PostgreSQL TLS path.

For the reviewed configuration with general pool max `5`, explicit lease URL and
memory stream, direct/session mode keeps maxima main `58` plus separate leases
`2`. The repaired transaction candidate moves the five consent connections to
the verified route: main `53`, direct/session `7`. Both total `60` clients across
`15` pools per API process. This is not the number of open
connections or PostgreSQL backends. Broker backend cap `10` and client cap `80`
are configured; the accepted production application now uses transaction mode
and broker boot activation is enabled. The dated broker observation
after completion was five backends, nine frontend clients and zero waiting.
Memory stream creates no listener; PostgreSQL stream adds its pool (default max
`2`) and one independent `LISTEN` client outside pool diagnostics.

Repair application source
`b13fbdc71f3d9821f8b857c3f73255a75c46fa76` is running in the accepted immutable
a06 image in transaction mode. One reviewed build-only operation passed the image
guard, actual Sharp conversion, offline package manager and compiled PostgreSQL
verified-TLS `SELECT 1` with `statement_timeout=15000`. The native DIRECT receipt
and authenticated synchronized protected profile passed. The accepted health
witness records `situation-data-source=degraded` and all other recorded statuses
OK; cached ONLINE/CATALOG snapshots do not establish that feature's freshness
or explain a historical reason. The health gate and baseline were unchanged.
After explicit human authorization, one same-a06 TX wrapper dispatch exited
`1`, leaving a healthy target pending; the specific first native failure cause
is unconfirmed. The infrastructure owner completed that same target through
native recovery at `2026-10-13T16:18:44Z` without Docker `up`, recreation,
another deployment attempt or baseline rebase. The original pending health
baseline, native effective configuration/peer checks and pointer CAS passed;
the pending journal is closed. The accepted active generation is
`7a351c5cb66e45cdbb845a76206fc282`, release
`release-cfc42353256f4f24ab026ffc4d3ed993`, with unchanged target start time
and restart count zero.

Independent read-only verification at `2026-10-13T16:20:17Z` confirmed the exact
TX binding, a06 DIRECT rollback witness, Unix main route, read-only socket/CA,
GID `982` and separate verified-TLS lease URI. The completion helper checked
three selected deployment source pins; the original dispatch's entire
source/environment parity proof was not completed and is not claimed.
The Mac's earlier default route refused COP, while the same HTTP check through
the existing `ppp0` interface returned `200`; no network or authentication
change was made. The owner subsequently confirmed the protected TX profile:
"Profil se načetl a je synchronizovaný". This explicit human confirmation is
the profile PASS; the automatic in-app-browser check failed at the transport
layer and supplies no such evidence.

Infrastructure QGA worker `1754080` then completed one broker boot enablement
with terminal code `0`, PASS, `enableattempts=1` and `confirmed=true`. Service
PID and the accepted API binding remained unchanged; the existing ordering
before Docker was preserved, with zero service restarts and no API/database
mutation. The infrastructure-owned receipt is
`reports/postgresql-pool-audit-20261013/cop-a06-broker-boot-enabled.json`
with root helper SHA256
`a05518e2c0e61bdba69f1c0af824b92b8bf7e74f4395836df051404313199d41`.
Actual cold boot, failover and restoration tests have not been performed.

Earlier 629/b123 DIRECT acceptance and recovery are historical evidence. The
owner's isolated read-only diagnostic on that image confirmed rejection of
startup `statement_timeout=15000` with PostgreSQL `08P01`. The b13 repair retains
all timeouts and SQL and routes consent through the validated separate URL only
when transaction mode is selected; same-a06 TX startup acceptance is recorded
above. No web, normal chat, measurement/authentication flags or other
service changes were included. A later documentation-only revision does not
change the deployed application's b13 source identity.
Exact dated image/profile evidence is in
[runbook 24](runbooks/24_COP_API_RUNTIME_PROFILE.md#production-evidence-on-2026-10-13).
The original legacy image's source remains unproven; its manifest records
`null` rather than inferring source identity from the server checkout.

Any future runtime activation requires separate owner GO and complete
application startup, business and direct/session lease acceptance, plus `LISTEN`
acceptance if that mode is enabled. Preserve the same logical database/identity,
verified TLS, lock SQL/PID checks, business queries, retry/replay and persistent
state. The primary rollback pair is a06 with its accepted DIRECT profile;
accepted 629 DIRECT is the secondary reserve. The legacy pair is only a
separately coordinated last resort. Return through the existing native immutable
`activate` path requires separate exact owner GO and current CAS checks.
Preserve routing flags and use the existing server secret store without copying
secrets into release artifacts. Future releases must preserve the reviewed
immutable deployment operations from `6b123ec` and consent routing from `b13fbdc`,
with fresh exact image/source/profile attestation. This documentation update
does not rebuild or change the deployed application source.

Record targeted route/parser/recovery tests against the exact reviewed source
pin. Synthetic parser tests do not prove TLS, broker affinity or live acceptance.
Infrastructure must approve that pin and give separate build-only authority
before a production build. The published wrapper provides
`bash scripts/deploy-production.sh --build-only cop-api` and an explicit immutable
API deploy-only path, as described in [runbook 24](runbooks/24_COP_API_RUNTIME_PROFILE.md).
Use the infrastructure owner's reviewed build runner and independent terminal
receipt; a foreground CLI exit does not prove BuildKit completion after a
disconnection. `scripts/deploy-production.sh cop-api` is not a build-only command
and must not be used under build-only authority. Runtime deployment needs the
separately agreed release GO and all current production overlays.

SIM live-traffic routing release and rollback checks are documented in
[SIM Live Traffic Routing](integration/19_SIM_LIVE_TRAFFIC_ROUTING.md). Record
the current `/srv/cop` Git revision before every pilot update so the same
Compose deployment can be restored and smoke-tested without changing secrets or
server-owned provider endpoints.

Odstranění produkčního lab přístupu má samostatný
[postup a podmínky přepnutí](runbooks/08_KEYCLOAK_COP.md#bezpecne-odstraneni-lab-pristupu).
Bezpečné výchozí hodnoty frontend buildů nezmění běžící API ani přihlašování
služeb Edge/MCP; konfiguraci přepínejte až po jejich akceptaci.

Before release, `pnpm test:load:stream -- <base-url> <clients> <duration-ms>`
opens bounded concurrent SSE clients and fails when any connection cannot be
established. Browser reconnects use capped exponential jitter; the client queue
drops the oldest item above its fixed limit and records the drop. The API closes
a slow SSE connection when the socket signals backpressure rather than growing
an unbounded application queue. `COP_API_LISTEN_BACKLOG` defaults to `4096` so
an expected SSE reconnect wave is not constrained by the smaller Node default;
the host must still expose a compatible kernel listen queue.

Production voice calls additionally require durable
`COP_VOICE_CALL_STORE=postgres`, `voice-call-media=ok` in dependency health, a
publicly reachable LiveKit WSS/media endpoint, a separately managed
`COP_VOICE_CALL_E2EE_SECRET` of at least 32 characters and confirmed CSM
Messaging PushKit delivery. Rotate this secret only during a coordinated client
cutover because it changes every derived active-call media key. Matrix readiness
is unrelated to the voice media path.

The user-owned AI credential relay is staged behind
`COP_AI_CHAT_BYOK_ENABLED=false`; ordinary chat routing has a separate default-off
`COP_AI_CHAT_BYOK_ROUTING_ENABLED=false`. SIM implements the versioned contract,
but production acceptance of its disabled BYOK path, separate actor secret,
actual project billing and local-model recovery is still required. See
[ADR 0031](adr/0031_USER_FUNDED_AI_CHAT_CREDENTIAL_STAGING.md). Neither flag is
enabled by this change. The credential flag alone does not switch the chat.

The Jízda measurement adapter is staged behind
`COP_DRIVER_MEASUREMENTS_ENABLED=false`. Consent and deletion use separate
PostgreSQL state and a dedicated SIM token. After any activation, keep
`COP_DRIVER_MEASUREMENTS_CLEANUP_ENABLED=true` during rollback, so uploads
stop while revocation remains available. Restrict a voluntary pilot with
`COP_DRIVER_MEASUREMENTS_PILOT_ENABLED=true` and a protected comma-separated
`COP_DRIVER_MEASUREMENTS_PILOT_SUBJECT_IDS` list of verified OIDC subjects.
Empty or invalid pilot configuration blocks intake, while GET/DELETE and
pending cleanup remain available to every authenticated native account. See the
[mobile handoff](integration/22_JIZDA_DRIVER_MEASUREMENTS_COP_HANDOFF.md).
Compose passes the measurement settings from the protected production `.env`
to `cop-api`; the intake, cleanup and pilot flags default to `false`. Deploying the API image
alone does not provision the SIM connection, create consent state, or begin
collecting GPS.
For the approved internal pilot link, create the dedicated Docker bridge
`cop_sim_driver_measurements_internal` with `--internal` and deploy the API
using `docker compose -f docker-compose.yml -f docker-compose.driver-measurements.yml up -d --no-deps cop-api`.
Only COP API joins this bridge; SIM must attach only
its situation-data-api under the DNS alias `sim-driver-measurements`. The COP
upstream URL is then
`http://sim-driver-measurements:4020/api/v1/internal/driver-measurements/v1`.
The base Compose file remains usable without this bridge. A rollback of the
network attachment uses the base Compose file while preserving the measurement
cleanup flag and secrets if any consent has already been granted.

The optional strict road-trip integration depends on SIM runtime capability and authoritative reviewed closure data. Publishing the COP/SDK contract does not activate new profiles. Keep SIM strict routing disabled until its engine/source tests and joint Jízda acceptance pass. No measurement flags are changed. See integration/23_JIZDA_ROAD_TRIP_CONTRACT.md.

## Shared mobility deployment

`COP_SHARED_MOBILITY_ENABLED=false` and `COP_PRIVATE_DISPATCH_ENABLED=false` are
explicit opt-in defaults. Default direct/session routing reuses existing
`COP_DATABASE_URL`/TLS settings; an explicit `COP_LEASE_DATABASE_URL` selects the
session lease path described above. Startup creates additive cop_mobility_v1 and
runs30day domain cleanup.
Private Dispatch requires one API instance with a dedicated PostgreSQL session
advisory lease on a dedicated connection. A contender stays unready and retries;
lease loss returns Dispatch503 while shared vehicles remain independent.
The owner verifies its primary-session lock every5seconds (10% jitter), retries
with bounded500ms–10s backoff, and treats verification older than15s as unavailable.
Connection/query timeouts are5s/3s. Recovery invalidates previous share metadata
before ready, clears RAM ciphertext and fences requests from prior generations.
Restart also invalidates existing share metadata and drops all RAM ciphertext. No
client consent or GPS collection is enabled by either infrastructure flag.
Backup existing database before enabling. Rollback restores previous API image and
bothflagsfalse; leave the additive table intact. No migration drops existing COP
state. Existing routing/web analytics and driver collection remain independent.

Community reporting release/rollback and acceptance are recorded in
[integration/31_JIZDA_COMMUNITY_REPORTS.md](integration/31_JIZDA_COMMUNITY_REPORTS.md).
No new configuration or port is required. During durable store outage return503;
restore its connectivity rather than accepting reports into RAM. Police expiry
and absence suppression do not modify SIM closure data.

## Automatic crisis notifications

`COP_SAFETY_NOTIFICATION_WORKER_ENABLED=false` is the opt-in default. The
worker uses the configured primary PostgreSQL profile/notification stores,
current device capability and verified SIM candidates, without a fabricated
user credential. Account consent is independent and remains disabled until
explicitly enabled. Ready per-area cache is short-lived; incomplete/unavailable
inputs and technical failures produce degraded status/backoff, not a public
alert. Health exposes `safety-notification-worker` with aggregate run counts.

New additive delivery/cooldown/device-capability tables retain opaque hashes
and operational timestamps, not notification payloads or raw GPS. No automatic
audit/ledger deletion is introduced. On rollback disable the worker, preserve
consent and deduplication, and restore only affected API/web images through the
standard X5-aware deployment wrapper. Do not change networks, tokens or other
applications. ČT24 stays in its separate informational path.

Candidate implementation, actual deployment and phone delivery are separate
gates. A Messaging intake acceptance is not APNs/Web Push delivery proof;
downstream retry/idempotency must be checked with Messaging. Production and
physical acceptance are pending until recorded in
[runbook 21](runbooks/21_COP_CRISIS_NOTIFICATIONS.md).

## Invitation push delivery

No new flags/secrets/networks. The existing Messaging/APNs integration delivers
registered verified recipients from the durable COP outbox. Both API ticket
allowlists must admit Jízda, and client signing/OS permission must enable ordinary
APNs. Intake acceptance is not phone delivery. See integration/35_MOBILITY_INVITATION_NOTIFICATIONS.md.

Jízda self-profile API release and remaining device acceptance: [handoff](integration/36_COP_SELF_PROFILE.md).

Shared receipt details capability and rollback/downgrade guard: [release handoff](integration/38_SHARED_VEHICLE_RECORD_DETAILS.md).

A rollback from odometer projection to the receipt-only image preserves records but removes snapshot capability; clients must show unknown and never replace it with zero/local/paged-event mileage. Retain receipt-details downgrade protection. See [handoff39](integration/39_SHARED_VEHICLE_ODOMETER_SNAPSHOT.md).

Completed ride mileage v2 requires coordinated capability/version/scope/revision handling. Any rollback must retain detailed-ride omission and trip ID reservation guards; older unguarded images could erase intervals and release dedup identities. See [handoff40](integration/40_SHARED_VEHICLE_COMPLETED_RIDE_MILEAGE.md).

Shared profile/audit/recovery keeps existing retention and no migrations; use guard-only rollback preserving sealed metadata. Delivery and physical acceptance limits: [integration41](integration/41_SHARED_VEHICLE_PROFILE_AUDIT_RECOVERY.md).

Read-only Matrix lookup rollout: Messaging then COP API, preserving exact existing images/configuration. Old images remain a schema-safe rollback; see [integration42](integration/42_VERIFIED_MATRIX_IDENTITIES.md).


Embedding outages are bounded by the total budget in
[configuration runbook 03](runbooks/03_ENVIRONMENT_CONFIGURATION.md).
The chat update and joint cache/authentication evidence are in
[release runbook 22](runbooks/22_COP_CHAT_RELEASE_20261010.md). A healthy
generative gateway does not prove that the configured embedding server or
default Ollama inference is available; verify each separately.
Account safety has an unexecuted coordinated deployment plan in
[integration/40_ACCOUNT_SAFETY_APP_REVIEW.md](integration/40_ACCOUNT_SAFETY_APP_REVIEW.md).
Keep its flags false until the required process, data policy and real-device
acceptance are approved. Do not roll back a real user's block or deletion state.

The current Jízda path keeps `csm-mobile` and explicit local host consent; no
dedicated OAuth client is provisioned. Local disable is separate from planned
server installation revocation and whole-account erasure. See
[integration 41](integration/41_JIZDA_SCOPED_DISCONNECT.md) and
[plan 42](integration/42_COP_ACCOUNT_REMOVAL_PLAN.md). Keep the historical unlink
flag false and its client ID empty; do not use its old provisioning plan.

## Default-off account lifecycle candidate

Current completion evidence and authoritative production state are in
[integration 43](integration/43_ACCOUNT_SAFETY_COMPLETION.md). The dedicated
Keycloak erasure client/secret and authority acceptance default to absent/false;
the LiveKit admin endpoint must be explicitly HTTPS. These are server-only
settings. Existing user tokens are never administrative credentials. The private
web controller at `/account/delete` offers confirmation only after actual
accepted owner readiness. Deploying that source is not activation.
The Compose API environment now forwards the documented account, scoped
Keycloak, dedicated SIM erasure and moderation settings with false/empty
defaults. The explicit authority mode, independent guard URL/ID, incarnation
ID and optional HTTPS LiveKit relay URL are forwarded too. `database_v2` must
be selected deliberately after enrollment; it is not a fallback. Rendering the
actual Compose configuration with synthetic inputs verifies these mappings and
the unchanged disabled defaults without contacting a Docker daemon. This does
not validate production credentials, CA custody or provider readiness.
This changes candidate Compose hashes/environment metadata and needs
a fresh exact native image/profile acceptance; it must not be copied into the
accepted production files as a workaround. No native verifier is supplied by
these variables. The historical Jízda unlink configuration remains disabled.

COP_ACCOUNT_ERASURE_ENABLED=false. A dedicated COP_ACCOUNT_ERASURE_SECRET and
persistent mobility storage are necessary for the guard but cannot replace
all11 real cleanup adapters and accepted owner policies. After intake keep
secret/config/fences/checkpoints on rollback; do not rotate the BFF owner secret
without a fence migration. Source worker resumes confirmed jobs every60seconds
without overlap, aborts before a bounded12second close wait and never uses OAuth
credentials from the client. No production migration or activation occurred.

Approved moderation policy is cop-communication-retention-90d-30d-180d-v1;
approved public contact is podpora@zeleznalady.cz. Source retention runs at
startup and every60seconds without overlap; reads/retries enforce deadlines
immediately. Evidence expires at min(created+90days,firstclosure+30days);
operator detail expires at180days (410), own content-free receipt remains.
Actual moderator assignment and operating acceptance remain separate gates. See
[integration43](integration/43_ACCOUNT_SAFETY_COMPLETION.md) for provisioning,
SQL provenance, dependency acceptance and physical tests.

After safety state exists, keep evidence secret, policy, contact, moderator and
persistent store configured even when COP_COMMUNICATION_SAFETY_ENABLED=false.
Intakeoff still enforces canonical blocks, retention, own receipts and unblock.
The durable communication-safety:configuration-v1 fingerprint rejects silent
key/policy change; missing config with old reports/marker fails startup. Never
clear these markers to bypass a failed rollout.

Prepared account-erasure P1 repairs: 300-second actor-specific plan, 30-day content-free read capability, Keycloak cleanup barrier, fair pending retries and continued accepted workers with intake disabled. Guard lookup is independent of the mobility flag; guard-only max=1 pool has no Dispatch lease and needs a separately reviewed future profile/budget. Native helper 49ca96be does not enforce the new protected store/image binding, so activation remains blocked. No production `.env`, image, store identity or account was changed. See ADR 0051/runbook 25; technical TTL does not define personal-data retention.

### Clean reset operator identity and candidate binding (17 October)

The finite reset uses an existing Root SSH key for `voldzi@comm.home.cz`,
with strict existing host verification, no agent forwarding, password fallback
or key installation. COMM currently disables password authentication. A missing
Root key stops preparation before any writer freeze; Mac access alone is not
Root transport evidence. The sealed dependency runtime remains image `2e61857`,
while the reviewed API candidate is `80bee6a` (image `28648cde`). These are
separate pins; the whole-provider report must bind the actual API image.
This source update does not install keys or activate production erasure.

Keycloak browser login denial is verified through the real authorization-code
flow. Keycloak 26.8 returns HTTP 200 with its login error form for a removed
user, rather than a token endpoint 401. Acceptance requires both the recognized
error and absence of a successful code redirect, plus user GET 404 and refused
refresh. HTTP 200 alone is never deletion or login-denial proof.

### Verified isolated deletion and remaining production work

The [17 October actual restore and identity evidence](archive/2026-10-17_ACCOUNT_ERASURE_ACTUAL_RESTORE_AND_IDENTITY.json)
records the original two-account case reaching HTTP200/deleted, with all twelve
provider readbacks at zero for A and unchanged for B before normal B login.
Actual pre-deletion COP, Messaging and Synapse database dumps were restored;
the independent journal was preserved and original receipt capability remained
usable. This is not a whole Proxmox restore or production deployment receipt.

The production Messaging full-profile/independent-guard/first-use enrollment is
still missing from the finite reset installer. The metadata/native reset must
not be presented as that installation. The old SIM Router also crashed under
a real idle database disconnect; its corrected immutable image needs real
outage acceptance. Do not enable production deletion from this progress record.

### Concrete Messaging initial schema stage

`scripts/account-safety/clean-messaging-install.py` supplies the missing initial
schema/binding stage for the measured production layout (only private native
schema present; metadata/independent guard not enrolled). It uses three existing
Root administrator connections, verifies the exact untouched source/configuration
plan, then installs the published native, metadata and guard SQL under the held
finite reset admission. It retains the original fixed service mapping and uses
the existing restricted `csm_messaging` login with scoped guard grants. The
metadata store table is transferred to the administrator before runtime grants.
No credential, role, account, network, backup or public port is created.

The separate SIM `messaging_install` phase performs exactly one real first-use
baseline commit after this stage and after reset, before final readback. Root
review requires a dedicated twelfth digest; the activation receipt requires the
extra phase in its exact sequence. The Node reset workers do not receive the
Messaging enrollment root key. This is source preparation until the fresh
PostgreSQL/Synapse integration test and Root production invocation succeed;
unit/syntax checks do not establish successful production installation.

The final Root bootstrap uses the new fixed
`/srv/x5-production/staging/cop/clean-operator-shared-v3` directory. It must be
created and sealed by Root from pinned images/archives; the older UID1000
`clean-operator-2e61857` export is neither adopted nor deleted. The immutable
dependency runtime stays separately pinned to image2e61857 and the app/dist
content to the actual API candidate28648cde. Existing occupied targets fail
preflight instead of being silently trusted.

### Web map entry camera priority (2026-10-21)

The map entry link preserves its camera across BFF/OIDC initialization and
local/server profile hydration. The same web release keeps existing API,
networks, environment, analytics and synthetic-demo scope. Deploy only the web
image, using a source-pinned X5 build and the running web container's complete
Compose file/environment chain. Compare resolved configuration before activation:
only the web image may differ. Keep the previous immutable image and exact
Compose chain as rollback; do not run a whole-stack update or rebuild the API.
Verify the public link after session restoration, normal map gestures, health,
and that the synthetic demo still has its disclaimer. A healthy container alone
does not establish correct map location.

Production acceptance 2026-10-21: source `4eba9cd`, web image
`sha256:d6cf225150d721fbb5d0f236c2b921064a2e5906b30b396ad55f85d5fce3770c`,
container `e326171ec582`. Infrastructure performed the web-only activation using
the existing authorized Proxmox access; the former image
`sha256:6481b7c29d462b10e365692231c19b1b88a631693a09826003333106771b7329`
and original pin remain available for rollback. Infrastructure reports unchanged
resolved configuration except the web image and unchanged other COP containers.
COP independently read back the running new image and public entry
`/assets/index-Bpwbsh4A.js`.

Actual production browser acceptance: a new Košík entry displayed the village at
the map center after BFF session restoration and profile hydration. A subsequent
real BFF→Keycloak→COP login roundtrip preserved the query and the same visible
map. Separately, cookie-free HTTP requests confirmed map HTML/catalog 200,
auth session/private preferences 401, health 200 and synthetic-demo HTML 200 with
its synthetic notice. This is anonymous HTTP acceptance, not an anonymous visual
E2E; visual acceptance used an authenticated session. No new accounts, reports,
incidents, deletion operations or analytics scope changes were involved.

95 targeted tests passed (map dashboard, share decoder, auth, public analytics),
as did web build/typecheck, scoped ESLint, analytics guard and skeleton validation.
Handoff with the functional URL and these limits was sent to the existing web
Košík thread on 2026-10-21.

## Arrival routing image pair

The separate assisted planning-origin candidate has its own default-off activation:
`COP_ROUTING_PLANNING_ENABLED=false`, dedicated
`COP_ROUTING_PLANNING_SERVICE_TOKEN`, and the SIM
`PLANNING_ORIGIN_ALLOWED_SERVICE_ACTORS` default-empty allowlist. Provision only the
existing geo principal `cop`, within production secret files; no AI/erasure token
reuse, new key, port or network change. Image content/start and bounded native/public
acceptance precede activation. Keep the accepted ordinary routing image/configuration
for rollback. See [contract and deployment state](integration/27_JIZDA_MAPPED_VEHICLE_PROFILES.md)
and [ADR 0058](adr/0058_ASSISTED_PLANNING_ORIGIN.md). Source tests do not establish
physical phone acceptance; Jízda owns its separate SDK/UI delivery.

The [2026-10-29 server acceptance record](testing/cop-planning-origin-20261029.md)
identifies the actual corrected overlay image, retained failed checks and
independently accepted credential provisioning. The bounded public canary found
both previews rejected with `ROUTING_RESTRICTIONS_RELAXATION_REQUIRED`; planning
remains disabled. Discovery success and healthy services are not route acceptance.

The API image starts the compiled server directly using
`node scripts/start-cop-api.mjs`; the launcher preserves the former pnpm package
working directory. Cold startup therefore does not download a package manager or
require a writable Corepack cache. Runtime user, image WORKDIR, environment,
mounts and networks are unchanged; the exact CMD difference must be included in
the protected release review. Build tooling may still use pnpm. Attach the true
source revision label when building; a label alone does not replace build evidence.

The bounded COP release and safe reversion of the two approved routing images,
including retained pending evidence and unchanged erasure protections, are in
[the operator runbook](runbooks/29_ROUTING_ARRIVAL_IMAGE_PAIR.md). A read-only
preflight or isolated Docker test is not production/native acceptance.

## Catalog callback failures and login availability

Catalog timeouts and provider rejections may encounter an unavailable account
projection guard while recording their audit event. Both asynchronous callbacks
must reject the catalog request when that write or fallback fails; they must not
throw outside the request promise. A `CONTENT_PROJECTION_UNAVAILABLE` response
remains HTTP 503, with no unguarded audit write. Other requests, including BFF
login and liveness, can continue. The regression in `map-catalog-routes.test.ts`
covers both a rejecting and a nonresponding provider with a denied audit write.
This change requires a new reviewed API image through the existing runtime
profile release process; it does not change configuration, data, or permissions.

The public map catalog also reads local layer metadata. After an idle interval
this read may complete before other providers refresh the observation that
protects writes to the source health registry. Mission Arena now checks that
observation immediately before recording health for the catalog or map query,
including on an upstream failure. An expired observation requires a new check
of the existing durable frontier. Its lifetime and ownership rules are unchanged.
An unreachable or advanced frontier stops the request with HTTP 503. It must
never be converted to an ordinary degraded provider result.

The regression in `projection-startup-continuity.test.ts` advances the clock
past the five-second observation. Verify a public catalog after idle, a slow
provider, a denied refresh and continued liveness. Check application responses
separately from any HTTP 403 emitted by the public gateway.

### Cold startup and projection continuity

Conflict-evidence hydration validates object arrays, each history metadata record, and each history point through the existing projection boundary. The 1 MiB payload and 30,000-string bounds remain per record; they must not be applied to the derived composite of all objects and their histories. A synthetic 204-record cold-start fixture exceeds 1 MiB in total while every individual record remains bounded. End-of-batch actor/resource fences, an oversized individual record and the 100,000-element array bound remain rejected. No production payload is captured by these tests.

Persisted-history reads and track persistence may outlive the five-second account-erasure continuity observation. The API revalidates the actual durable frontier immediately before projection admission and again after the affected database await. Startup conflict-evidence hydration follows the same rule. This does not extend the observation, bypass projection fences, retry a write, or adopt an advanced/unavailable frontier. A synthetic cold-start regression uses the actual account-erasure controller and a six-second history-read port, with unavailable and advanced-frontier negatives; it performs no real database write. Image startup with erasure disabled is insufficient acceptance for this production path.
