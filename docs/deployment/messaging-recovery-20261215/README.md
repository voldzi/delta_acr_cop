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
The app also still needs a scoped migration of browser-side readable history,
notification delivery durability, and better monitoring of Matrix workers
and COP disk headroom.
