# Documentation Map

[45. Driver layers](integration/45_JIZDA_DRIVER_LAYERS.md) covers the optional COP overlays and the mobile contract.

[44. Winter maintenance for COP and Jízda](integration/44_JIZDA_WINTER_ROADS.md) documents the opt-in authenticated map and per-variant advisory contract.

This repository keeps an established numbered documentation convention. The
central application standards are satisfied through the mapping below; the
flat files in this directory are stable entry points that point to the detailed
numbered documents.

Decision record: [ADR 0009](adr/0009_STANDARD_DOCUMENTATION_MAPPING_AND_JSON_OPENAPI.md).

PostgreSQL disconnect handling candidate and isolated acceptance (not deployed):
[2026-10-28 evidence and release boundary](testing/cop-pg-disconnect-20261028.md).

Native authentication overload and the isolated immutable-projection candidate:
[2026-10-31 evidence, validation and release boundary](testing/cop-native-auth-overload-20261031.md).

Shared vehicle communication source candidate and provider enforcement boundary:
[Jízda SDK handoff](integration/36_SHARED_VEHICLE_COMMUNICATION.md),
[paired release review and rollback](deployment/shared-vehicle-communication/README.md),
[controller custody and exact configuration review](deployment/shared-vehicle-communication/controller-review.md).
Global membership-based activation: [current runbook](deployment/shared-vehicle-communication/global-activation.md)
and [ADR0062](adr/0062_GLOBAL_VEHICLE_CHAT_ADMISSION.md).
The earlier [synthetic-window preparation](deployment/shared-vehicle-communication/admission-window/README.md)
remains preserved evidence, not a production release or native acceptance.
Application-owned release authority: [ADR0061](adr/0061_APPLICATION_OWNED_CODE_RELEASE.md).

Frontendové výchozí hodnoty přihlášení a bezpečný přechod veřejného API bez lab
přístupu jsou popsány v [konfiguraci](runbooks/03_ENVIRONMENT_CONFIGURATION.md#výchozí-přihlášení-při-sestavení)
a [Keycloak runbooku](runbooks/08_KEYCLOAK_COP.md#bezpecne-odstraneni-lab-pristupu).
Zdrojová ochrana sestavení a produkční přepnutí autentizace jsou samostatná ověření.
Připravený serverový token provider a zbývající omezení službových oprávnění
popisuje [ADR 0046](adr/0046_STAGED_SERVICE_CREDENTIALS_AND_LAB_REMOVAL.md).
Pokus o produkční přechod z 12. října, provedený návrat API a neuzavřené
akceptační body jsou v [archivovaném provozním dokladu](archive/2026-10-12_COP_SERVICE_AUTH_ROLLOUT.md).
Odstranění lab přístupu zatím není produkčně dokončené.

Existing app-pusher recovery after confirmed `routeAbsent`:
[server reconciliation proposal](integration/messaging-recovery/20261106_EXISTING_PUSHER_RECONCILIATION.md).

Messaging device-removal firewall deployment and native recovery boundary:
[6 November production evidence](deployment/messaging-device-delete-20261106/README.md).

COP event-loop pressure, guarded history reuse and release acceptance:
[7 November performance evidence](deployment/api-pressure-20261107/README.md).

Messaging upstream sequence repair and automatic vehicle-chat release:
[9 November evidence and native acceptance boundary](deployment/messaging-sequence-20261109/README.md).

Missing Synapse push-summary position, exact one-row repair and native sync acceptance:
[9 November helper-state evidence](deployment/messaging-push-summary-20261109/README.md).

Remaining Synapse helper-state source review (no live changes):
[four-stage follow-up plan](deployment/messaging-helper-followup-20261109/README.md).

## Standard Topic Mapping

| Standard topic                   | Local canonical document(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`                      | [../README.md](../README.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `docs/architecture.md`           | [architecture.md](architecture.md), [architecture/00_INDEX.md](architecture/00_INDEX.md), [application/03_BACKEND_ARCHITECTURE.md](application/03_BACKEND_ARCHITECTURE.md), [application/04_FRONTEND_ARCHITECTURE.md](application/04_FRONTEND_ARCHITECTURE.md), [mobile/02_PHONE_ONLY_MESH_DEVELOPMENT_SPEC.md](mobile/02_PHONE_ONLY_MESH_DEVELOPMENT_SPEC.md)                                                                                                                                                                                                                                                                                        |
| `docs/api.md`                    | [api.md](api.md), [api/00_INDEX.md](api/00_INDEX.md), [integration/00_INDEX.md](integration/00_INDEX.md), [mobile/01_NATIVE_IOS_IPADOS_APP.md](mobile/01_NATIVE_IOS_IPADOS_APP.md), [mobile/02_PHONE_ONLY_MESH_DEVELOPMENT_SPEC.md](mobile/02_PHONE_ONLY_MESH_DEVELOPMENT_SPEC.md)                                                                                                                                                                                                                                                                                                                                                                    |
| Data contracts                   | [data/00_INDEX.md](data/00_INDEX.md), [data/07_CANONICAL_ENTITY_MODEL_V2.md](data/07_CANONICAL_ENTITY_MODEL_V2.md), [application/12_INCIDENT_TASK_AND_FUSION.md](application/12_INCIDENT_TASK_AND_FUSION.md), [integration/13_EVENT_CONTRACT_AND_ASYNCAPI.md](integration/13_EVENT_CONTRACT_AND_ASYNCAPI.md), [integration/14_AI_COP_NIPS_FEDERATION_CONTRACT.md](integration/14_AI_COP_NIPS_FEDERATION_CONTRACT.md), [../asyncapi/asyncapi.json](../asyncapi/asyncapi.json)                                                                                                                                                                          |
| Shared geo foundation            | [ADR 0021](adr/0021_SHARED_GEO_FOUNDATION.md), [SIM routing handoff](integration/16_SHARED_GEO_SIM_ROUTING_HANDOFF.md), [Městem hrou handoff](integration/17_MESTEM_HROU_GEO_HANDOFF.md), [tile runbook](runbooks/10_TILE_CACHE_AND_MAP_TILES.md)                                                                                                                                                                                                                                                                                                                                                                                                     |
| `docs/security.md`               | [security.md](security.md), [security/00_INDEX.md](security/00_INDEX.md), [integration/06_ERROR_MODEL.md](integration/06_ERROR_MODEL.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `docs/operations.md`             | [operations.md](operations.md), [runbooks/00_INDEX.md](runbooks/00_INDEX.md), [runbooks/03_ENVIRONMENT_CONFIGURATION.md](runbooks/03_ENVIRONMENT_CONFIGURATION.md), [runbooks/04_RUNNING_MAIN_COP.md](runbooks/04_RUNNING_MAIN_COP.md), [runbooks/13_EDGE_NODE_RUNTIME.md](runbooks/13_EDGE_NODE_RUNTIME.md), [runbooks/17_COP_MEDIA_S3.md](runbooks/17_COP_MEDIA_S3.md)                                                                                                                                                                                                                                                                              |
| `docs/observability.md`          | [observability.md](observability.md), [application/08_AUDIT_AND_OBSERVABILITY.md](application/08_AUDIT_AND_OBSERVABILITY.md), [runbooks/04_RUNNING_MAIN_COP.md](runbooks/04_RUNNING_MAIN_COP.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `docs/runbook.md`                | [runbook.md](runbook.md), [runbooks/00_INDEX.md](runbooks/00_INDEX.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Product scope, roadmap and scale | [product/00_INDEX.md](product/00_INDEX.md), [product/07_AI_COP_NIPS_TARGET_ROADMAP.md](product/07_AI_COP_NIPS_TARGET_ROADMAP.md), [product/10_AI_COP_FEDERATION_GAP_CLOSURE_ASSIGNMENT.md](product/10_AI_COP_FEDERATION_GAP_CLOSURE_ASSIGNMENT.md), [COP Performance and Scale Playbook](COP_PERFORMANCE_AND_SCALE_PROPOSAL.md), [Public readiness implementation](product/11_PUBLIC_READINESS_IMPLEMENTATION.md), [inclusive public pilot](product/12_INCLUSIVE_PUBLIC_PILOT_PROTOCOL.md), [device coverage decision](product/13_DEVICE_COVERAGE_DECISION.md), [driver navigation and reporting](product/14_DRIVER_NAVIGATION_AND_REPORTING_PLAN.md) |
| AI behavior and evaluations      | [ai/00_INDEX.md](ai/00_INDEX.md), [ai/10_RESPONSE_PLAYBOOK_AND_EVALS.md](ai/10_RESPONSE_PLAYBOOK_AND_EVALS.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ADRs                             | [adr/00_INDEX.md](adr/00_INDEX.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| OpenAPI                          | [../openapi/openapi.json](../openapi/openapi.json), generated export [api/openapi-main-cop.yaml](api/openapi-main-cop.yaml)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## Maintenance

COP security, performance and compatible dependency audit:
[code health evidence](runbooks/20_COP_CODE_HEALTH.md),
[standalone chat release and SIM acceptance](runbooks/22_COP_CHAT_RELEASE_20261010.md),
[canonical publication ADR](adr/0039_CANONICAL_PUBLICATION_BOUNDARY.md).

Provider freshness and stream ownership safeguards:
[observability semantics](observability.md),
[ADR 0047](adr/0047_PROVIDER_PROVENANCE_AND_STREAM_OWNERSHIP.md).
[Stability and service-account acceptance](runbooks/23_COP_SERVICE_ACCOUNT_STABILITY.md)
records the prepared source checks and remaining coordinated production gates.

Explicit session routes for database leases and PostgreSQL LISTEN:
[ADR 0048](adr/0048_SESSION_AFFINE_DATABASE_ROUTES.md),
[configuration](runbooks/03_ENVIRONMENT_CONFIGURATION.md#režim-postgresql-a-připojení-pro-session-operace).

API-only immutable image/profile deployment and recovery:
[ADR 0049](adr/0049_API_IMAGE_RUNTIME_PROFILE_BINDINGS.md),
[runtime profile runbook](runbooks/24_COP_API_RUNTIME_PROFILE.md).

COP host storage separation, retention, deployment and recovery evidence:
[X5 runbook](runbooks/19_COP_X5_STORAGE.md),
[ADR 0038](adr/0038_COP_X5_OPERATIONAL_STORAGE_BOUNDARY.md).

- Keep this table current when moving or adding canonical documentation.
- Historical notes and superseded analyses belong in `docs/archive/`.
- API behavior changes must update `openapi/openapi.json`; the YAML export is
  generated from JSON.

Driver integration release evidence: [integration/20_DRIVER_REPORTING_RELEASE.md](integration/20_DRIVER_REPORTING_RELEASE.md).

Driver navigation/reporting: [delivery plan](product/14_DRIVER_NAVIGATION_AND_REPORTING_PLAN.md), [release record](integration/20_DRIVER_REPORTING_RELEASE.md), [ADR 0023](adr/0023_DURABLE_ROAD_REPORT_ENRICHMENT.md).

Staged user-owned AI credential and SIM handoff: [ADR 0031](adr/0031_USER_FUNDED_AI_CHAT_CREDENTIAL_STAGING.md).

Jízda directed road attributes: [routing contract, measured pilot probes and mobile handoff](integration/21_JIZDA_DIRECTED_ROAD_ATTRIBUTES.md).
Jízda route-bound tunnel contract: [ADR 0032](adr/0032_ROUTE_BOUND_TUNNEL_DATA_FOR_JIZDA.md).
Jízda consented measurement adapter (default off): [mobile handoff](integration/22_JIZDA_DRIVER_MEASUREMENTS_COP_HANDOFF.md), [ADR 0033](adr/0033_CONSENTED_JIZDA_MEASUREMENT_BOUNDARY.md).

Veřejná syntetická povodňová ukázka: [spuštění a provoz](runbooks/18_PUBLIC_FLOOD_DEMO.md), [ADR 0026](adr/0026_ISOLATED_PUBLIC_FLOOD_DEMO.md).

Jízda immutable road-trip routing: [contract, SDK integration and activation gates](integration/23_JIZDA_ROAD_TRIP_CONTRACT.md).

Jízda road-trip published revisions and test evidence: [acceptance record](integration/24_JIZDA_ROAD_TRIP_ACCEPTANCE.md).

Jízda road-trip server deployment and remaining activation blockers: [production record](integration/25_JIZDA_ROAD_TRIP_PRODUCTION.md).

Ordinary reviewed closure evidence: [contract and scoped SDK handoff](integration/26_JIZDA_KNOWN_CLOSURES.md); ordinary release active with incomplete coverage; physical acceptance pending.

- [27. Jízda mapped vehicle profiles](integration/27_JIZDA_MAPPED_VEHICLE_PROFILES.md): typed ordinary intents, route-bound evidence and separate assisted planning-origin contract (ordinary server release deployed; new planning deployment and mobile acceptance separate).
- [Assisted planning server acceptance](testing/cop-planning-origin-20261029.md): original rejected previews preserved; current ordinary and assisted public workflows passed and Root enabled COP planning. Positive user HTTP/auth and phone acceptance remain separate.
- [Routing diagnostic evidence](testing/cop-planning-diagnostic-plan-20261029.md): actual native mechanism, current-departure comparison, installed COP adapter boundary and separately counted phone flow.
- [Fresh planning enable V4](testing/cop-planning-enable-v4-20261030.md): exact one-flag successor, retained legacy proofs, frozen source, Root protocol and bounded return; source tests are separate from production and phone acceptance.

Public demo analytics: [integration and release gate](analytics/integration.md), [CZ/EN notice proposal](analytics/privacy-review.md); disabled pending acceptance.

- [Shared mobility v1 JSON contract](api/shared-mobility-v1.openapi.json) — accounts, shared vehicles and private Dispatch; implementation in progress.
- [Jízda shared vehicles/Dispatch handoff](integration/29_JIZDA_SHARED_VEHICLES_DISPATCH_HANDOFF.md) — release status and client integration.

- [31. Jízda community reports and police patrols](integration/31_JIZDA_COMMUNITY_REPORTS.md): server feed decisions, police category, shared SDK and production evidence.

Automatic crisis notifications and separate ČT24 context:
[current notification contract](integration/12_COP_NOTIFICATION_DECISION_AND_PUSH.md),
[configuration, release and pending acceptance](runbooks/21_COP_CRISIS_NOTIFICATIONS.md),
[ADR 0040](adr/0040_VERIFIED_CRISIS_NOTIFICATIONS_AND_MEDIA_CONTEXT.md).
Production activation and physical closed-app delivery must be recorded
separately; neither ready SIM data nor Messaging intake establishes full coverage
or phone receipt.

- [Public search discovery](analytics/search-discovery.md): public landing page, crawler rules and search-engine acceptance.

- [32. COP Dispatch lease recovery](integration/32_COP_DISPATCH_LEASE_RECOVERY.md): approved API-only runtime recovery, observed health gap and separate proposal for lease recovery/readiness.

- [33. Jízda mobility runtime and contract recheck](integration/33_JIZDA_MOBILITY_RUNTIME_CONTRACT_RECHECK.md): recurring Dispatch lease loss, current SDK/runtime, exact invitations/stop/cancel/encrypted snapshot boundaries and remaining device acceptance.

- [34: Dispatch recovery release](integration/34_COP_DISPATCH_RECOVERY_RELEASE.md).

- [35: Mobility invitation notifications](integration/35_MOBILITY_INVITATION_NOTIFICATIONS.md).

- [36: COP self profile / Jízda Já](integration/36_COP_SELF_PROFILE.md).

- [38: Shared vehicle record details v1](integration/38_SHARED_VEHICLE_RECORD_DETAILS.md): same forms, lossless receipts; release and device acceptance status.

- [Shared vehicle odometer snapshot](integration/39_SHARED_VEHICLE_ODOMETER_SNAPSHOT.md): explicit versioned whole-state projection, separately gated from receipt details.

- [Completed shared ride mileage](integration/40_SHARED_VEHICLE_COMPLETED_RIDE_MILEAGE.md): explicit calculated v2 mileage, covered ride deduplication and initial reading.

- [Shared vehicle profile/audit/recovery](integration/41_SHARED_VEHICLE_PROFILE_AUDIT_RECOVERY.md): current mapped profile, exact owner UUID and retained correction history.

- [Verified read-only Matrix identities and caller presentation](integration/42_VERIFIED_MATRIX_IDENTITIES.md).

Account safety candidate: [COP/Jízda handoff](integration/40_ACCOUNT_SAFETY_APP_REVIEW.md),
[data inventory](privacy/01_SERVER_DATA_INVENTORY.md),
[public text candidate](privacy/02_PUBLIC_PRIVACY_TEXT_CANDIDATE.md),
[ADR 0050](adr/0050_ACCOUNT_SAFETY_AND_ERASURE_BOUNDARY.md).

One-account local Jízda activation and planned server installation revocation:
[integration 41](integration/41_JIZDA_SCOPED_DISCONNECT.md). Separate whole-account
removal gates: [plan 42](integration/42_COP_ACCOUNT_REMOVAL_PLAN.md). Neither a
local feature choice nor the disabled historical unlink source deletes the account.

- [43 — Dokončování mazání celého účtu, aktuální testy a oddělený stav produkce](integration/43_ACCOUNT_SAFETY_COMPLETION.md)
- [Root vykonavatel původní mazací operace — soukromý kontrakt, skutečné testy a zbývající napojení](../scripts/account-safety/README.md)
- [ADR0054 — nezávislá minimální evidence mazání a obnova ochrany](adr/0054_INDEPENDENT_PSEUDONYMOUS_ERASURE_JOURNAL.md): implementace a izolované testy; produkční zapojení vlastníků a chráněné služby dosud nepřijato.
- [ADR0055 — databázová evidence a obnova mazání](adr/0055_DATABASE_ACCOUNT_ERASURE_RECOVERY.md): aktuální cesta dokončení; výslovný režim, skutečné databázové blokace a přehrání před spuštěním. Dosud nenasazeno.
- [Ověření ochranného přenosu na produkční platformě — 52 testů](testing/account-safety-target-platform-20261015.json): skutečný Linux/pidfs/podpisy; databázové podklady v klientských testech jsou syntetické, produkční aktivaci nedokládá.
- [Společné ověření původní operace přes skutečný chráněný přenos — 4 skupiny](testing/account-safety-native-writer-20261015.json): skutečné TLS/SQL/peer a ztracené END; pouze expire/retence, syntetické přijetí politik, bez produkční aktivace.
- [Omezené čtecí role a přesný produkční SQL dotaz](testing/account-safety-root-reader-surface-20261015.json): izolované ACL/RLS kontroly; role nejsou aktivované v produkci.
- [Skutečný serverový producent retenčních operací — 5 skupin](testing/account-safety-retention-producer-20261015.json): pevná původní operace, bezpečné ukončení před zápisem a skutečný rozepsaný zápis; bez produkční aktivace a ověření obnovy.
- [Ověření oddělení dvou účtů v chráněné části — 9 skupin](testing/account-safety-root-cop-actor-20261015.json): skutečné SQL/podpisy/zámek a přesný původní seznam příspěvků; přímé volání pomocných funkcí, bez produkční aktivace.
- [Nezávislá reprodukce staré chyby vazby ETA](testing/account-safety-driver-eta-legacy-reproduction-20261015.json): skutečný izolovaný PostgreSQL potvrzuje zbytek ETA při chybném přiřazení přispěvatele; nejde o úspěšnou akceptaci. Oprava vyžaduje dopřednou migraci SIM 007 a přijetí nové struktury databáze.
- [Nezávislé ověření skutečného mazacího požadavku — 14 skupin](testing/account-safety-root-driver-mutation-intent-20261015.json): zahrnuje devět předchozích kontrol účtu a pět nových kontrol podepsaného požadavku, původního času a oddělení účtů; bez oprávnění k provedení, produkce nebo obnovy.
- [Opakování 14 skupin po opravě absolutní platnosti podpisu](testing/account-safety-root-driver-mutation-intent-deadline-20261015.json): přesné nové zdroje; původní evidenci nenahrazuje ani nepovyšuje na produkční akceptaci.
- [Sedm ověření klienta životního cyklu mazání přes skutečný místní přenos](testing/account-safety-mutation-scope-native-client-snapshot-20261015.json): syntetické odpovědi chráněné části, bez SQL či produkčního zapnutí; ověřuje i nezměnitelnost odesílaného požadavku během čekání.
- [Příprava požadavku v2 s původním časem — 20 skupin](testing/account-safety-root-driver-mutation-intent-v2-20261015.json): skutečné SQL, soubory a podpisy; historické potvrzení původní operace je v tomto testu syntetické, nejde o akceptaci celého mazání.
- [Strojová evidence mazání účtu 2026-10-14](testing/account-erasure-20261014.json) — místní testy databází/HTTP; produkční aktivace zatím neověřená.
- [Navazující evidence kompatibility SIM, pokračování mazání a sestavení na X5](testing/account-erasure-resume-20261014.json) — nezaměňovat se společnou produkční akceptací.
- [Skutečné HTTP COP adaptéry ↔ SIM handlery, 10 syntetických scénářů](testing/account-erasure-cop-sim-http-20261014.json) — technická kompatibilita, nikoli produkční výmaz či ověření obnovy.

Source gates from 13 October are archived in
`docs/archive/2026-10-13_ACCOUNT_SAFETY_SOURCE_GATES.md`; they do not establish
the current candidate or production erasure.

Historical account-safety source evidence and the superseded dedicated-client
proposal are preserved in `docs/archive/2026-10-11_ACCOUNT_SAFETY_*` and
`docs/archive/2026-10-11_JIZDA_DEDICATED_CLIENT_UNLINK_PROPOSAL.md`; they are not
current provisioning or production activation instructions.

Account erasure preflight/tracking: [ADR 0051](adr/0051_ERASURE_PREFLIGHT_AND_RECEIPT_TRACKING.md); infrastructure activation blocker: [runbook 25](runbooks/25_ACCOUNT_SAFETY_GUARD_BINDING_PROPOSAL.md).
Database-mode restore owner and the exact quarantine procedure: [runbook 26](runbooks/26_ACCOUNT_ERASURE_BACKUP_RESTORE.md). This verifies restoration suppression, not physical deletion of PBS copies.


Approved shared-vehicle deletion/ownership policy:
[ADR 0052](adr/0052_APPROVED_SHARED_VEHICLE_ERASURE_POLICY.md). Own contributions
and personal links are removed; other authors' records are preserved and active
owned vehicles must be transferred first. The local vehicle-cleanup candidate
is not the complete `mobility_dispatch` adapter and does not activate account
deletion or authorize a production deployment.

- [Historical ADR0053: original COP-only v1 scope](adr/0053_COP_ERASURE_PRESERVES_SHARED_SIM_IDENTITY.md)
- [Current ADR0056: shared COP/SIM identity deletion](adr/0056_CLEAN_USER_RESET_AND_SHARED_IDENTITY_DELETION.md)

Account-erasure deployment configuration transition: [runbook 27](runbooks/27_ACCOUNT_ERASURE_CONFIG_TRANSITION.md).

Original v1 Root account-erasure preflight and legacy enrollment: [runbook 28](runbooks/28_ACCOUNT_ERASURE_ROOT_INSTALL.md). Current clean shared-identity v2 progress: [clean lifecycle release](account-safety/clean-lifecycle-release.md).

Controlled COP Edge copies, strict owner manifests and persisted writer fences: [runbook 29](runbooks/29_COP_EDGE_ACCOUNT_ERASURE.md).

Actual two-user, all-provider deletion and isolated restore fixture: [runbook 30](runbooks/30_ACCOUNT_ERASURE_WHOLE_FIXTURE.md).

Reviewed historical provenance and bounded schema preparation: [runbook 31](runbooks/31_ACCOUNT_ERASURE_LEGACY_PROVENANCE.md).

- [Clean COP/SIM lifecycle release](account-safety/clean-lifecycle-release.md): explicit v2 scope, reset and acceptance progress.

User-selected road arrival: [candidate contract and verification](integration/32_USER_SELECTED_ARRIVAL_V1.md), [ADR 0057](adr/0057_USER_SELECTED_ARRIVAL.md). Production activation remains separate.

Exact routing image-pair release/reversion: [operator runbook](runbooks/29_ROUTING_ARRIVAL_IMAGE_PAIR.md), including accepted/pending state evidence and the remaining Root/native acceptance gates.

Native fresh-SSO recovery: [contract, limits, activation and return](integration/messaging-recovery/20261106_CURRENT_SESSION_RECOVERY.md).

Native recovery decision: [ADR0063](adr/0063_FRESH_NATIVE_SESSION_WITHOUT_CRYPTO_RESET.md).

- [ADR0064: Automatic vehicle chat preparation](adr/0064_AUTOMATIC_VEHICLE_CONVERSATION_PREPARATION.md) — source enrollment and bounded backfill candidate; prepared is distinct from joined.

- [Read-only identity lookup repair and verification](deployment/identity-lookup-20261109/README.md)
