# COP Messaging recovery, 15 December 2026

## Production result

- COP Chat source `d00a324` is live on image `sha256:2ab0efd9a1ce0c7c32d13bcfe45f56e9ba1c34f9468098e4f75b60b2c648f237`.
  The standalone and embedded entry points serve the new bundle. The anonymous
  conversation endpoint returns 401 and the token proxy rejects GET with 405.
  The build and 334 chat and Matrix client tests passed in Docker Desktop.
- COP API source `dca9553` is live on image `sha256:4362b6f304d08b7b6e06b85a4b87b5d87332e4a6edf40ce82ab92144b2d8e192`.
  The existing release broker verified and accepted the release. The API build
  and 71 targeted tests passed. The public media, messaging, voice and account
  erasure dependency checks report OK. These are dependency checks. No full
  account erasure or physical phone test was performed during this release.
- The deployed Synapse image and container were retained. All four missing
  cursors were restored. The native statistics and directory jobs completed.
  The directory contains a real stream boundary and the pending job queue
  is empty. The room forgetting policy remains disabled.
- A follow-up check found a missing delayed-events cursor. The same-image
  fixture passed. The production cursor was restored with the queue locked
  and empty. Synapse continued running in the same container.

## Production startup incident and recovery

The first Synapse restart surfaced a pre-existing inconsistency in
`device_lists_sequence`. Its last value was 909 while the durable device
list stream position was 938. Synapse startup failed at 12:36 UTC and
the same container started successfully at 12:51 UTC. The recovery advanced
the sequence so that its next value was 939. It preserved the six source
tables and all existing stream positions. The first restart preflight
missed this comparison. Before future Synapse restarts after database
maintenance or restore, compare the pinned image's sequence definitions and
table maxima against all durable stream positions.

The real PostgreSQL custom archive was restored into a temporary PostgreSQL
container without a network. Preserved table counts matched. The private
backup and verification receipt remain on COMM in the dedicated application
backup directory. This is a local recovery point. Use the independent
backup policy for loss of the host.

The four repairs ran against the exact Synapse image first in a Docker
Desktop fixture. The fixture used two synthetic users and an isolated
PostgreSQL database. The native statistics and directory jobs ran, and
Synapse advanced its receipt cursor after a synthetic receipt.

## Return and remaining verification

For chat, use the protected `delta-acr-cop-chat:rollback-before-d00a324`
image with the existing Compose configuration and recheck both public chat
entry points. For API, follow the current release broker and accepted runtime
profile. For Synapse, preserve the forward sequence value. If future repair
output is uncertain, read back before retrying. Restoring an older archive
in place can overwrite later changes. Use the approved recovery procedure
and preserve the deletion safeguards.

Follow up with the live two-device test, locked-screen push and TURN audio.

## Follow-up release

- COP Chat `85eba3a` is live on image `sha256:ccee7a1251fdc48c7a062a325ed2d5d4bfbb4d0430f08c4c32372d3296f87bc0`.
  Both public entry points serve the new bundle. 336 tests and the image
  startup check passed. Readable messages from the new timeline stay in memory.
  The shared browser bridge keeps only an unread count on disk. A legacy
  per-account timeline is still available to the matching Matrix user after
  room membership has been established. These copies were deliberately
  retained to preserve access to history during a migration.
- Messaging `ddaee23` is pinned to COMM image
  `sha256:bdb013d91c15f3d3b32d7e3f2a9565d16c8573ef530c4f62be38a787cc2a0f53`.
  The image config and layers matched the tested build after transfer.
  The test stage passed 318 tests, with 49 optional tests skipped.
  The notification intake path durably reserves each idempotency key before
  it calls the push provider. After an interrupted attempt it reports
  `unconfirmed` and avoids a second provider call. If the actor, source or all
  recipients become forbidden during delivery, the reservation is removed.
  The established Matrix push gateway path is separate from this intake.

The Messaging activation's final raw host comparison returned
`MESSAGING_HOST_CONFIG_CHANGED` after the healthy container was created.
A separate read-only comparison with the previously verified root-held
baseline found identical host config, mounts and network IDs. The Compose
render differed only in the API image and the peer containers predated the
release. The original comparison failure remains part of the rollout history.
Both local health endpoints and the public COP Messaging status passed.

The follow-up chat return image is tagged
`delta-acr-cop-chat:rollback-before-85eba3a`. The previous Messaging image
and original protected Compose pin were retained. No iPhone was connected
for locked-screen notification, audio or two-device acceptance.
