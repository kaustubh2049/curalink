# CuraLink — Phase 1 Architecture and Implementation Blueprint

**Status:** Proposed for review; no application code changed. **Inspected:** workspace source and existing audits, 1 December 2026. This is an implementation target, not a claim of completed or clinically validated functionality.

## 1. Repository assessment and target

The repository is a Next.js App Router prototype with patient/clinician page surfaces, Mongoose models, NextAuth v4 wiring, direct provider calls, and Radix/Tailwind UI. Existing audit documents report no tests or CI, no LangGraph dependency, LangChain declared but not actively used, multiple inconsistent AI paths, partial symptom behavior, inconsistent API authorization, client-trusted appointment/payment data, duplicate profile/diagnosis data, and TypeScript/lint failures. next.config.ts suppresses build lint/type checks. These are source/audit findings, not production verification.

Retain a single deployable Next.js modular monolith for Phase 1. Use server route handlers, domain services, repositories, MongoDB/Mongoose, Auth.js, Zod, and one LangGraph workflow with five LangChain-backed structured nodes. Keep providers behind adapters. Dummy payment is a server simulation only. Clinical output is assistive and unconfirmed; preserve provenance and uncertainty. No autonomous diagnosis, prescription, or emergency-care substitution.

## 2. Scope and decisions

Included: patient registration/profile/dashboard, multilingual symptom assessment/history, medicine analyzer, clinician directory, appointments, dummy payment, records, chat, support; clinician registration/profile/dashboard, authorized patient management, research assistant, analytics, appointments; five agents: Bhasha, Lakshan, Shodh, Suraksha, Nidan.

Initial Indian languages: Hindi, Bengali, Telugu, Marathi, Tamil, Urdu, Gujarati, Kannada, Malayalam, Odia, Punjabi. English is additional. Support claims require script, transliteration/mixed-input evaluation.

Out of scope despite repository experiments: file uploads, diagnosis review, clinician AI-orchestration dashboard, lab analysis, nutrition assistant, voice consultation, real payment gateway, coins/tasks/leaderboards, image analysis, outbreak/pattern agents, prescription issuance, telemedicine, notifications, hospital administration, vector DB, autonomous action.

Decisions: modular monolith; Google OAuth only; separate patient/clinician profiles; server-controlled clinician verification; explicit patient-granted relationship scopes; durable Mongo-backed assessment worker; independent Shodh source verification; MongoDB replica set required for booking transactions; dummy payment only; manually entered records; limited external support contact; clinician assessment access is read-only.

## 3. System architecture

Browser → Next.js App Router → Auth.js/session and route handlers → Zod validation → domain services → repositories/Mongoose → MongoDB replica set. Assessment API → durable Mongo AssessmentJob → separate worker process → LangGraph → five LangChain nodes → Gemini and validated PubMed/Crossref adapters. Appointment service → Mongo transaction → dummy-payment simulator. Only server code holds credentials.

Middleware redirects page navigation for convenience only; it never replaces API authorization. Handlers validate method, body size, params/query/body, session, role/status, then service checks resource ownership/relationship and applies transition. Repositories use scoped filters and projections. Responses are explicit DTOs plus correlation ID; do not expose Mongoose documents, secrets, prompts, or provider traces.

## 4. Frontend hierarchy

Public: landing, Google sign-in, access denied, approved privacy/terms/safety. Patient onboarding and clinician application are authenticated pages after Google sign-in; no email/password, password reset, or local credential form exists. Each Google account has exactly one role; there is no account switcher or combined patient/clinician profile.

Patient: onboarding, dashboard, symptoms/new, assessments/detail, history, medicine, clinician directory/detail, appointments, records, care-access requests/relationships (review, grant, decline, revoke), chat, support.

Clinician: onboarding, dashboard, patients/detail, care-access requests (request/withdraw/end only), research, analytics, appointments/availability, chat. Internal credential verifier: a separate, role-guarded verification queue/decision page; it is not part of patient/clinician navigation.

Auth UI contract: the public sign-in and both registration paths display only Continue with Google. Patient/clinician selection happens after Google authentication; patient profile creation and clinician application require the authenticated incomplete User. User.role is assigned once as patient or clinician; a person who needs both capabilities must choose one in Phase 1. CuraLink does not support linking a second Google identity, role conversion, shared/merged records, or cross-role self-access. A second Google account is not an approved workaround for dual-role use; the person must use only the selected role in Phase 1. The separate credential_verifier role is an internally provisioned workforce account and cannot also be patient or clinician. No email/password controls, password reset pages, credential validation, or password endpoints are specified anywhere.

Use App Router route groups and role layouts. Pages compose features; forms live in feature components; typed API clients/hooks own interaction; generic UI stays in components/ui. Prefer server components for initial reads. Explicit client components for interactive features. Show only allowlisted agent status updates, never model reasoning. Page visibility is not authorization.

Reuse after review: UI primitives, Tailwind, app shell, directory/appointment and patient/clinician page concepts, Google sign-in button, Mongoose connection. Verify accessibility, data source, authorization, loading/error states. Rewrite middleware, auth role handling, medical/appointment/payment/profile APIs, all competing AI paths and diagnosis models. Create language evaluation, canonical domain services/models, one graph, dummy payment, scoped chat, support contact page, validation/errors, tests, env template and CI. Several existing pages are stubs or demos.

## 5. Backend boundaries

Identity/access owns Google OAuth sessions, clinician approval and policy. Profiles/directory owns profile lifecycle and approved public projection. Care access owns consented clinician-patient relationships. Assessment owns intake, durable job, graph, status and result. AI owns graph/nodes/adapters/safety/provenance. Appointments owns generated slots and state transitions. Dummy payment owns simulation. Records owns manual entries. Chat owns membership/messages. Support page links to external operational contact and is not a ticket system. Analytics owns scoped aggregates.

Services accept authenticated actor context and validated commands. No request-supplied owner ID. All environments, including local and test, use a Mongo replica set. Transactions are required for slot hold + Appointment creation, slot consume + Payment + confirmation, appointment cancel/complete/no-show + slot activeAppointmentId/status + AuditEvent, each CareRelationship/AI-consent state transition + AuditEvent, and the initial account-deletion state + deletion request + AuditEvent. Cross-document revocation/deletion cleanup is idempotent background work; every access check consults the authoritative revoked/deletion state immediately, so cleanup lag never preserves access. If a required transaction fails, roll back and return conflict/unavailable; do not silently fall back to non-atomic writes. Unique indexes and conditional compare-and-set updates remain the concurrency backstop.

## 6. Database schema and ownership

Use Mongo ObjectIds internally, opaque API IDs, UTC timestamps, integer paise amountMinor plus ISO currency. Clinical data is excluded from generic logs. No TTL-based substitute for retention policy.

| Model | Schema essentials | Ownership |
|---|---|---|
| User | normalized unique Google email, name, image?, Google subject, role unassigned/patient/clinician/credential_verifier, onboarding status incomplete/complete, privacyNoticeVersion/acceptedAt, current AI-processing consent version/acceptedAt/revokedAt, active/suspended/deletion_pending/deleted, timestamps | Exactly one non-combinable role per Google subject. Registration assigns patient or clinician once; a credential_verifier is separately provisioned. No password credential or dual-role profile. |
| PatientProfile | unique userId, only needed demographics, locale/limited region, medicalContext: conditions/medications/allergies/surgeries/family history, completion status | One-to-one patient User; patient edits; clinician read requires relationship/consent. |
| ClinicianProfile | unique userId, display name, specialty, license type/number, license jurisdiction, verifier status, experience, bio, feeMinor/currency, weekly availability rules, directory visibility, verification pending/approved/rejected/suspended, approval metadata | One-to-one clinician User; approved only in directory; license identifiers are restricted sensitive fields; approval event records verifier, registry checked, checkedAt, decision, reason code and credential expiry. No credential file upload. |
| AvailabilityBlock | clinicianId, start/end UTC, reason category, creator, timestamps | Clinician-owned future closure; cannot conflict with confirmed slots; owner-only changes. |
| AppointmentSlot | clinicianId, slotStart UTC, slotEnd UTC, timezone, source schedule version, status available/held/booked/blocked/closed, holdPatientId, holdExpiresAt, nullable activeAppointmentId, version | Canonical materialized slot; unique clinicianId+slotStart; atomic state transition is reservation authority. activeAppointmentId points only to the current held/confirmed appointment and is cleared on release, expiry, cancellation, completion, or no-show. |
| CareRelationship | unique patientId+clinicianId, requested/active/declined/withdrawn/revoked/expired/ended, requester/time, requested/granted scopes (profile/assessments/records/chat), purpose, consent text version, grantor/grantedAt, expiry, revokedBy/revokedAt/reason | Only patient grants scope. Clinician request gives zero access. Same pair has one lifecycle document, at most one pending request; immutable transition history is held in AuditEvent, not duplicated in the relationship document. |
| Assessment | patientId/creator, queued/running/needs_input/completed/failed/cancelled, immutable original text/language/context, monotonic inputRevision, append-only clarification batches (batchId, questionSetRunId, prior/new revision, typed answers enriched with trusted questionKey/field/required metadata, submittedAt), AI-processing consent version/time, translation/provenance, graph/model versions, typed result with disposition normal/limited/unavailable, safe failure, timestamps, cancelRequestedAt | Patient-owned; clinician read-only through active relationship with assessment scope. Original intake never changes; every clarification appends. A limited/unavailable user-facing outcome is a completed result; failed is reserved for execution failure. |
| AssessmentRun | assessmentId/runId, commandIdempotencyKey/requestHash, graph version/status, inputRevision and clarificationBatchIds, inputDigest, typed clarification question set?, node timings/errors/typed output, provenance, safe provider metadata | One execution/retry; unique command key per parent makes create/retry/clarification idempotent and hash detects key misuse. Each run uses unchanged original plus all accepted batches through its revision; same parent access; separate collection bounds trace size. |
| AssessmentJob | assessmentId, runId, queued/leased/completed/failed/cancelled, attempt, availableAt, leaseOwner, leaseToken, leaseExpiresAt, heartbeatAt, safe failure code | Durable worker queue record; atomic claim/lease; no clinical payload duplicated in job. |
| ResearchSource | assessment/research ID, title/publisher, candidate/canonical URL/DOI/PMID, publication/retrieval dates, source type, proposed claim mapping, independent source-identity result, independent claim-support status supported/partial/unverified, evidence locator, validator/verifier version | Provenance, not medical truth. Shodh supplies candidates and proposed mappings only; the independent validator alone writes final validation status. |
| ResearchQuery | clinicianId, question, allowed filters, status, summary, source IDs, provider/model metadata, createdAt | Private to requesting clinician; patient identifiers excluded by default. |
| MedicineAnalysis | patient/creator, original text/language, normalized entity and strength with uncertainty, question, informational result, warnings/sources/model metadata | Patient-owned; related clinician access only. Manual text only. |
| Appointment | patient/clinician, permanent appointmentSlotId, UTC slot/timezone snapshot, held/confirmed/cancelled/completed/no_show/expired, server fee snapshot, paymentId?, cancellation info, unique patient-scoped idempotency key/requestHash, version | Every historical appointment retains its canonical slot link. Slot.activeAppointmentId references at most the current held/confirmed appointment; canceled/expired appointments remain linked from Appointment but are no longer active. Appointment never grants chart consent. |
| Payment | unique appointmentId (one logical simulation), patientId, amountMinor/currency, provider=dummy, pending/succeeded/failed/cancelled, unique patient/idempotency key/requestHash, simulation reference/outcome, event history | Server simulation only; no PAN/CVV. Same key always returns same result. Failed result cancels appointment/releases or closes slot per Section 21; another attempt requires new hold/appointment. |
| MedicalRecord | patient/creator, type/title/category/date, manually entered text/structured details, visibility, timestamps | Patient-owned; clinician relationship-scoped. Phase 1 has no file field or storage reference. |
| Conversation | patient, clinician, optional appointment, status open/closed_relationship_revoked/closed_user_request, lastMessageAt, member IDs | Exactly participants; active relationship with chat scope required. Revocation closes clinician access immediately; patient retains read-only history. |
| Message | conversation, sender, body, language, sender-scoped idempotency key/requestHash, createdAt, readAt? | Sender must be member; immutable body, length/rate limited; same-key retry returns same message and hash mismatch is rejected. |
| AuditEvent | actor, action, resource, outcome, correlation ID, time, minimal metadata | Append-only restricted log; includes consent request/grant/decline/revoke/expiry, verifier decisions, sensitive reads, deletion and state transitions; no clinical payload/tokens/prompts/secrets. |
| AccountDeletionRequest | userId, requestedAt, status, policyVersion, statusTokenHash/expiry, completedAt, retained categories/reason codes, restricted legal-hold reference | Own-request visibility only; worker drives deletion; a one-purpose status token permits status polling after normal session revocation; no clinical content copied into request. |
| RetentionPolicyVersion | policyVersion, effectiveAt, category schedules, legal basis/owner approval metadata | Immutable approved policy snapshot; unique policyVersion index; launch requires an approved schedule. |
| MigrationVersion | migrationId, checksum, started/completed time, status, counts, safe error summary | Operational migration ledger; append-only and idempotent. |
| MigrationMap | source collection/source ID, target collection/target ID, migratedAt, outcome | Temporary migration trace for deterministic resume/reconciliation; no extra PII. Retain only as needed to prove migration, then purge under retention policy. |

Relations: User 1:0..1 PatientProfile or ClinicianProfile, never both; profiles 1:many CareRelationship, Assessment, MedicineAnalysis, Appointment, MedicalRecord, Conversation; ClinicianProfile 1:many AvailabilityBlock/AppointmentSlot/ResearchQuery; Assessment 1:many AssessmentRun/AssessmentJob/ResearchSource; ResearchQuery 1:many ResearchSource; AppointmentSlot 1:many historical Appointment documents, each permanently linked by appointmentSlotId; nullable AppointmentSlot.activeAppointmentId identifies at most one current held/confirmed appointment; Appointment 1:0..1 Payment; Conversation 1:many Message; User 1:many AccountDeletionRequest. Mongoose populate is not access control. Avoid duplicate Patient/User health fields, Doctor/ClinicianProfile, DiagnosisSession/DiagnosisHistory, and payment facts. Replace diagnosis models with Assessment + AssessmentRun.

Final database relationship diagram (current consent state is in CareRelationship; the canonical immutable transition history is AuditEvent; migration-control collections are omitted):

```mermaid
erDiagram
  APPOINTMENT_SLOT {
    ObjectId _id PK
    ObjectId activeAppointmentId FK "nullable; current held or confirmed reservation only"
  }
  APPOINTMENT {
    ObjectId _id PK
    ObjectId appointmentSlotId FK "permanent canonical slot link for history"
  }
  %% XOR constraint: each User may own a PatientProfile OR a ClinicianProfile, never both (Section 8).
  %% The 1-to-many edge is permanent historical linkage; activeAppointmentId is the separate nullable current pointer.
  USER ||--o| PATIENT_PROFILE : owns
  USER ||--o| CLINICIAN_PROFILE : owns
  CLINICIAN_PROFILE ||--o{ AVAILABILITY_BLOCK : defines
  CLINICIAN_PROFILE ||--o{ APPOINTMENT_SLOT : generates
  PATIENT_PROFILE ||--o{ CARE_RELATIONSHIP : requests_or_grants
  CLINICIAN_PROFILE ||--o{ CARE_RELATIONSHIP : participates
  PATIENT_PROFILE ||--o{ ASSESSMENT : owns
  ASSESSMENT ||--o{ ASSESSMENT_RUN : executes
  ASSESSMENT ||--o{ ASSESSMENT_JOB : queues
  ASSESSMENT ||--o{ RESEARCH_SOURCE : cites
  CLINICIAN_PROFILE ||--o{ RESEARCH_QUERY : requests
  RESEARCH_QUERY ||--o{ RESEARCH_SOURCE : validates
  PATIENT_PROFILE ||--o{ MEDICINE_ANALYSIS : owns
  APPOINTMENT_SLOT ||--o{ APPOINTMENT : historical_slot_link
  PATIENT_PROFILE ||--o{ APPOINTMENT : books
  CLINICIAN_PROFILE ||--o{ APPOINTMENT : attends
  APPOINTMENT ||--o| PAYMENT : simulates
  PATIENT_PROFILE ||--o{ MEDICAL_RECORD : owns
  PATIENT_PROFILE ||--o{ CONVERSATION : participates
  CLINICIAN_PROFILE ||--o{ CONVERSATION : participates
  CONVERSATION ||--o{ MESSAGE : contains
  USER ||--o{ ACCOUNT_DELETION_REQUEST : requests
  USER ||--o{ AUDIT_EVENT : acts
```

## 7. API inventory

Base path /api/v1. JSON DTOs, common safe error envelope (code/message/correlationId/field errors), bounded pagination. Session-derived me. Every resource scoped.

| Method/path | Role | Function |
|---|---|---|
| POST /registration/patient | authenticated Google user with role=unassigned and no profile | Idempotent patient profile provision after privacy-notice acceptance; assigns the single patient role |
| POST /registration/clinician | authenticated Google user with role=unassigned and no profile | Pending application after privacy-notice acceptance; assigns the single clinician role |
| GET /internal/clinician-verifications | credential_verifier | Pending applications with minimum credential data |
| POST /internal/clinician-verifications/{profileId}/decision | credential_verifier | Approve/reject/suspend with registry evidence metadata and audit event |
| GET /me | signed-in | Current identity/onboarding state |
| GET /me/patient-profile | patient | Own profile DTO |
| GET /me/clinician-profile | clinician applicant/approved | Own profile and verification status; credential fields minimized |
| POST /me/privacy-consent | signed-in incomplete user | Record privacy notice version and acknowledgement before patient/clinician registration |
| GET /me/consents | signed-in | Own notice and AI-processing consent status/version |
| POST /me/consents/ai-processing/grant | patient | Explicitly accept the current AI-processing consent version before assessment submission |
| POST /me/consents/ai-processing/revoke | patient | Stop future AI runs and cancel queued assessments; running work stops at next safe checkpoint |
| PATCH /me/patient-profile | patient | Own profile |
| PATCH /me/clinician-profile | clinician applicant/approved | Own editable profile fields only; pending clinicians cannot publish directory, availability, or clinical capabilities |
| GET /clinicians, GET /clinicians/{id} | public | Approved directory/detail with bounded search filters; no private schedule fields |
| GET /clinicians/{id}/availability | public | Approved clinician's bookable slots for bounded date range only; excludes holds/appointments |
| GET /clinicians/me/availability | approved clinician | Own weekly rules/exceptions |
| PUT /clinicians/me/availability | approved clinician | Replace own future availability rules after overlap/horizon validation |
| POST /clinicians/me/availability/blocks | approved clinician | Block own future date/time range; reject held or confirmed appointment conflicts |
| DELETE /clinicians/me/availability/blocks/{blockId} | approved clinician | Remove own block if no conflicting active booking |
| GET /patients/me/dashboard | patient | Own summary |
| GET /clinicians/me/dashboard | approved clinician | Own schedule and authorized summary |
| GET /clinicians/me/patients | approved clinician | Paginated patient list derived only from active authorized relationships |
| GET /clinicians/me/patients/{patientId} | approved clinician | Scoped patient profile summary and minimum necessary clinical context |
| GET /clinicians/me/patients/{patientId}/assessments | approved clinician | Read-only, paginated assessments if relationship is active and access is authorized |
| GET /clinicians/me/patients/{patientId}/records | approved clinician | Manually entered records under same relationship rule |
| POST /assessments | patient | Require AI-processing consent; transactionally persist original + job; return 202 |
| GET /assessments | patient | Own paginated history/status |
| GET /assessments/{id} | patient owner / clinician with active assessment scope | Scoped status/result/provenance; returns current validated question set while needs_input; clinician read-only |
| POST /assessments/{id}/retry | patient | New run/job after terminal failure, idempotent; max two worker attempts per run |
| POST /assessments/{id}/clarifications | patient | Append answers to needs_input assessment and enqueue a new run without altering original input |
| POST /medicine-analyses; GET /medicine-analyses | patient | Analyze manual text; list own history |
| GET /medicine-analyses/{id} | patient owner | Own analysis detail and provenance |
| POST /appointments/holds | patient | Request canonical slot ID; atomic five-minute hold and server quote |
| POST /appointments/{id}/dummy-payment | owner | Idempotent simulation |
| GET /payments | patient | Own simulated payment history only |
| GET /appointments; GET /appointments/{id} | patient party / approved clinician party | Own list/detail |
| POST /appointments/{id}/cancel | patient party / approved clinician party | Policy cancellation |
| POST /appointments/{id}/complete | assigned approved clinician | Mark confirmed appointment completed after scheduled time |
| POST /appointments/{id}/no-show | assigned approved clinician | Mark confirmed appointment no-show after scheduled time |
| GET /records | patient | Own paginated record list |
| POST /records | patient | Create manually entered record |
| GET/PATCH/DELETE /records/{id} | owner for mutation; authorized clinician read only | Scoped detail; only patient owner may edit/delete |
| POST /conversations | patient/approved clinician | Create/reuse conversation only for active CareRelationship with chat scope; appointment alone is insufficient |
| GET /conversations | participants | Own list |
| GET /conversations/{id} | participant | Own conversation metadata after membership and relationship recheck |
| GET /conversations/{id}/messages; POST same | participant | Cursor list (`after`, `limit<=50`) and validated send; REST polling, no stream transport; POST requires Idempotency-Key |
| POST /conversations/{id}/read | participant | Own read marker |
| POST /conversations/{id}/close | participant | Close own conversation; clinician access remains subject to relationship/consent policy |
| POST /care-relationship-requests | patient/approved clinician | Request relationship and explicit scopes; grants no access |
| GET /care-relationship-requests | patient/approved clinician | Own pending/expired/decided requests, cursor-paginated |
| GET /care-relationships; GET /care-relationships/{id} | participant | Own relationship and consent state |
| POST /care-relationships/{id}/grant | patient only | Grant selected scopes and consent version |
| POST /care-relationships/{id}/renew | patient only | Re-consent to same or narrower scopes and extend an unexpired grant |
| POST /care-relationships/{id}/decline | patient only | Decline pending request |
| POST /care-relationships/{id}/withdraw | original requester | Withdraw pending request before patient decision |
| POST /care-relationships/{id}/revoke | patient only | Immediately revoke all scopes and close clinician chat access |
| POST /care-relationships/{id}/end | either participant | End active relationship; patient clinical-consent revocation uses revoke |
| POST /assessments/{id}/cancel | patient | Cancel queued job or request cooperative cancellation |
| POST /me/deletion-requests | signed-in | Start account deletion, return one-purpose status token once, and disable ordinary access |
| GET /me/deletion-requests/current | deletion pending, status token | Own deletion status only; accepts one-purpose token after ordinary sessions are revoked |
| GET /support/contact | public | Return configured external support contact, no case storage |
| POST /research-queries | approved clinician | Bounded synchronous Shodh candidate retrieval followed by independent source/claim validation; no patient identifiers; returns explicit unavailable state on timeout |
| GET /research-queries | approved clinician | Own paginated research history |
| GET /research-queries/{id} | approved clinician owner | Own query and validated source detail |
| GET /analytics/clinician/overview | approved clinician | Own aggregate counts and trends |
| GET /analytics/clinician/appointments | approved clinician | Own appointment volume/status/time series |
| GET /analytics/clinician/assessments | approved clinician | Counts/status/urgency bands only for patients the clinician is authorized to access |
| GET /analytics/clinician/patients | approved clinician | Own relationship and active-patient counts; no global patient data |
| GET /health/ready | internal | Safe readiness |

Auth.js framework endpoints remain /api/auth/*. Prohibit generic user lookup, role setter, unrestricted patient list, provider proxy, client-controlled payment amount, and diagnosis side effects via GET. Assessment create/retry/clarification, appointment hold, dummy-payment and chat-send commands require an Idempotency-Key; their domain record stores a command hash/result and same-key/different-command reuse returns 409. Appointment cancel/complete/no-show are compare-and-set state transitions: an exact repeated terminal action returns the existing result without another side effect; a conflicting transition returns 409. The assessment clarification operation is only valid from needs_input; it appends an immutable answer set and queues a distinct run. Research-query creation is bounded synchronous and persists a result or safe unavailable state; it is not a second background queue.

Endpoint semantics: collection GETs are cursor-paginated and actor-scoped. A semicolon-separated set of methods in this table denotes distinct method/path pairs on the same resource; it never means one ambiguous handler. The table is the complete public application API; Google OAuth callback routes and internal readiness/worker routes are infrastructure endpoints. No clinician diagnosis-review/read-write API exists: clinician assessment access is limited to the authorized read-only patient-management paths above.

## 8. Authentication and authorization

Use installed Auth.js/NextAuth v4 with Google OAuth as the only authentication method. Use signed JWT sessions in secure HTTP-only same-site cookies, production secure flag, NEXTAUTH_SECRET, NEXTAUTH_URL and exact Google redirect allowlists; do not persist Google access/refresh tokens or add an unnecessary Auth.js Account/Session collection in Phase 1. Each protected request resolves the Google subject to the current User and status in MongoDB, so suspension, deletion-pending and role changes take effect immediately despite a still-valid cookie. **Role policy:** each Google subject maps to one CuraLink User and at most one product role: unassigned → patient or unassigned → clinician. Roles cannot be combined, switched, or self-converted; the separately provisioned credential_verifier role is also exclusive. A person needing both patient and clinician capabilities must select one role and use only that role in Phase 1; CuraLink will not link a second identity, merge records, or offer a dual-role workaround. Google callback creates an authenticated User in incomplete/unassigned onboarding state; protected data routes remain blocked until the user completes exactly one patient-registration or clinician-application path. Registration endpoints require that Google session, are idempotent, and assign role server-side. Account linking is by verified Google subject; do not auto-link solely on matching email. Resolve role/status from DB, not long-lived mutable token claims.

Google login → validate subject and verified email → provision incomplete User → patient registration or clinician application → pending clinician completes license type/number/jurisdiction and profile → designated CuraLink Credential Verification Officer (CVO) independently checks the appropriate official regulator/medical council register → CVO records registry name/URL, credential identifier (masked in audit), check timestamp, expiry if available, decision and reason code → approved status is committed with AuditEvent in one transaction. The verifier is an internal credential_verifier role, provisioned by a separate operational owner, authenticated with Google plus enforced MFA/workforce controls; no patient/clinician can self-grant it. Only the narrow verification page/API is available to this role. No credential file upload is accepted. Rejection/suspension records actor/time/reason and disables directory booking immediately.

Pending clinicians can only read/update their own application and verification status. A single requireApprovedClinician guard is mandatory for dashboard, availability publication, appointment management, patient management, chat, research and analytics, both at page and API layers. Directory queries require verificationStatus=approved and directoryVisibility=true. Middleware is navigation only; APIs authorize independently. Incomplete, suspended and deletion_pending users are denied protected routes. 401 unauthenticated; 403 forbidden or 404 to hide existence. No client token/profile field can grant clinician access.

## 9. AI agents and LangGraph

LangChain provides model/structured-output integration; LangGraph `StateGraph` owns state and routing. Nodes are bounded functions, not open-ended agents. Parallel fan-out occurs through graph edges after common dependencies resolve; branch results write independent state keys through reducers; conditional edges gate emergency, clarification, partial result and synthesis. No arbitrary URL access, DB writes, access changes, or payment/booking actions. Gemini is the configured generation provider. Shodh discovery uses NCBI PubMed E-utilities; Crossref REST independently verifies DOI metadata; a code-versioned allowlist supplies official clinical/public-health guideline sources. Search results are candidates only, never proof. See [LangGraph.js StateGraph reference](https://langchain-ai.github.io/langgraphjs/reference/classes/langgraph.StateGraph.html), [LangGraph.js Graph API guide](https://docs.langchain.com/oss/javascript/langgraph/graph-api), [NCBI E-utilities documentation](https://www.ncbi.nlm.nih.gov/home/develop/api/) and [Crossref REST API documentation](https://www.crossref.org/documentation/retrieve-metadata/rest-api/).

| Agent | Work and boundary |
|---|---|
| Bhasha | Exact source+declared locale and any appended clarification free-text → detection, faithful normalized translation, preserved terms/spans, typed language/meaning clarification questions. Never discard source or turn uncertainty into fact. |
| Lakshan | Original+translation+normalized clarification history → symptoms, onset/duration/severity with reported-vs-inferred status, negation, typed missing-information questions, red flags. No diagnosis. |
| Shodh | Normalized query → dated candidate sources and proposed claim-to-source mappings. It does not assign medical-support or validation status. The independent source-validation service verifies source identity, metadata and claim support, and alone assigns final status before Nidan. No unsupported outbreak/treatment claims; provider content is untrusted. |
| Suraksha | Bhasha normalized symptoms + intake context + deterministic flags → risk rationale/escalation/missing context. It does not consume Lakshan output, allowing parallel execution. Conservative; cannot downgrade deterministic red flag; no unvalidated score. |
| Nidan | Validated outputs/sources → unconfirmed possibilities, urgency, safe steps and uncertainty. No prescription, definitive diagnosis, fabricated confidence, or safety contradiction. |

Graph state contains assessment/run IDs and input revision; minimized patient context; immutable original intake/language plus clarification batches; normalized symptoms; typed results for Lakshan/Shodh/Suraksha; independent source-validation result; deterministic safety flags; Nidan output; node status; safe errors; provider provenance; shared deadline. Never include cookies/tokens/full documents/unnecessary identifiers in prompts. Validate all node outputs using Zod. Store bounded run state; checkpoint only if required and access-controlled. The deterministic source-validation service is a graph node, not a sixth agent.

Shared-state lifecycle: initialize immutable assessmentId/runId/inputRevision/GraphRunInput/context plus graphVersion, language, shared deadline, empty node results, node-status map and provenance list. Validation writes normalized allowed context or terminal validation error. Red-flag node writes deterministic flags/emergency boolean. Bhasha writes translations/ambiguities. Parallel agent nodes write distinct Lakshan/Suraksha/Shodh candidate-result keys; a reducer appends provenance/errors without overwriting sibling results. Join validates required keys/schemas, then the independent source-validation node writes source identity/metadata results and final claim-support statuses. Shodh cannot write or overwrite those final fields. Conditional router selects clarification, emergency response, partial unavailable or Nidan. Nidan receives only independently validated source/claim records and writes the patient-facing result; persistence node writes Assessment and AssessmentRun terminal state. Reducers are deterministic and never merge arbitrary model objects. Each node receives a projection, not the entire graph state.

Routing: START → validate → deterministic emergency gate on original text/context → immediate safe emergency response if triggered; otherwise Bhasha → deterministic gate on normalized translation → emergency response if triggered → clarification if materially ambiguous/unsupported → parallel Lakshan + Suraksha + Shodh (when appropriate) → typed join → policy gate (emergency first, then clarification/missing-essential-input outcomes, then required-node failure) → skip remaining work for emergency/clarification/partial outcomes → independent source validation only when normal synthesis remains eligible → Nidan → persist terminal state. Suraksha consumes Bhasha/context/clarification history, not Lakshan, resolving the dependency contradiction. Shodh supplies candidates only. Nidan receives only source identities and claims independently validated by the source-validation service; uncertain claims remain unverified and are excluded from evidence-backed synthesis. Optional Shodh/source-validation failure yields clearly limited no-sources output; missing Bhasha/Lakshan/Suraksha yields partial/unavailable, never normal synthesis. No infinite retry; at most one transient retry. Malformed output fails safely. Each retry has new run ID; request idempotency prevents duplicate assessments. UI shows status only, never chain-of-thought.

Final five-agent workflow:

```mermaid
flowchart TD
  S([START]) --> V[Validate intake and consent]
  V --> E0{Deterministic emergency screen<br/>original text + context}
  E0 -->|emergency| SAFE[Safe emergency guidance; skip agents]
  E0 -->|clear| B[Bhasha: translate, preserve source, detect ambiguity]
  B --> E1{Deterministic emergency screen<br/>normalized translation}
  E1 -->|emergency| SAFE
  E1 -->|clear| C{Material ambiguity?}
  C -->|yes| Q[needs_input clarification]
  C -->|no| F{LangGraph fan-out}
  F --> L[Lakshan: symptom structure]
  F --> R[Suraksha: independent context/risk assessment]
  F --> H[Shodh: retrieve candidate sources]
  L --> J[Join typed node results]
  R --> J
  H --> J
  J --> G{Policy safety gate}
  G -->|emergency concern| SAFE
  G -->|required clarification| Q2[needs_input clarification]
  G -->|essential required answer declined| LIM[Limited/unavailable result; skip normal Nidan]
  G -->|required output missing| P[partial/unavailable]
  G -->|normal synthesis eligible| SV[Independent source and claim validation]
  SV --> N[Nidan: cautious aggregation]
  N --> W[Persist Assessment, Run, provenance]
  SAFE --> W
  Q --> W
  Q2 --> W
  LIM --> W
  P --> W
  W --> T([END])
```

## 10. Multilingual architecture

Version registry of language code/name/script, transliteration policy, provider capability and evaluation status. Accept native script and mixed/transliterated text; detection is a hypothesis. Ask patient to confirm on conflict/low certainty. Preserve exact UTF-8 original text and separate declared/detected language. Normalized copy may help matching but retain original spans for negation, terms, uncertainty.

Pipeline: language selection → narrative/context → validation → supplemental multilingual red-flag lexicon → Bhasha translation/provenance → clarification for ambiguity → Lakshan receives original and translation → downstream structured inputs → patient-language Nidan output → persist original/translation/output locale/model version. Translation is not clinical validation. Do not infer demographics from dialect. Unsupported language is disclosed, never silently treated as English.

Initial 11: Hindi hi, Bengali bn, Telugu te, Marathi mr, Tamil ta, Urdu ur, Gujarati gu, Kannada kn, Malayalam ml, Odia or, Punjabi pa; English en additional. Test Urdu/Punjabi script variants, transliteration, negation, duration, severity, medicine names, emergency terms, ambiguity and comprehension. Native-speaker/clinical validation is a release gate; no equal-quality claim without evidence.

## 11. Workflows

**Patient:** sign in and provision identity; complete minimal profile; explicitly grant AI-processing consent; enter symptoms in chosen language with context; safety-first graph returns explicit emergency/clarification/failure/limited/completed state; if clarification is needed, answer through the clarification endpoint and receive a new run while the original submission remains immutable. Completed result shows original, translation, sources and uncertainty, saved in history. Medicine analyzer accepts manual text/question. Directory search → slot hold → server price → dummy payment → appointment confirmation. Patient manages own appointments, manually entered records, support and participant chat.

**Clinician:** submit application, remain pending; approved profile/availability enters directory. Dashboard shows own schedule/relationships. Patient management lists only patients with an authorized active relationship; chart data is read-only and scoped to that relationship. Clinicians have no assessment-edit action. Research assistant shows dates/citations. Analytics are own scoped aggregates. Clinician manages own appointments, availability, participant chat and relationship closure.

## 12. Appointment and dummy payment

Availability uses clinician rules, exceptions, timezone, holds, active appointments. Store UTC slot plus timezone. Conditional atomic hold with expiry, server fee snapshot and idempotency key prevents double-booking. Simulated success before expiry confirms; failure/expiry releases slot. Cancellation records actor/time and applies explicit policy.

Appointment lifecycle is held → confirmed → completed/no-show, with held → cancelled/expired and confirmed → cancelled/completed/no-show. While held or confirmed, AppointmentSlot.activeAppointmentId points to that Appointment; after cancellation, expiry, completion or no-show it is cleared transactionally while the historical appointmentSlotId remains. Dummy payment produces one succeeded/failed/cancelled result for the appointment and is transactionally applied with slot state; no pending-payment UI state is required. Refund is not a Phase 1 operation. Section 21 defines the shared reservation/cancellation transitions. Its patient-before-start/clinician-any-time cancellation rule, slot duration, five-minute hold and 60-day horizon are proposals pending approval in Section 27. Clearly label Demo payment; no card details or payment processor.

## 13. Records, chat, support, medicine and research

**Phase 1 decision: manually entered records only; no file upload.** Patients create a typed record with title, date, category, and text/structured details. Clinician read access is relationship-scoped. No upload API, blob storage, signed URL, OCR, or attachment preview exists. This avoids PHI file exposure, malware, metadata leakage, oversharing, storage-key authorization, and retention/deletion risks before those controls exist. Any later upload proposal requires private storage, MIME/size allowlist, malware scanning, random keys, access audit, short-lived signed URLs, retention/deletion policy and threat review. Never put patient files in public/.

Chat: check participant membership and current relationship scope on every clinician access; limit/escape/rate-limit/cursor-page messages. Phase 1 transport is ordinary authenticated REST polling; no SSE or WebSocket infrastructure. While a conversation page is visible and open, fetch `GET /conversations/{id}/messages?after={cursor}&limit=50` immediately on entry and every 5 seconds; cursor is the latest `(createdAt,_id)`. Pause polling while the page is hidden, refresh immediately on visibility/focus, and back off from 5 to 30 seconds on transient failures. Stop on component unmount, conversation change/closed state, relationship revocation, deletion-pending, terminal authorization/not-found response, or session loss. A transient network error does not stop polling; show stale/offline state and retry with backoff. Message sends use POST and refresh from the server to avoid duplicate local messages. Store original message and declared language. Phase 1 does not send chat messages to an AI translation provider; translated chat display is excluded. Chat is not emergency service.

Medical support: the patient support page offers two clear routes: for emergencies, seek local emergency services now; for non-urgent clinical care, browse clinicians/book or message a current authorized clinician. Account, booking and technical help opens a mailto link to SUPPORT_CONTACT_EMAIL in the user's mail application. The link pre-fills only a non-sensitive subject/category and includes no patient name, symptoms, record IDs or message body; the page clearly warns users not to include medical details or identifiers. No support ticket/case is persisted or transmitted by CuraLink in Phase 1; no clinical triage, monitoring promise or response-time SLA is implied. If the mail client is unavailable, the address is displayed for manual use with the same warning. This is the limited external support mechanism; it needs no support-staff role/API.

Medicine: informational text analysis only; flag uncertainty and request exact strength/formulation; reliable sources where used. Never advise start/stop/change dose or assert interaction safety on incomplete context. No image/OCR.

**Independent Shodh source validation:** NCBI PubMed E-utilities is the discovery/retrieval provider for PMID-indexed records; Crossref is a separate metadata registry for DOI identity/title/publisher/date. Neither is treated as an evidence-quality score. Source priority is: (1) current official national/state health authority or regulator guidance applicable to the question (India first where applicable; WHO where appropriate); (2) current, methodologically transparent guidelines from recognized professional bodies; (3) systematic reviews/meta-analyses, including Cochrane; (4) peer-reviewed controlled/observational studies; (5) other peer-reviewed reviews; (6) preprints clearly marked preliminary and never used alone for clinical recommendations. Exclude blogs, commercial pages, social posts, news summaries and generated answers as evidence.

For each candidate: retrieve PubMed metadata/abstract by PMID; if DOI exists, query Crossref and compare title, author/publisher and publication date; resolve DOI to publisher landing page only through an allowlisted redirect chain; official guidance pages are fetched only from versioned allowlisted domains. Enforce HTTPS, reject credentials/private IPs/nonstandard ports, cap redirects/bytes/time, and never fetch model-proposed arbitrary URLs. Record original candidate URL, canonical URL, DOI/PMID, retrieval timestamp, verification source/result, correction/retraction status if available, and content locator. A citation whose identity cannot be verified is dropped. A metadata match alone does not prove claim support. This validation is a bounded graph service after parallel agent join, not an additional named agent.

Shodh returns each proposed claim as `{claimId, paraphrase, proposedSourceIds[], proposedSourceLocator?}` and never supplies a validation status. The independent source-validation service checks source identity/metadata via PubMed/Crossref/allowlisted publishers, verifies that every proposed source ID exists, and maps each claim to an exact abstract/guideline locator. A separately configured bounded verifier model (Gemini verifier model/version, with a distinct request and prompt from Shodh) may classify entailment against retrieved source text; it is a conservative validation input, not independent clinical proof by itself. Only this independent service writes final `validation: supported|partial|unverified` and source identity status. If source text is unavailable or validation is uncertain, mark the claim unverified and exclude it from evidence-backed synthesis. Nidan receives only independently verified source identities and claims marked supported or partial, with partial status and limitations preserved; it never receives Shodh candidate claims as evidence. Do not fabricate dates, quotes, findings, or citations. Persist validator/verifier version and evidence locator in ResearchSource. Do not use the repository’s similar_cases_embeddings.csv; no RAG in Phase 1.

## 14. Security, errors, observability

Error codes: VALIDATION_ERROR, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT, RATE_LIMITED, DEPENDENCY_UNAVAILABLE, AI_OUTPUT_INVALID, ASSESSMENT_NEEDS_CLARIFICATION, ASSESSMENT_FAILED, INTERNAL_ERROR. Include correlation ID/safe field errors. Unknown errors become generic 500; redact logs.

Controls: server-only secrets; strict schemas/body limits; output encoding; CSRF; secure cookies; CSP/security headers; rate limits; provider timeout/budget; outbound allowlist/SSRF protection; audited clinical access and role changes; least-privilege DB credentials; encrypted transport and database/backups at rest; field-level protection and restricted reads for clinician license identifiers; backup/restore and retention/deletion; dependency/secret scans. No file controls are needed for Phase 1 because uploads are excluded. These controls do not establish compliance alone. Applicable India privacy/healthcare rules, consent, retention and breach response require product/legal review before production.

AI: deterministic red flag before model; model cannot prove no emergency; source/provider text untrusted; no side effects; bounded prompts; schema validation; adversarial testing; fail unavailable/seek clinician on required-node failure; preserve provenance. No chain-of-thought stored/displayed. Metrics contain no symptoms.

## 15. Testing

Use Vitest unit/integration and Playwright E2E; none found. Inject provider ports and use fakes by default.

- Unit: schemas including clarification question/answer compatibility, questionKey non-reissue, decline-as-unknown semantics, source-validation status ownership and Nidan input filtering, authorization/one-role invariant, ownership, slot activeAppointmentId transitions, appointment cancellation/expiry policy, races/idempotency, paise math, graph routing/safety/deadline exhaustion, translation/negation, safe errors.
- Integration: replica-set Mongo indexes/scoped queries, one-role registration and attempted second-role rejection, verifier approval, consent request/grant/renew/withdraw/revoke/expiry transitions, assessment jobs/retry/clarification schema and immutable input revisions, declined required answer retained across runs without repeat, essential decline routes limited/unavailable without Nidan, no decline becomes a negative fact, Shodh candidate claims cannot set final validation fields, uncertain claim becomes unverified/excluded from evidence-backed Nidan input, consent withdrawal during provider work, dummy booking/payment with activeAppointmentId/history invariants, manual records/chat ownership, deletion-status token and resumable deletion, forbidden cross-user/cross-role access.
- AI contracts: malformed/refusal/timeout/fake citation/unsupported claim/source mismatch/uncertain validation, ambiguous/mixed/negation/red-flag/outage, required clarification declined/repeated-question suppression and essential-vs-nonessential missing context. Fixtures for 11 languages; native-speaker/clinical validation gate. Schema tests are not accuracy evidence.
- Playwright: Google-only patient onboarding, clinician application/pending denial/verifier approval, one-role denial, consent grant/revoke, assessment polling/history/clarification round trip, booking/payment/cancel under the approved policy, manual records/chat REST polling (message appears within polling window, pauses while hidden, resumes on focus, stops on closure/revocation/session loss), external support; scoped clinician patients/appointments/research/analytics; accessibility/mobile/error states.
- Security regression: IDOR, escalation, CSRF, limits, malformed/oversized inputs, prompt injection, XSS, citation checks, duplicate/concurrent slot/payment requests.
- CI: lint, tsc --noEmit, Vitest, Playwright smoke, production build. Remove ignored lint/type errors. Synthetic fixtures only.

## 16. Environment/setup

Create safe .env.example; do not copy current secrets. Validate server configuration and never expose secrets as NEXT_PUBLIC.

| Variable | Need |
|---|---|
| MONGODB_URI | Replica-set URI required in all environments; least-privilege user and transaction support |
| NEXTAUTH_SECRET; NEXTAUTH_URL | NextAuth v4 session secret and canonical URL |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Required Google OAuth credentials; server-only, environment-specific redirect allowlists |
| SUPPORT_CONTACT_EMAIL | Required in production for public non-clinical account/booking/technical mailto contact; never put PHI in link |
| GEMINI_API_KEY, GEMINI_MODEL, GEMINI_VERIFIER_MODEL | Gemini generation and separately versioned bounded source-claim verifier models |
| NCBI_API_KEY (optional), NCBI_CONTACT_EMAIL, CROSSREF_MAILTO | PubMed E-utilities/Crossref rate identification; no search LLM provider key |
| MEDICAL_SOURCE_ALLOWLIST_VERSION | Version of official guideline domains accepted by Shodh |
| AI_REQUEST_TIMEOUT_MS, AI_MAX_OUTPUT_TOKENS, AI_MAX_CONCURRENCY | Bounded model budgets; node/graph deadline rules are in Section 23 |
| RESEARCH_QUERY_DEADLINE_MS | 30-second maximum for synchronous clinician Shodh query |
| ASSESSMENT_WORKER_CONCURRENCY, ASSESSMENT_LEASE_MS, ASSESSMENT_MAX_ATTEMPTS | Durable worker lease and attempt limits |
| ASSESSMENT_TOTAL_DEADLINE_MS | Maximum worker time budget per run |
| DUMMY_PAYMENT_ENABLED | Explicit simulation switch |
| APP_BASE_URL | Trusted canonical origin |
| RETENTION_POLICY_VERSION | Approved retention policy; startup refuses real-data mode if absent/unapproved |
| ALLOW_SYNTHETIC_SEED | Explicit test/development seed guard; rejected in production |
| LOG_LEVEL, OTEL_EXPORTER_OTLP_ENDPOINT | Optional redacted telemetry |
| RATE_LIMIT_* | Distributed limiter configuration |

Use compatible Node LTS, lockfile install, provision replica-set Mongo/Google OAuth, configure Gemini and source APIs, install approved consent/retention/source-allowlist versions, run migration dry-run and isolated synthetic seeds, then lint/type/unit tests and Playwright. Never put secrets in docs, CI logs or screenshots.

## 17. Phases and dependencies

Dependency summary: Google identity and server authorization precede protected data; CVO approval precedes clinician capabilities; consent lifecycle precedes chart access/chat; language registry and deterministic emergency gate precede the graph; the durable worker and replica-set database precede asynchronous assessments/transactional bookings; canonical slots precede dummy payment. The detailed, acceptance-gated sequence appears once in Section 27.

## 18. Migration, seeding and prototype conversion

Keep Next.js/React/TS/Tailwind and reviewed UI. Keep Mongoose and use one canonical model per collection. Replace Patient/Doctor with PatientProfile/ClinicianProfile; exclude gamification, Task, CoinTransaction and AgentMetrics. Replace DiagnosisSession/DiagnosisHistory with Assessment/AssessmentRun/AssessmentJob. Replace old Appointment/Payment data with canonical AppointmentSlot/Appointment/Payment only when source integrity/ownership can be proven; otherwise quarantine for manual review, do not guess-link patient/clinician IDs. Do not migrate demo/test rows as real records. Consolidate three agent paths and browser calls into the single graph; discard fixed confidence/fake fallbacks/unsupported claims. Existing pages may inform UX; some are stubs/demo-only. Do not use similar_cases_embeddings.csv. Resolve exposed credentials; no local secret is repeated here.

Migrations are forward-only, ordered, checksum-versioned scripts invoked by a dedicated CLI in maintenance mode, never from Next.js startup. Each migration has preflight, dry-run counts, backup checkpoint, bounded batches, idempotent upsert keyed by MigrationMap, resume marker, post-migration reconciliation, and rollback plan (restore snapshot or compensating migration; no destructive down migration). Require transaction-capable replica set. Deploy pauses writes to affected collections or uses explicit dual-write/cutover protocol; take final backup, migrate, verify counts/references/unique indexes, then switch reads. Preserve source rows until acceptance; archive/drop only after owner approval and retention rules.

Prototype mapping: User email/Google subject → canonical User; Patient.userId → PatientProfile.userId and medicalHistory → medicalContext; Doctor.userId → ClinicianProfile plus weekly rules (bookedSlots must reconcile with Appointment); DiagnosisSession → Assessment and its agentProcessing/finalDiagnosis → AssessmentRun only if original owner and provenance are valid; DiagnosisHistory is deduplicated against Assessment by trustworthy source IDs, otherwise quarantined; Appointment and Payment migrate only when parties/amount/status can be reconciled, otherwise quarantine; old role fields never override OAuth identity. A legacy Google identity linked to both Patient and Doctor records violates the one-role policy: quarantine both profile mappings for an explicit owner decision; never merge or silently choose a role. For each migrated canonical slot, all reconciled historical Appointment rows keep appointmentSlotId; set activeAppointmentId only when exactly one linked Appointment is held/confirmed. Conflicting/multiple active rows, missing slot mappings, or inconsistent parties/status are quarantined; never infer the active pointer. Drop User/Patient coin fields, Task/CoinTransaction/AgentMetrics, and demo/fake AI results from product data. Log aggregate migration counts only, not medical payloads.

Seeding: no automatic seed at app or worker startup. Seed script is deterministic, idempotent and refuses NODE_ENV=production. Local/test seeds use synthetic accounts/profiles/assessments and a separate isolated Mongo database; no OAuth secrets or real contact data. Production may upsert non-personal reference data only (language registry, consent document versions, approved source allowlist, retention policy version) through a reviewed migration. Never seed fake clinicians/patients or credentials. Existing pages may inform UX; no feature is credited as implemented from a seed/demo.

Existing audit evidence reviewed: CURALINK_CODE_AUDIT/14_FINAL_AUDIT_SUMMARY.md, 01_REPOSITORY_INVENTORY.md, 07_FEATURE_AUTHENTICITY_MATRIX.md plus package.json, README.md, SETUP.md, middleware.ts, next.config.ts, lib/auth.ts, models, route/page inventory. Audit runtime limits remain applicable.

Manual-only records are finalized for Phase 1. Other pending choices and required decisions are listed once in Section 27.

## 19. Complete target folder structure

Proposed structure, not a claim these files exist. Routes are thin HTTP adapters; server services own rules; one model per collection.

    app/
      (public)/page.tsx, sign-in/page.tsx, access-denied/page.tsx, privacy/page.tsx, safety/page.tsx
      (patient)/patient/onboarding/page.tsx, dashboard/page.tsx, symptoms/new/page.tsx
        assessments/[id]/page.tsx, history/page.tsx, medicine/page.tsx, clinicians/page.tsx
        clinicians/[id]/page.tsx, appointments/page.tsx, records/page.tsx, care-access/page.tsx
        chat/page.tsx, support/page.tsx
      (clinician)/clinician/onboarding/page.tsx, dashboard/page.tsx, patients/page.tsx
        patients/[id]/page.tsx, care-access/page.tsx, research/page.tsx, analytics/page.tsx
        appointments/page.tsx, appointments/availability/page.tsx, chat/page.tsx
      (internal)/credential-verification/page.tsx  CVO-only queue; page guard plus API guard
      api/auth/[...nextauth]/route.ts  Google OAuth/Auth.js callback and session endpoints
      api/v1/**/route.ts               Section 7 thin HTTP adapters, one canonical path per route.ts
      layout.tsx, providers.tsx, globals.css
    components/ui/                     accessible generic primitives
    components/layouts/                page shells/navigation only; never authorization
    components/patient/, clinician/, assessment/, appointments/, chat/
    features/auth/, patient-profile/, clinician-profile/, assessments/, medicine/
    features/directory/, appointments/, records/, chat/, support/, research/, analytics/
    features/shared/                    browser-safe API DTOs and display types only
    server/auth/config.ts, session.ts, guards.ts  Auth.js config and DB-backed actor gates
    server/access/                      resource, consent-scope and membership policies
    server/db/connection.ts, indexes.ts  replica-set connection and explicit index management
    server/models/                       sole canonical Mongoose model definitions
    server/repositories/                 actor-scoped queries/projections
    server/services/                     use cases and state-transition transactions
    server/schemas/                      strict Zod request/response contracts
    server/ai/graph.ts, state.ts, routing.ts, nodes/{bhasha,lakshan,shodh,suraksha,nidan}.ts
      prompts/, providers/{gemini,pubmed,crossref}.ts, source-validation.ts, safety/, provenance.ts
    server/payments/dummy-adapter.ts     server-owned deterministic simulation only
    server/errors/, logging/, validation/env.ts
    worker/assessment-runner.ts, hold-expiry.ts, slot-generator.ts, relationship-expiry.ts, deletion-runner.ts
    scripts/migrations/*.ts, seed-synthetic.ts, reconcile.ts
    tests/unit/, integration/, ai/, e2e/, fixtures/languages/
    middleware.ts                        page redirects only
    vitest.config.ts, playwright.config.ts, eslint.config.mjs, next.config.ts, tsconfig.json
    package.json, package-lock.json, .env.example

Responsibilities: `app/` owns route composition and thin HTTP adapters; `(patient)`, `(clinician)`, and `(internal)` provide page layouts only, with server page guards still required. `components/` contains reusable view pieces. `features/` owns browser-side forms, hooks and API clients and cannot import server modules; `features/chat` implements cursor polling and visibility/backoff/stop behavior using REST only, with no SSE/WebSocket client. `server/auth` resolves current DB-backed identity and authorization gates; `server/access` evaluates ownership, scopes and membership; `server/db` manages replica-set lifecycle/index setup; `server/models` is the sole model location; repositories enforce scoped persistence; services implement business transitions; schemas validate commands and DTOs. `server/ai` owns all five nodes, graph routing, provider adapters, source checks, safety policy and provenance. `worker/` contains private durable/background jobs and scheduled slot/expiry/deletion maintenance. `scripts/` contains operator-invoked migrations, synthetic seed and reconciliation commands. `tests/` mirrors unit, integration, AI contract, E2E and language fixture coverage. No uploads, staff support portal, lab, nutrition, voice, real payment, diagnosis-review, or AI-orchestration-dashboard folders exist.

Important files: `app/layout.tsx` sets root metadata/fonts/styles; `app/providers.tsx` hosts only needed client contexts; `middleware.ts` redirects pages but never authorizes API access; existing `lib/auth.ts` and `lib/mongodb.ts` are retired or reduced to explicit compatibility re-exports during migration, not second sources of truth. `next.config.ts` must stop ignoring lint/type errors. `package.json` owns dev/build/lint/typecheck/test/e2e/worker/migrate/seed scripts. `.env.example` contains variable names and safe placeholders only. `server/models` has one model each for User, PatientProfile, ClinicianProfile, AvailabilityBlock, AppointmentSlot, CareRelationship, Assessment, AssessmentRun, AssessmentJob, ResearchSource, ResearchQuery, MedicineAnalysis, Appointment, Payment, MedicalRecord, Conversation, Message, AuditEvent, AccountDeletionRequest, RetentionPolicyVersion, MigrationVersion and MigrationMap. No duplicate schemas under `lib/models`.

The `app/api/v1` route tree is grouped exactly by the canonical paths in Section 7: `registration/patient`, `registration/clinician`; `me/**`; `internal/clinician-verifications/**`; `clinicians/**`; `patients/me/dashboard`; `care-relationship-requests/**`, `care-relationships/**`; `assessments/**`; `medicine-analyses/**`; `appointments/**`; `payments/**`; `records/**`; `conversations/**`; `research-queries/**`; `analytics/clinician/**`; `support/contact`; `health/ready`. Auth.js owns `/api/auth/*`; `GET /api/v1/me` is the single CuraLink current-user DTO. Each route path has one `route.ts` with explicit methods. Section 7 is the authoritative endpoint list.

## 20. Schema constraints, database indexes, validation

Section 6 defines canonical model fields/ownership. Minimum indexes:

| Collection | Indexes and constraints |
|---|---|
| User | unique normalized Google email; unique Google subject |
| PatientProfile / ClinicianProfile | unique userId; clinician directory compound verificationStatus/directoryVisibility/specialty |
| AvailabilityBlock | clinicianId/startAt/endAt; clinicianId/startAt for overlap/conflict checks |
| ClinicianProfile | unique jurisdiction+licenseType+normalizedLicenseNumber for submitted credentials; protect index access and credential fields |
| CareRelationship | unique patientId+clinicianId; patientId/status/updatedAt and clinicianId/status/updatedAt; status/expiresAt expiry sweeper |
| Assessment | patientId/createdAt descending; patientId/status/updatedAt; never index raw symptoms |
| AssessmentRun | unique runId; unique assessmentId+commandIdempotencyKey; assessmentId/createdAt |
| ResearchSource | assessmentId/retrievedAt and researchQueryId/retrievedAt; deduplicate normalized DOI/URL within each parent |
| ResearchQuery | clinicianId/createdAt descending; clinicianId/status/createdAt |
| MedicineAnalysis | patientId/createdAt descending |
| AppointmentSlot | unique clinicianId/slotStart; partial unique activeAppointmentId where ObjectId is present; clinicianId/status/slotStart; holdExpiresAt/status sweeper query |
| Appointment | unique patientId/idempotencyKey; patientId/slotStart; clinicianId/status/slotStart; appointmentSlotId/createdAt descending for permanent slot history |
| Payment | unique appointmentId; unique patientId/idempotencyKey; appointmentId/createdAt |
| MedicalRecord | patientId/recordDate/createdAt descending; no full-text search in Phase 1 |
| Conversation | partial unique patientId+clinicianId where status=open; patientId/lastMessageAt and clinicianId/lastMessageAt |
| Message | conversationId/createdAt/_id stable cursor; unique conversationId+senderUserId+idempotencyKey |
| AuditEvent | resourceType/resourceId/createdAt; actorUserId/createdAt; no payload indexes |
| AssessmentJob | unique assessmentId/runId; status/availableAt; status/leaseExpiresAt for recovery |
| AccountDeletionRequest | current-request uniqueness per user; status/requestedAt; unique hashed status-token selector and expiry |
| MigrationVersion | unique migrationId; store/verify checksum and status |
| MigrationMap | unique source collection+sourceId; target collection+targetId for reconciliation |
| RetentionPolicyVersion | unique policyVersion; effectiveAt |

Booking uses a reservation/hold invariant, not a naive unique index over historical cancelled appointments. In every committed state, non-null activeAppointmentId must reference an Appointment whose appointmentSlotId is that slot and whose status is held or confirmed; the reverse link is not deleted when terminal. Services verify this cross-document invariant inside the same transaction because Mongoose validation cannot enforce it alone. Production disables automatic index creation; reviewed versioned migrations create indexes, verify uniqueness/coverage and fail deployment if required constraints are missing. Zod validates shape, strict enums, bounds, unknown-key rejection, cross-field rules. Services validate actor/resource/state. Mongoose validates persisted enums/min/max; DB indexes enforce uniqueness. Dates require ISO datetime with offset and are converted to UTC. Allowlist profile patch fields; cap strings, arrays and request body. Normalize email/language/IDs. Validate AI output before persistence and response. Client validation is usability only. Append-only AuditEvent writes use a restricted service DB identity; app paths have no update/delete permission for audit history.

## 21. Clinician availability and slot workflow

**Approval status:** the slot-generation horizon, five-minute hold, cancellation rules and simulated-payment outcome policy below are proposed defaults, not approved policy. Section 27 records the approval gate; Section 12 summarizes the same proposal.

ClinicianProfile stores weekly local-time rules (weekday, local start/end, duration, IANA timezone, effective dates). AvailabilityBlock stores explicit UTC closures. A scheduled slot-generator materializes AppointmentSlot records for the next 60 days and closes expired available slots. It converts local wall times with a maintained timezone database; nonexistent DST times are skipped, ambiguous repeated times use the earlier offset once. The canonical slot key is clinicianId + UTC slotStart; duration is a stored immutable snapshot. Unique index on clinicianId+slotStart prevents duplicate generation. Generation is idempotent and never resets held/booked/blocked/closed slots. Editing rules increments scheduleVersion; it affects only future available slots. A confirmed or currently held slot cannot be removed/changed; reject conflicting edit. Directory availability returns only approved clinician's future available slots.

Schedule rules and blocks use clinician scheduleVersion compare-and-set inside Mongo transactions. Block creation atomically marks overlapping available slots blocked and fails if any are held/booked; booking and block creation race on the same slot document, so only one transition commits. Rule replacement verifies no held/booked slot is displaced; obsolete available future slots with no Appointment history may be removed, while any slot referenced by a historical Appointment is retained and marked blocked. New valid slots are generated under the new version. The generator is insert-only for absent canonical keys and may update only still-available slots, never reservations or historical links. Concurrent rule edits with stale versions return 409.

Booking uses Mongo transactions as a hard deployment requirement; all environments run a replica set, including local/test. Run transaction operations sequentially within each transaction session; graph-node parallelism is outside DB transactions. The MongoDB Node driver transaction guide documents atomic commit/abort and transaction retry behavior: [MongoDB Node.js transactions](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/). No non-transaction fallback:

1. Weekly rules define weekday, local wall-clock opening/closing, appointment duration and IANA timezone. Generator emits only complete non-overlapping slots whose entire duration falls inside a rule, converts local boundaries to UTC, skips nonexistent DST starts and emits the earlier UTC occurrence once for ambiguous repeated starts. Canonical identity is clinicianId + slotStart UTC; duration and scheduleVersion are snapshots. A stable unique index makes generation idempotent. Rule/duration changes update future available slots only. Client submits clinicianId, canonical appointmentSlotId and Idempotency-Key. Server verifies patient, approved clinician, slot time/horizon and current status.
2. In one Mongo replica-set transaction, create Appointment(status=held) and compare-and-set the slot from available to held with patientId, holdExpiresAt = now + 5 minutes, activeAppointmentId=Appointment._id and incremented version. Store server fee snapshot and unique patient/idempotency key. Appointment.appointmentSlotId is permanent. Slot's unique clinician/start index plus its CAS is the reservation authority. Mongo uses snapshot reads and majority commit. Use the driver's transaction helper to retry transient transaction failures and retry an unknown commit result; do not start a new business command while commit is uncertain. If the endpoint deadline is reached, return retryable 503 and require the same Idempotency-Key; resolve outcome by primary read/reconciliation. Write conflict/duplicate returns 409.
3. Repeated same patient/idempotency key returns the same appointment/hold. A different key cannot acquire a held/booked slot. Only one logical Payment per appointment.
4. POST dummy-payment reads server-held amount/expiry/state. Dummy adapter produces a configured deterministic outcome; client supplies no amount/success. On success, one transaction inserts the idempotent Payment and conditionally moves slot held→booked and Appointment held→confirmed only if activeAppointmentId still matches; the pointer remains set. On failure/expired hold, one transaction records failed Payment, sets Appointment expired/cancelled, moves slot to available if its start is still future (otherwise closed), clears activeAppointmentId and hold fields. There is no external processor, so compensation is a transactional state change, not a gateway reversal. Same Idempotency-Key plus same request hash returns prior outcome; key reuse with a different hash is 409. Hold-expiry/payment race has one CAS winner.
5. Hold sweeper claims expired held slots; transaction conditionally verifies holdExpiresAt<=now, activeAppointmentId matches the linked Appointment, and Appointment is still held; it marks Appointment expired, moves slot to available if future (otherwise closed), clears activeAppointmentId and hold fields, and emits audit. TTL is not used for correctness.
6. Process crash before commit rolls back; crash after commit is safe because retry reads idempotency record. Reconciliation scans stale held slots/appointments and alerts on impossible pairs. Slot generation cannot overwrite reservations.

**Proposed cancellation policy (not yet approved):** patient may cancel a confirmed appointment before slot start; an assigned clinician may cancel any confirmed appointment. No monetary refund exists because payment is simulated. For cancellation before slot start, one transaction marks Appointment cancelled, releases the slot to available, clears activeAppointmentId/hold fields only if the pointer still matches that Appointment, writes AuditEvent, and preserves the historical appointmentSlotId. For clinician cancellation at/after slot start, the same transaction marks the slot closed and clears activeAppointmentId; never reopen a past slot. Completion/no-show likewise updates Appointment, closes the slot, clears the pointer and writes AuditEvent in one transaction while preserving the historical link. Patient cancellation at/after slot start returns 409 under this proposed rule. Clinician schedule edit rejects held or booked slots. No rescheduling workflow in Phase 1; cancellation then new booking is used. Appointment alone never grants patient-chart access.

Tests: two competing holds exactly one winner; duplicate generation; same-key retries and conflicting request hashes; five-minute expiry boundary; payment/cancel race; process crash before/after commit; worker/sweeper race; clinician edit/block vs hold; duplicate simulated payment; activeAppointmentId consistency across hold/payment/failure/cancel/complete/no-show; historical appointments remain linked after slot reuse; restore/reconcile invariants. Five-minute hold, 60-day horizon, and cancellation policy above are proposals pending approval.

## 22. Complete retained feature workflows

**CareRelationship and consent lifecycle:** either patient or approved clinician may request a specific relationship and scopes; a clinician request includes no access. Patient receives an in-app pending request, reviews purpose and scopes, then grants or declines. Grant is a patient-only operation, requires current consent-text version, chosen scopes, grantor identity and timestamp. Allowed scopes are profile summary, assessments, manually entered records and chat. No implicit grant from directory search, appointment, payment, or prior relationship. Only one pending request per pair is allowed. Request expires after 14 days; an active grant expires after 365 days unless renewed by patient. Decline marks declined; all transitions append an immutable compact AuditEvent (actor, relation ID, transition, scopes/version, time, request ID) in the same Mongo transaction. A sweeper records expiry, but access checks enforce expiry immediately without relying on it. Re-request reuses the pair's current-state document; history exists only in AuditEvent. Revocation/end never erase consent events. Patient revocation clears effective scopes and records revokedBy/revokedAt/reason. Clinician end marks ended and blocks both parties from future chart access; it is distinct from patient revocation.

Lifecycle transitions: `requested → active` only through patient grant; `requested → declined` by patient; `requested → withdrawn` by requester; `requested → expired` at 14 days; `active → active` only through patient renewal to same or narrower scopes with a new consent version and expiry; `active → revoked` by patient; `active → ended` by either participant; `active → expired` at grant expiry. Scope expansion requires revoke and a fresh request/grant. Terminal states have no direct reactivation; a new request is appended to the same unique pair document. Every transition is compare-and-set from the expected current state and committed with its AuditEvent. The API inventory in Section 7 exposes the corresponding actions.

Each clinician patient-list/chart/assessment/record request performs a fresh DB check: approved clinician, relationship status active, unexpired consent, required scope included, resource patientId matches relationship, and neither account is disabled/deletion_pending. Do not cache grants beyond a request. A pending request expires after 14 days; an active grant expires after 365 days unless renewed by the patient. Expiry is enforced at read time and a scheduled sweeper records the expired transition and audit event; the sweeper is operational cleanup, not the authorization boundary. Patient may revoke all scopes at any time; revocation commits status/revokedAt/reason and AuditEvent transactionally. This status immediately blocks clinician reads and sends; an idempotent cleanup worker closes related conversations as closed_relationship_revoked. Message authorization checks relationship status independently of conversation status, so worker delay cannot preserve access. Patient retains read-only access to prior chat history; clinician loses access to that conversation and its messages. Messages remain under the approved retention policy, not deleted as an authorization shortcut. Existing appointment party access is limited to appointment/payment logistics and is not clinical chart access. Clinician may end a relationship; this blocks both sides from chart/message writes but is distinct from patient consent revocation and is audited.

**Clinician patient management:** patient list derives solely from active CareRelationship and is paginated/minimal. Opening chart rechecks clinician approval and relationship, then returns allowed profile/context, read-only assessments and manual records. Assessment data is not editable by clinicians. Ending relationship blocks future reads immediately; audit remains. Appointment does not silently grant ongoing chart access without approved consent policy.

**Patient and clinician chat:** an authorized participant creates/reuses a conversation. Every list/detail/read/send rechecks membership in the database and clinician access rechecks the chat scope. Patient messages only participating clinician and vice versa. Validate bounded non-empty body, language and rate; persist message and update lastMessageAt atomically. Cursor is `(createdAt,_id)`; GET returns at most 50 newer messages and a next cursor. POST send uses an Idempotency-Key so network retries do not duplicate messages. Client refreshes immediately on conversation entry and visibility/focus, then polls every 5 seconds while visible; transient failures use 5–30-second backoff. Pause while hidden; stop on unmount, route/conversation change, closed conversation, revoked relationship, deletion-pending, session loss, or terminal 401/403/404. Closed conversation blocks sends and preserves history. No cross-patient search or clinician-wide access. Store original language only; no AI translation for chat in Phase 1. Chat is not emergency care.

**Medical support:** follows the limited external-contact flow in Section 13. It does not create a SupportCase collection or API; medical questions route to an authorized clinician, emergencies to local emergency services, and technical/booking questions to the configured non-sensitive email contact.

**Clinical research assistant:** approved clinician submits focused question; patient identifiers excluded by default. Server applies rate/size/deadline budget (30 seconds total), calls Shodh synchronously for candidate sources and proposed claim mappings, then runs the independent source-validation service described in Section 13 before returning evidence-backed claims. It validates dates/URLs/source identity and claim support; only that service assigns supported/partial/unverified. Uncertain claims remain unverified and are not presented as evidence-backed. The service persists and returns summary, validated claim-source links, retrieval time, limitations or explicit unavailable state. Repeated client submission uses an idempotency key. Persist private query/source history under clinicianId. No automatic chart write, diagnosis, prescription, outbreak monitoring, or fake fallback citations. This bounded standalone research query does not use the symptom-assessment job queue described in Section 23.

**Clinical analytics:** derive aggregates from appointments, relationships and assessments. Filter clinicianId from session and allowed relationship IDs. Return appointment counts by period/status, relationship counts, assessment status/urgency bands. No patient names/raw symptoms in aggregates. Suppress small groups; bound date ranges. Drill-down uses patient-management APIs. Aggregation pipeline begins with scoped match; test cross-clinician isolation.

## 23. Durable assessment execution and polling

Phase 1 assessment execution is background-based. POST /assessments validates patient session, consent and payload; in one transaction it creates an immutable Assessment(status=queued), an AssessmentRun(runId), and an AssessmentJob, then returns HTTP 202 with assessmentId, runId, status URL and retry-after hint. A separate worker process built from the same repository claims jobs with atomic findOneAndUpdate on queued/available jobs, assigns a random lease token/worker ID/lease expiry, and heartbeats. The job stores IDs and scheduling metadata, not symptom payload; worker loads the authorized Assessment and projects minimal input to the graph. Worker runs in a private deployment with no public HTTP route, Mongo replica-set access, provider egress allowlist, health/readiness endpoint and configured concurrency.

Status API GET /assessments/{id} is patient owner or active relationship with assessment scope. It returns queued/running/needs_input/completed/failed/cancelled, current stage, safe progress, timestamps, result if completed (including validated clarification questions for needs_input), and safe failure code. Patient UI polls starting at 2 seconds with bounded exponential backoff to 10 seconds, honors Retry-After, stops on terminal state and stops network polling on page close without cancelling server work. POST cancel marks cancelRequestedAt; worker checks between nodes and ends cancelled where safe. Cancellation cannot undo a provider request already in flight.

**Worst-case execution budget:** the 30-second queue-wait SLO is before worker start. The worker sets one absolute `deadlineAt = startedAt + 90s`; the LangGraph workflow, adapters, retries and final persistence all share it. Stage caps below include their single permitted retry and backoff; fan-out time is the maximum branch, not the sum. The end-to-end worst-case allocated path is 71 seconds, leaving 19 seconds for scheduler/serialization/DB jitter and safe terminal handling:

| Sequential stage | Hard budget | Worst case included |
|---|---:|---|
| Load/consent check, validation, original-text deterministic screen | 3s | DB read, schema checks, deterministic screen; emergency exits immediately |
| Bhasha | 14s | Two attempts capped at 6.5s each plus at most 1s backoff |
| Normalized deterministic screen and clarification router | 2s | No model call |
| Parallel Lakshan / Suraksha / Shodh fan-out and join | 24s maximum | Lakshan and Suraksha each cap at 15s including one retry; Shodh is the longest branch: PubMed discovery (two 4.25s attempts plus 0.5s backoff), dependent Crossref check (two 2.25s attempts plus 0.5s backoff), bounded Shodh synthesis (two 4.5s attempts plus 0.5s backoff), and 0.5s branch overhead |
| Independent source validation | 10s | Deterministic identity/locator checks (2s) plus verifier attempts capped at 3.5s each and 0.5s backoff |
| Nidan | 14s | Two attempts capped at 6.5s each plus at most 1s backoff |
| Persist terminal Assessment/AssessmentRun and release lease | 4s | Transactional status/result/provenance commit |
| **Worst-case allocated total** | **71s** | **19s remains inside the shared 90s hard deadline** |

Every node and provider adapter reads the same absolute 90-second deadline and receives `min(its stage cap, remaining time minus the reserved mandatory downstream work and 4s persistence budget)`. Every outbound call has an abort timeout no later than that value. A retry starts only if the retry plus downstream reservations still fit; otherwise the node fails/skips immediately with a safe dependency error. No node can reset or extend the deadline. Optional Shodh may be skipped/failed under budget pressure; missing required Bhasha/Lakshan/Suraksha prevents normal Nidan. When 4 seconds remain (at or before worker time 86s), stop starting work, abort outstanding provider calls, and persist a safe terminal failure within the reserved 4 seconds; the absolute hard cutoff remains 90s. If MongoDB is unavailable, lease recovery/reconciliation resolves the run without fabricating completion. Queue wait SLO remains separate. These are conservative design caps, not provider latency guarantees.

Deadline expiry sets failed with DEPENDENCY_UNAVAILABLE or ASSESSMENT_FAILED and preserves safe run/provenance. A job with expired lease is reclaimed once with a new lease token; stale workers cannot commit because every update checks lease token/run ID. Two attempts maximum per run; terminal failure requires patient-initiated retry to create a new run/job with a new 90-second deadline. Queue depth/oldest age alerts; worker readiness fails if DB unavailable. These worker/queue requirements are release dependencies, not optional deployment optimizations.

## 24. Five-agent contracts and execution details

Section 9 defines topology. Treat these contracts as versioned Zod schemas and infer TypeScript types from them. Common NodeResult has value, provenance and warnings. Provenance contains provider, model, promptVersion, schemaVersion, start/end time, latency, optional requestId/sourceIds. Trace context contains assessmentId/runId/nodeName/deadline only; prompts receive minimized relevant context.

| Node | Input | Output |
|---|---|---|
| Bhasha | originalText, declaredLanguage, intake context, immutable clarification batches with each answer language | detectedLanguage, script, English translation of original and answers, preserved source terms/spans, typed language/meaning questions, negation phrases |
| Lakshan | original, language, Bhasha output, patient context, normalized prior clarification history | symptoms with source/English phrase, onset/duration, severity mild/moderate/severe/unknown, body system, negated flag, certainty reported/ambiguous/inferred; typed clarification questions; red flags with source phrase; urgency band |
| Shodh | normalized query, optional user-provided region, asOf, bounded maxSources | candidate summary; candidate sources with title, publisher, proposed URL/DOI, publication/retrieval date, type, proposed claim mappings and limitations; no final validation fields |
| Independent source-validation service (not an agent) | Shodh candidate sources/claim mappings, bounded retrieved source text and locators | verified source identity/metadata and final per-claim supported/partial/unverified status, evidence locator, validator/verifier provenance; writes final validation fields |
| Suraksha | Bhasha normalized original/answers, intake context, deterministic flags | risk band low/moderate/high/critical/unknown; factors/rationale/evidence phrase; escalation enum; missing safety context. Does not consume Lakshan output. |
| Nidan | validated Lakshan, optional Shodh, Suraksha, input/output language | possible explanations with rationale/uncertainty; urgency; safe next steps; limitations; needsMoreInformation |

No numeric diagnostic confidence. Evidence phrases must correspond to input, never fabricated quotes. Nidan consumes only source identities and claims independently validated by the source-validation service; it never consumes Shodh's candidate output as evidence. It may cite supported claims and explicitly limited partial claims; unverified claims are not presented as evidence-backed. Emergency flag bypasses research/synthesis and returns approved fixed emergency guidance in selected language, with translation caveat if needed. Bhasha ambiguity routes to clarification before fan-out; Lakshan required missing-information questions route to clarification after join. Otherwise Lakshan, Suraksha, Shodh run concurrently with bounded concurrency/deadlines. Join validates required outputs. Shodh/source validation may be unavailable; failure of Bhasha/Lakshan/Suraksha returns partial/unavailable, never normal synthesis.

Versioned schemas: `InitialAssessmentInput={originalText,declaredLanguage,patientContext:{ageBand?,relevantConditions[],medications[],allergies[],region?},consentVersion}`; later `GraphRunInput` adds immutable `inputRevision` and `clarificationBatches[]` without replacing original text. `BhashaOutput={detectedLanguage,script,translationEn,translatedClarifications:[{questionId,text,language,sourceSpan}],sourceTerms:[{sourceSpan,sourceText,normalizedEn,certainty}],ambiguities?:ClarificationQuestionSet,negationSpans[]}`. `LakshanOutput={symptoms:[{sourceSpan,sourceText,normalizedText,onset?,duration?,severity:unknown|mild|moderate|severe,bodySystem?,negated,certainty:reported|ambiguous|inferred}],clarificationQuestions?:ClarificationQuestionSet,redFlags:[{code,sourceSpan}],urgency:low|moderate|high|critical|unknown}`. `SurakshaOutput={risk:low|moderate|high|critical|unknown,factors:[{code,evidenceSpan,reason}],escalation:none|prompt_clinician|urgent_care|emergency_guidance,missingContext[]}`. `ShodhOutput={candidateClaims:[{claimId,paraphrase,proposedSourceIds[],proposedSourceLocator?}],candidateSources:[{sourceId,title,publisher,candidateUrl,doi?,pmid?,publishedAt?,retrievedAt,sourceClass,proposedLocator?,limitations[]}]}`. `SourceValidationOutput={sources:[{sourceId,identityStatus:verified|unverified,canonicalUrl?,metadataMatch,limitations[]}],claims:[{claimId,validation:supported|partial|unverified,verifiedSourceIds[],evidenceLocator?,limitations[]}]}`; this output is written only by the independent validation service. A claim cannot be supported/partial unless its evidence sources have verified identity and metadata; uncertain identity/support yields unverified. `NidanInput` contains validated Lakshan/Suraksha plus only verified sources and supported/partial claims; `NidanOutput={possibilities:[{label,reason,uncertainty}],urgency,steps[],limitations[],needsMoreInformation,citations:[sourceId]}`. All schemas reject unknown keys, bound text/array sizes, use closed enums and UTC ISO timestamps. Source spans identify offsets into exact original, translation, or clarification text and name that source.

Clarification contract (canonical Zod design; these are documentation schemas, not implemented code):

```ts
const LanguageCodeSchema = z.enum([
  "hi", "bn", "te", "mr", "ta", "ur", "gu", "kn", "ml", "or", "pa", "en",
]);
const EvidenceSpanSchema = z.object({
  source: z.enum(["original", "translation", "clarification"]),
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
  clarificationBatchId: z.string().uuid().optional(),
  questionId: z.string().uuid().optional(),
}).strict().superRefine((span, ctx) => {
  if (span.end <= span.start) ctx.addIssue({ code: "custom", message: "end must exceed start" });
  if (span.source === "clarification" && (!span.clarificationBatchId || !span.questionId)) ctx.addIssue({ code: "custom", message: "clarification span must identify its batch and question" });
  if (span.source !== "clarification" && (span.clarificationBatchId || span.questionId)) ctx.addIssue({ code: "custom", message: "batch/question IDs are only valid for clarification spans" });
});
const ClarificationOptionSchema = z.object({
  optionId: z.string().min(1).max(40),
  label: z.string().trim().min(1).max(100),
}).strict();
const ClarificationQuestionSchema = z.object({
  questionId: z.string().uuid(),
  questionKey: z.string().trim().min(1).max(100), // server-assigned stable key for an unresolved fact; do not reissue after decline
  field: z.enum(["symptom", "onset", "duration", "severity", "negation", "relevant_context", "language_confirmation"]),
  prompt: z.string().trim().min(1).max(280),
  language: LanguageCodeSchema,
  answerMode: z.enum(["free_text", "single_select", "multi_select"]),
  required: z.boolean(),
  options: z.array(ClarificationOptionSchema).max(8).optional(),
  evidenceSpan: EvidenceSpanSchema.optional(),
}).strict().superRefine((q, ctx) => {
  const ids = (q.options ?? []).map((o) => o.optionId);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "optionId values must be unique" });
  if (q.answerMode === "free_text" && q.options?.length) ctx.addIssue({ code: "custom", message: "free_text questions cannot include options" });
  if (q.answerMode !== "free_text" && (!q.options || q.options.length < 2)) ctx.addIssue({ code: "custom", message: "selection questions require 2-8 options" });
});
const ClarificationQuestionSetSchema = z.object({
  questions: z.array(ClarificationQuestionSchema).min(1).max(5),
}).strict().superRefine((set, ctx) => {
  const ids = set.questions.map((q) => q.questionId);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "questionId values must be unique" });
  const keys = set.questions.map((q) => q.questionKey);
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: "questionKey values must be unique" });
});
const ClarificationAnswerSchema = z.discriminatedUnion("kind", [
  z.object({ questionId: z.string().uuid(), kind: z.literal("free_text"), text: z.string().trim().min(1).max(1000), language: LanguageCodeSchema }).strict(),
  z.object({ questionId: z.string().uuid(), kind: z.literal("single_select"), optionId: z.string().min(1).max(40) }).strict(),
  z.object({ questionId: z.string().uuid(), kind: z.literal("multi_select"), optionIds: z.array(z.string().min(1).max(40)).min(1).max(8) }).strict(),
  z.object({ questionId: z.string().uuid(), kind: z.literal("declined") }).strict(),
]).superRefine((answer, ctx) => {
  if (answer.kind === "multi_select" && new Set(answer.optionIds).size !== answer.optionIds.length) {
    ctx.addIssue({ code: "custom", message: "optionIds must be unique" });
  }
});
const ClarificationSubmissionSchema = z.object({
  questionSetRunId: z.string().uuid(),
  expectedInputRevision: z.number().int().nonnegative(),
  answers: z.array(ClarificationAnswerSchema).min(1).max(5),
}).strict().superRefine((submission, ctx) => {
  const ids = submission.answers.map((a) => a.questionId);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "one answer per question" });
});
```

After static Zod parsing, the service loads the exact question set from the latest `AssessmentRun` and rejects a stale `questionSetRunId`, stale `expectedInputRevision`, unknown/missing-required question IDs, mismatched answer mode, unknown option IDs, invalid selections, or a second submission that won the compare-and-set race. A required question must be answered or explicitly declined; `kind: "declined"` is an immutable answer event, not confirmation that the symptom, risk factor or missing context is absent. Its questionKey is recorded with the answer, and future question generation must not issue that same key again. The server assigns this stable key to the unresolved fact from its canonical field, evidence reference and question intent; model-generated wording cannot choose a fresh key to bypass decline suppression. The policy gate retains the corresponding field as unknown/unresolved. If the missing information is essential for safe processing, the assessment returns a limited or unavailable result without normal Nidan synthesis. If it is not essential, processing may continue only with the field explicitly unknown and the resulting limitation disclosed; it must never be silently treated as provided or absent. Optional questions may be omitted. Question generation accepts only 1–5 bounded questions; any model-generated set is validated before it is shown or persisted and is checked against all previously declined questionKeys for that assessment.

`POST /assessments/{id}/clarifications` uses Idempotency-Key and an atomic transaction: append an immutable batch `{batchId,questionSetRunId,priorRevision,newRevision,answers:[{...answer,questionKey,field,required}],submittedAt}`; the server enriches each client answer from the exact issued question set, so clients cannot choose this policy metadata. Then increment `Assessment.inputRevision`, set the parent back to queued, create a new `AssessmentRun` and `AssessmentJob`, and return 202. The original text/language/context are never patched. Each subsequent graph invocation receives `GraphRunInput={original:{text,declaredLanguage,patientContext},clarificationBatches:[all accepted immutable batches up to inputRevision],consentVersion,inputRevision}`. A declined answer remains in its original batch and is projected as unresolved/unknown, never as a negative finding; its server-assigned stable questionKey is carried into graph policy so no later run repeats it. Bhasha translates clarification free-text while retaining its language/source span; Lakshan and Suraksha receive those normalized answers alongside the original submission. The new run stores the revision, included batch IDs and digest. Prior runs and question sets remain unchanged. If an essential field remains unresolved after decline, the graph returns a completed limited/unavailable result and skips normal Nidan synthesis. A later question set may ask about other missing fields, but never a declined questionKey. A stale form gets 409 and the latest question set.

Shared LangGraph state is a typed envelope: immutable `{assessmentId,runId,graphVersion,graphRunInput,inputRevision,consentVersion,deadlineAt}`; mutable namespaced outputs `{deterministicOriginalScreen,bhasha,deterministicTranslatedScreen,clarification,lakshan,suraksha,shodh,sourceValidation,nidan}`; execution `{nodeStatusByName,errors[],provenance[],declinedRequiredQuestionKeys[],unresolvedEssentialFields[],cancelRequested}`. Every node receives only a Zod-validated projection, returns `{status:completed|failed|skipped,value?,error?:{code,retryable},provenance}`, and writes only its namespace. Reducers append bounded arrays and reject conflicting writes. Persisted run output omits chain-of-thought and raw provider completions.

Conditional routing: a deterministic positive screen at either deterministic gate immediately emits fixed localized emergency guidance and skips remaining AI; Bhasha ambiguity/unsupported locale routes to `needs_input`; after parallel join, a deterministic positive or Suraksha `emergency_guidance` routes to emergency-safe response; valid Lakshan `required` clarification questions route to `needs_input`. After a clarification submission, the policy gate checks the immutable batches: a declined required question is retained as unknown and its questionKey is suppressed from future question sets; if its field is essential for safe processing, route to a limited/unavailable result and skip normal Nidan synthesis; otherwise only continue with the field explicitly unknown and the limitation surfaced. A user-facing limited/unavailable outcome is stored as `Assessment.status=completed` with `result.disposition=limited|unavailable`; technical execution failure remains `failed`. Missing/invalid Bhasha, Lakshan or Suraksha routes unavailable/partial and never Nidan; Shodh/source-validation failure alone allows a limited result with no-sources limitation; only safe validated required outputs without escalation or unresolved essential inputs reach normal Nidan. No synthesized output can negate deterministic flags or reinterpret a decline as a negative finding.

Node lifecycle: pending→running→completed/failed/skipped with timestamps. Invoke adapter with deadline and run/node idempotency key. Retry at most once for network/429/5xx while budget remains, with bounded jitter. Do not retry schema errors, refusals, non-retryable 4xx. Validate output; persist safe error code, duration and model/provider/prompt/schema versions. Never log prompt/raw completion. Pin versions per run. No infinite retry; UI receives status only, not hidden reasoning.

## 25. Detailed auth, privacy, errors and logging

Auth.js proves authentication, not authorization. requireUser resolves current DB user/status; requireRole checks role and clinician approval; domain policies check actor/action/resource/relationship. API and protected server-rendered pages both authorize. Suspension/role changes apply without waiting for stale role token. Provider account linking verifies identity; avoid unsafe automatic email linking.

Strict request Zod schemas reject unknown mutation keys, oversized body, excessive strings/arrays, invalid enums/languages, malformed IDs and timestamps without offsets. Server-owned fields are absent from command DTOs. Validate response DTOs. Rate limit by actor/IP with tighter AI/auth/chat/support budgets, without PHI in keys. Correlation IDs are server-generated.

Map validation to 400/422; unauthenticated 401; forbidden 403 or hidden 404; missing 404; slot/idempotency/state conflict 409; rate limit 429; provider timeout/unavailable 503; unexpected generic 500. Include stable code, safe message and correlation ID only. No stack/provider body. Retryability is explicit. Client never blindly retries booking/payment without same idempotency key.

Structured logs contain event ID, pseudonymous actor if needed, route/domain, outcome, correlation ID, latency, safe error, provider/model and node status. Exclude names, emails, phone, symptoms, records, messages, support text, prompts, tokens, secrets, signed URLs and raw provider output. Audit records access/action/resource but not payload. Restrict readers and retention. Encrypt transport, protect DB/backups, document deletion/account closure. Disclose external AI/research processing and obtain required consent. Review provider retention/training terms before patient data; use synthetic data until verified. No compliance certification claim.

Consent/privacy requirements: show versioned privacy notice after Google sign-in and before registration; store version/time/actor. Before each symptom submission, require explicit AI-processing consent that names Gemini and PubMed/Crossref source retrieval, purpose, data categories, limits and that the output is not a diagnosis. No provider call or Assessment creation before consent. Relationship scopes require patient grant as defined in Section 22. Consent versions are immutable and dated. Patient can revoke future AI processing through a User+AuditEvent transaction; queued jobs are cancelled by an idempotent worker. Before every external AI call and before committing results, the assessment worker rechecks active consent/version; if withdrawn, it stops at a safe boundary, discards uncommitted model output and records cancelled. Already in-flight provider requests and previously delivered data cannot be recalled; disclose that. Revoking relationship consent immediately blocks clinician data access as in Section 22. Keep consent records and audit transitions without storing full consent screen text repeatedly; reference a versioned immutable text.

Retention and deletion: no real patient/clinician data may be used until a named owner and privacy/legal reviewer approve a RetentionPolicyVersion covering identity/profile, credential verification, assessments/runs, medicine analyses, manual records, appointment/payment simulation, conversations/messages, audit events, migration traces, worker jobs and backups. Each class must specify purpose/legal basis, start event, maximum duration, deletion/anonymization behavior, legal-hold exception, backup purge and responsible owner. The app refuses production real-data mode if no approved policy version is installed; synthetic-only local/test data remains available.

Account deletion: authenticated user re-confirms through Google; POST /me/deletion-requests atomically marks User deletion_pending and creates AccountDeletionRequest plus AuditEvent. Every ordinary authorization guard then denies access immediately, including while cleanup is pending. It revokes relationship scopes, prevents new messages, removes clinician from directory, and cancels future appointments/releases slots through idempotent worker steps that clear a slot's activeAppointmentId only when it matches the cancelled Appointment; historical appointmentSlotId remains. Queued assessment jobs are cancelled and running jobs stop at the next safe checkpoint. The response returns a cryptographically random one-purpose deletion-status token once; only its hash/selector is stored, it is short-lived, rate-limited, and can read only that request's status. A deletion worker advances a resumable cursor through relationships/conversations/appointments, then removes or irreversibly anonymizes profile, assessments, medical/medicine records and message content by approved deadline (target operational completion within 30 days). Each step is idempotent and emits minimal audit evidence. Minimal appointment/audit data may be retained only if approved policy records basis, fields and expiry. Legal hold is documented and access-restricted; user receives retained-category status. Backups are inaccessible to normal app reads and expire/purge within separately approved maximum (target 90 days). Deletion status is available through GET /me/deletion-requests/current using that token; completion is audited. At completion, delete/anonymize identity link; a non-identifying anti-reattachment tombstone may be kept only if explicitly authorized in retention policy. Subsequent Google sign-in starts a fresh incomplete identity and cannot reconnect deleted clinical records. Exact statutory periods are set by required policy review, not guessed here.

## 26. Feature acceptance criteria

Registration/profile: identity/profile creation idempotent; strict owner access; dashboard contains no other user's data.

Assessment/history: original preserved exactly; language gate passed; emergency routing tested; typed clarification questions/answers validated against the issuing run, batches append immutably and later runs include the original plus all batches; declined required answers remain unknown, are not re-asked, and essential missing inputs route to limited/unavailable without normal Nidan; the worst-case 71-second allocation is enforced by per-node remaining-deadline checks within 90 seconds; typed output; outage explicit; patient history scoped; clinician read requires active authorization; clinician access is read-only.

Medicine: manual only; unknown medicine not guessed; no dose-change advice; caveats/provenance visible.

Directory/booking: approved clinicians only; slots respect timezone/blocks/holds/bookings; concurrent hold has one winner; activeAppointmentId points to only the held/confirmed appointment and is cleared on terminal transitions; historical appointments retain slot links after slot reuse; retry idempotent; expiry releases/closes correctly; approved cancellation policy enforced; amount server-owned; no real-payment path.

Records: create/read/edit/delete manual text, owner-only; relationship-scoped clinician read; no upload endpoint or storage path.

Chat: only members with current scope access/send; REST polling refreshes from cursor, pauses while hidden and terminates on closure/revocation/authorization loss/unmount; retries transient network failures with bounded backoff; message sends are idempotent; no SSE/WebSocket/AI translation.

Support: contact route exposes only the configured external, non-clinical contact; no case is created; emergency and clinical care directions are clear; no sensitive information is prefilled; no response SLA or monitoring is implied.

Clinician management/research/analytics: pending denied; patients relationship-derived; assessments read-only; Shodh candidate claims cannot set final validation status; independent source validation alone assigns supported/partial/unverified; uncertain claims remain unverified and are excluded from evidence-backed output; no fake fallback sources; aggregates isolated and small groups suppressed.

## 27. Roadmap with dependencies and acceptance gates

| Phase | Dependency/work | Acceptance gate |
|---|---|---|
| 0 Blueprint | User approves architecture and listed product/privacy decisions | All open items below have owners and explicit choices; no implementation before approval |
| 1 Platform foundation | Phase 0; repo cleanup, CI, Mongo replica set, Auth.js Google OAuth, Zod/errors/logging | Session and error contracts; no password UI; server-side user state; CI lint/typecheck/unit; transaction capability verified |
| 2 Identity, profiles and clinician verification | Phase 1; named CVO and credential checklist | Idempotent patient/clinician onboarding; pending clinician denied; verifier audit trail; approved directory projection only |
| 3 Consent, access and lifecycle | Phase 2; approved consent and retention policy | Relationship lifecycle and access policies; revocation immediately blocks reads/writes; deletion state machine; no real data before privacy gate |
| 4 Canonical data, migration and availability | Phase 1–3; migration dry-run accepted | Forward migration, map/reconciliation, unique indexes; deterministic slot generation; DST/overlap rules; dual-role legacy identities quarantined, not merged |
| 5 Appointment and dummy-payment core | Phase 4; replica-set transaction topology and Section 27 booking-policy approval | Hold/payment/cancel atomicity; one-winner race; expiry compensation; idempotency; slot activeAppointmentId cleared on terminal transitions while all appointments retain permanent slot links; approved cancellation rule enforced consistently; no real gateway |
| 6 Assessment intake, deterministic safety and durable worker | Phase 1, 3, 4; language and emergency copy reviewed | 202 enqueue, polling/cancel/retry, clarification Zod contract and immutable revision round trip, declined-answer unknown/non-reissue behavior and essential-decline limited/unavailable route, lease recovery; 71-second worst-case allocation within shared 90-second deadline with reserve; original input preserved, emergency route bypasses normal AI synthesis |
| 7 Five-agent graph and language qualification | Phase 6; provider credentials, source controls and language validation fixtures | Typed contracts, parallel Lakshan/Suraksha/Shodh, independent source-validation-only final statuses, Nidan consumes only validated sources/claims, uncertain claims excluded as evidence, provenance, safe partial failure, 11-language evaluation gate |
| 8 Patient feature completion | Phases 2–7 | Patient dashboard/history/medicine/manual records/directory/appointments/chat/support fully persisted, scoped, and usable through failure states; chat uses REST polling lifecycle from Section 13 |
| 9 Clinician feature completion | Phases 2–7; approved clinician test accounts | Dashboard/patient management/appointments/research/analytics/chat all enforce approval and CareRelationship scopes; no assessment mutation/review feature |
| 10 Release hardening | Phases 1–9; approved privacy/retention runbook | Playwright flows, security regression, source and language evaluation, restore/deletion/operations rehearsal; all release gates pass |

Each phase produces reviewable code, tests and docs before dependent work. UI rendering alone does not satisfy acceptance; require persisted authorized end-to-end behavior and failure-path evidence.

### Decisions requiring approval

1. **Credential governance:** name the accountable CVO/operational owner, verifier provisioning owner, accepted official registers and re-verification/suspension cadence. The product flow and audit fields are specified in Section 8.
2. **Consent text and duration:** approve the privacy notice and AI-processing disclosure; confirm relationship scope wording, request expiry (proposed 14 days) and grant lifetime/renewal (proposed 365 days). Appointment does not grant chart access.
3. **Privacy and retention approval:** name privacy/legal and operational owners; approve legal bases, category schedules, deletion deadline and backup purge maximum before real patient data. Thirty-day deletion completion and 90-day backup purge are operational targets, not asserted statutory periods.
4. **Language safety release threshold:** approve native-speaker/clinical evaluation criteria, dialect/script coverage and per-language launch thresholds for the 11 Indian languages. Unsupported or unqualified languages must be gated honestly.
5. **Emergency guidance:** approve localized fixed emergency copy, local emergency-service wording, translation fallback and any localization policy; deterministic detection must remain separate from LLM synthesis.
6. **Source operations:** approve the allowlisted official guideline domains, Gemini generation/verifier model IDs, and the independent claim-to-source validation method/version. PubMed E-utilities and Crossref are the defined discovery/metadata providers; no search-provider selection is open.
7. **Support operations:** provide and staff/own `SUPPORT_CONTACT_EMAIL` for non-clinical account/booking/technical issues; approve the displayed wording. No ticket workflow or clinical support operator is in Phase 1.
8. **Google workforce controls:** approve exact OAuth redirect origins, credential-verifier MFA/workforce identity controls, and account recovery procedures. Patient and clinician authentication remain Google-only.
9. **Booking policy values:** approve or accept the proposed canonical slot duration(s), 60-day generation horizon, five-minute hold, patient cancellation before slot start, assigned clinician cancellation at any time, no rescheduling/refund, clinician block/edit rules and simulated-payment success/failure policy. These are proposals in Section 21, not production-approved policy; the acceptance gate must implement this same rule if approved.
