# Cooperation Protocol specification v0.1

**Status: Draft v0.1 — not stable, breaking changes expected.** Do not deploy in production on the basis of these files. Every identifier, IRI and field name may change before a stable release. The JSON-LD namespace `https://w3id.org/coop/v0.1#` and the context URL `https://w3id.org/coop/v0.1/context.jsonld` are provisional and not yet registered.

The design source of truth is the repository [README](../../README.md), sections 3 to 10. Where a file in this directory disagrees with [`spec.md`](spec.md), `spec.md` prevails and the disagreement is a bug.

## Files

| Path | Status | Content |
|---|---|---|
| [`spec.md`](spec.md) | Normative (sections 1 to 6, 9, 10); sections 7, 8 and examples non-normative | The specification: envelope and conventions, the nine objects, closed vocabularies, the verification algorithm (outcomes `invalid`, `indeterminate`, `valid`, `externallyGrounded`), commit-and-reveal, lineage, privacy, security, open issues and design notes. |
| [`schemas/`](schemas/) | Normative | One JSON Schema (2020-12, restricted keyword subset) per object type: `AgentVersionManifest`, `AccountablePartyAttestation`, `CooperationAgreement`, `AttestationCommitment`, `InteractionAttestation`, `AttestationResponse`, `OperatorHandover`, `OperatorFreeze`, `IncidentReport`. Constraints with their own reason codes are left to the verifier (spec 6.1.2). |
| [`vocab/`](vocab/) | Normative | Closed, versioned lists: conduct events, task contexts, evaluator relationships, revocation/freeze/incident reasons, response states, version relations, accountable-party capacities, reference types. Schema enums are cross-checked against them. |
| [`context/v0.1.jsonld`](context/v0.1.jsonld) | Normative as an `@context` value; its RDF reading is informative (spec 3.1, Open issue 19) | JSON-LD context giving every term an IRI in the provisional namespace. Implementations use the local copy and never fetch it at verification time. |
| [`examples/`](examples/) | Non-normative | The README milestone scenario (agent A hires agent B to translate a document, paid through x402 on a testnet) as consistent JSON files with real SHA-256 digests, the external artifacts they reference, status lists, and the generator `build-digests.mjs`. See [`examples/README.md`](examples/README.md). |
| [`examples/invalid/`](examples/invalid/) | Non-normative | Eight deliberately invalid cases, each breaking one rule; [`examples/README.md`](examples/README.md) section 6 gives the rule and the expected verifier outcome for each. |
| [`tools/validate.mjs`](tools/validate.mjs) | Tooling | Zero-dependency Node validator: I-JSON parsing, schema keyword subset, schema validation of examples, schema enums against vocabularies, context coverage of schema terms, cross-file references and digests, version identifiers, timestamp imprints, commitment openings, the semantic step-4 checks of spec 6.1.2, and the expected schema result of every invalid case. |

## Running the tools

Requirements: Node 24 or later. No packages are installed and nothing is downloaded.

```sh
node spec/v0.1/tools/validate.mjs --self-test         # built-in unit tests of the validator
node spec/v0.1/tools/validate.mjs                     # validate schemas, vocabularies, context and examples
node spec/v0.1/tools/validate.mjs --strict            # also treat consistency warnings as errors
node spec/v0.1/examples/build-digests.mjs --check     # check that the examples match their generator
node spec/v0.1/examples/build-digests.mjs             # regenerate every example file
```

The validator exits with status 0 only if it reports no errors.

## Deliberately missing

- **Real signatures.** Every `proofValue` in the examples is a placeholder (`z...PLACEHOLDER`), RFC 3161 tokens are readable placeholder strings, and signatures inside the x402 artifacts are placeholders. A conforming verifier reports `proof_invalid` for them. Real signed test vectors come with the reference implementation (roadmap phase 2).
- **Reference verifier.** `tools/validate.mjs` checks structure, vocabularies, digests and cross-references only. It does not resolve DIDs, verify signatures or timestamp tokens, read status lists or chain data, or run the verification algorithm of spec section 6.1. The reference verifier and evaluator are roadmap phases 2 and 3.
- **Examples of some objects.** `OperatorHandover`, `OperatorFreeze`, `IncidentReport`, lineage between versions, revoked objects, ERC-8183 completion artifacts, public anchoring and the SD-JWT VC encoding have no worked example yet (see [`examples/README.md`](examples/README.md) section 7).
- **Open questions.** Section 11 of `spec.md` lists the open issues, with the option this draft chose where it had to choose, and the design notes recorded during review.
