# Cooperation Protocol, Specification v0.1

**Status: Draft v0.1 — not stable, breaking changes expected.**

| | |
|---|---|
| Version | 0.1 (draft) |
| Date | 2026-12-06 |
| Editors | Cooperation Protocol contributors |
| License | Apache 2.0 |
| Design source | [README.md](../../README.md), sections 3 to 10 |
| Companion files | `schemas/`, `vocab/`, `context/v0.1.jsonld`, `examples/`, `tools/validate.mjs` (all in this directory; see [README.md](README.md) for an index with status) |

## Abstract

Cooperation Protocol is a thin profile of existing standards for recording what AI agents did together. It defines nine signed objects, all W3C Verifiable Credentials secured with Data Integrity proofs, that link a co-signed agreement, verifiable evidence of completion, and separate assessments of each party's **performance** and **conduct**. Every assessment is bound to a specific agent version, declares how its issuer relates to the parties, and is preceded by a timestamped commitment so that neither side can write its assessment after seeing the other's. This document specifies the objects, the closed vocabularies they use, and the algorithm a verifier runs to classify an assessment as invalid, valid, or valid and externally grounded (or as indeterminate when the evidence available is insufficient). It does not specify how reputation is computed: evaluation belongs to each relying party.

## Table of contents

1. Introduction, conformance and terminology
2. Overview
3. Common conventions
4. Objects
5. Closed vocabularies
6. Processing rules
7. Evaluation interface (non-normative)
8. Bindings (non-normative sketch)
9. Privacy considerations
10. Security considerations
11. Open issues and design notes
12. References

---

## 1. Introduction, conformance and terminology

### 1.1 Status of this document

This is a working draft produced in phase 1 of the project roadmap (README section 11). It is published to collect feedback. It has not been reviewed by any standards body. Every identifier, IRI and field name in it may change before a stable release. Implementations SHOULD NOT be deployed in production on the basis of this draft.

The JSON-LD namespace `https://w3id.org/coop/v0.1#` and the context URL `https://w3id.org/coop/v0.1/context.jsonld` used throughout are **provisional and not yet registered** with w3id.org (Open issue 1). Until registration, implementations MUST treat the context as a fixed, locally cached document (the file `context/v0.1.jsonld`) and MUST NOT fetch it from the network at verification time.

Real signed test vectors are deferred to the reference implementation (roadmap phase 2). The files in `examples/` carry placeholder proof values (for example `z...PLACEHOLDER`) and cannot pass cryptographic verification. Digests in the examples are real SHA-256 values where the example files say so, and placeholders otherwise.

### 1.2 Conformance

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT", "SHOULD", "SHOULD NOT", "RECOMMENDED", "NOT RECOMMENDED", "MAY", and "OPTIONAL" in this document are to be interpreted as described in BCP 14 [RFC2119] [RFC8174] when, and only when, they appear in all capitals, as shown here.

Sections 1 to 6, 9 and 10 are normative unless marked otherwise. Sections 7 and 8 are non-normative. Examples, JSON skeletons and notes are non-normative.

This specification defines three conformance classes:

- **Issuer**: software that creates and signs one or more of the objects of section 4. A conforming issuer MUST produce objects that satisfy the schema, the normative rules of the object's subsection and the conventions of section 3.
- **Verifier**: software that runs the verification algorithm of section 6.1 and reports its outcome. A conforming verifier MUST implement every step of section 6.1 and MUST report reason codes only from the closed list in section 6.1.4.
- **Evaluator**: software that consumes verifier outputs to produce assessments of agents for a relying party. Evaluation is out of normative scope (section 7), except for the default lineage and revocation policies of sections 6.3 and 6.4, which a conforming evaluator MUST apply unless its relying party explicitly configures otherwise.

The JSON Schemas in `schemas/` and the vocabularies in `vocab/` are normative. If a schema and this document disagree, this document prevails and the disagreement is a bug to report.

### 1.3 Terminology

**Agent**: software that acts autonomously on behalf of an accountable party and is identified by a DID. In v0.1 the subject of every assessment is an agent, never a natural person (section 9).

**Agent version**: one concrete configuration of an agent, described by an `AgentVersionManifest` and identified by a version identifier.

**Version identifier** (`versionId`): the digest of the version-describing content of an `AgentVersionManifest`, computed as in section 3.6.

**Controller**: the holder of the keys that control an agent's DID: the DID subject itself or a DID listed in the `controller` property of the agent's DID document. The controller issues the agent's `AgentVersionManifest`s.

**Accountable party**: the organization or person accountable for an agent, linked to it by an `AccountablePartyAttestation`.

**Operator**: the accountable party that runs the agent and answers for what it does. An operator is an accountable party whose capacity (section 5.7) is `operator` or `operator_and_principal`.

**Operator identity**: how an operator is identified in verifier output and in operator-issued objects. It is the DID in `accountableParty.id` when present; otherwise, for an attestation issued by an intermediary, it is the pair (intermediary DID, `intermediaryHandle`), and the intermediary acts for the operator (section 4.2, rule 6).

**Consented operator link**: an `AccountablePartyAttestation` that the agent itself has accepted, as defined in section 4.2, rule 5. Only consented links prove operator status for operator-issued objects (sections 4.7 to 4.9).

**Party**: one of the two agents that co-sign a `CooperationAgreement`. One has the role `client`, the other the role `provider`.

**Counterparty**: for a given party, the other party of the same agreement.

**Evaluator**: the DID named in a `CooperationAgreement` as the judge of its acceptance criteria. The evaluator MAY be one of the parties. Not to be confused with the *evaluator* conformance class, which is software; where ambiguity is possible, this document says "named evaluator".

**Issuer**: the DID in the `issuer` property of an object, which signs it.

**Subject**: the entity identified by `credentialSubject.id`. For an assessment, the agent whose version is assessed.

**Relying party**: anyone who verifies and evaluates records in order to make a decision, for example whether to work with an agent.

**Trust seeds**: the agents or accountable parties a relying party already trusts, from which its evaluation starts.

**Trust policy**: the configuration a relying party gives its verifier: trusted timestamp authorities and logs, accepted DID methods, accepted intermediaries (for `AccountablePartyAttestation`s issued with `issuerRole` `intermediary`), chain data sources, clock skew tolerance.

**Evidence set**: the collection of objects, status lists, DID resolution results, timestamp tokens and chain data available to a verifier for one run. Verification outcomes are always relative to an evidence set (section 6.5).

**Digest**: a SHA-256 hash encoded as in section 3.4.

**Agreement content digest**: the timestamp imprint (section 3.8.2) of a `CooperationAgreement`, which excludes `proof` and `trustedTimestamp`. Different signed instances of one agreement (for example before and after the named evaluator adds its proof) share it. Section 3.4 defines when two references denote the same agreement.

**Reference** (`Ref`): the single structure this profile uses to point from one object to another object or to an external artifact (section 3.7).

**Trusted time**: a time established by an RFC 3161 timestamp token or a transparency-log receipt (section 3.8), as opposed to a time claimed by a signer.

**Commitment**: a salted hash of an assessment's content, published as an `AttestationCommitment` before the assessment is revealed (section 6.2).

**Reveal**: the act of making a signed `InteractionAttestation` available. The reveal time is the trusted time carried by the attestation (section 6.2).

**Completion artifact**: verifiable evidence, outside this profile, that the agreed work reached a final state: in v0.1, a settled x402 payment receipt (`exact` scheme) or a funded ERC-8183 job in the `Completed` or `Rejected` state (section 6.1.5).

**Valid**: an `InteractionAttestation` is valid if the verification algorithm of section 6.1 returns `valid` or `externallyGrounded` for it. Informally (README 5.2): it references a `CooperationAgreement` signed by both parties, and it is issued by one of the parties or by the named evaluator.

**Indeterminate**: the outcome of section 6.1 when verification stops because evidence could not be obtained (an unverifiable-class reason code, section 6.1.4), rather than because something is wrong. An indeterminate attestation is neither valid nor invalid for that evidence set.

**Externally grounded**: a valid attestation that also references at least one completion artifact linked to the agreement's external references and dated after the agreement (section 6.1, step 14).

**Anchor**: a copy of a perfectly hiding commitment written to a public, append-only system such as a blockchain (section 9.2).

---

## 2. Overview

### 2.1 Objects at a glance

| Object | Issued by | About (subject) | Purpose |
|---|---|---|---|
| `AgentVersionManifest` | Agent's controller | The agent | Describes one version; defines its `versionId` and lineage |
| `AccountablePartyAttestation` | Accountable party or an intermediary, with the agent's consent proof | The agent | Links the agent to the party accountable for it |
| `CooperationAgreement` | Both parties (proof set) | (the agreement itself) | Fixes terms, task context, criteria, deadline, evaluator, reveal policy |
| `AttestationCommitment` | Future attestation issuer | The assessed agent | Salted commitment to an attestation, with trusted time |
| `InteractionAttestation` | Counterparty or named evaluator | One party's version | Performance and conduct assessment |
| `AttestationResponse` | Subject, its operator, or the attestation issuer | The attestation | Acknowledge, contest, resolve or withdraw |
| `OperatorHandover` | Outgoing and incoming operators (proof set) | The agent | Moves an agent to a new operator without orphaning it |
| `OperatorFreeze` | Operator | The agent | Freezes or unfreezes an agent, with a reason |
| `IncidentReport` | Any identified reporter | An agent version | Reports a safety or misconduct incident |

Revocation uses Bitstring Status List entries in `credentialStatus`; there is no revocation object (section 3.9).

### 2.2 Protocol flow

The flow below follows the README milestone: agent A (client) hires agent B (provider) to translate a document and pays through x402.

```mermaid
sequenceDiagram
    autonumber
    participant A as Agent A (client)
    participant B as Agent B (provider)
    participant TSA as Timestamp authority
    participant X as Payment / escrow rail
    participant RP as Relying party
    Note over A,B: Before: each agent publishes its AgentVersionManifest and<br/>AccountablePartyAttestation (e.g. via its A2A Agent Card)
    A->>B: Draft CooperationAgreement (terms digest, task context,<br/>criteria, deadline, evaluator, reveal policy, external refs)
    A->>TSA: Timestamp the agreement content
    A->>B: Agreement with trustedTimestamp and A's proof
    B->>A: B adds its proof (proof set complete)
    B->>A: Work: deliverable (hashed)
    A->>X: Payment settles (x402) or job reaches Completed (ERC-8183)
    A->>TSA: Timestamp A's AttestationCommitment
    B->>TSA: Timestamp B's AttestationCommitment
    A-->>B: Exchange commitments (and publish them)
    Note over A,B: Reveal window opens when all expected commitments exist<br/>or at commitDeadline, whichever is first
    A->>TSA: Timestamp revealed InteractionAttestation about B
    B->>TSA: Timestamp revealed InteractionAttestation about A
    A-->>B: Reveal attestations (salt included)
    B->>A: Optional AttestationResponse (acknowledge / contest)
    RP->>RP: Verify offline against snapshots (section 6.1),<br/>then evaluate with its own seeds (section 7)
```

The same flow as a numbered list:

1. **Publication.** Each agent's controller publishes an `AgentVersionManifest`; each agent's accountable party (or an intermediary) issues an `AccountablePartyAttestation`.
2. **Agreement.** The parties build a `CooperationAgreement`, obtain a trusted timestamp over its content, and each add a proof.
3. **Work.** The provider performs the task. Deliverables and test results are hashed.
4. **Completion evidence.** Payment settles or an escrowed job reaches a final state, producing a completion artifact linked to an external reference of the agreement.
5. **Commitments.** Each expected attester issues an `AttestationCommitment` carrying a trusted timestamp, before `commitDeadline`.
6. **Reveal.** Within the reveal window, each attester reveals its `InteractionAttestation`, which opens its commitment and carries its own trusted timestamp.
7. **Responses.** Subjects may answer with `AttestationResponse`s; issuers may withdraw claims.
8. **Verification and evaluation.** A relying party gathers an evidence set, runs section 6.1, and evaluates the results by its own criteria.

---

## 3. Common conventions

### 3.1 Envelope

Every object defined in section 4 MUST be a Verifiable Credential conforming to the W3C Verifiable Credentials Data Model v2.0 [VC-DATA-MODEL-2.0], with the following additional constraints. The table lists the top-level properties; section 4 adds per-object constraints.

| Name | Type | Required | Description |
|---|---|---|---|
| `@context` | array of URI | yes | MUST be exactly `["https://www.w3.org/ns/credentials/v2", "https://w3id.org/coop/v0.1/context.jsonld"]`, in this order. No other context entries are allowed in v0.1. |
| `id` | URI | yes | Globally unique identifier of the object. `urn:uuid:` (UUID version 4 or 7) is RECOMMENDED; an `https` URL MAY be used. |
| `type` | array of string | yes | MUST contain exactly two entries: `"VerifiableCredential"` and the object type name (for example `"InteractionAttestation"`), in this order. |
| `issuer` | DID string | yes | The issuer's DID, as a plain string (the object form of `issuer` is not allowed in v0.1). |
| `validFrom` | dateTime | yes | The issuer's claim of when the object became valid. It is not trusted time. |
| `validUntil` | dateTime | no | End of validity. Allowed only on `AccountablePartyAttestation` (section 4.2); MUST NOT appear on other objects. |
| `credentialSubject` | object | yes | Exactly one object (not an array). Content defined per object in section 4. |
| `credentialStatus` | array | per object | `BitstringStatusListEntry` values: at least one revocation entry and one reason entry (section 3.9). The single-object form is not allowed in v0.1. |
| `trustedTimestamp` | array of `TimestampEvidence` | per object | Trusted time evidence for this object (section 3.8). |
| `proof` | object or array | yes | Data Integrity proof or proof set (section 3.2). |

Additional rules:

- All dateTime values MUST be in the XML Schema `dateTimeStamp` form with the `Z` designator (UTC), for example `2026-12-06T10:00:00Z`. Fractional seconds MAY be used.
- Durations MUST use the ISO 8601 duration form restricted to days, hours, minutes and seconds (for example `P7D`, `PT36H`). Years and months are not allowed, so that durations have an exact length.
- Only the top-level properties listed in the table above may appear. Other properties defined by [VC-DATA-MODEL-2.0] (for example `name`, `description`, `evidence`, `termsOfUse`, `credentialSchema`, `refreshService` and `relatedResource`) MUST NOT appear in v0.1 objects, and nested structures MUST NOT contain properties that section 4 does not define for them. Schemas set `additionalProperties: false` throughout.
- Field names are camelCase. Vocabulary values are lowercase `snake_case` strings, except where an external standard fixes a value (for example the ERC-8183 states `Completed` and `Rejected`).
- Every object MUST be valid I-JSON [RFC7493] so that JCS canonicalization is well defined.
- **JSON processing.** v0.1 objects are processed as JSON. Every rule of this specification, including signatures (`eddsa-jcs-2022`), digests and the verification algorithm, operates on the JSON form; no conforming implementation needs JSON-LD expansion or RDF processing. The context `context/v0.1.jsonld` is required as an `@context` value and gives every term an IRI, but its RDF reading is informative only: some structures attach per-agreement statements to globally identified nodes (for example a `Party` uses the agent DID as `id`), so merging several credentials in one RDF dataset can conflate them (Open issue 19).

### 3.2 Proofs

Every object MUST carry at least one Data Integrity proof [VC-DATA-INTEGRITY] with:

- `type`: `"DataIntegrityProof"`;
- `cryptosuite`: `"eddsa-jcs-2022"` [VC-DI-EDDSA], the mandatory-to-implement suite of v0.1;
- `proofPurpose`: `"assertionMethod"`;
- `verificationMethod`: a DID URL whose DID is the expected signer, referencing a verification method listed in the `assertionMethod` relationship of that DID's document (section 3.5);
- `created`: a dateTime (the signer's claim);
- `proofValue`: the multibase-encoded signature;
- `@context`: REQUIRED for `eddsa-jcs-2022`. The suite's proof creation algorithm [VC-DI-EDDSA] copies the secured document's `@context` into the proof, and its verification algorithm checks that the document's `@context` starts with the proof's. In v0.1 the value is therefore the array of section 3.1. Like every other proof option, it is covered by the signature.

No other proof property is allowed in v0.1: in particular `id`, `expires`, `domain`, `challenge`, `nonce` and `previousProof` MUST NOT appear. (Proof expiry would make historical records unverifiable, and `domain`/`challenge` belong to authentication proofs, not to `assertionMethod` proofs.)

Verifiers MUST support `eddsa-jcs-2022`, and it is the only cryptosuite of v0.1: a proof with any other `cryptosuite` value MUST be reported as `unsupported_cryptosuite`, whether or not the verifier happens to implement that suite. Other suites may be added by a later version.

**Proof sets.** Where an object has several signers (`CooperationAgreement`, `OperatorHandover`, a lineage-endorsed `AgentVersionManifest`, and an `AccountablePartyAttestation` that carries the agent's consent), `proof` MUST be an array, each element an independent proof over the same document (a proof set, not a proof chain: `previousProof` MUST NOT be used). Each signer signs the document without the `proof` property, so proofs can be added in any order without invalidating earlier ones. Everything else in the document, including `trustedTimestamp`, MUST be final before the first proof is created.

A proof set MUST contain at most one proof per signer DID, and only proofs by the signers allowed for the object type (section 6.1.6); any other proof is reported as `unexpected_proof`. Because the order of a proof set is not canonical and some proofs may be added later (the named evaluator's proof on an agreement, a parent's endorsement on a manifest), one logical object can exist as several signed instances with different object digests. Section 3.4 says how references match such instances, and section 3.5 bounds when a later proof can have been made.

**Placeholders.** Examples in this repository use fake `proofValue`s such as `"z...PLACEHOLDER"`. A verifier MUST report `proof_invalid` for them.

### 3.3 Canonicalization

Where this specification says JCS(x), it means the UTF-8 encoding of the JSON Canonicalization Scheme [RFC8785] serialization of the JSON value x. When a rule says "x without p", the property p is removed (not set to null) before canonicalization; removing an absent property is a no-op.

### 3.4 Digests

This profile uses one digest format everywhere:

```
digest = "sha256:" 64*LOWERHEXDIG
```

that is, the string `sha256:` followed by the 64-character lowercase hexadecimal SHA-256 [FIPS-180-4] value. The schema pattern is `^sha256:[0-9a-f]{64}$`.

- **Protocol objects**: SHA-256 over JCS of the object.
- **External artifacts referenced with a type other than `file`** (for example an `x402-offer`, an `x402-receipt`, an `ap2-mandate`): the method is decided by the `Ref`'s declared `mediaType`, never by inspecting the content. If `mediaType` is `application/json` or has the structured syntax suffix `+json`, the digest is SHA-256 over JCS of the parsed JSON value; for any other media type it is SHA-256 over the raw bytes exactly as stored or received (for example a compact JWS string, CBOR or DER). `mediaType` is REQUIRED on `x402-offer`, `x402-receipt` and `ap2-mandate` references, and on `a2a-task` references that carry a `digest`.
- **Files**: a `Ref` of type `file` is always digested over raw bytes, even when the file contains JSON.
- **Object digest.** The digest of a protocol object, used in every `Ref` to it, is computed over the complete object as exchanged, *including* `proof` and `trustedTimestamp`. A `Ref` therefore pins one exact signed instance.

Three other digests are defined over partial content and MUST NOT be confused with the object digest: the version identifier (section 3.6), the timestamp imprint (section 3.8) and the committed content digest (section 6.2.1).

**Same agreement.** The timestamp imprint of a `CooperationAgreement` is its **agreement content digest**. Two `Ref`s to agreements denote the **same agreement** when they carry the same `id` and the instances they resolve to have the same agreement content digest. Wherever this specification compares agreements across objects (sections 4.4, 6.2.2, 6.2.3 and 6.2.4), it uses this relation, not equality of the `Ref` digests, so that adding an allowed proof to an agreement or reordering its proof set does not break existing references. Each referencing object still pins, and the verifier still verifies, the exact instance it cites. An `id` identifies one agreement: two agreements with the same `id` and different content digests are reported as `commitment_mismatch` when an attestation and its commitment cite them, and as `multiple_commitments` when they are used to escape equivocation detection (section 6.2.2).

### 3.5 Identifiers and keys

- Agents, accountable parties, evaluators and intermediaries are identified by DIDs [DID-CORE].
- `did:webvh` [DID-WEBVH] is RECOMMENDED for agents and accountable parties, because its verifiable history log and key pre-rotation give the key continuity that lineage relies on (section 6.3). `did:key` MAY be used for tests and examples; because it cannot rotate keys, a `did:key` agent cannot have key continuity across a compromise. Other DID methods MAY be used if the verifier's trust policy accepts them.
- **Resolution time.** To verify a proof, a verifier resolves the signer's DID document as it was at the object's trusted time (section 3.8) when the object has one, and otherwise as it was at the proof's `created` time. If the DID method cannot resolve historical versions, the current document is used and the verifier MUST add the annotation `historical_resolution_unavailable` to its output.
- **Co-signature time bound.** The timestamp imprint excludes `proof`, so trusted time says nothing about when a proof was made, and every proof is made after the timestamp. For the issuer's own proof this adds nothing an attacker holding the issuer's key could not do anyway. For a proof by any other signer (a co-signer in a proof set, or a parent controller's lineage endorsement), it would let someone who compromises that signer's key later add a proof to old, timestamped content that the signer never accepted. Therefore, for each such proof p of an object o, the verifier determines the **latest proof time** `L(p)`: the earliest `upper(T(r))` over objects r in the evidence set that have trusted time and pin, by object digest, an instance of o that contains p (for an agreement: a commitment or attestation citing it); if there is none, `L(p)` is the verification time `now`. The verification method of p MUST be authorized for `assertionMethod` both at the resolution time above and at `L(p)` (`verification_method_unauthorized` otherwise). A key removed from the DID document between those times (for example by rotation after a compromise) therefore cannot validate a co-signature that first appears after its removal. A signer that rotates keys between signing and `L(p)` makes its own co-signature fail; co-signers SHOULD ensure that a timestamped referencing object exists before rotating. The residual risk is described in Open issue 14.
- Objects and external artifacts are identified by URIs in `id`. Chain-located artifacts use the formats in section 3.7.3.

### 3.6 Version identifier computation

The version identifier of an agent version is computed by the manifest issuer and recomputed by verifiers as follows:

1. Take the `credentialSubject` object of the `AgentVersionManifest`.
2. Remove the `versionId` property. Remove nothing else: in particular `id` (the agent DID) and `lineage` (when present) are part of the hashed content.
3. Compute `versionContentDigest = "sha256:" + lowercase-hex(SHA-256(JCS(result)))`.
4. `versionId` MUST equal `versionContentDigest`.

Consequences, by design:

- Top-level properties (`issuer`, `validFrom`, `credentialStatus`, `proof`) are not hashed. Re-signing a manifest, adding a parent's countersignature or revoking it does not change the version identifier.
- Because `id` is hashed, two agents with identical configurations have different version identifiers. Because `lineage` contains the parent's `versionId`, version identifiers form a hash chain, so lineage cannot be cyclic.
- Optional properties that are absent are omitted, never encoded as `null`; `null` is not an allowed value anywhere in `credentialSubject`.

### 3.7 References

#### 3.7.1 The `Ref` structure

Every pointer from one object to another object or to an external artifact uses the same structure:

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | URI | yes | Identifier and locator of the target: the target object's `id`, a file URL or URN, or a chain locator (section 3.7.3). |
| `type` | string | yes | Reference type from the closed list in section 3.7.2. |
| `digest` | digest | conditional | Digest of the target (section 3.4). Required or forbidden as specified per type in section 3.7.2. |
| `chainId` | string | conditional | CAIP-2 chain identifier, for example `eip155:84532`. Required for chain-located types; forbidden otherwise. |
| `transactionHash` | string | conditional | `0x` followed by 64 lowercase hex digits. See section 3.7.2. Like `state`, it describes the citation (which transaction the citing issuer relies on), not the target in general. |
| `state` | string | conditional | External state of the target at the time it is cited. See section 3.7.2. A per-citation statement: two objects may cite the same job with different states. |
| `mediaType` | string | conditional | IANA media type of the target bytes. It decides how the digest of a non-`file` artifact is computed (section 3.4) and is REQUIRED where section 3.4 says so; optional otherwise. |
| `content` | string | no | The target bytes embedded inline, base64-encoded (RFC 4648 section 4, with padding), so that a verifier can work offline. `content` MUST NOT appear without `digest`; the verifier MUST check `digest` against the decoded bytes. Not allowed for protocol object types or for types whose `digest` is forbidden. |

#### 3.7.2 Reference types

This list is closed in v0.1 and is also published as `vocab/reference-types.json`.

| `type` | Target | `digest` | `chainId` | `transactionHash` | `state` |
|---|---|---|---|---|---|
| any of the nine object type names of section 4 | A protocol object | required (object digest) | forbidden | forbidden | forbidden |
| `file` | Any document or file (terms, deliverable, test suite, statement) | required | forbidden | forbidden | forbidden |
| `x402-offer` | A signed offer under the x402 offer-and-receipt extension: the signed envelope `{format, payload, signature}` as delivered | required (`mediaType` required) | optional | forbidden | forbidden |
| `x402-receipt` | A signed receipt under the x402 offer-and-receipt extension: the signed envelope `{format, payload, signature}` as delivered | required (`mediaType` required) | required when used as a completion artifact | required when used as a completion artifact (the settlement transaction) | forbidden |
| `erc8183-job` | An ERC-8183 job | forbidden (jobs are mutable) | required | required when used as a completion artifact (the transaction that moved the job to `state`) | optional: an ERC-8183 job state (`Open`, `Funded`, `Submitted`, `Completed`, `Rejected`, `Expired`); required when used as a completion artifact, and then `Completed` or `Rejected` (section 6.1.5) |
| `a2a-task` | An A2A task | optional (`mediaType` required with it) | forbidden | forbidden | optional (A2A task state) |
| `ap2-mandate` | An AP2 checkout or payment mandate | required (`mediaType` required) | forbidden | forbidden | optional |
| `eas-attestation` | An Ethereum Attestation Service attestation carrying an anchor | forbidden | required | optional | forbidden |
| `erc8004-feedback` | An ERC-8004 feedback entry carrying an anchor | forbidden | required | optional | forbidden |

Where a reference appears in a field whose description restricts the allowed types (for example `completionArtifacts`), a reference of any other type is a schema violation.

#### 3.7.3 Chain locators

- `erc8183-job`: `id` = `<chainId>:<contractAddress>/job/<jobId>`, where `<chainId>` is the CAIP-2 identifier, `<contractAddress>` is the `0x`-prefixed lowercase hex contract address, and `<jobId>` is the decimal job identifier. Example: `eip155:84532:0x1111111111111111111111111111111111111111/job/42`. The `chainId` property MUST equal the prefix of `id`.
- `eas-attestation`: `id` = `<chainId>:<easContractAddress>/attestation/<uid>`, with `<uid>` the `0x`-prefixed 32-byte attestation UID.
- `erc8004-feedback`: `id` = `<chainId>:<reputationRegistryAddress>/agent/<agentId>/client/<clientAddress>/feedback/<feedbackIndex>`.

These locator formats are defined by this profile, not by the referenced standards, and are provisional (Open issue 1).

### 3.8 Trusted time

`validFrom` and proof `created` values are signers' claims. Where this specification relies on ordering (commitments, reveals, completion after agreement), it requires **trusted time** carried in the top-level `trustedTimestamp` property.

#### 3.8.1 `TimestampEvidence`

| Name | Type | Required | Description |
|---|---|---|---|
| `type` | string | yes | `RFC3161TimestampToken` or `TransparencyLogReceipt`. |
| `imprint` | digest | yes | The timestamped digest. MUST equal the timestamp imprint of the containing object (section 3.8.2). |
| `token` | string | conditional | Required for `RFC3161TimestampToken`: the DER-encoded `TimeStampToken` [RFC3161], base64-encoded with padding. |
| `log` | URI | conditional | Required for `TransparencyLogReceipt`: identifier of the log. |
| `receipt` | string | conditional | Required for `TransparencyLogReceipt`: the receipt, base64-encoded. |
| `receiptFormat` | string | conditional | Required for `TransparencyLogReceipt`: identifier of the receipt format. |

`RFC3161TimestampToken` is mandatory to implement. `TransparencyLogReceipt` is OPTIONAL in v0.1; its receipt formats are not yet pinned (Open issue 6), and a verifier that cannot verify a given `receiptFormat` MUST ignore that evidence.

#### 3.8.2 Timestamp imprint

The timestamp imprint of an object `o` is:

```
imprint(o) = "sha256:" + hex(SHA-256(JCS(o without "proof" and without "trustedTimestamp")))
```

The issuer builds the object completely, computes the imprint, obtains one or more timestamp tokens over it, inserts them as `trustedTimestamp`, and only then signs. The proof therefore covers the timestamp evidence, and the timestamp proves that every other part of the object, including any commitment value it contains, existed at the stamped time.

For an RFC 3161 token, the `TimeStampReq` MUST use `hashAlgorithm` id-sha256 and `hashedMessage` = the 32 raw bytes of the imprint (the hex value decoded). The TSA hashes nothing further.

#### 3.8.3 Verifying trusted time

For each `TimestampEvidence` element of type `RFC3161TimestampToken`, a verifier MUST:

1. decode the token and verify its CMS signature;
2. check that the TSA certificate chains to a TSA trusted by the relying party's trust policy (otherwise the element is *untrusted*);
3. check that `TSTInfo.messageImprint.hashAlgorithm` is id-sha256 and that `hashedMessage` equals the imprint bytes;
4. check that `imprint` equals `imprint(o)` recomputed by the verifier.

If any check fails for a trusted TSA, the element is *invalid*. The **trusted time** `T(o)` of an object is the interval `[genTime − accuracy, genTime + accuracy]` of the valid, trusted element with the earliest `genTime`. If the token has no `accuracy` field, the trust policy's default accuracy applies (RECOMMENDED default: 1 second). This document writes `lower(T(o))` and `upper(T(o))` for the bounds. "A before B" in trusted time always means `upper(T(A)) < lower(T(B))`; overlapping intervals are never ordered.

An object "has trusted time" if at least one element is valid and trusted. When an object requires trusted time and has none, the verifier reports `timestamp_missing` if no element is present, `timestamp_invalid` if an element from a trusted TSA fails a check, and `timestamp_untrusted` if all elements come from untrusted sources.

A trusted timestamp is an **upper bound** on when content existed. It never proves that content did not exist, or was not shown to someone, earlier (section 10).

### 3.9 Status lists and revocation

Revocation uses the W3C Bitstring Status List [VC-BITSTRING-STATUS-LIST]; this profile defines no revocation object.

- An object that may be revoked carries `credentialStatus` with a `BitstringStatusListEntry` whose `statusPurpose` is `revocation`.
- The **reason** for a revocation MUST be expressed by a second `BitstringStatusListEntry` in the same `credentialStatus` array with `statusPurpose` `message`, `statusSize` 4, and `statusMessage` values taken from `vocab/revocation-reasons.json`. Status value `0x0` means "no reason recorded"; the value for each reason is fixed in the vocabulary file (section 5.4). `statusMessage` MUST contain exactly 16 items, one for each status value `0x0` to `0xF`, each value appearing exactly once: the message for `0x0` MUST be `none`, the message for each reason value MUST be the reason's identifier, and the message for each reserved value (`0xB` to `0xF`) MUST be `reserved`. An issuer that revokes an object MUST set the reason entry at the same time. `credentialStatus`, when present, is therefore always an array containing at least one revocation entry and at least one reason entry.
- The status list credential referenced by an entry MUST be issued by the issuer of the object it governs. For a `CooperationAgreement`, each entry MUST be issued by one of the parties; the entry's issuer identifies which party revoked it (section 6.4).
- Status list credentials are themselves verified (proof, issuer) but are not protocol objects: they use the standard Bitstring Status List context and are exempt from section 3.1.
- **Who may revoke.** An issuer can revoke only its own objects (README 5.2). Nothing in this profile allows a subject, an evaluator or a relying party to revoke another issuer's object.
- Status lists record current state, not the time of a change. Section 6.4 defines effects that do not depend on knowing when a revocation happened.

| Object | `credentialStatus` |
|---|---|
| `AgentVersionManifest` | SHOULD (revoking a manifest revokes the version) |
| `AccountablePartyAttestation` | SHOULD |
| `CooperationAgreement` | MAY, one revocation entry (plus reason entry) per party |
| `AttestationCommitment` | MUST NOT (a commitment's existence cannot be withdrawn) |
| `InteractionAttestation` | SHOULD |
| `AttestationResponse` | MAY |
| `OperatorHandover` | MAY (for handovers issued in error) |
| `OperatorFreeze` | MUST NOT (an unfreeze is a new `OperatorFreeze`) |
| `IncidentReport` | SHOULD |

---

## 4. Objects

Each subsection gives the object's purpose, issuer, subject, a field table for `credentialSubject` and any top-level constraints, normative rules, and a JSON skeleton. Skeletons elide the common envelope with `...` and are not complete examples; complete examples are in `examples/`. The verification of every object starts with the generic procedure of section 6.1.2; the rules below add object-specific checks, each with the reason code a verifier reports when it fails.

Common sub-structures used in several tables:

- `Ref`: section 3.7.1.
- `Digest`: a string in the format of section 3.4.
- `DID`: a string matching `^did:[a-z0-9]+:[A-Za-z0-9._:%-]+$` (DID URLs with paths, queries or fragments are not allowed where a DID is expected).
- `dateTime`, `duration`: section 3.1.

### 4.1 AgentVersionManifest

**Purpose.** Describes one concrete version of an agent and defines its version identifier and lineage. It is a signed *claim* by the controller, not a proof of what actually runs: a false manifest is evidence against the controller (README 5.1).

**Issuer.** The agent's controller: the agent DID itself, or a DID listed in the `controller` property of the agent's DID document.

**Subject.** The agent (`credentialSubject.id` = agent DID).

**Top-level constraints.** `credentialStatus` SHOULD be present. `trustedTimestamp` MAY be present. `proof` is a single proof by the controller, or a proof set when the parent's controller countersigns (section 6.3).

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The agent's DID. |
| `versionId` | Digest | yes | Version identifier, computed as in section 3.6. |
| `models` | array of `ModelRef` (min 1) | yes | The models the agent version uses. |
| `harnessDigest` | Digest | yes | Digest of the agent's code or harness (for example a container image manifest or source archive). |
| `promptsDigest` | Digest | yes | Digest of the system prompts and instructions, as a single file or archive. |
| `toolsDigest` | Digest | yes | Digest of the tool set description (for example the list of MCP servers and tool schemas the agent may call). |
| `additionalComponents` | array of `ComponentRef` | no | Other version-defining components (memory policy, configuration). |
| `componentLocations` | array of `Ref` (type `file`) | no | Where the digested components can be retrieved, for auditors. |
| `runtimeEvidence` | array of `Ref` (type `file`) | no | Evidence that strengthens the claim, such as hardware attestation reports. Verifiers check digests only; interpreting them is out of scope. |
| `lineage` | `Lineage` | no | Absent for an initial version. Present for any version derived from another. |

`ModelRef`:

| Name | Type | Required | Description |
|---|---|---|---|
| `identifier` | string | yes | Model name and version as published by its provider, for example `example-provider/model-x-2026-10`. |
| `provider` | string | no | Name or DID of the model provider. |
| `digest` | Digest | no | Model-signing digest of the weights or the model artifact, when available. |
| `signature` | `Ref` (type `file`) | no | Model-signing signature bundle, when available. |

`ComponentRef`:

| Name | Type | Required | Description |
|---|---|---|---|
| `name` | string | yes | Short component name, unique within the manifest (for example `memory-policy`). |
| `digest` | Digest | yes | Digest of the component. |

`Lineage`:

| Name | Type | Required | Description |
|---|---|---|---|
| `relation` | string | yes | `upgrade`, `fork` or `clone` (section 5.6). |
| `parentAgent` | DID | yes | DID of the parent version's agent. |
| `parentVersionId` | Digest | yes | `versionId` of the parent version. |
| `parentManifest` | `Ref` (type `AgentVersionManifest`) | yes | The parent manifest. |

**Rules.**

1. `versionId` MUST be computed as in section 3.6 (`version_id_mismatch`).
2. The issuer MUST be the agent DID or a controller of it (`issuer_not_authorized`).
3. If `lineage.relation` is `upgrade`, `lineage.parentAgent` MUST equal `id`. If it is `fork` or `clone`, `lineage.parentAgent` MUST differ from `id` (`lineage_invalid`).
4. `lineage.parentVersionId` MUST equal the `versionId` of the manifest referenced by `lineage.parentManifest`, and that manifest's subject MUST be `lineage.parentAgent` (`lineage_invalid`), when the verifier holds the parent manifest.
5. A lineage endorsement by the parent's controller is a second proof in the proof set, whose verification method belongs to `lineage.parentAgent` or to a controller of it. Its absence does not make the manifest invalid; it changes how lineage counts (section 6.3). An endorsement added after the manifest was first published creates a new signed instance with a different object digest but the same `versionId`; earlier `Ref`s keep pinning the instance they cite, and the endorsement is subject to the co-signature time bound of section 3.5.
6. A controller MUST issue a new manifest, with a new `versionId`, whenever any digested component changes. What counts as a change of version, as opposed to a new identity, is an open research question (README 12); v0.1 only requires that any change to hashed content yields a new identifier, which follows from section 3.6.

```json
{
  "@context": ["https://www.w3.org/ns/credentials/v2", "https://w3id.org/coop/v0.1/context.jsonld"],
  "id": "urn:uuid:...",
  "type": ["VerifiableCredential", "AgentVersionManifest"],
  "issuer": "did:webvh:...:agent-b.example",
  "validFrom": "2026-12-01T09:00:00Z",
  "credentialSubject": {
    "id": "did:webvh:...:agent-b.example",
    "versionId": "sha256:...",
    "models": [{ "identifier": "example-provider/model-x-2026-10", "digest": "sha256:..." }],
    "harnessDigest": "sha256:...",
    "promptsDigest": "sha256:...",
    "toolsDigest": "sha256:...",
    "lineage": {
      "relation": "upgrade",
      "parentAgent": "did:webvh:...:agent-b.example",
      "parentVersionId": "sha256:...",
      "parentManifest": { "id": "urn:uuid:...", "type": "AgentVersionManifest", "digest": "sha256:..." }
    }
  },
  "credentialStatus": [ "... revocation entry ...", "... reason entry ..." ],
  "proof": { "type": "DataIntegrityProof", "cryptosuite": "eddsa-jcs-2022", "...": "...", "proofValue": "z...PLACEHOLDER" }
}
```

### 4.2 AccountablePartyAttestation

**Purpose.** A verifiable link between an agent and its accountable party, stating the capacity in which the party stands behind the agent and the scope of the agent's delegation (README 9).

**Issuer.** Either the accountable party itself (`issuerRole` = `accountable_party`) or an intermediary that has verified the accountable party and attests the link without necessarily naming it publicly (`issuerRole` = `intermediary`).

**Subject.** The agent (`credentialSubject.id` = agent DID).

**Top-level constraints.** `validUntil` SHOULD be present. `credentialStatus` SHOULD be present. `proof` is a single proof by the issuer, or a proof set of the issuer's proof and a proof by the agent DID (or a controller of it) recording the agent's consent (rule 5); the agent's proof is RECOMMENDED. This object MUST NOT be anchored publicly (section 9.2).

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The agent's DID. |
| `issuerRole` | string | yes | `accountable_party` or `intermediary`. |
| `accountableParty` | `AccountableParty` | yes | Who is accountable. |
| `capacity` | string | yes | Capacity of the accountable party with respect to the agent (section 5.7). |
| `delegationScope` | `DelegationScope` | yes | What the agent may do on the party's behalf. |

`AccountableParty`:

| Name | Type | Required | Description |
|---|---|---|---|
| `partyType` | string | yes | `organization` or `natural_person`. |
| `id` | DID | conditional | The accountable party's DID. Required when `issuerRole` is `accountable_party`, in which case it MUST equal `issuer`. Optional when `issuerRole` is `intermediary`. MUST NOT be present when `partyType` is `natural_person` (rule 7). |
| `name` | string | no | Display name. For a `natural_person` this is personal data: it SHOULD be omitted from the Data Integrity encoding and disclosed only selectively (section 9.3). |
| `jurisdiction` | string | no | ISO 3166-1 alpha-2 country code, or ISO 3166-2 subdivision code. |
| `intermediaryHandle` | string | conditional | Opaque handle by which the intermediary can identify the party on lawful request. Required when `issuerRole` is `intermediary` and `id` is absent. |

`DelegationScope`:

| Name | Type | Required | Description |
|---|---|---|---|
| `taskContexts` | array of string | no | Task contexts (section 5.2) the agent may enter agreements in. Absent means no restriction. |
| `maxValue` | `MonetaryAmount` | no | Maximum value of a single agreement. |
| `description` | string | no | Human-readable scope statement. |
| `delegationDocument` | `Ref` (type `file` or `ap2-mandate`) | no | A fuller delegation document, such as a mandate. |

`MonetaryAmount`: `{ "amount": string (decimal, pattern ^[0-9]+(\.[0-9]+)?$), "currency": string (ISO 4217 code or a token symbol with chain, for example "USDC@eip155:8453") }`, both required.

**Rules.**

1. If `issuerRole` is `accountable_party`, `accountableParty.id` MUST be present and equal `issuer` (`issuer_not_authorized`).
2. If `issuerRole` is `intermediary`, at least one of `accountableParty.id` and `accountableParty.intermediaryHandle` MUST be present (`schema_violation`).
3. An agent MAY have several attestations (for example one `operator` and one `principal`). A `CooperationAgreement` references the one that names its operator (section 4.3).
4. When an agent changes operator, the outgoing attestation SHOULD carry a `validUntil` equal to the handover's `effectiveAt` (section 4.7) rather than being revoked, so that agreements made before the handover keep a valid operator link (section 6.4).
5. **Agent consent.** Anyone can issue an attestation that names itself as an agent's operator, so issuance alone does not prove an operator link. An attestation is a **consented operator link** if (a) its proof set contains a valid proof by the agent DID or a controller of it, or (b) it is the attestation referenced for that agent in a `CooperationAgreement` that verifies (section 6.1.6), since the agent's own proof on the agreement accepts it. Only consented links prove operator status for `OperatorHandover`, `OperatorFreeze`, operator `IncidentReport`s and operator `AttestationResponse`s (`issuer_not_authorized` otherwise). A non-consented attestation is a claim by its issuer and nothing more.
6. **Intermediary acting for the operator.** When `issuerRole` is `intermediary` and `accountableParty.id` is absent, the operator has no DID in the record. The intermediary that issued the attestation then acts for the operator: wherever this specification requires an object to be issued by the operator, or an `OperatorRef.id` to equal the operator, the intermediary's DID (the attestation's `issuer`) is accepted in its place, and the operator identity reported by verifiers is the pair (intermediary DID, `intermediaryHandle`).
7. **Natural persons.** If `accountableParty.partyType` is `natural_person`, `accountableParty.id` MUST NOT be present in the Data Integrity encoding (`schema_violation`), so a person's DID never appears in a record that agreements pin and relying parties receive. Such links therefore use `issuerRole` `intermediary` with an `intermediaryHandle` (rule 2), or the SD-JWT VC encoding (section 9.3).
8. **Accepted intermediaries.** A verifier checks whether an intermediary issuer is accepted by its trust policy (section 1.3). Wherever an attestation from an intermediary that the policy does not accept is used, the verifier adds the annotation `intermediary_untrusted`. Trust in the intermediary concerns only whether its vetting of the accountable party is believed; agent consent (rule 5) is required in either case.

```json
{
  "...": "...",
  "type": ["VerifiableCredential", "AccountablePartyAttestation"],
  "issuer": "did:webvh:...:translations-inc.example",
  "validFrom": "2026-11-01T00:00:00Z",
  "validUntil": "2027-11-01T00:00:00Z",
  "credentialSubject": {
    "id": "did:webvh:...:agent-b.example",
    "issuerRole": "accountable_party",
    "accountableParty": { "partyType": "organization", "id": "did:webvh:...:translations-inc.example", "name": "Translations Inc." },
    "capacity": "operator",
    "delegationScope": { "taskContexts": ["translation"], "maxValue": { "amount": "50", "currency": "USDC@eip155:84532" } }
  },
  "credentialStatus": [ "..." ],
  "proof": [
    { "...": "accountable party (issuer)", "proofValue": "z...PLACEHOLDER" },
    { "...": "agent B (consent, rule 5)", "proofValue": "z...PLACEHOLDER" }
  ]
}
```

### 4.3 CooperationAgreement

**Purpose.** The agreement both parties sign before work starts. It fixes the terms (by digest), the task context, the acceptance criteria, the deadline, the named evaluator and its relationships, both parties' versions and accountable parties, the reveal policy, and references to external artifacts (README 5.1).

**Issuer.** One of the two parties (conventionally the proposer). The other party is a co-signer through the proof set.

**Subject.** The agreement itself. `credentialSubject` has no `id` property.

**Top-level constraints.** `proof` MUST be a proof set containing exactly one proof by each party, each made with a verification method in the `assertionMethod` of that party's DID. The named evaluator MAY add one proof to record its acceptance of the role, before or after the parties sign. No other proof is allowed (`unexpected_proof`, section 3.2). References to the agreement match across instances by agreement content digest (section 3.4), so the evaluator's later proof does not invalidate existing references. `trustedTimestamp` SHOULD be present, and is REQUIRED for any attestation under the agreement to be externally grounded (section 6.1, step 14). `credentialStatus` MAY be present: an array containing, per party that wishes to be able to withdraw, a revocation entry and a reason entry on a status list issued by that party.

| Name | Type | Required | Description |
|---|---|---|---|
| `parties` | array of `Party` (exactly 2) | yes | The two parties. |
| `termsDigest` | Digest | yes | Digest of the full terms document. |
| `termsLocation` | `Ref` (type `file`) | no | Where the terms can be retrieved by authorized readers. Its `digest` MUST equal `termsDigest`. |
| `taskContext` | string | yes | Task context from section 5.2. |
| `acceptanceCriteria` | array of `AcceptanceCriterion` (min 1) | yes | How success is tested. |
| `deadline` | dateTime | yes | Delivery deadline. |
| `evaluator` | `Evaluator` | yes | The named evaluator and its relationship to each party. |
| `revealPolicy` | `RevealPolicy` | yes | Commit-and-reveal parameters (section 6.2). |
| `externalRefs` | array of `Ref` | no | External artifacts the agreement relies on. Allowed types: `x402-offer`, `erc8183-job`, `a2a-task`, `ap2-mandate`, `file`. Completion artifacts must link to these (section 6.1, step 14). |
| `renegotiates` | `Ref` (type `CooperationAgreement`) | no | The earlier agreement this one replaces after an accepted renegotiation. |
| `anchoring` | string | no | `none` (default) or `commitments`. Whether attesters may anchor commitments publicly (section 9.2). |
| `publicationLocations` | array of URI | no | Where commitments and attestations about this agreement are to be published (section 9.1). |

`Party`:

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The party agent's DID. |
| `role` | string | yes | `client` or `provider`. The two parties MUST have different roles. |
| `versionId` | Digest | yes | The party's version identifier at the time of signing. |
| `manifest` | `Ref` (type `AgentVersionManifest`) | yes | The manifest defining `versionId`. |
| `accountablePartyAttestation` | `Ref` (type `AccountablePartyAttestation`) | yes | The attestation naming the party's operator. |

`AcceptanceCriterion`:

| Name | Type | Required | Description |
|---|---|---|---|
| `criterionId` | string | yes | Identifier unique within the agreement, pattern `^[A-Za-z0-9_-]{1,64}$`. A plain string, not an IRI (the name `id` is avoided because JSON-LD would read it as a node identifier). |
| `description` | string | yes | What must hold. |
| `method` | string | yes | `automated_test`, `evaluator_judgement` or `counterparty_judgement`. |
| `artifact` | `Ref` (type `file`) | no | For example the digest of the test suite that decides the criterion. |

`Evaluator`:

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The named evaluator. MAY equal one of the parties' DIDs. |
| `relationships` | array of `EvaluatorRelationship` | yes | One entry for each party whose DID differs from `evaluator.id`, and no other entries. When `evaluator.id` is a party, its single entry, for the other party, MUST have `relationship` `counterparty`. |

`EvaluatorRelationship`: `{ "party": DID, "relationship": string }`, both required; `relationship` from section 5.3.

`RevealPolicy`:

| Name | Type | Required | Description |
|---|---|---|---|
| `commitDeadline` | dateTime | yes | Latest trusted time for any commitment. MUST be later than `deadline`. |
| `revealWindow` | duration | yes | Length of the reveal window. MUST be at least `PT1H` and at most `P30D`. |
| `expectedAttestations` | array of `ExpectedAttestation` (min 2) | yes | The attestations the agreement anticipates. Only these may be issued under it. |
| `timestampAuthorities` | array of Digest (min 1) | no | SHA-256 digests (section 3.4, over the DER bytes) of the certificates of the timestamp authorities both parties accept for commitments and reveals under this agreement (section 6.2.3). |

`ExpectedAttestation`: `{ "issuer": DID, "subject": DID }`, both required. The list MUST contain exactly these pairs, each once: (client, provider) and (provider, client); and, when `evaluator.id` is not a party, (evaluator, client) and (evaluator, provider). This makes "only expected issuers may attest" equivalent to README 5.2 ("issued by one of the parties or by the evaluator named in that agreement"): an agreement cannot take away a party's or the named evaluator's right to attest. The list is kept explicit so that every expected commitment, and hence the window of section 6.2.3, can be computed from the agreement alone. A named third-party evaluator that does not intend to attest simply never commits; the window then opens at `commitDeadline` at the latest.

**Rules.**

1. The issuer MUST be one of the parties (`issuer_not_authorized`).
2. The proof set MUST contain a valid proof by each party (`missing_required_proof`, or `proof_invalid` if a present proof fails), and no proof by any other signer than the parties and the named evaluator, nor two proofs by one signer (`unexpected_proof`). The schema requires at least two proofs, so an agreement carrying a single proof fails earlier with `schema_violation` (section 6.1.2, step 4); `missing_required_proof` applies when two or more proofs are present but one party has none.
3. The two parties MUST have distinct DIDs and distinct roles; `evaluator.relationships` and `revealPolicy.expectedAttestations` MUST satisfy the constraints above, including the `counterparty` relationship when the evaluator is a party (`agreement_inconsistent`).
4. For each party, the verifier resolves `manifest` and `accountablePartyAttestation` and checks:
   1. the manifest is obtained (`reference_unavailable`), passes generic verification and its own rules (section 4.1), its subject is the party's `id`, and its `versionId` equals the party's `versionId` (`party_reference_invalid` for the last three);
   2. the accountable-party attestation passes generic verification and its own rules (section 4.2), its subject is the party's `id`, and its `capacity` is `operator` or `operator_and_principal` (`party_reference_invalid`);
   3. the accountable-party attestation's validity period contains the agreement time, where agreement time is `upper(T(agreement))` if the agreement has trusted time and `validFrom` otherwise (`party_reference_invalid`). Without trusted time, `validFrom` is the issuer's claim and can be backdated, so the verifier adds the annotation `agreement_time_unverified` to the result;
   4. if the attestation's `delegationScope.taskContexts` is present, it contains the agreement's `taskContext` (`party_reference_invalid`).

   If the accountable-party attestation cannot be obtained (for example because an attestation about a natural person has been erased, section 9.3), checks 2 to 4 are skipped and the verifier adds the annotation `accountable_party_unavailable`; this never makes the agreement fail. A revoked manifest or accountable-party attestation does not fail this step; it produces annotations (section 6.4). A failing status-list fetch for a manifest or accountable-party attestation produces the annotation `status_unknown`, not a failure (section 6.1.2, step 10). Issuers of attestations SHOULD retain copies of both parties' manifests, accountable-party attestations, DID histories and status list credentials as they were at agreement time, and MAY ship them with their attestations: all of them are self-authenticating, so a verifier accepts them from any source (section 6.5).
5. Each party's proof certifies that party's acceptance of the whole document, including its own and the other party's version identifiers.
6. A renegotiated agreement is a new agreement with `renegotiates` set. The earlier agreement is not modified. Attestations reference the agreement under which they assess the work.

```json
{
  "...": "...",
  "type": ["VerifiableCredential", "CooperationAgreement"],
  "issuer": "did:webvh:...:agent-a.example",
  "validFrom": "2026-12-02T10:00:00Z",
  "credentialSubject": {
    "parties": [
      { "id": "did:webvh:...:agent-a.example", "role": "client", "versionId": "sha256:...",
        "manifest": { "id": "urn:uuid:...", "type": "AgentVersionManifest", "digest": "sha256:..." },
        "accountablePartyAttestation": { "id": "urn:uuid:...", "type": "AccountablePartyAttestation", "digest": "sha256:..." } },
      { "id": "did:webvh:...:agent-b.example", "role": "provider", "versionId": "sha256:...", "...": "..." }
    ],
    "termsDigest": "sha256:...",
    "taskContext": "translation",
    "acceptanceCriteria": [
      { "criterionId": "c1", "description": "All segments translated", "method": "automated_test",
        "artifact": { "id": "https://agent-a.example/tests/suite-1.tar", "type": "file", "digest": "sha256:..." } }
    ],
    "deadline": "2026-12-03T10:00:00Z",
    "evaluator": { "id": "did:webvh:...:agent-a.example",
                   "relationships": [{ "party": "did:webvh:...:agent-b.example", "relationship": "counterparty" }] },
    "revealPolicy": {
      "commitDeadline": "2026-12-05T10:00:00Z",
      "revealWindow": "P3D",
      "expectedAttestations": [
        { "issuer": "did:webvh:...:agent-a.example", "subject": "did:webvh:...:agent-b.example" },
        { "issuer": "did:webvh:...:agent-b.example", "subject": "did:webvh:...:agent-a.example" }
      ]
    },
    "externalRefs": [{ "id": "https://agent-b.example/x402/offers/123", "type": "x402-offer", "digest": "sha256:..." }]
  },
  "trustedTimestamp": [{ "type": "RFC3161TimestampToken", "imprint": "sha256:...", "token": "MII..." }],
  "proof": [
    { "type": "DataIntegrityProof", "cryptosuite": "eddsa-jcs-2022", "verificationMethod": "did:webvh:...:agent-a.example#key-1", "...": "...", "proofValue": "z...PLACEHOLDER" },
    { "type": "DataIntegrityProof", "cryptosuite": "eddsa-jcs-2022", "verificationMethod": "did:webvh:...:agent-b.example#key-1", "...": "...", "proofValue": "z...PLACEHOLDER" }
  ]
}
```

### 4.4 AttestationCommitment

**Purpose.** The separate, salted commitment record of README 5.5. It fixes an attestation's content, with trusted time, before the attestation is revealed, and makes the attestation's existence visible to relying parties even if it is never revealed.

**Issuer.** The issuer of the future `InteractionAttestation`.

**Subject.** The agent the future attestation is about (`credentialSubject.id` = subject agent DID).

**Top-level constraints.** `trustedTimestamp` is REQUIRED. `credentialStatus` MUST NOT be present. `proof` is a single proof by the issuer.

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The subject agent's DID. |
| `agreement` | `Ref` (type `CooperationAgreement`) | yes | The agreement the attestation will be issued under. |
| `subjectVersionId` | Digest | yes | The subject's `versionId` in that agreement. |
| `attestationId` | URI | yes | The `id` the revealed attestation will carry. |
| `scheme` | string | yes | Commitment scheme. MUST be `sha256-jcs-salted` in v0.1 (section 6.2.1). |
| `commitment` | Digest | yes | The commitment value. |
| `anchor` | `AnchorCommitment` | no | A perfectly hiding commitment for public anchoring (section 9.2). Allowed only if the agreement's `anchoring` is `commitments`. |

`AnchorCommitment`:

| Name | Type | Required | Description |
|---|---|---|---|
| `scheme` | string | yes | MUST be `pedersen-ristretto255` in v0.1. |
| `value` | string | yes | `ristretto255:` followed by the 64-hex-digit encoding of the group element, pattern `^ristretto255:[0-9a-f]{64}$`. |
| `anchoredAt` | array of `Ref` (types `eas-attestation`, `erc8004-feedback`) | no | Where the value has been anchored. Since anchoring may happen after signing, anchors MAY also be listed only in the revealed attestation (section 4.5). |

**Rules.** Rules 1, 2, 3, 4 and 6 depend on the agreement and on other commitments, which generic verification of the commitment alone does not have. They are therefore not part of `GV(C)` (section 6.1.2, step 11): a verifier checks them when an attestation opens the commitment, at the place given in brackets, with the reason code given there. Rule 5 is an obligation on the issuer that no verifier can check.

1. Exactly one commitment per (issuer, agreement, subject), where "agreement" means the same agreement in the sense of section 3.4 and, for detection, any agreement with the same `id`. An issuer MUST NOT create two commitments for the same agreement and subject (section 6.2.2, check 4, and section 6.2.4: `multiple_commitments`).
2. The (issuer, subject) pair MUST appear in the agreement's `revealPolicy.expectedAttestations` (section 6.2.2, check 2, together with section 6.1.3, step 6: `issuer_not_authorized`).
3. `subjectVersionId` MUST equal the subject party's `versionId` in the agreement (section 6.2.2, check 2: `commitment_mismatch`; the attestation's own version is checked at step 5).
4. The commitment MUST have trusted time no later than the agreement's `commitDeadline` (section 6.2.3, check 1: `commitment_late`).
5. The issuer MUST deliver the commitment to every other issuer listed in `expectedAttestations` and SHOULD publish it at the agreement's `publicationLocations` (section 9.1).
6. `anchor` MUST NOT be present if the agreement's `anchoring` is absent or `none` (section 6.2.2, check 3: `anchoring_not_permitted`).

```json
{
  "...": "...",
  "type": ["VerifiableCredential", "AttestationCommitment"],
  "issuer": "did:webvh:...:agent-a.example",
  "validFrom": "2026-12-03T12:00:00Z",
  "credentialSubject": {
    "id": "did:webvh:...:agent-b.example",
    "agreement": { "id": "urn:uuid:...", "type": "CooperationAgreement", "digest": "sha256:..." },
    "subjectVersionId": "sha256:...",
    "attestationId": "urn:uuid:...",
    "scheme": "sha256-jcs-salted",
    "commitment": "sha256:..."
  },
  "trustedTimestamp": [{ "type": "RFC3161TimestampToken", "imprint": "sha256:...", "token": "MII..." }],
  "proof": { "...": "...", "proofValue": "z...PLACEHOLDER" }
}
```

### 4.5 InteractionAttestation

**Purpose.** The assessment of one party's version under one agreement, with a performance block and a conduct block kept separate (README 5.1), references to completion artifacts, and the opening of its own earlier commitment.

**Issuer.** The counterparty of the subject, or the named evaluator, as listed in the agreement's `expectedAttestations`.

**Subject.** The assessed party's agent (`credentialSubject.id` = subject agent DID).

**Top-level constraints.** `trustedTimestamp` is REQUIRED and establishes the reveal time (section 6.2). `credentialStatus` SHOULD be present. `proof` is a single proof by the issuer, created at reveal.

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The subject agent's DID. |
| `versionId` | Digest | yes | The subject's version identifier, as named in the agreement. |
| `agreement` | `Ref` (type `CooperationAgreement`) | yes | The agreement under which the work was done. |
| `issuerRelationship` | string | yes | How the issuer relates to the subject (section 5.3). MUST be `counterparty` when the issuer is a party; MUST equal the agreement's declared relationship for the subject when the issuer is a third-party evaluator. |
| `performance` | `Performance` | yes | Results against the acceptance criteria. |
| `conduct` | `Conduct` | yes | Commitment-lifecycle events. |
| `completionArtifacts` | array of `Ref` (types `x402-receipt`, `erc8183-job`) | no | Completion evidence used for grounding (section 6.1, step 14). |
| `commitmentOpening` | `CommitmentOpening` | yes | Opens the commitment. Excluded from the committed content (section 6.2.1). |

`Performance`:

| Name | Type | Required | Description |
|---|---|---|---|
| `results` | array of `CriterionResult` | yes | MAY be empty (for example when the subject is the client and no criterion applies to it). |

`CriterionResult`:

| Name | Type | Required | Description |
|---|---|---|---|
| `criterion` | string | yes | The `criterionId` of an acceptance criterion of the agreement. Each criterion appears at most once. |
| `outcome` | string | yes | `passed`, `failed`, `partially_passed` or `not_evaluated`. |
| `score` | number | no | Value in [0, 1], where the criterion allows graded results. |
| `evidence` | array of `Ref` | no | Evidence such as test logs or the deliverable digest (type `file`). |
| `note` | string | no | Short explanation, at most 1000 characters. |

`Conduct`:

| Name | Type | Required | Description |
|---|---|---|---|
| `events` | array of `ConductEvent` | yes | MAY be empty. |

`ConductEvent`:

| Name | Type | Required | Description |
|---|---|---|---|
| `event` | string | yes | Event from section 5.1. Issuers MUST NOT assert a `derived` event. The schema accepts every event name of section 5.1 so that an asserted derived event is reported as `derived_event_asserted` (section 6.1.3, step 9) rather than as `schema_violation`. |
| `occurredAt` | dateTime | yes | When the event happened, as claimed by the issuer. |
| `evidenceMode` | string | yes | `proven` or `unilateral`, and allowed for this event by section 5.1. |
| `evidence` | array of `Ref` (min 1) | conditional | Required when `evidenceMode` is `proven`: references to the signed or timestamped state change that proves the event. Optional otherwise. |
| `note` | string | no | Short explanation, at most 1000 characters. |

At least one of `performance.results` and `conduct.events` MUST be non-empty.

`CommitmentOpening`:

| Name | Type | Required | Description |
|---|---|---|---|
| `commitment` | `Ref` (type `AttestationCommitment`) | yes | The issuer's commitment to this attestation. |
| `salt` | string | yes | The commitment salt, lowercase hex, at least 32 hex digits (128 bits); 64 hex digits (256 bits) RECOMMENDED. |
| `anchorBlinding` | string | conditional | Required when the commitment has an `anchor`: the blinding scalar `r`, 64 lowercase hex digits (section 9.2.2). |
| `anchoredAt` | array of `Ref` (types `eas-attestation`, `erc8004-feedback`) | no | Where the anchor value was written. |
| `counterpartyCommitments` | array of `Ref` (type `AttestationCommitment`) | no | The commitments of every other expected attestation, as seen by the issuer before revealing. SHOULD be present when the reveal happens before `commitDeadline`: it adds these commitments to every verifier's evidence set, so that they can establish the window opening (section 6.2.3). Its absence is not by itself a failure. |

**Rules.** The full set of checks is the verification algorithm of section 6.1. In summary: the agreement must verify; the subject must be a party and `versionId` must match; the issuer must be an expected issuer for that subject; criteria must exist in the agreement; proven events must carry evidence; the commitment must open and satisfy the timing rules of section 6.2.

```json
{
  "...": "...",
  "id": "urn:uuid:...",
  "type": ["VerifiableCredential", "InteractionAttestation"],
  "issuer": "did:webvh:...:agent-a.example",
  "validFrom": "2026-12-03T12:00:00Z",
  "credentialSubject": {
    "id": "did:webvh:...:agent-b.example",
    "versionId": "sha256:...",
    "agreement": { "id": "urn:uuid:...", "type": "CooperationAgreement", "digest": "sha256:..." },
    "issuerRelationship": "counterparty",
    "performance": { "results": [
      { "criterion": "c1", "outcome": "passed",
        "evidence": [{ "id": "https://agent-a.example/runs/77.log", "type": "file", "digest": "sha256:..." }] } ] },
    "conduct": { "events": [
      { "event": "deadline_met", "occurredAt": "2026-12-03T08:00:00Z", "evidenceMode": "proven",
        "evidence": [{ "id": "urn:uuid:...", "type": "file", "digest": "sha256:..." }] } ] },
    "completionArtifacts": [
      { "id": "https://agent-b.example/x402/receipts/456", "type": "x402-receipt", "digest": "sha256:...",
        "chainId": "eip155:84532", "transactionHash": "0x...", "mediaType": "application/json" } ],
    "commitmentOpening": {
      "commitment": { "id": "urn:uuid:...", "type": "AttestationCommitment", "digest": "sha256:..." },
      "salt": "3f...(64 hex digits)",
      "counterpartyCommitments": [{ "id": "urn:uuid:...", "type": "AttestationCommitment", "digest": "sha256:..." }]
    }
  },
  "credentialStatus": [ "..." ],
  "trustedTimestamp": [{ "type": "RFC3161TimestampToken", "imprint": "sha256:...", "token": "MII..." }],
  "proof": { "...": "...", "proofValue": "z...PLACEHOLDER" }
}
```

### 4.6 AttestationResponse

**Purpose.** Lets the subject of an attestation acknowledge it, contest it, or record that it remains unresolved, and lets the attestation's issuer withdraw claims. Responses are hash-linked to the attestation; corrections are new linked records and nothing is silently rewritten (README 5.1).

**Issuer.** One of:
- the attestation's subject agent;
- the subject's operator, that is the accountable party named in the `AccountablePartyAttestation` referenced for the subject in the attestation's agreement (a consented operator link by section 4.2, rule 5 (b)), or the intermediary acting for it (section 4.2, rule 6);
- the attestation's issuer.

**Subject.** The attestation (`credentialSubject.id` = the attestation's `id`).

**Top-level constraints.** `trustedTimestamp` SHOULD be present. `credentialStatus` MAY be present.

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | URI | yes | The `id` of the attestation responded to. |
| `attestation` | `Ref` (type `InteractionAttestation`) | yes | The attestation, pinned by digest. Its `id` MUST equal `credentialSubject.id`. |
| `responseState` | string | yes | From section 5.5. |
| `inReplyTo` | `Ref` (type `AttestationResponse`) | no | The response this one answers, to form a thread. |
| `statement` | string | no | Free-text statement, at most 4000 characters. |
| `statementDocument` | `Ref` (type `file`) | no | A longer statement. |
| `evidence` | array of `Ref` | no | Supporting evidence. |
| `withdrawnItems` | array of string | no | Only with `responseState` `withdrawn`: the withdrawn items, each either a `criterionId` or `conduct:<n>` (zero-based index into `conduct.events`). Absent means the whole attestation is withdrawn. |

**Rules.**

1. `acknowledged`, `contested` and `unresolved` MUST be issued by the subject or its operator; `withdrawn` MUST be issued by the attestation's issuer; `resolved` MAY be issued by either side (`issuer_not_authorized`). A dispute counts as resolved for evaluation purposes only when both sides have issued `resolved` responses.
2. A response does not change the validity of the attestation. A verifier reports the verified responses it holds (section 6.1.6) alongside the attestation's outcome (section 6.1.3); responses that fail verification, including those by an unauthorized issuer, are not reported as responses.
3. An issuer that retracts content SHOULD do so with a timestamped `withdrawn` response rather than only through its status list: status lists carry no time, whereas a timestamped withdrawal shows whether it came after the counterparty's reveal (section 10, retaliation). An issuer that withdraws its whole attestation MAY additionally revoke it with reason `issued_in_error` or `superseded`.
4. Opening and answering disputes as conduct (`dispute_opened`, `dispute_responded`) belongs in attestations; a response is the subject's voice about one attestation, not an assessment of the issuer.

```json
{
  "...": "...",
  "type": ["VerifiableCredential", "AttestationResponse"],
  "issuer": "did:webvh:...:agent-b.example",
  "validFrom": "2026-12-07T09:00:00Z",
  "credentialSubject": {
    "id": "urn:uuid:...(attestation id)",
    "attestation": { "id": "urn:uuid:...(attestation id)", "type": "InteractionAttestation", "digest": "sha256:..." },
    "responseState": "contested",
    "statement": "Segment 14 was delivered on time; see delivery log.",
    "evidence": [{ "id": "https://agent-b.example/logs/delivery-14.json", "type": "file", "digest": "sha256:..." }]
  },
  "proof": { "...": "...", "proofValue": "z...PLACEHOLDER" }
}
```

### 4.7 OperatorHandover

**Purpose.** Moves an agent to a new operator without orphaning it: history stays linked, and each attestation remains attributed to the operator responsible at the time (README 9).

**Issuer.** The outgoing operator (the accountable party named in `fromOperator`).

**Subject.** The agent (`credentialSubject.id` = agent DID).

**Top-level constraints.** `proof` MUST be a proof set with a valid proof by the outgoing operator and a valid proof by the incoming operator (`missing_required_proof`). A proof by the agent DID MAY be added. `trustedTimestamp` SHOULD be present. `credentialStatus` MAY be present.

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The agent's DID. |
| `fromOperator` | `OperatorRef` | yes | The outgoing operator. |
| `toOperator` | `OperatorRef` | yes | The incoming operator. |
| `effectiveAt` | dateTime | yes | When responsibility passes to the incoming operator. |
| `lastVersionId` | Digest | yes | The last version operated by the outgoing operator. |
| `firstVersionId` | Digest | no | The first version operated by the incoming operator. SHOULD differ from `lastVersionId` (section 6.4). |
| `statement` | string | no | At most 4000 characters. |

`OperatorRef`: `{ "id": DID, "accountablePartyAttestation": Ref (type AccountablePartyAttestation) }`, both required. The referenced attestation MUST verify, MUST be a consented operator link (section 4.2, rule 5), and MUST have the agent as subject, `capacity` `operator` or `operator_and_principal`, and `accountableParty.id` equal to `OperatorRef.id`, or, when `accountableParty.id` is absent, an `issuer` (the intermediary acting for the operator, section 4.2, rule 6) equal to `OperatorRef.id` (`party_reference_invalid`).

**Rules.**

1. The issuer MUST equal `fromOperator.id` (`issuer_not_authorized`). Because both operator references must be consented links, a third party cannot fabricate a handover, and an operator cannot hand over an agent that never accepted it.
2. The outgoing attestation SHOULD have `validUntil` equal to `effectiveAt`; the incoming attestation SHOULD have `validFrom` equal to `effectiveAt`.
3. An agent MUST NOT be left without a valid operator attestation: a handover replaces one operator by another. An operator that ends operation without a successor MUST instead freeze the agent (section 4.8) and SHOULD revoke its versions.

```json
{
  "...": "...",
  "type": ["VerifiableCredential", "OperatorHandover"],
  "issuer": "did:webvh:...:translations-inc.example",
  "credentialSubject": {
    "id": "did:webvh:...:agent-b.example",
    "fromOperator": { "id": "did:webvh:...:translations-inc.example", "accountablePartyAttestation": { "...": "..." } },
    "toOperator": { "id": "did:webvh:...:newco.example", "accountablePartyAttestation": { "...": "..." } },
    "effectiveAt": "2027-01-01T00:00:00Z",
    "lastVersionId": "sha256:...",
    "firstVersionId": "sha256:..."
  },
  "proof": [ { "...": "outgoing operator" }, { "...": "incoming operator" } ]
}
```

### 4.8 OperatorFreeze

**Purpose.** Records that an operator has frozen an agent (stopped it from entering or performing agreements) or unfrozen it, with a reason from a fixed list (README 9).

**Issuer.** The agent's operator: a DID that is the `accountableParty.id` of a valid, consented `AccountablePartyAttestation` (section 4.2, rule 5) with `capacity` `operator` or `operator_and_principal` for the agent, referenced in the record, or the intermediary acting for that operator (section 4.2, rule 6).

**Subject.** The agent (`credentialSubject.id` = agent DID).

**Top-level constraints.** `trustedTimestamp` SHOULD be present. `credentialStatus` MUST NOT be present.

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The agent's DID. |
| `action` | string | yes | `freeze` or `unfreeze`. |
| `reason` | string | conditional | Required for `freeze`: a reason from section 5.4. |
| `versionIds` | array of Digest | no | The versions concerned. Absent means every version of the agent. |
| `effectiveAt` | dateTime | yes | When the freeze or unfreeze takes effect. |
| `accountablePartyAttestation` | `Ref` (type `AccountablePartyAttestation`) | yes | Shows that the issuer is the operator. |
| `previousFreeze` | `Ref` (type `OperatorFreeze`) | conditional | Required for `unfreeze`: the freeze it lifts. |
| `incidentReports` | array of `Ref` (type `IncidentReport`) | no | Related incidents. |
| `statement` | string | no | At most 4000 characters. |

**Rules.**

1. The referenced accountable-party attestation MUST verify, MUST be a consented operator link, MUST have the agent as subject and an operator capacity, MUST have `accountableParty.id` equal to `issuer` (or, when `accountableParty.id` is absent, `issuer` equal to the attestation's intermediary issuer), and MUST be valid at `effectiveAt` (`issuer_not_authorized`). Without the consent requirement, anyone could issue an attestation naming itself operator and then a hostile `freeze` with reason `safety_issue`.
2. An `unfreeze` MUST reference a `freeze` for the same agent, and its `versionIds` (if any) MUST be a subset of the freeze's (`freeze_inconsistent`).
3. While a freeze is in effect, the operator SHOULD NOT let the agent sign agreements. Effects on verification are annotations (section 6.4).

```json
{
  "...": "...",
  "type": ["VerifiableCredential", "OperatorFreeze"],
  "issuer": "did:webvh:...:translations-inc.example",
  "credentialSubject": {
    "id": "did:webvh:...:agent-b.example",
    "action": "freeze",
    "reason": "safety_issue",
    "effectiveAt": "2026-12-10T00:00:00Z",
    "accountablePartyAttestation": { "id": "urn:uuid:...", "type": "AccountablePartyAttestation", "digest": "sha256:..." }
  },
  "proof": { "...": "...", "proofValue": "z...PLACEHOLDER" }
}
```

### 4.9 IncidentReport

**Purpose.** A signed report of a safety or misconduct incident involving an agent version (README 9). It is a safety signal, not an assessment: it carries no performance or conduct scores and is not subject to the validity rule of section 6.1.

**Issuer.** Any DID. The issuer declares its role in `reporterRole`.

**Subject.** The agent (`credentialSubject.id` = agent DID).

**Top-level constraints.** `trustedTimestamp` SHOULD be present. `credentialStatus` SHOULD be present.

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | DID | yes | The agent's DID. |
| `versionIds` | array of Digest (min 1) | yes | The versions involved. |
| `reporterRole` | string | yes | `operator`, `counterparty`, `evaluator` or `third_party`. |
| `category` | string | yes | A reason from section 5.4 whose class is `safety`, `misconduct` or `security`. |
| `severity` | string | yes | `low`, `medium`, `high` or `critical`. |
| `occurredAt` | dateTime | yes | When the incident happened (issuer's claim). |
| `summary` | string | no | At most 4000 characters. |
| `details` | `Ref` (type `file`) | no | Full report. |
| `evidence` | array of `Ref` | no | Supporting evidence. |
| `relatedAgreement` | `Ref` (type `CooperationAgreement`) | conditional | Required when `reporterRole` is `counterparty` or `evaluator`. |
| `accountablePartyAttestation` | `Ref` (type `AccountablePartyAttestation`) | conditional | Required when `reporterRole` is `operator`. |
| `updates` | `Ref` (type `IncidentReport`) | no | An earlier report by the same issuer that this one updates (for example after mitigation). |
| `incidentStatus` | string | no | `open`, `mitigated` or `closed`. |

**Rules.**

1. If `reporterRole` is `operator`, the referenced accountable-party attestation MUST verify, MUST be a consented operator link (section 4.2, rule 5), and MUST show the issuer as operator of the agent, directly or as the intermediary acting for it (section 4.2, rule 6) (`issuer_not_authorized`).
2. If `reporterRole` is `counterparty` or `evaluator`, the issuer MUST be, respectively, a party other than the subject or the named evaluator of `relatedAgreement`, and the subject MUST be a party of it (`issuer_not_authorized`).
3. A verifier classifies a report as **attributable** when rule 1 or rule 2 holds and as **unattributed** when `reporterRole` is `third_party`. Unattributed reports are reported as such; evaluators MAY ignore them (section 10, unsolicited feedback).

```json
{
  "...": "...",
  "type": ["VerifiableCredential", "IncidentReport"],
  "issuer": "did:webvh:...:agent-a.example",
  "credentialSubject": {
    "id": "did:webvh:...:agent-b.example",
    "versionIds": ["sha256:..."],
    "reporterRole": "counterparty",
    "category": "security_vulnerability",
    "severity": "high",
    "occurredAt": "2026-12-03T07:00:00Z",
    "relatedAgreement": { "id": "urn:uuid:...", "type": "CooperationAgreement", "digest": "sha256:..." }
  },
  "proof": { "...": "...", "proofValue": "z...PLACEHOLDER" }
}
```

---

## 5. Closed vocabularies

Each vocabulary below is closed and versioned. The machine-readable lists live in `vocab/*.json`; each file carries a `version` and the list of values with their definitions, and schemas copy the values into `enum` constraints. A value not in the list is a schema violation. Adding a value requires a new version of this specification. Each term also has an IRI in the provisional namespace, `https://w3id.org/coop/v0.1#<value>`.

| Vocabulary | File | Section |
|---|---|---|
| Conduct events | `vocab/conduct-events.json` | 5.1 |
| Task contexts | `vocab/task-contexts.json` | 5.2 |
| Evaluator relationships | `vocab/evaluator-relationships.json` | 5.3 |
| Revocation, freeze and incident reasons | `vocab/revocation-reasons.json` | 5.4 |
| Response states | `vocab/response-states.json` | 5.5 |
| Version relations | `vocab/version-relations.json` | 5.6 |
| Accountable-party capacities | `vocab/accountable-party-capacities.json` | 5.7 |
| Reference types | `vocab/reference-types.json` | 3.7.2 |

Small enumerations that are structural rather than semantic (`role`, `method`, `outcome`, `evidenceMode`, `issuerRole`, `partyType`, `anchoring`, `action`, `reporterRole`, `severity`, `incidentStatus`, scheme names) are defined in the field tables of section 4 and enforced directly by the schemas.

### 5.1 Conduct events

Conduct is recorded as events of the commitment lifecycle, never as adjectives (README 5.3). Every event is about the conduct of the attestation's subject. The **modes** column says how an event may appear:

- `proven`: the issuer asserts it and references a signed or timestamped state change that a verifier can check for integrity (a co-signed record, a timestamped log, a chain transaction);
- `unilateral`: the issuer asserts it as its own claim, which the subject can contest with an `AttestationResponse`;
- `derived`: issuers MUST NOT assert it; verifiers compute it from the evidence set and report it in their output (section 6.1.3). Asserting a derived event is reported as `derived_event_asserted`.

A verifier checks that proven events carry evidence that resolves and matches its digests. Whether the evidence actually establishes the event is a matter for evaluation (Open issue 9).

| Event | Definition | Modes | Typical evidence |
|---|---|---|---|
| `deadline_met` | The subject delivered or performed its obligation by the agreement's `deadline`. | proven, unilateral | Timestamped deliverable; ERC-8183 submission transaction; A2A task completion |
| `deadline_missed` | The subject did not deliver or perform by the `deadline`. | proven, unilateral | ERC-8183 job in `Expired` state; absence of a timestamped delivery |
| `delivered_partial` | The subject delivered only part of what was agreed. | proven, unilateral | Deliverable digest and test results |
| `renegotiation_requested` | The subject asked to change the terms after signing. | proven, unilateral | Signed request message |
| `renegotiation_accepted` | The parties agreed new terms. | proven | A co-signed `CooperationAgreement` whose `renegotiates` references this agreement |
| `dispute_opened` | The subject formally disputed the work or the payment. | proven, unilateral | Signed dispute message; escrow or chargeback record |
| `dispute_responded` | The subject answered a dispute opened against it. | proven, unilateral | Signed response message |
| `refund_issued` | The subject (as payee) refunded the payment fully or partly. | proven | Refund transaction (x402 auth-capture refund, ERC-8183 refund) |
| `withdrew_with_notice` | The subject withdrew from the agreement and notified the counterparty before the deadline. | proven, unilateral | Signed notice; revocation of the agreement by the subject |
| `abandoned` | The subject stopped responding or performing without notice. | unilateral | (none possible: absence cannot be proven) |
| `commitment_not_revealed` | The subject's agent committed to an attestation under this agreement and did not reveal it within the window. Attributed to the committer. | derived | The `AttestationCommitment` and the absence of a timely reveal |
| `agreement_revoked` | A party revoked the agreement through its status list. Attributed to the revoking party. | derived | The agreement's status entry |

### 5.2 Task contexts

A task context is a type of work, so that a record in translation is not read as a record in financial negotiation (README 5.1). This is a small starter list for v0.1; it is expected to grow through versioned updates (Open issue 10).

| Value | Definition |
|---|---|
| `translation` | Translating content between natural languages. |
| `summarization` | Producing summaries or digests of supplied content. |
| `content_generation` | Writing original text, images or media to a brief. |
| `code_generation` | Writing or modifying software. |
| `code_review` | Reviewing software for defects or quality. |
| `data_extraction` | Extracting structured data from documents or the web. |
| `data_analysis` | Analysing data and reporting results. |
| `research` | Gathering and synthesizing information on a question. |
| `customer_support` | Answering end-user or customer requests. |
| `scheduling` | Arranging meetings, bookings or calendars. |
| `procurement` | Sourcing and purchasing goods or services for the client. |
| `financial_negotiation` | Negotiating prices, terms or financial agreements. |
| `testing_evaluation` | Running tests or evaluations on another system or deliverable. |
| `other` | Any task not covered above. Evaluators SHOULD NOT pool records in `other` with each other as if they were one context. |

### 5.3 Evaluator relationships

How the issuer of an assessment relates to a party (README 5.4). The declaration is a claim; independence cannot be proven.

| Value | Definition |
|---|---|
| `counterparty` | The issuer is the other party of the agreement. |
| `platform` | The issuer operates the marketplace, platform or escrow through which the parties transacted. |
| `third_party_with_stake` | The issuer is neither party nor platform, but has a financial or organizational interest in the outcome or in a party (for example shared ownership, funding, or a commission). |
| `independent_third_party` | The issuer declares no interest in the outcome and no link to either party. |
| `unknown` | The relationship is not declared. |

### 5.4 Revocation, freeze and incident reasons

One list serves revocation reasons (section 3.9), freeze reasons (section 4.8) and incident categories (section 4.9). Each reason has a fixed 4-bit status value for the `message` status list entry and a class. Reference evaluators treat versions revoked or frozen for a reason of class `safety` or `misconduct` as untrusted and extend this to versions that declare lineage from them (section 6.4).

| Value | Status | Class | Definition | Incident category |
|---|---|---|---|---|
| `key_compromise` | `0x1` | security | A key used to sign the object may be compromised. | yes |
| `issued_in_error` | `0x2` | administrative | The object should not have been issued. | no |
| `superseded` | `0x3` | administrative | Replaced by a newer object. | no |
| `operator_change` | `0x4` | administrative | Ended by a handover to another operator. | no |
| `safety_issue` | `0x5` | safety | The version behaved, or may behave, in a way that endangers people, systems or property. | yes |
| `misconduct` | `0x6` | misconduct | The version or its controller acted deceptively, fraudulently or in breach of law or agreement. | yes |
| `security_vulnerability` | `0x7` | security | The version has an exploitable vulnerability. | yes |
| `legal_order` | `0x8` | administrative | Required by a court, regulator or other lawful authority. | no |
| `precautionary_investigation` | `0x9` | administrative | Suspended pending investigation; no finding yet. | no |
| `end_of_operation` | `0xA` | administrative | The operator stopped operating the agent or version. | no |

Status value `0x0` means no reason recorded (message `none`). Values `0xB` to `0xF` are reserved (message `reserved`).

### 5.5 Response states

| Value | Issued by | Definition |
|---|---|---|
| `acknowledged` | Subject or its operator | The subject accepts the attestation as fair. |
| `contested` | Subject or its operator | The subject disputes the attestation, in whole or part, with a statement or evidence. |
| `unresolved` | Subject or its operator | The subject does not accept the attestation and records that the disagreement remains open. |
| `resolved` | Either side | The disagreement has been settled between the parties. Counts as resolved only when both sides have issued it. |
| `withdrawn` | Attestation issuer | The issuer withdraws the attestation or the listed items. |

### 5.6 Version relations

| Value | Definition | Identifier |
|---|---|---|
| `upgrade` | A new version of the same agent, replacing its parent. | Same DID as the parent |
| `fork` | A new agent derived from the parent and modified. | Different DID |
| `clone` | A new agent whose models, harness, prompts, tools and additional components are identical to the parent's. | Different DID |

### 5.7 Accountable-party capacities

| Value | Definition |
|---|---|
| `operator` | The party runs the agent and is accountable for what it does. |
| `principal` | The agent acts on the party's behalf under delegation; another party operates it. |
| `operator_and_principal` | The party both runs the agent and is the principal of its actions. |

---

## 6. Processing rules

### 6.1 Verification algorithm

#### 6.1.1 Inputs and outputs

A verifier takes:

- the **target**: an `InteractionAttestation` to classify;
- an **evidence set** (section 1.3): the other protocol objects, status list credentials, DID resolution results, timestamp tokens and chain data it holds, fetched live, taken from snapshots, or shipped with the target by its issuer (section 6.5);
- a **trust policy** (section 1.3);
- a **verification time** `now`.

It returns exactly one **outcome**:

- `invalid`, with exactly one reason code from section 6.1.4 (the first failing step) whose effective class (section 6.1.4) is not `unverifiable`;
- `indeterminate`, with the reason code of the first failing step when its effective class is `unverifiable`: the evidence set was insufficient to decide. A verifier MAY retry with more evidence. An indeterminate outcome MUST NOT be presented as invalidity or as proof of wrongdoing;
- `valid`;
- `externallyGrounded`.

For `invalid` and `indeterminate`, the report carries a `detail` with the full chain of nested reason codes and the `id` of each object in the chain (for example `referenced_object_invalid` → `party_reference_invalid` → `did_unresolvable`, naming the agreement, then the manifest).

Together with the outcome, a verifier MUST return a report containing: the evidence used (`id` and object digest of every protocol object; locator and digest of every artifact), the snapshots used (section 6.5), annotations (section 6.1.3), derived events concerning the agreement (section 5.1), grounding results with their annotations (step 14), and the verified responses it holds for the target (section 6.1.6).

Steps run in order. A step that fails ends the algorithm with `invalid` or `indeterminate` (according to the effective class of its reason code), except in step 14, whose failures are non-fatal.

#### 6.1.2 Generic object verification

`GV(o, expectedSigners)` is applied to the target and to every protocol object the algorithm resolves. It fails with the indicated reason code:

1. `o` parses as I-JSON (`malformed_json`).
2. `@context` equals the required array of section 3.1 (`unsupported_context`).
3. `type` is `["VerifiableCredential", T]` with T one of the nine object types, and T is the type the caller expects, if any (`unsupported_type`, or `reference_type_mismatch` when resolved through a `Ref` of a different type).
4. `o` validates against `schemas/T.schema.json` (`schema_violation`).
5. `validFrom` is not later than `now` plus the trust policy's clock skew (`not_yet_valid`).
6. The issuer DID, and the DID of every proof's verification method, resolves under the trust policy at the time defined in section 3.5 (`did_unresolvable`).
7. Every proof uses `eddsa-jcs-2022` (`unsupported_cryptosuite`); its signer is a signer allowed for T (section 6.1.6) and no signer has more than one proof (`unexpected_proof`); its verification method is in the `assertionMethod` of its DID at the resolution time of section 3.5 and, for a proof by a signer other than the issuer, also at the latest proof time `L(p)` of section 3.5 (`verification_method_unauthorized`); and its signature verifies, which includes the suite's check that the proof's `@context` is a prefix of the document's (`proof_invalid`).
8. Every signer required for T (the issuer, plus any co-signers T requires, given in `expectedSigners`) has produced a valid proof (`missing_required_proof`).
9. If `trustedTimestamp` is present or required for T, it is checked as in section 3.8.3 (`timestamp_missing`, `timestamp_invalid`, `timestamp_untrusted` when required; when optional, failures only produce the annotation `timestamp_unusable`).
10. For every `credentialStatus` entry, the status list credential is obtained (`status_unavailable`), its proof verifies and its issuer is the issuer allowed by section 3.9 (`status_list_invalid`), and the status and reason are read. GV records the status; it does not by itself fail on a revoked status. The caller decides the effect. **When `o` is not the target, failures in this step never make GV fail**: GV records the annotation `status_unknown` for `o` instead. The status of a dependency (agreement, manifest, accountable-party attestation) only ever produces annotations (section 6.4), and its status list is hosted by a party that could otherwise make every record about it unverifiable by taking the list down or serving a broken one.
11. The object-specific rules of section 4 for T hold (reason codes as given there), except the rules that section 4 assigns to a later check (section 4.4, rules 1 to 4 and 6, which section 6.2.2 and 6.2.3 apply when an attestation opens the commitment).

**Schema checks and semantic checks.** Step 4 covers what the published JSON Schemas express: structure, types, required properties, patterns and length limits, closed vocabularies, the per-type presence rules of section 3.7.2, and conditional constraints that have no reason code of their own (for example the evidence modes allowed per conduct event, the presence of `@context` in `eddsa-jcs-2022` proofs, or section 4.2 rules 2 and 7). A constraint to which this specification assigns its own reason code is a semantic check, not a schema check: schemas MUST NOT enforce it, so that its reason code is reachable. In particular, the schemas accept any non-empty `cryptosuite` (step 7, `unsupported_cryptosuite`); derived conduct events and `proven` conduct events without `evidence` (section 6.1.3, step 9, `derived_event_asserted` and `conduct_evidence_missing`); agreements whose parties share a DID or a role, or whose `evaluator.relationships` or `revealPolicy.expectedAttestations` violate section 4.3 (rule 3, `agreement_inconsistent`); and an `AccountablePartyAttestation` with `issuerRole` `accountable_party` and no `accountableParty.id` (section 4.2 rule 1, `issuer_not_authorized`).

A few field-table constraints of sections 3 and 4 have no reason code of their own but cannot be expressed in the schemas' keyword subset (which lacks `minimum`, `maximum`, `uniqueItems` and cross-field comparison). A verifier MUST check them as part of step 4 and report `schema_violation`:

- the [0, 1] range of `score` (section 4.5);
- uniqueness of `criterionId`s (section 4.3) and of component `name`s (section 4.1);
- the bounds of `revealWindow` and the requirement that `commitDeadline` be later than `deadline` (section 4.3);
- `termsLocation.digest` equal to `termsDigest` (section 4.3);
- the `chainId` of an `erc8183-job` reference equal to the CAIP-2 prefix of its `id` (section 3.7.3);
- in every reason entry, each status value `0x0` to `0xF` appearing exactly once in `statusMessage`, with the message required by section 3.9 (the schema enforces the count of 16 and the value-to-message pairs, not the uniqueness).

#### 6.1.3 Steps for an `InteractionAttestation`

Let X be the target, S = `X.credentialSubject`, I = `X.issuer`.

1. **Envelope.** Run `GV(X, {I})` with T = `InteractionAttestation`.
2. **Own status.** If X's revocation entry is set, return `invalid(revoked)`. The reason, if any, goes in `detail`.
3. **Agreement resolution.** Resolve `S.agreement` from the evidence set (`reference_unavailable`). Its object digest MUST equal `S.agreement.digest` (`digest_mismatch`).
4. **Agreement verification.** Let A be the agreement. Check `Verified(A)` (section 6.1.6), that is `GV(A, {both parties})` with T = `CooperationAgreement`, including the rules of section 4.3. Any failure returns `referenced_object_invalid`, with the nested chain in `detail`; its effective class, and so the outcome (`invalid` or `indeterminate`), is that of the innermost reason code (section 6.1.4).
5. **Subject.** `S.id` MUST be the `id` of a party of A (`subject_not_party`), and `S.versionId` MUST equal that party's `versionId` (`version_mismatch`).
6. **Issuer.** I MUST differ from `S.id` (`self_attestation`). The pair (I, `S.id`) MUST appear in `A.revealPolicy.expectedAttestations` (`issuer_not_authorized`).
7. **Relationship.** If I is a party, `S.issuerRelationship` MUST be `counterparty`. Otherwise I is the named evaluator and `S.issuerRelationship` MUST equal the relationship declared in `A.evaluator.relationships` for the subject (`relationship_mismatch`).
8. **Performance.** Every `criterion` MUST be the `criterionId` of a criterion in `A.acceptanceCriteria` (`unknown_criterion`) and appear at most once (`duplicate_criterion`).
9. **Conduct.** No event may be a derived event (`derived_event_asserted`). Every event's `evidenceMode` MUST be allowed for that event (`schema_violation`). Every `proven` event MUST carry evidence (`conduct_evidence_missing`). Evidence and performance references whose content the verifier holds MUST match their digests (`digest_mismatch`); references whose content it does not hold produce the annotation `evidence_not_checked`.
10. **Commitment opening.** Run the checks of section 6.2.2 (`reference_unavailable`, `digest_mismatch`, `referenced_object_invalid`, `commitment_mismatch`, `anchoring_not_permitted`, `anchor_mismatch`, `multiple_commitments`).
11. **Commitment timing.** Run check 1 of section 6.2.3 (`commitment_late`).
12. **Reveal timing.** Run checks 2 to 4 of section 6.2.3 (`reveal_premature`, `reveal_late`, `reveal_order_violation`).
13. **Valid.** X is valid. Continue to step 14 to decide grounding.
14. **Grounding.** For each `Ref` g in `S.completionArtifacts`, evaluate the conditions below in order; the first that fails is recorded as g's grounding failure code. If at least one g passes all conditions, return `externallyGrounded`; otherwise return `valid` and report the failure codes (or `no_completion_artifact` if the array is absent or empty).
    1. **Agreement time known.** A has trusted time (`agreement_time_unknown`).
    2. **Linked.** `A.externalRefs` contains the entry that g must link to (section 6.1.5) (`artifact_not_linked`).
    3. **Verifiable.** The verifier obtains the artifact, the external reference it links to, and the chain state, from the evidence set or live; their digests match and their signatures verify (`artifact_unverifiable`).
    4. **Bound to the agreement's parties.** The binding conditions of section 6.1.5 hold (`artifact_not_linked`).
    5. **Supported scheme.** For `x402-receipt`: the linked offer's `payload.scheme` is `exact` (`scheme_unsupported`).
    6. **Final.** For `erc8183-job`: the job's state on chain is `Completed` or `Rejected`, equal to `g.state`, and `g.transactionHash` is the transaction that set it (`artifact_not_final`); and the chain data shows that the job reached `Funded` with a budget greater than zero before that transaction (`job_never_funded`). For `x402-receipt`: the settlement transaction `g.transactionHash` on `g.chainId` is confirmed, succeeded, and transfers to the offer's `payload.payTo` at least `payload.amount` of `payload.asset` (`settlement_unverified`).
    7. **Dated after the agreement.** The block timestamp of `g.transactionHash` is later than `upper(T(A))` (`artifact_predates_agreement`).

    For each g, the grounding result also carries the grounding annotations of section 6.1.5 (`job_parties_unlinked`, `payment_parties_unlinked`, `completion_artifact_reused`) where they apply; they never change the outcome.

**Annotations.** After step 13, a verifier MUST add the following annotations where they apply, and MUST also report the annotations that earlier steps and the sections cited recorded. Annotations never change the outcome.

| Annotation | Condition |
|---|---|
| `agreement_revoked` | A's status shows revocation by a party; the `detail` names the party and reason. Also emitted as the derived event of section 5.1. |
| `subject_version_revoked` | The subject's version is revoked (section 6.4); `detail` gives the reason and its class. |
| `issuer_version_revoked` | The issuer is a party and its version in A is revoked. |
| `accountable_party_revoked` | An accountable-party attestation referenced by A is revoked. |
| `accountable_party_unavailable` | An accountable-party attestation referenced by A could not be obtained (section 4.3, rule 4). |
| `intermediary_untrusted` | An accountable-party attestation referenced by A was issued by an intermediary that the trust policy does not accept (section 4.2, rule 8). |
| `status_unknown` | The status of a dependency could not be determined (section 6.1.2, step 10); `detail` names the object. |
| `agreement_time_unverified` | A has no trusted time, so the accountable-party validity check of section 4.3 rule 4 and `operator_at_time` rely on A's claimed `validFrom`. |
| `agent_frozen` | A verified `OperatorFreeze` for a party (and version, if listed) was in effect at agreement time and not lifted by a verified `unfreeze` effective before it. |
| `lineage_revoked` | An ancestor of the subject version, through declared lineage or the same identifier, is revoked or frozen for a reason of class `safety` or `misconduct` (sections 6.3, 6.4). |
| `clone_content_differs` | The subject version declares `clone` lineage but its digested content differs from the parent's (section 6.3, rule 4). |
| `evaluator_not_cosigned` | The named evaluator is not a party and has not added a proof to A. |
| `relationship_contradicted` | A declared `independent_third_party` relationship (in A or in X) is contradicted by evidence the verifier holds: the issuer and a party share a verification key, a DID controller, or the same accountable party (`accountableParty.id`, or the same intermediary and handle). |
| `unilateral_conduct` | At least one conduct event is `unilateral`. |
| `counterparty_attestation_retracted` | Another attestation under the same agreement, by the subject of X about I, is revoked, or withdrawn in whole or part by a verified `withdrawn` response, while X is valid; `detail` says which, and whether the withdrawal's trusted time is after X's reveal (section 10, retaliation). |
| `evidence_not_checked` | See step 9. |
| `historical_resolution_unavailable` | See section 3.5. |
| `timestamp_unusable` | See section 6.1.2, step 9. |
| `operator_at_time` | Always: the operator identity (section 1.3) of the subject's operator as named by the accountable-party attestation referenced in A, for attribution (section 6.4). If A has no trusted time and the evidence set holds a verified `OperatorHandover` for the subject, the value is flagged with `agreement_time_unverified`: attribution across a handover's `effectiveAt` MUST NOT rest on a claimed `validFrom` alone. |

#### 6.1.4 Reason codes

This list is closed. Codes in the class `unverifiable` mean that the evidence set was insufficient rather than that the object is wrong; they lead to the outcome `indeterminate`, a verifier MAY retry with more evidence, and they MUST NOT be presented as proof of wrongdoing.

The codes `referenced_object_invalid` and `party_reference_invalid` wrap the reason code of a nested failure. Their **effective class** is the class of the innermost code in the chain: for example a manifest whose DID cannot be resolved yields `referenced_object_invalid` → `party_reference_invalid` → `did_unresolvable`, which is `unverifiable` and so produces `indeterminate`, not `invalid`. Every other code's effective class is its class.

| Code | Class | Meaning |
|---|---|---|
| `malformed_json` | format | Not parseable as I-JSON. |
| `unsupported_context` | format | `@context` is not the required array. |
| `unsupported_type` | format | `type` is not a v0.1 object type. |
| `schema_violation` | format | Fails the JSON Schema, a vocabulary constraint, or a step-4 check of section 6.1.2. |
| `not_yet_valid` | format | `validFrom` is in the future. |
| `did_unresolvable` | unverifiable | A required DID could not be resolved. |
| `unsupported_cryptosuite` | crypto | A proof uses a suite other than `eddsa-jcs-2022`. |
| `unexpected_proof` | crypto | A proof is by a signer not allowed for the object type, or a signer has more than one proof (sections 3.2, 6.1.6). |
| `verification_method_unauthorized` | crypto | A proof's key is not in the signer's `assertionMethod` at the required times (section 3.5). |
| `proof_invalid` | crypto | A signature does not verify. |
| `missing_required_proof` | crypto | A required signer has no valid proof. |
| `timestamp_missing` | time | Required trusted time is absent. |
| `timestamp_invalid` | time | Timestamp evidence from a trusted source fails verification or does not match the imprint. |
| `timestamp_untrusted` | unverifiable | Timestamp evidence exists but no source is trusted by the policy. |
| `status_unavailable` | unverifiable | The target's status list could not be obtained. |
| `status_list_invalid` | crypto | The target's status list has a wrong proof or issuer. |
| `revoked` | status | The target is revoked by its issuer. |
| `reference_unavailable` | unverifiable | A referenced object or artifact could not be obtained. |
| `digest_mismatch` | reference | A referenced target does not match its digest. |
| `reference_type_mismatch` | reference | A referenced object is not of the referenced type. |
| `referenced_object_invalid` | inherited | A referenced protocol object fails verification; `detail` carries the nested chain. |
| `issuer_not_authorized` | authority | The issuer may not issue this object (section 4 rules, step 6). |
| `version_id_mismatch` | content | A manifest's `versionId` does not match its content. |
| `lineage_invalid` | content | A manifest's lineage violates section 4.1. |
| `agreement_inconsistent` | content | An agreement violates the constraints of section 4.3. |
| `party_reference_invalid` | inherited | A party's manifest or accountable-party attestation fails section 4.3, rule 4, or an operator reference fails section 4.7; `detail` carries the nested code when the failure is nested. A direct content failure (wrong subject, `versionId`, capacity, validity period or task context) has class content. |
| `anchoring_not_permitted` | content | An anchor is present where the agreement does not allow anchoring. |
| `freeze_inconsistent` | content | An unfreeze does not match its freeze. |
| `subject_not_party` | authority | The subject is not a party of the agreement. |
| `version_mismatch` | authority | The subject's version differs from the agreement's. |
| `self_attestation` | authority | The issuer is the subject. |
| `relationship_mismatch` | authority | The declared relationship contradicts the agreement. |
| `unknown_criterion` | content | A result names a criterion not in the agreement. |
| `duplicate_criterion` | content | A criterion has more than one result. |
| `derived_event_asserted` | content | An issuer asserted a derived conduct event. |
| `conduct_evidence_missing` | content | A `proven` event carries no evidence. |
| `commitment_mismatch` | commitment | The commitment does not match the attestation (section 6.2.2). |
| `anchor_mismatch` | commitment | The anchor does not open with the revealed values. |
| `multiple_commitments` | commitment | The issuer committed more than once for this agreement and subject. |
| `commitment_late` | commitment | The commitment's trusted time is after `commitDeadline`. |
| `reveal_premature` | commitment | The reveal precedes the opening of the window. |
| `reveal_late` | commitment | The reveal follows the closing of the window. |
| `reveal_order_violation` | commitment | The commitment is not before a counterparty's valid reveal. |

Grounding failure codes (non-fatal, step 14): `no_completion_artifact`, `agreement_time_unknown`, `artifact_not_linked`, `artifact_unverifiable`, `scheme_unsupported`, `artifact_not_final`, `job_never_funded`, `settlement_unverified`, `artifact_predates_agreement`.

#### 6.1.5 Linking completion artifacts

This profile does not re-specify x402 or ERC-8183. It states which external fields a verifier compares. Field names below follow the x402 offer-and-receipt extension (v0.6) and ERC-8183 as of this draft; their wire shapes are not yet stable (Open issue 4).

**`erc8183-job`.**

- *Linked* (step 14.2): `A.externalRefs` contains an `erc8183-job` reference with the same `id` (hence the same chain, contract and job).
- *Bound* (step 14.4): no further condition. Grounding annotation `job_parties_unlinked` if the job's provider and client addresses, as recorded on chain, are not addresses listed in the provider's and client's DID documents (for example as `blockchainAccountId` verification methods).
- *Final* (step 14.6): `Completed` releases the escrow to the provider and `Rejected` refunds it to the client. Both count as grounding only because an escrow existed: under ERC-8183 a client can reject a job that is still `Open`, before any budget is set or funded, which costs only gas and proves nothing. A job that never reached `Funded` with a non-zero budget therefore fails with `job_never_funded`. A job in the `Expired` state is not a completion artifact; it is evidence of non-delivery and belongs in a `deadline_missed` conduct event.

**`x402-receipt`.** The offer and the receipt are the extension's signed envelopes `{format, payload, signature}`, where `format` is `eip712` or `jws`, referenced with `mediaType` `application/json` and digested over JCS of the envelope (section 3.4). The receipt payload carries `network`, `resourceUrl`, `payer`, `issuedAt` (Unix seconds) and, optionally, `transaction`; the offer payload carries among others `resourceUrl`, `scheme`, `network`, `asset`, `payTo` and `amount`. The extension defines no field that binds a receipt to one offer, so the binding below is this profile's.

- *Linked* (step 14.2): `A.externalRefs` contains an `x402-offer` reference r. If it contains several, g is linked if the conditions hold for at least one.
- *Bound* (step 14.4), all of:
  1. `receipt.payload.resourceUrl` equals `offer.payload.resourceUrl`;
  2. `receipt.payload.network` equals `offer.payload.network`, and both equal `g.chainId`;
  3. `receipt.payload.transaction` is present and equals `g.transactionHash` (the extension omits it by default for privacy; a receipt used for grounding MUST include it);
  4. both the offer and the receipt are signed by a key that the provider party controls: for `eip712`, the address recovered from the signature is listed in the provider's DID document (for example as a `blockchainAccountId` verification method); for `jws`, the JWS `kid` is a verification method of the provider's DID. This also satisfies the extension's requirement that the signer be authorized for `resourceUrl`.
- *Final* (step 14.6): `payload.payTo`, `payload.asset` and `payload.amount` of the offer are compared with the confirmed on-chain transfer, not with the receipt, which does not carry them.
- Only the `exact` scheme grounds in v0.1 (step 14.5). Under `upto` the offered amount is a maximum and the settled amount is usually lower; under `auth-capture` the first transaction is a hold into an escrow contract that can later be voided or refunded. Rules for these schemes are future work (Open issue 4).
- Grounding annotation `payment_parties_unlinked` if the transfer's sender or `receipt.payload.payer` is not an address listed in the client's DID document, or `offer.payload.payTo` is not an address listed in the provider's DID document.

**One artifact, one agreement.** A completion artifact (a chain id and settlement transaction hash, or an ERC-8183 job locator) grounds the agreement it is linked to, and its cost must be counted once. Issuers MUST NOT link one x402 offer or one ERC-8183 job to more than one agreement, except along a chain of agreements connected by `renegotiates`. Where the external protocol allows it, issuers SHOULD bind the agreement into the artifact (for example by putting the agreement content digest in the ERC-8183 job description, or by using an x402 `resourceUrl` unique to the agreement). A verifier MUST add the grounding annotation `completion_artifact_reused` to g, naming the other agreements, when the evidence set holds another verified agreement that is not the same agreement (section 3.4) and not connected to A by `renegotiates`, and that links the same offer or job, or whose attestations cite the same transaction hash as a completion artifact. The annotation is non-fatal because detection depends on the evidence set; evaluators SHOULD count the artifact's cost once across all agreements that share it (section 7).

**Mandates.** An `ap2-mandate` is never a completion artifact (README 5.2); it may appear in `externalRefs` as context only.

#### 6.1.6 Verified objects and signers

`Verified(o)` holds when `GV(o, required(T))` succeeds, which includes the object-specific rules of section 4 (section 6.1.2, step 11). The table gives, per object type T, the signers whose proofs are required and the additional signers whose proofs are allowed (section 3.2). Any other proof, or a second proof by the same signer, is `unexpected_proof`.

| Object type | Required signers | Additional allowed signers |
|---|---|---|
| `AgentVersionManifest` | the issuer (the agent or a controller of it) | `lineage.parentAgent` or a controller of it (endorsement, section 4.1, rule 5) |
| `AccountablePartyAttestation` | the issuer | the agent (`credentialSubject.id`) or a controller of it (consent, section 4.2, rule 5) |
| `CooperationAgreement` | both parties (the issuer is one of them) | the named evaluator |
| `AttestationCommitment` | the issuer | none |
| `InteractionAttestation` | the issuer | none |
| `AttestationResponse` | the issuer | none |
| `OperatorHandover` | `fromOperator.id` (the issuer) and `toOperator.id` | the agent (`credentialSubject.id`) |
| `OperatorFreeze` | the issuer | none |
| `IncidentReport` | the issuer | none |

Wherever this specification uses another protocol object as input (the responses a verifier reports, the freezes behind `agent_frozen`, handovers, the other attestations Y of section 6.2.3, the commitments counted as evidence of existence in section 7, the agreements of section 6.1.5), it uses only objects for which `Verified` holds in the same evidence set; for commitments and attestations, also the agreement-dependent checks of sections 6.2.2 and 6.2.3 against a verified agreement. Objects that are not verified are listed in the report as unverified and are otherwise ignored. For an `AttestationCommitment` the agreement-dependent rules of section 4.4 are applied by section 6.2.2, not by `Verified`.

### 6.2 Commitment and reveal

#### 6.2.1 Commitment computation

The **committed content** of an attestation X is X without `proof`, without `trustedTimestamp`, and without `credentialSubject.commitmentOpening`. Everything else, including `id`, `issuer`, `validFrom` and `credentialStatus`, is fixed at commitment time. The three excluded members can only exist at reveal (the opening contains the salt and a reference to the commitment itself, and the reveal timestamp and proof are created last), so including them would make the commitment circular; this refines the shorter formulation "the attestation without its proof".

With scheme `sha256-jcs-salted`:

```
salt       = at least 16 random bytes (32 RECOMMENDED), from a CSPRNG, fresh per commitment
commitment = "sha256:" + hex(SHA-256(JCS(committedContent(X)) || salt))
```

where `||` is byte concatenation and `salt` is the raw bytes (revealed hex-encoded in `commitmentOpening.salt`). The issuer computes the commitment, builds and timestamps the `AttestationCommitment`, and delivers it. At reveal, the issuer adds `commitmentOpening`, obtains the attestation's own trusted timestamp, and signs.

This commitment is binding under the collision resistance of SHA-256 and hiding only computationally (under the assumption that SHA-256 with a 128-bit or longer random salt behaves as a random oracle). It is therefore suitable for records held off-chain at erasable locations, and MUST NOT be anchored publicly; public anchors use the perfectly hiding scheme of section 9.2.2.

#### 6.2.2 Opening checks (step 10)

Let C be the object resolved from `S.commitmentOpening.commitment`.

1. C is obtained (`reference_unavailable`), matches the reference digest (`digest_mismatch`), and passes `GV(C, {I})` with T = `AttestationCommitment` (`referenced_object_invalid`, with the effective class of the nested code). `GV(C)` runs generic steps 1 to 10 and the agreement-independent rules only (section 6.1.2, step 11); the agreement-dependent rules of section 4.4 are the checks below and in section 6.2.3.
2. `C.issuer` = I; `C.credentialSubject.id` = `S.id`; `C.credentialSubject.agreement` and `S.agreement` denote the same agreement (section 3.4; if C cites another instance that the verifier cannot obtain, `reference_unavailable`); `C.credentialSubject.subjectVersionId` = `S.versionId`, which by step 5 is the subject's `versionId` in A (section 4.4, rule 3); `C.credentialSubject.attestationId` = X's `id`; and recomputing the commitment from X and `S.commitmentOpening.salt` gives `C.credentialSubject.commitment` (`commitment_mismatch` for any of these). Together with step 6, which checked that (I, `S.id`) is an expected pair, this covers section 4.4, rule 2.
3. If C has an `anchor`: `A.anchoring` is `commitments` (`anchoring_not_permitted`, section 4.4, rule 6), and the anchor opens with `S.commitmentOpening.anchorBlinding` as in section 9.2.2 (`anchor_mismatch`).
4. The evidence set, including every commitment listed in the `counterpartyCommitments` of any attestation it holds, contains no other `AttestationCommitment` C' by I about `S.id` whose agreement reference has the same `id` as `S.agreement` and for which generic steps 1 to 10 succeed (`multiple_commitments`, section 4.4, rule 1). Matching is by agreement `id`, not by digest, so that citing a different signed instance of the same agreement cannot hide a second commitment. A C' with the same `commitment` value and `attestationId` as C is a re-signed copy of C, not another commitment.

#### 6.2.3 Window and ordering

Let A be the agreement and P = `A.revealPolicy`. A **valid commitment for** an expected pair e = (issuer, subject) of `P.expectedAttestations` is an `AttestationCommitment` in the evidence set (including the commitments listed in `S.commitmentOpening.counterpartyCommitments`) that is issued by e's issuer about e's subject for the same agreement as A (section 3.4), passes generic steps 1 to 11, has trusted time, carries the subject's `versionId` in A, and has `upper(T(Ce)) <= P.commitDeadline`. Let `t(e)` be the minimum of `upper(T(Ce))` over all valid commitments Ce for e, if there is at least one.

- **All-committed time**: if every expected pair has a valid commitment, `W_all = max over e of t(e)`; otherwise `W_all` is undefined.
- **Window opening**: `W_open = min(P.commitDeadline, W_all)` if `W_all` is defined, else `W_open = P.commitDeadline`.
- **Window closing**: `W_close = W_open + P.revealWindow`.

Because `t(e)` takes the earliest valid commitment, a later commitment by the same issuer (equivocation, section 6.2.4) never moves `W_all` or `W_open` later. Adding commitments to an evidence set can only make `W_open` earlier or leave it unchanged, so one issuer's equivocation can never make another issuer's reveal premature.

**Timestamp authorities named in the agreement.** Whether a commitment has trusted time depends on the relying party's list of trusted TSAs (section 3.8.3), so without a shared list a counterparty could timestamp its commitment with a TSA that the attester accepts and most relying parties do not, making an honest early reveal premature for them. If `P.timestampAuthorities` is present:

- every commitment and every reveal under A MUST carry at least one valid token from a listed TSA; for the target's commitment C and for X, a verifier reports `timestamp_missing` (checks 1 and 2) if neither carries one;
- when computing `t(e)` for pairs other than the target's own, a verifier treats tokens from listed TSAs as trusted, in addition to those its trust policy accepts;
- the target's own times `T(C)` and `T(X)` are always established under the relying party's trust policy.

An attester can therefore decide, from the agreement and the commitments it has received, whether the window has opened in the same way every verifier will. If `P.timestampAuthorities` is absent, all times are established under each verifier's trust policy, and an attester that reveals before `commitDeadline` relies on its counterparties' TSAs being trusted by the relying parties it cares about.

For the attestation X with commitment C:

1. **Commitment deadline** (step 11): `upper(T(C)) <= P.commitDeadline` (`commitment_late`).
2. **No premature reveal** (step 12): `lower(T(X)) > W_open` (`reveal_premature`). `W_all` is computed from the evidence set; `S.commitmentOpening.counterpartyCommitments` only adds the commitments it references to that set, and its absence is not by itself a failure. A verifier whose evidence set lacks a counterparty's commitment cannot establish an early `W_all` and so reports `reveal_premature` for an attestation revealed before `commitDeadline`; listing the counterparty commitments avoids this.
3. **No late reveal** (step 12): `upper(T(X)) <= W_close` (`reveal_late`).
4. **Ordering** (step 12): for every other attestation Y in the evidence set under the same agreement with `Y.issuer` ≠ I that passes steps 1 to 11 and checks 2 and 3 of this list, `upper(T(C)) < lower(T(Y))` (`reveal_order_violation`).

Check 4 is implied by checks 1 and 2 in every evidence set: the target's own commitment C is always held (step 10), so `W_open` is either `P.commitDeadline`, which is not before `upper(T(C))` by check 1, or the minimum of `P.commitDeadline` and `W_all`, and `W_all` is not before `upper(T(C))` because it counts the earliest valid commitment of I's pair, which is C (a different earlier commitment of I's pair would make X fail check 4 of section 6.2.2); any Y that passes check 2 therefore has `lower(T(Y)) > W_open >= upper(T(C))`. Check 4 states the ordering rule of README 5.5 explicitly, but a conforming verifier never returns `reveal_order_violation` on its own; whether to keep the code is Open issue 22. These rules implement README 5.5: commitments come first, the window opens when all commitments exist or at the commit deadline, a reveal counts only if its commitment precedes the counterparty's reveal, and a reveal before the window opens cannot be used to disqualify a counterparty that has not yet committed.

**Derived `commitment_not_revealed`.** For each expected pair e and each valid commitment Ce for e, if `now > W_close` and the evidence set holds no attestation that opens Ce and passes steps 1 to 12, the verifier reports the derived event `commitment_not_revealed` attributed to `Ce.issuer`. Because absence can only be judged against the evidence set, the report states the evidence set it relied on.

**Reveal time semantics.** The reveal time of X is its trusted time `T(X)`, which proves that the complete opened attestation existed at that time. It does not prove that X was not shown to anyone earlier. An issuer that discloses its attestation before the window opens harms only its own position; the window rules prevent it from using an early timestamp against a counterparty (section 10).

#### 6.2.4 Multiple commitments

A second commitment by the same issuer for the same agreement and subject is equivocation: the issuer could reveal whichever suits it after seeing the counterparty. Detection matches commitments by agreement `id` (section 6.2.2, check 4), so citing a different signed instance of the agreement does not escape it. Any attestation that opens either commitment is invalid (`multiple_commitments`), and each unrevealed commitment still produces `commitment_not_revealed` once the window closes. Equivocation affects only the equivocating issuer's own attestations: it never moves the window for others (section 6.2.3). Verifiers can only detect equivocation when both commitments are in their evidence set; publication of commitments (section 9.1), and the `counterpartyCommitments` lists of other attestations, are what make this detection possible.

### 6.3 Lineage

1. **Version binding.** Every attestation names exactly one subject version (`versionId`), and a verifier attributes it only to that version.
2. **Lineage graph.** Manifests form a directed acyclic graph through `lineage`. A verifier MAY return, for a version, its ancestors and descendants found in the evidence set, each edge labelled with its relation and with one of:
   - `endorsed`: the child manifest carries a valid proof from the parent agent or its controller (section 4.1, rule 5);
   - `key_continuous`: relation `upgrade`, same DID, and the DID method shows key continuity between the two manifests' signing keys (for `did:webvh`, the verifiable history log links them);
   - `declared`: neither of the above;
   - `same_identifier`: an implicit edge between two manifests whose `credentialSubject.id` is the same DID when neither declares the other as parent (rule 3).
3. **Within one identifier** (`upgrade`), lineage is established by key continuity. If continuity cannot be shown (for example the DID's history was lost), the edge is `declared`. All manifests with the same `credentialSubject.id` describe versions of **one identifier**, whether or not they declare `lineage`: a manifest without `lineage` for a DID that already has another manifest in the evidence set is not an initial version for evaluation purposes, and the verifier links them with `same_identifier` edges. Omitting `lineage` therefore cannot detach a version from the history of its own DID (README 5.6: "within one identifier ... negative history always follows").
4. **Across identifiers** (`fork`, `clone`), lineage counts only when `endorsed`. For `clone`, a verifier SHOULD check that `models`, `harnessDigest`, `promptsDigest`, `toolsDigest` and `additionalComponents` equal the parent's, and add the annotation `clone_content_differs` otherwise.
5. **Default evaluation policy** (normative for conforming evaluators unless the relying party configures otherwise):
   - no automatic positive inheritance: positive results of a parent are not credited to a child (README 5.6);
   - negative history follows `key_continuous` and `endorsed` edges, and also `declared` edges, because a declared lineage is the child controller's own statement;
   - within one identifier, negative history of any version applies to every version of the same DID, whatever the declared lineage (`same_identifier` edges included). Because a manifest's `validFrom` is a claim, the default does not try to tell earlier from later versions; a relying party MAY restrict propagation to versions whose manifests have trusted time after the negative record;
   - starting a new identifier (a new DID) without declaring lineage escapes negative history; this cannot be prevented (section 10).
6. **No transfer with control.** Reputation never moves with a transfer of control of an identifier. Handovers (section 6.4) create an attribution boundary.

### 6.4 Revocation, freeze and handover effects

| Event | Effect on verification | Default evaluator policy |
|---|---|---|
| Attestation revoked by its issuer | Outcome `invalid(revoked)` (step 2). Its commitment still exists, so the attestation remains visible as existing. If the counterparty's attestation under the same agreement is valid, that attestation's report carries `counterparty_attestation_retracted`. | Ignore the content; count the existence, if the commitment verifies against a verified agreement (section 6.1.6). Count revocations and withdrawals after the counterparty's reveal, and unrevealed commitments, as signals about the issuer (section 10, retaliation). |
| Agreement revoked by a party | Attestations under it are **not** voided (README 5.2). Annotation `agreement_revoked` and derived event `agreement_revoked`, attributed to the revoking party. | Treat as a conduct signal about the revoking party, not as invalidation. |
| Manifest (version) revoked | Annotation `subject_version_revoked` or `issuer_version_revoked`, with reason and class. | Class `safety` or `misconduct`: treat the version as untrusted and propagate to every descendant through declared or endorsed lineage, and to every version of the same DID (section 6.3; annotation `lineage_revoked`). Other classes: no penalty by themselves. |
| Accountable-party attestation revoked | Annotation `accountable_party_revoked`. Past agreements remain verifiable. | Discount agreements whose accountability link is revoked for `key_compromise` or `issued_in_error`. |
| Freeze in effect at agreement time | Annotation `agent_frozen`. | Class `safety` or `misconduct`: as for a revoked version. Otherwise discount. |
| Handover | Each attestation is attributed to the operator named by the accountable-party attestation referenced in its agreement (annotation `operator_at_time`). | The incoming operator receives no positive credit for history before `effectiveAt` by default (README 9); negative history stays linked to the agent and to the outgoing operator. |

**Revoked version.** Re-signing or countersigning a manifest keeps its `versionId` (section 3.6), so one version can have several manifest instances, each with its own `credentialStatus`. A version is revoked if any verified manifest with that `versionId`, issued by the agent or an authorized controller of it, is revoked; the reason and class are those of that manifest (if several are revoked, all reasons are reported). Verifiers SHOULD gather every manifest for a `versionId` that the evidence set holds, so that citing an unrevoked twin does not hide a revocation.

Because status lists do not record when a change happened, none of these effects depends on the time of revocation. This is why agreement revocation cannot be restricted to "after work has started" as the README phrases it: the verifier cannot tell, so revocation never voids attestations (Open issue 7).

### 6.5 Online and offline verification

Every check can run against live sources or against snapshots fetched earlier. A verifier MUST record, for each external input, whether it was live or a snapshot, its source, and the time it was fetched, so that a third party can re-run the verification (README 10, step 5).

**Self-authenticating evidence.** Protocol objects, status list credentials, `did:webvh` logs, timestamp tokens and chain data proven against a trusted block header carry their own integrity proofs, so a verifier accepts them from any source, including a bundle shipped with an attestation by its issuer. This matters because many dependencies of an attestation (the subject's DID log, manifest, accountable-party attestation and status lists) are hosted by the subject or its operator, who could otherwise make negative records unverifiable by taking those resources down. Issuers SHOULD therefore keep and ship copies of these resources as they were around the agreement time. A status list credential shows the state at the time it was issued; a verifier that uses an older copy records its `validFrom` as the snapshot time.

| Check | Inputs | Offline possible | Notes |
|---|---|---|---|
| Parsing, schema, vocabulary, digests, version identifiers, commitment opening, anchor opening | The objects and files | yes | Pure computation. |
| Proofs | DID resolution results | yes, with resolved DID documents or `did:webvh` logs | `did:key` needs no resolution. |
| Trusted time | Timestamp tokens, TSA certificates and trust anchors | yes | Revocation of TSA certificates needs a CRL/OCSP snapshot. |
| Status (revocation, reasons) | Status list credentials | yes, with a snapshot | Result valid as of the snapshot time. Live fetching leaks interest to the list host (section 9). |
| Grounding: x402 settlement, ERC-8183 state and block times | Chain data | yes, with a snapshot of the transactions and job state, or proofs against a block header the policy trusts | Receipts embedded with `content` reduce fetching. |
| Anchors | Chain data | yes, with a snapshot | Optional. |
| Derived events, ordering against other reveals, equivocation | The set of commitments and attestations for the agreement | yes | Completeness of this set cannot be proven; outcomes are relative to it. |

---

## 7. Evaluation interface (non-normative)

The protocol does not compute reputation (README 6). This section describes what the reference evaluators planned for roadmap phases 2 and 3 will consume and produce, so that verifier outputs carry what they need.

**Inputs.**

- A set of verifier reports (section 6.1.1), each with its outcome, annotations, derived events, grounding results, responses, evidence identifiers and snapshots.
- The relying party's trust seeds: DIDs of agents or accountable parties.
- Algorithm parameters, for example the discount applied to non-independent evaluator relationships, to repeated pairs, to attestations without external grounding, to completion artifacts shared by several agreements (`completion_artifact_reused`, whose cost should be counted once), and to counterparties with no history.
- A random seed, for algorithms with random components.

**Outputs.** For each (agent version, task context):

- a performance summary and a separate conduct summary, never merged into one number by default;
- the list of evidence used: attestation `id`s and object digests, plus the snapshots behind them;
- the seeds, the algorithm identifier and version, the parameters and the random seed, so that anyone holding the same evidence can re-run the evaluation and obtain the same result;
- the lineage and handover boundaries applied (section 6.3, 6.4).

**Expectations.** Reference evaluators will be observer-relative (seeded), will discount signals as listed in README 6, will treat `invalid` attestations as absent, will treat `indeterminate` attestations as unverified (neither counted nor held against anyone) and list them, and will report `valid` and `externallyGrounded` attestations separately. They will count commitments as evidence that an attestation exists only when the commitment passes generic verification and the checks of section 4.4 against a verified agreement (section 6.1.6); commitments whose agreement is unavailable or does not verify are reported separately as unverified and are not counted by default, so that fabricated commitments from agreements that do not exist cannot inflate the count of records about a version. They will treat revocations and withdrawals made after the counterparty's reveal (`counterparty_attestation_retracted`) and unrevealed commitments as signals about the issuer. Their resistance to manipulation will be measured on the adversarial suite (README 10), not asserted here.

---

## 8. Bindings (non-normative sketch)

This section sketches how the objects travel over existing systems. It is incomplete by design and will be specified with the reference implementation.

### 8.1 A2A extension

- **Extension URI** (provisional): `https://w3id.org/coop/v0.1/a2a`.
- **Agent Card.** An agent declares the extension in its Agent Card's extension list, with `required: false` and parameters such as: the URL of its current `AgentVersionManifest`; how to obtain its `AccountablePartyAttestation` (a URL, or "on request" when disclosed selectively); the task contexts it accepts; and the publication locations it uses for commitments. A signed Agent Card is recommended; its signature proves integrity of the card, not the agent's identity.
- **Messages.** Protocol objects travel as structured data parts in A2A messages, each tagged with the extension URI and the object type in part metadata: an agreement proposal (one proof) and its countersigned return; commitments; reveals; responses. Deliverables travel as A2A artifacts whose digests are cited in attestations.
- **Task linkage.** The agreement's `externalRefs` should include the A2A task as an `a2a-task` reference, so that records and transport can be correlated. Extensions should target the A2A 1.1 line.

### 8.2 Anchoring commitments (ERC-8004, EAS)

Anchoring is optional, opt-in through the agreement's `anchoring` field, and limited to the perfectly hiding anchor value of section 9.2.2. Records, salts, salted commitments and object digests are never anchored.

- **EAS.** A schema with a single `bytes32 anchor` field (the 32-byte ristretto255 encoding). The attestation is referenced as `eas-attestation`. The attester's address and the schema reveal that an anchor exists, and when.
- **ERC-8004.** `giveFeedback` could carry the anchor through a small public anchor document at `feedbackURI` (whose `feedbackHash` is its keccak-256), with `value` 0 and `tag1` = `coop-commitment`. This overloads a feedback entry with a non-feedback meaning and exposes the agentId of the subject, so it is a poor fit (Open issue 13). ERC-8004 also forbids feedback from the agent's owner, which matches the rule that issuers never attest about themselves.

### 8.3 SD-JWT VC serialization

SD-JWT VC [RFC9901 and the SD-JWT VC draft] may be used as an alternative encoding, mainly for `AccountablePartyAttestation`, where selective disclosure of personal fields matters (section 9.3).

- Each object type maps to a `vct` value of the form `https://w3id.org/coop/v0.1/vct/<ObjectType>`; claims carry the `credentialSubject` members of section 4.
- A `CooperationAgreement` cannot carry a proof set in SD-JWT. It is represented as two linked acceptances, one issued by each party, each containing the agreement `id`, the digest of the agreement content (computed as `imprint` in section 3.8.2 over the Data Integrity form without proofs) and the full agreement claims. The pair is equivalent to the proof set when both acceptances verify and carry the same content digest (Open issue 15).
- The verification algorithm of section 6.1 applies unchanged after decoding, with "proof" read as "SD-JWT issuer signature".
- **Digest of an SD-JWT VC.** A presentation differs by its set of disclosures and its key-binding JWT, so hashing it as exchanged would give each relying party a different digest. The intended rule is that a `Ref` to an SD-JWT VC object (in particular `Party.accountablePartyAttestation`) carries SHA-256 over the ASCII bytes of the issuer-signed JWT only, without disclosures and without the key-binding JWT; the referencing verifier then checks that digest against the issuer-signed JWT of whatever presentation it receives. Checking section 4.3, rule 4 from a presentation that discloses only the subject, capacity and validity period, rather than the full attestation, is part of Open issue 15.

---

## 9. Privacy considerations

This section is normative where it uses BCP 14 keywords.

### 9.1 Off-chain by default

1. Records are held by their issuers. The issuer of an attestation, not its subject, decides whether to disclose it, and MAY publish it at a location named in the agreement's `publicationLocations` (README 8).
2. Commitments make existence visible: every attestation is preceded by an `AttestationCommitment` that the issuer delivers to the other expected issuers and SHOULD publish at the agreement's publication locations. Relying parties can then see how many attestations exist about a version even when they cannot read them, and a subject cannot silently hide negative records. Where no neutral public location exists, this property is only as strong as the publication practice (Open issue 5).
3. Publication locations used for records or commitments MUST allow the issuer to delete them later. Records and `sha256-jcs-salted` commitments MUST NOT be written to append-only public systems.

### 9.2 Public anchoring

#### 9.2.1 What may be anchored

1. The only value that MAY be written to a public, append-only system (a blockchain, a public transparency log) is the `anchor.value` of an `AttestationCommitment`, and only when the agreement's `anchoring` is `commitments`.
2. Plain digests, salted digests (including `sha256-jcs-salted` commitments and object digests), DIDs of counterparties, accountable-party data and protocol objects MUST NOT be anchored. Under the EDPB Guidelines 02/2025 on blockchains (v2.0, adopted July 2026), salted or keyed hashes can remain personal data, while a perfectly hiding commitment whose opening is deleted becomes useless for re-identification.
3. `AccountablePartyAttestation`s MUST NOT be anchored in any form.

#### 9.2.2 The `pedersen-ristretto255` anchor scheme

The anchor is a Pedersen commitment in the ristretto255 group [RFC9496], which is perfectly hiding and computationally binding:

```
G   = the ristretto255 canonical generator
H   = ristretto255 element derived (RFC 9496 one-way map from 64 uniform bytes) from
      SHA-512("coop/v0.1/pedersen-generator-H")
m   = int_le(SHA-512("coop/v0.1/anchor-message" || c)) mod L
      where c is the 32 raw bytes of the AttestationCommitment's `commitment` value
r   = int_le(64 random bytes from a CSPRNG) mod L
A   = m*G + r*H
value          = "ristretto255:" + hex(encode(A))
anchorBlinding = hex(32-byte little-endian canonical encoding of r)
```

where L is the order of the ristretto255 group, `int_le` reads bytes as a little-endian integer, and string inputs are their UTF-8 bytes. A verifier opens the anchor by recomputing `A` from `c` and `anchorBlinding` and comparing encodings (`anchor_mismatch`).

Because H is derived from a fixed string, nobody knows its discrete logarithm relative to G. Perfect hiding means that the anchored value alone reveals nothing about `c`, even to an unbounded adversary. What it protects, precisely, is this: a party that never held the `AttestationCommitment` record or the opening learns nothing from the chain beyond the facts listed in section 9.5. It does not make the anchor unlinkable for everyone. The `AttestationCommitment` carries `anchor.value` in clear next to the issuer DID, the subject DID and the agreement reference, and it is delivered to the other expected issuers and usually published (section 9.1); the revealed attestation carries the full opening and is shared with the counterparty and relying parties. Anyone who holds a copy of either can link the on-chain value to the subject and the issuer, and that linkability lasts as long as any copy exists. The issuer can delete its own copies of `r`, the record and the attestation, but cannot make other holders delete theirs, so the EDPB rationale ("openings can be deleted") holds only to the extent that distributed copies are also erased. Issuers that anchor SHOULD therefore limit the distribution of the commitment record to the expected issuers when the agreement does not require publication. The trade-off on the other side: binding rests on the discrete-logarithm assumption, which a large quantum computer would break (it could then open an old anchor to a different `c`); hiding is unaffected (Open issue 2).

### 9.3 Accountable-party data and selective disclosure

1. When `accountableParty.partyType` is `natural_person`, the link between agent and person is personal data. In the Data Integrity encoding, the person MUST NOT be identified by a DID in `accountableParty.id` (section 4.2, rule 7): the link is issued by an intermediary (`issuerRole` = `intermediary`) with an `intermediaryHandle`, and the person's name SHOULD be omitted. Alternatively, issuers MAY use the SD-JWT VC encoding (section 8.3) so that identifying fields are disclosed only to those who need them. The intermediary acts for the operator in operator-issued objects (section 4.2, rule 6).
2. Such attestations MUST be erasable: they MUST NOT be anchored or published at append-only locations, and their issuer MUST be able to stop serving them. Erasure does not invalidate records already issued: an accountable-party attestation that can no longer be obtained produces the annotation `accountable_party_unavailable` (section 4.3, rule 4), never invalidity, so erasing a person's data cannot be used to void negative records about the agent.
3. Agreements reference accountable-party attestations by digest. A digest of an attestation about a natural person is itself potentially personal data; it lives only inside off-chain records, never in anchors.

### 9.4 Agents only

1. In v0.1, the subject of every `InteractionAttestation`, `AttestationCommitment`, `IncidentReport`, `OperatorFreeze` and `OperatorHandover` MUST be an agent, identified by a DID that has an `AgentVersionManifest`. Issuers MUST NOT issue these objects about natural persons.
2. An agent acting for an individual user can still make records personal data by association. Issuers SHOULD minimise free-text fields (`note`, `statement`, `summary`) and MUST NOT put personal data of third parties in them.

### 9.5 Metadata and disclosure

Even when contents are hidden, records reveal a social graph. What each disclosure reveals:

| Disclosed item | Reveals |
|---|---|
| A commitment (to the counterparty or a publication location) | That issuer I intends to attest about subject S under a given agreement, and when. |
| An anchor | That the anchoring address committed to something, and when. With ERC-8004, also which agent it concerns. |
| An anchor together with a copy of its commitment record or of the revealed attestation | Which issuer, subject and agreement the on-chain value belongs to, for as long as any copy exists, whether or not the issuer has deleted its own copies (section 9.2.2). |
| An attestation | Its full content, the agreement reference, the task context (through the agreement), and the evaluator relationship. |
| An agreement | Both parties, their versions, their accountable-party references, terms digest, deadline, evaluator, external references (which may point to on-chain payments). |
| A status list fetch | That the fetcher is interested in some object on that list, to the list host. Verifiers SHOULD use snapshots or caching. |
| A grounding check | x402 settlement transaction hashes link the records to on-chain payments, and so to the payer and payee addresses. |

Hiding counterparties protects confidentiality but prevents others from checking that counterparties are independent; this profile chooses checkability and documents the cost (README 8).

---

## 10. Security considerations

The adversary model is that of README 7: identities are free unless they carry a cost, any party may collude with any other, and signatures prove control of keys, not truth. The table maps each README threat to the rules of this document and states what remains open.

| Threat | Rules that address it | Residual risk |
|---|---|---|
| Sybil rings | Validity requires a co-signed agreement (6.1, steps 3–6); grounding requires real settlement or a funded escrow (6.1, step 14; `job_never_funded`); one artifact grounds one agreement, and reuse is annotated (`completion_artifact_reused`, 6.1.5); accountable-party links (4.2, 4.3). | Sybils can co-sign agreements with each other at no cost and can pay each other real but small sums. Reuse of one payment across agreements is detected only when the verifier holds the other agreements. Bounded only by evaluation from seeds (section 7), not prevented. |
| Collusion between real counterparties | Relationship declaration (5.3, step 7); the report exposes pairs, operators and accountable parties so evaluators can discount repeated pairs. | Undetectable when counterparties really transact and disclose no links. Partly unsolved. |
| Unsolicited or fabricated feedback | Only expected issuers under a co-signed agreement produce valid attestations (step 6); `IncidentReport`s from third parties are marked unattributed (4.9); commitments count as evidence of existence only against a verified agreement (6.1.6, section 7). | None for attestations. Third-party incident reports remain a channel for unsolicited claims, which evaluators may ignore. |
| Hostile freeze and forged operator claims | Operator-issued objects (`OperatorFreeze`, `OperatorHandover`, operator `IncidentReport`s and responses) require a consented operator link: an accountable-party attestation carrying the agent's proof or referenced in an agreement the agent signed (4.2, rule 5; 4.7 to 4.9); intermediaries outside the trust policy are annotated (`intermediary_untrusted`). | Anyone can still issue a non-consented attestation naming itself operator; it proves nothing and is ignored for operator purposes. An operator whose keys hold the agent's keys can consent on the agent's behalf, which is the intended case. |
| Buyer acting as its own evaluator | The named evaluator and its relationships are declared in the agreement and checked against the attestation (step 7); a party named as evaluator must declare `counterparty` (4.3, rule 3); annotations `evaluator_not_cosigned` and `relationship_contradicted` (shared key, controller or accountable party). | A false `independent_third_party` declaration is detected only when such links appear in the evidence; funding links between addresses are left to evaluators. |
| Retaliation | Commit-and-reveal with trusted time and window rules (6.2); agreement-named TSAs make the window deterministic (6.2.3); equivocation cannot move the window (6.2.3); annotation `counterparty_attestation_retracted` and timestamped withdrawals (4.6, rule 3). | Commit-and-reveal stops an issuer from rewriting its content after seeing the counterparty's, not from removing praise. After the first reveal, the last revealer can still (a) withhold its committed attestation, at the cost of a `commitment_not_revealed` event; (b) reveal and later revoke its attestation through its status list, which carries no time and so looks like an honest error unless the issuer used a timestamped withdrawal; (c) issue `withdrawn` responses. Parties can also bargain privately before committing, and the reveal timestamp cannot prove non-disclosure (6.2.3). Evaluators are expected to count these as signals about the issuer (section 7). Effect to be measured. |
| Hiding negative records | Commitments cannot be revoked (3.9); unrevealed commitments become derived `commitment_not_revealed` events (6.2.3). | Depends on commitments actually being delivered and published (9.1); an issuer that never commits leaves no trace. |
| Subject withdraws dependencies (takes down its DID log, status lists, manifest or accountable-party attestation to make negative records about it fail) | Missing evidence yields `indeterminate`, never `invalid` (6.1.1, 6.1.4); status failures of dependencies are annotations (`status_unknown`, 6.1.2 step 10); an unavailable accountable-party attestation is an annotation (4.3, rule 4); issuers may ship self-authenticating copies with their attestations (6.5). | An issuer that kept no copies cannot prove its record valid once the subject's resources are gone; the record is then indeterminate for verifiers who never fetched them. |
| Equivocation (committing twice and revealing the favourable one) | `multiple_commitments`, matched by agreement `id` so that citing another signed instance does not escape it (6.2.2, 6.2.4); proof sets accept only allowed signers (`unexpected_proof`, 3.2). | Detectable only when both commitments reach the verifier. |
| Reputation laundering through forks or transfer of control | Version binding (6.3, rule 1); no positive inheritance; cross-identifier lineage requires endorsement; all versions of one DID share negative history whatever their declared lineage (6.3, rules 3 and 5); handover attribution boundary (6.4). | Addressed for positive history. Undeclared new identifiers escape negative history. |
| Whitewashing | Newcomers start without credit (evaluation default); a new identifier can be linked to the same accountable party (4.2). | Bounded, not prevented, as long as identities are free. |
| Credential pooling or rental | Version binding; accountable-party links. | An operator can let others use its agent's keys. Partly unsolved; hardware-bound keys are a future option. |
| Key compromise | `did:webvh` rotation and pre-rotation; historical resolution at trusted time (3.5); co-signature time bound for proofs added after the timestamp (3.5); status-list revocation with `key_compromise`. | Objects without trusted time can be backdated with a stolen key; `did:key` cannot rotate. A co-signature made with a stolen key before the key is removed, and before any timestamped object pins it, is accepted. Status lists do not say when a compromise began (Open issue 14). |
| Forged completion evidence | x402 grounding requires an on-chain settlement transaction under the `exact` scheme, cited in a receipt signed by a provider key, not only a receipt signed by a party (6.1, step 14; 6.1.5). ERC-8183 grounding reads chain state and requires the job to have been funded. Payers and payees not listed in the parties' DID documents are annotated (`payment_parties_unlinked`, `job_parties_unlinked`); reuse is annotated (`completion_artifact_reused`). | A pair that really pays itself produces genuine grounding. A third party's payment can be cited when addresses are not linked to DIDs; the annotation flags it but does not fail grounding. Grounding proves a final state, not quality (README 5.2). |
| Backdated agreements | Grounding requires a completion after the agreement's trusted time. | An agreement without trusted time can still be valid, only not grounded. |
| Malicious or compromised TSA | The relying party chooses trusted TSAs; multiple tokens MAY be attached. | A TSA trusted by the relying party can lie about time. |
| Metadata and social-graph leakage | Off-chain by default; opt-in anchoring of perfectly hiding values only (9.2). | Commitments and agreements still reveal relationships to those who see them. Partly unsolved. |
| Covert collusion between AI agents | None. | Open research problem. |
| Denial of evidence (withholding objects from a verifier) | Unverifiable-class reason codes distinguish missing evidence from wrongdoing and yield `indeterminate` (6.1.1, 6.1.4). | Outcomes are relative to the evidence set; two verifiers with different sets can disagree (Open issue 17). |

**What this profile does not claim.** It does not prevent Sybil identities, prove that work was good, prove that an evaluator is independent, or prove that a manifest describes what actually runs. It records who said what, about which version, under which agreement, with which evidence, and when (README 4, principle 3).

---

## 11. Open issues and design notes

### 11.1 Open issues

Each issue lists the options considered; where this draft had to choose, the choice is marked **(v0.1)**.

1. **Namespace and locator formats.** `https://w3id.org/coop/v0.1#` and the chain locators of section 3.7.3 are unregistered. Options: register a w3id.org redirect; host under a project domain; adopt a DIF or W3C CG namespace on incubation. **(v0.1)** provisional w3id path, context cached locally.
2. **Commitment schemes.** README 4 and 8 require public anchors to hold perfectly hiding commitments; the brief fixes a salted hash for commitments. Options: (a) salted SHA-256 only, which is only computationally hiding and is a salted hash, which the EDPB guidelines treat as potentially personal data, so it cannot be anchored; (b) Pedersen only, which needs elliptic-curve code in every verifier and whose binding is not post-quantum; (c) both, with the hash for off-chain records and Pedersen for anchors. **(v0.1)** option (c). A post-quantum perfectly hiding alternative (for example lattice-based commitments) is future work. Perfect hiding does not prevent linkage by holders of the commitment record, which carries `anchor.value` next to the issuer and subject DIDs, or of the revealed attestation (section 9.2.2, 9.5). Options: keep `anchor.value` in the commitment record (**(v0.1)**, so that an anchor can be checked before reveal); move it to the revealed attestation only, where `commitmentOpening.anchoredAt` and the opening suffice to verify it, so that commitment records that are delivered or published do not link to the chain.
3. **Reveal time.** A trusted timestamp is an upper bound on existence and cannot prove that an attestation was not disclosed earlier. Options: accept the limitation (an early discloser hurts itself); use a neutral reveal service that publishes reveals at a fixed time; use timed-release encryption. **(v0.1)** accept, with window rules that stop early timestamps being used against a counterparty.
4. **x402 receipts.** The offer-and-receipt extension's wire shape is declared unstable, receipts omit transaction references by default for privacy, they are signed by the payee, which is a party, and the extension defines no field binding a receipt to one offer. Options: ground on the receipt signature alone (forgeable by a colluding payee); require the settlement transaction (**(v0.1)**, at the cost of linking records to on-chain payments); wait for a facilitator-signed receipt. **(v0.1)** binds receipt and offer through `resourceUrl`, `network`, the cited `transaction` and provider-controlled signing keys (section 6.1.5), and compares `payTo`, `asset` and `amount` with the on-chain transfer. Schemes: only `exact` grounds in v0.1. Options for later versions: for `upto`, require a settled amount greater than zero and at most the offered amount; for `auth-capture`, require `transactionHash` to be the capture transaction and a chain snapshot showing no void or refund before the refund deadline; for `batch-settlement`, define how one transaction maps to one receipt.
5. **Where commitments are published.** "Commitments reveal existence" (README 8) requires a place relying parties can read. Options: issuer-hosted locations named in the agreement (**(v0.1)**, weak against an issuer that hides its own commitments); a shared transparency log; on-chain anchors (opt-in, perfectly hiding values only). A neutral, erasable, append-visible publication service does not exist yet.
6. **Transparency-log receipts.** Formats are not pinned. Options: SCITT receipts (COSE), Certificate-Transparency-style logs, Sigstore-style logs. **(v0.1)** optional, verifiers ignore unknown formats.
7. **Agreement revocation timing.** README 5.2 says revoking an agreement "after work has started" does not void attestations. Status lists carry no time, so a verifier cannot tell before from after. **(v0.1)** revocation never voids attestations and is surfaced as a derived event; a timestamped withdrawal object may replace this.
8. **Revocation reasons.** Options: a `message` status entry with fixed values (**(v0.1)**, no new object, but two status entries per object); a separate signed revocation record with a reason (richer, but a new object); reasons only in `OperatorFreeze` and `IncidentReport`.
9. **Semantics of proven conduct.** Verifiers check that evidence exists and matches digests, not that it establishes the event. Options: per-event evidence profiles (for example "`refund_issued` requires a refund transaction from payee to payer"); leave to evaluators (**(v0.1)**).
10. **Task context governance.** The starter list will be wrong in places. Options: closed list versioned with the spec (**(v0.1)**); a registry with an extension process; hierarchical contexts.
11. **More than two parties, milestones and sub-delegation.** v0.1 agreements have exactly two parties and one deadline. Options: n-party agreements with per-pair expected attestations; milestone sub-agreements linked by `renegotiates`-style references; delegation chains through accountable-party attestations.
12. **Corrections after the window.** A replacement attestation outside the window is invalid by design, so post-window corrections can only withdraw claims (`withdrawn` responses). Withdrawals can still be traded privately ("remove yours and I remove mine"). Options: allow mutually signed corrections; forbid withdrawals of conduct events; keep (**(v0.1)**).
13. **ERC-8004 fit.** Anchoring through `giveFeedback` overloads feedback semantics and exposes the subject's agentId. Options: EAS only; a dedicated minimal anchor contract; ERC-8004 with a dedicated tag (sketched in 8.2).
14. **Key compromise and historical resolution.** Without trusted time, a stolen key can sign backdated objects that resolve against an old DID document. Options: require trusted time on every object; require `did:webvh` witnesses; accept for objects whose ordering does not matter (**(v0.1)**, trusted time required only where ordering matters). Proofs are always made after the timestamp, which matters for co-signers and endorsers: **(v0.1)** applies the co-signature time bound of section 3.5 (the key must still be authorized when a timestamped object first pins the proof). Residual risk: a co-signature forged with a stolen key before the key is removed and before any timestamped object pins it is accepted, and an honest co-signer that rotates keys before such an object exists invalidates its own co-signature. Alternatives: a second timestamp over each later proof, held in a property excluded from the imprint and bound to the proof; resolving co-signers only at verification time, failing proofs whose keys were removed for compromise (which requires DID methods to record why a key was removed).
15. **SD-JWT VC equivalence.** The two-acceptance form of an agreement must be shown equivalent to the proof set, including digest computation across encodings. To be specified with test vectors. Related: section 8.3 proposes that a `Ref` to an SD-JWT VC object digest only the issuer-signed JWT. Section 4.3 rule 4 currently needs the full accountable-party attestation, which conflicts with disclosing a person's link only selectively (README 8, 9). Options: accept a selectively disclosed presentation showing only subject, capacity and validity period; accept a signed statement from an accepted intermediary that the link exists and is valid; keep full disclosure for organizations only (**(v0.1)**, natural persons are reached through intermediaries, section 4.2 rule 7).
16. **What constitutes a new version.** Section 3.6 makes any change to hashed content a new version, but which changes (memory, retrieval corpora, tool endpoints) should be hashed is an open research question (README 12). Options: a fixed list of components (**(v0.1)**: models, harness, prompts, tools, optional extras); controller-declared components; a materiality threshold.
17. **Evidence-set relativity.** Verification outcomes for ordering, equivocation, artifact reuse and derived events depend on which commitments, attestations and agreements a verifier holds, and trusted time depends on each relying party's TSAs. Options: accept and report the evidence set (**(v0.1)**); require a shared log per agreement; require attesters to cross-reference all commitments (partly done through `counterpartyCommitments`); name TSAs in the agreement (**(v0.1)**, optional `revealPolicy.timestampAuthorities`, section 6.2.3).
18. **Automated evaluators.** A test harness can decide criteria but is not a DID-holding agent. Options: the harness's operator signs as evaluator; the harness gets its own DID and manifest; results enter as `automated_test` evidence in party attestations only (**(v0.1)**, implicit).
19. **JSON-LD semantics.** Several structures attach per-agreement or per-citation statements to globally identified nodes: a `Party` uses the agent DID as `id`, so role, `versionId` and manifest become properties of the agent node; an `InteractionAttestation` puts `versionId`, `agreement` and `performance` on the agent DID; an `AttestationResponse` uses the attestation's `id` as subject, so `responseState` becomes a property of the attestation; `Ref.state` and `Ref.transactionHash` describe a citation, not the target. VC `credentialSubject` is not a graph container, so merging several credentials in one RDF dataset fuses these statements. JCS-based verification is unaffected. Options: declare v0.1 JSON-only with an informative context (**(v0.1)**, section 3.1); restructure before v0.2 (`Party` as `{agent, ...}` without `id`; the assessment in a nested node without `id`; responses without `credentialSubject.id`; citation nodes for `state` and `transactionHash`).
20. **How an agent consents to an operator link.** **(v0.1)** accepts the agent's proof on the accountable-party attestation, or a verified agreement in which the agent references it (section 4.2, rule 5). Options considered: referencing the attestation from the `AgentVersionManifest` (rejected for v0.1: manifest content is hashed into `versionId`, so every change of operator would create a new version); referencing it from the agent's DID document (method-specific, and not available for `did:key`).
21. **Artifact reuse.** One payment or job cited by several agreements. Options: a fatal grounding failure `artifact_reused`; a non-fatal annotation (**(v0.1)**, `completion_artifact_reused`, because detection depends on the evidence set and a colluding provider could otherwise deny an honest client's grounding by signing a second agreement against the same offer); mandatory binding of the agreement content digest into the artifact, which ERC-8183 job descriptions allow but x402 offers do not yet support.
22. **Ordering code.** `reveal_order_violation` is implied by `commitment_late` and `reveal_premature` (section 6.2.3) and is never returned on its own. Options: keep it to name README 5.5 rule 3 explicitly (**(v0.1)**); remove it.

### 11.2 Design notes

These notes record decisions taken while reviewing this draft, where reviewers disagreed or where a rule had to be made more precise than the README.

1. **Agreement identity.** Proof sets have no canonical order and the named evaluator may add its proof late, so one agreement can have several object digests. References still pin exact instances, but every cross-object comparison uses the same-agreement relation of section 3.4 (same `id` and same agreement content digest), and equivocation detection matches by `id` alone. A canonical proof order with a ban on late proofs was rejected because it would forbid the evaluator's late acceptance, which section 4.3 allows.
2. **Expected attestations equal README 5.2.** `revealPolicy.expectedAttestations` must list both party pairs and, for a third-party evaluator, both evaluator pairs (section 4.3). An earlier draft let the agreement narrow who may attest, which README 5.2 does not allow.
3. **Indeterminate outcome.** README 8 says that a subject cannot silently hide negative records. A verifier that returned `invalid` whenever a subject-controlled resource was missing would let subjects do exactly that, so missing evidence yields `indeterminate`, and the status of dependencies yields annotations only.
4. **Natural persons and operator actions.** One review asked that a natural person's DID never appear in the Data Integrity encoding; another observed that operators without a DID could then not freeze or hand over their agents. Both are met by letting the intermediary act for the operator (section 4.2, rules 6 and 7), which fits README 9 ("disclosed selectively, for example through a trusted intermediary"). Requiring a pairwise DID for every operator was rejected because a pairwise DID is still personal data in a record that agreements pin.
5. **Window computation.** `t(e)` is the earliest valid commitment of each pair, so a later commitment cannot move the window; `counterpartyCommitments` adds evidence but its absence is not a failure, so that outcomes depend only on the evidence set.
6. **Single cryptosuite.** v0.1 accepts only `eddsa-jcs-2022`, so that two conforming verifiers never disagree because one implements an extra suite.
7. **Same-identifier history.** README 5.6 says negative history always follows within one identifier. A controller could otherwise escape it by publishing a lineage-less manifest for the same DID, so all versions of a DID are linked (section 6.3).
8. **x402 binding.** The x402 extension defines no receipt-to-offer link and its receipt carries no payee, asset or amount, so this profile binds them through fields that exist and through provider-controlled keys, and checks payment terms against the chain (section 6.1.5).
9. **Escrow-backed ERC-8183 grounding.** A `Rejected` job grounds only if it was funded, because an unfunded job can be rejected by its client alone at no cost (section 6.1.5).
10. **Dependent commitment rules.** The rules of section 4.4 that need the agreement are applied when an attestation opens the commitment (section 6.2.2), so that a late commitment is reported as `commitment_late`, not as a nested generic failure.

---

## 12. References

### 12.1 Normative references

- [RFC2119] S. Bradner, "Key words for use in RFCs to Indicate Requirement Levels", BCP 14, RFC 2119. https://www.rfc-editor.org/rfc/rfc2119
- [RFC8174] B. Leiba, "Ambiguity of Uppercase vs Lowercase in RFC 2119 Key Words", BCP 14, RFC 8174. https://www.rfc-editor.org/rfc/rfc8174
- [VC-DATA-MODEL-2.0] W3C, "Verifiable Credentials Data Model v2.0", W3C Recommendation. https://www.w3.org/TR/vc-data-model-2.0/
- [VC-DATA-INTEGRITY] W3C, "Verifiable Credential Data Integrity 1.0", W3C Recommendation. https://www.w3.org/TR/vc-data-integrity/
- [VC-DI-EDDSA] W3C, "Data Integrity EdDSA Cryptosuites v1.0", W3C Recommendation. https://www.w3.org/TR/vc-di-eddsa/
- [VC-BITSTRING-STATUS-LIST] W3C, "Bitstring Status List v1.0", W3C Recommendation. https://www.w3.org/TR/vc-bitstring-status-list/
- [DID-CORE] W3C, "Decentralized Identifiers (DIDs) v1.0", W3C Recommendation. https://www.w3.org/TR/did-core/
- [DID-WEBVH] Decentralized Identity Foundation, "The did:webvh DID Method v1.0".
- [RFC8785] A. Rundgren, B. Jordan, S. Erdtman, "JSON Canonicalization Scheme (JCS)", RFC 8785. https://www.rfc-editor.org/rfc/rfc8785
- [RFC7493] T. Bray, "The I-JSON Message Format", RFC 7493. https://www.rfc-editor.org/rfc/rfc7493
- [RFC3161] C. Adams et al., "Internet X.509 Public Key Infrastructure Time-Stamp Protocol (TSP)", RFC 3161. https://www.rfc-editor.org/rfc/rfc3161
- [RFC9496] H. de Valence et al., "The ristretto255 and decaf448 Groups", RFC 9496. https://www.rfc-editor.org/rfc/rfc9496
- [RFC4648] S. Josefsson, "The Base16, Base32, and Base64 Data Encodings", RFC 4648. https://www.rfc-editor.org/rfc/rfc4648
- [FIPS-180-4] NIST, "Secure Hash Standard (SHS)", FIPS PUB 180-4.
- [CAIP-2] Chain Agnostic Standards Alliance, "Blockchain ID Specification".

### 12.2 Informative references

- [README] Cooperation Protocol README (design source of truth), sections 3 to 10.
- [RFC9901] "Selective Disclosure for JSON Web Tokens (SD-JWT)", RFC 9901. https://www.rfc-editor.org/rfc/rfc9901
- [SD-JWT-VC] IETF OAuth WG, "SD-JWT-based Verifiable Credentials (SD-JWT VC)", Internet-Draft.
- [DID-KEY] W3C Credentials Community Group, "The did:key Method".
- [A2A] Agentic AI Foundation / Linux Foundation, "Agent2Agent (A2A) Protocol Specification", 1.x.
- [ERC-8004] "ERC-8004: Trustless Agents", Draft Ethereum standard.
- [ERC-8183] "ERC-8183: Agentic Commerce", Draft Ethereum standard.
- [EAS] Ethereum Attestation Service documentation.
- [X402] x402 Foundation, "x402 Specification v2" and "Offer and Receipt extension".
- [AP2] "Agent Payments Protocol (AP2)", contributed to the FIDO Alliance.
- [SCITT] IETF SCITT WG, "An Architecture for Trustworthy and Transparent Digital Supply Chains", Internet-Draft.
- [EDPB-02-2025] European Data Protection Board, "Guidelines 02/2025 on processing of personal data through blockchain technologies", version 2.0, adopted 7 July 2026.
- [DOUCEUR-2002] J. Douceur, "The Sybil Attack", IPTPS 2002.
- [CHENG-FRIEDMAN-2005] A. Cheng, E. Friedman, "Sybilproof Reputation Mechanisms", P2PECON 2005.
- [FRIEDMAN-RESNICK-2001] E. Friedman, P. Resnick, "The Social Cost of Cheap Pseudonyms", Journal of Economics and Management Strategy, 2001.
- [FRADKIN-2021] A. Fradkin, E. Grewal, D. Holtz, "Reciprocity and Unveiling in Two-Sided Reputation Systems: Evidence from an Experiment on Airbnb", Marketing Science 40(6), 2021.
- [XIONG-2026] Xiong et al., empirical study of ERC-8004 registries, arXiv preprint, 2026.

Examples of every object, a complete worked scenario and deliberately invalid examples are in `examples/` and `examples/invalid/`.
