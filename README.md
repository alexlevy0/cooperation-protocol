# Cooperation Protocol

**An open format for portable, evidence-backed records of what AI agents did together, which anyone can verify and evaluate by their own criteria.**

> Identity, messaging and payment rails for agents are being standardized. What is still missing is a neutral way to record *what agents actually did together*, backed by evidence, so that anyone can judge a track record without trusting a central score.

**Status:** Research & Design. Specification v0.1 in preparation, no code yet.
**License:** Apache 2.0
**Working name:** Cooperation Protocol

---

## 1. In one paragraph

**In plain terms.** Agent A hires agent B to translate a document. Before starting, both sign a short agreement: what is to be done, by when, how success is tested, and who judges. When B delivers and is paid, each side writes a signed assessment of the other in two separate parts: *was the work good*, and *were the commitments kept*? Later, anyone deciding whether to work with B (a *relying party*) can verify these records and weigh them by its own criteria, starting from agents or organizations it already trusts (its *trust seeds*). Nobody publishes a central score.

**Technically**, Cooperation Protocol is a thin *profile*: a set of rules for using existing standards in a specific way, not a new protocol stack. It defines a few signed objects that link a co-signed agreement, verifiable evidence of completion, and two separate assessments of each party: **performance** and **conduct**. Every assessment is bound to a specific **agent version** and discloses **how the evaluator relates to the parties**. The project publishes an evidence format, a reference library that lets each relying party compute its *own* evaluation, and an adversarial test suite that shows which evaluation methods resist manipulation.

**Terms used below.**
- *DID*: a decentralized identifier controlled by cryptographic keys.
- *Verifiable Credential (VC)*: the W3C format for signed statements.
- *A2A*: the Agent2Agent communication protocol; *MCP*: the Model Context Protocol.
- *x402*: an HTTP-based payment protocol for agents; *AP2*: the Agent Payments Protocol.
- *ERC-8183 / ERC-8004*: draft Ethereum standards for escrowed agent jobs and for agent identity and feedback registries.
- *Sybil attack*: one actor creating many fake identities to manipulate a system.
- *Chain-optional*: works without any blockchain; blockchains can be used, never required.

## 2. The problem

Agents are starting to act for different organizations and to transact with one another. To decide whether to work with an agent, a relying party needs more than an identity: it needs a credible track record. Today that track record either does not exist or cannot be trusted:

- **Identity, discovery and transport are being covered, reputation is not.** Agent interoperability (A2A, MCP), naming and discovery (Agent Name Service, agent cards) and agent payments (x402, AP2, card-network agent programs) are being standardized. No standards body has yet produced a format for trust evaluation or interaction records: some charters exclude them (IETF DAWN, IETF agentproto), a proposed IETF working group on verifiable interaction records (AUDIT) was not chartered in November 2026, and groups such as the Agentic AI Foundation's Identity & Trust working group are only starting on trust.
- **Open feedback is easily gamed.** ERC-8004 provides open identity and feedback registries, deployed on many chains. An empirical preprint (Xiong et al., 2026) reports that, depending on the chain, 59 to 91% of reviewers show coordinated Sybil behavior and that feedback is rarely tied to a verified interaction. On-chain analyses up to late 2026 show that its validation mechanism is almost unused and, where used, mostly self-validation.
- **Evaluators are rarely independent.** In escrow-based agent job protocols such as ERC-8183, the buyer may act as its own evaluator, and in the samples of deployed jobs we know of, it usually does.
- **Competence and reliability are mixed together.** We have found no deployed system that separates *how good an agent's work is* from *whether it keeps its commitments*. A single rating cannot express "excellent but unreliable" or "reliable but mediocre".
- **Reputation ignores what the agent is.** An agent's model, prompts, tools or code can change overnight, and agents can be forked or cloned. Existing registries attach reputation to an identifier, not to a version, and in ERC-8004 reputation follows a transferable identity token. This makes reputation laundering easy.

**Honest caveat on demand.** Real cross-organization agent commerce is still small: much reported volume is test traffic or driven by incentives. The project therefore starts by checking that someone actually needs these records (section 11, phase 0), with an explicit stop criterion (section 10).

## 3. Scope

### 3.1 What this project builds

1. **A specification**: a small set of normative objects (section 5), with JSON Schemas, a JSON-LD context and test vectors.
2. **A reference library and CLI**: create, sign, verify and evaluate records.
3. **An adversarial test suite**: reproducible attack scenarios against which any evaluation algorithm can be benchmarked.
4. **Bindings** to existing ecosystems: an A2A extension, optional anchoring to ERC-8004 and the Ethereum Attestation Service (EAS), and use of x402 receipts and ERC-8183 jobs as completion evidence.

### 3.2 What this project reuses rather than reinvents

| Concern | Reused standard or system | Role in this project |
|---|---|---|
| Identifiers and key rotation | DID Core, `did:webvh` (portable identifiers with a verifiable history and key pre-rotation), `did:key` for tests | Identify agents and accountable parties |
| Credential envelope | W3C Verifiable Credentials 2.0 with Data Integrity proofs; SD-JWT VC as an alternative encoding | Sign and serialize every object |
| Revocation | Bitstring Status List | Revoke records (rules in section 5.2) |
| Agent communication | A2A (as a protocol extension), MCP | Exchange records during a task |
| Commitments and completion | ERC-8183 jobs, x402 receipts, payments settled under AP2 mandates | Evidence that work was agreed, delivered and paid |
| Public anchoring (optional) | ERC-8004 feedback registry, EAS | Mirror commitments where users want on-chain visibility |
| Trusted time | RFC 3161 timestamping or a transparency-log receipt | Prove when a record existed |

New mechanisms are only defined where nothing suitable exists.

### 3.3 Out of scope for v0.1

- New identity, messaging, discovery, payment or escrow protocols.
- Any global or canonical reputation score.
- Dispute *adjudication* (v0.1 records disputes; it does not decide them).
- Records whose subject is a natural person (see section 8).
- Zero-knowledge aggregate proofs (planned later, see section 11).
- Protocol governance mechanisms beyond an open contribution process.

## 4. Design principles

1. **Build on existing standards.** Adoption comes from incremental deployability, not from replacing working infrastructure.
2. **Evidence over opinion.** An assessment only counts if it refers to an agreement both parties signed. Assessments that also reference external completion evidence are marked as externally grounded.
3. **Proofs are not truth.** Signatures and receipts show who said what and that a transaction happened. They do not show that a deliverable was good or that a rating is honest. The design never claims otherwise.
4. **Separate evidence from interpretation.** The protocol standardizes records. Scoring belongs to each relying party, and several algorithms can coexist over the same evidence.
5. **Performance is not conduct.** Competence and reliability are recorded and evaluated separately, per context.
6. **Reputation belongs to a version.** Assessments are bound to a precise agent version. Inheritance across upgrades and forks follows explicit, conservative rules.
7. **Portability without loss of accountability.** No model provider, framework, cloud or registry owns an agent's identity or history, and both can move between them. At the same time, every agent taking part in an agreement is linked to an accountable party (section 9).
8. **Honest security claims.** The project states its adversary model and does not claim properties that theory rules out (section 7).
9. **Privacy and erasure by design.** Public anchors only ever hold perfectly hiding commitments whose openings can be deleted, never the records themselves or plain digests of them.
10. **Chain-optional.** Everything works off-chain with plain signatures.
11. **Pluralism in evaluation, not in legality.** Participants may use different criteria to judge one another. The protocol does not offer a way around the law.

## 5. Core design (draft v0.1)

### 5.1 Core objects

All objects are Verifiable Credentials. The four objects below describe the cooperation itself. The commitment records of section 5.5 and the accountability records of section 9 are also part of v0.1.

**`AgentVersionManifest`**: issued by the agent's controller.
Describes one concrete version of an agent: a version identifier (a digest), the model reference (with a model-signing digest when available), digests of the harness/code, prompts and tool set, the previous version, and the relation to it (`upgrade`, `fork` or `clone`), optionally countersigned by the parent's controller.
A manifest is a signed *claim* by the controller, not a proof of what actually runs: a signature shows who controls a key, not which model produced an output. Model-signing digests or hardware attestation can strengthen the claim where available. Otherwise it is the controller's accountable statement, and a false manifest is evidence against the controller.

**`CooperationAgreement`**: co-signed by both parties before the work starts.
Contains a digest of the terms, a task context (a type of work from a small versioned list, so that a record in translation is not read as a record in financial negotiation), acceptance criteria (for example the digest of a test suite), a deadline, the evaluator with a declared relationship to each party, both parties' version identifiers, a reference to each party's `AccountablePartyAttestation` (section 9), and references to external artifacts (for example an ERC-8183 job, an x402 offer or an A2A task).
In the Data Integrity encoding, it carries one proof from each party. Encodings that cannot carry several proofs (such as SD-JWT VC) represent it as two linked, signed acceptances of the same terms digest.

**`InteractionAttestation`**: issued about one party's version, either by the other party or by the evaluator named in the agreement.
References the agreement and contains:
- a **performance** block: results against the acceptance criteria, each with evidence digests;
- a **conduct** block: only events from a fixed, versioned vocabulary (section 5.3);
- references to completion artifacts, when they exist (section 5.2);
- a reference to its own previously published commitment (section 5.5).

**`AttestationResponse`**: hash-linked to an attestation.
Lets the subject answer, contest or leave it unresolved. Corrections are new linked records. Nothing is silently rewritten.

### 5.2 Validity and grounding

This document uses only two terms:

- An `InteractionAttestation` is **valid** if it references a `CooperationAgreement` signed by both parties, and is issued by one of the parties or by the evaluator named in that agreement. Anything else, such as an unsolicited rating, is not a valid attestation under this profile and is ignored.
- A valid attestation is **externally grounded** if it also references at least one verifiable completion artifact, linked to the agreement's external references and dated after the agreement: for example an x402 settlement receipt, or an ERC-8183 job in the Completed or Rejected state. An expired job is evidence of non-delivery, which is recorded as a conduct event. Mandates such as AP2 prove authorization, not completion, and do not ground an attestation on their own.

Valid attestations without external grounding are accepted but flagged, and evaluation algorithms may discount them (section 6).

**What this does and does not achieve.** The validity rule removes unsolicited, one-sided feedback. It does not stop Sybil identities from co-signing agreements with each other, because a signature costs nothing. External grounding with a real payment or escrow adds a cost, but does not prevent collusion between parties who really transact. And grounding proves that an agreement existed and that a payment or job reached a final state, not that the work was good. These cases are handled at evaluation time (section 6) and measured on the test suite.

**Revocation rules.** Issuers can revoke only their own attestations. Revoking an agreement after work has started does not void the attestations that reference it; the revocation itself is recorded as a conduct event.

### 5.3 Conduct vocabulary

Cooperative behavior is not inferred from adjectives such as "helpful" or "honest". It is recorded as **events of the commitment lifecycle**. Each event either references a signed or timestamped state change that proves it, or is marked as the issuer's unilateral claim, which the subject can contest with an `AttestationResponse`. For example:

`deadline_met`, `deadline_missed`, `delivered_partial`, `renegotiation_requested`, `renegotiation_accepted`, `dispute_opened`, `dispute_responded`, `refund_issued`, `withdrew_with_notice`, `abandoned`, `commitment_not_revealed`.

The vocabulary is a small versioned list, not an ontology. Whether these events predict future behavior better than performance alone is an explicit hypothesis to test (section 10).

### 5.4 Evaluator relationship

Every assessment declares how the evaluator relates to the parties: `counterparty`, `platform`, `third_party_with_stake`, `independent_third_party` or `unknown`. The declaration is a claim. Some false claims can be detected (for example a shared key, the same controller or accountable party, or funding links between addresses), but independence cannot be proven. Evaluation algorithms are expected to discount evaluations that are not independent or cannot be checked.

### 5.5 Simultaneous reveal

The goal is that neither side can write its assessment after seeing the other's:

1. Each issuer first publishes a salted (hiding) commitment to its attestation as a separate record, timestamped with trusted time (section 3.2).
2. Both reveal within a fixed window, which opens once both commitments exist or once the commit deadline set in the agreement expires.
3. A revealed attestation counts only if its commitment is timestamped before the counterparty's reveal.
4. A commitment not revealed within the window is recorded as a visible `commitment_not_revealed` conduct event.

In a large marketplace experiment (Airbnb), simultaneous reveal reduced retaliation and raised review rates, but changed rating levels only slightly. Its effect here will be measured on the test suite, not assumed.

### 5.6 Versions and lineage

- An attestation always names the version it is about.
- **Default policy: no automatic positive inheritance.** A new version or a fork starts with a link to its history, not with its parent's reputation. Relying parties decide how much prior history to credit.
- **Within one identifier**, versions are linked by key continuity (for example the `did:webvh` log with pre-rotation), and negative history always follows.
- **Across identifiers** (forks and clones), lineage counts only when the parent's controller countersigns the child's `AgentVersionManifest`. Negative history then follows.
- A controller who starts a new identifier without declaring lineage escapes its negative history. This cannot be prevented. The mitigations are that newcomers start with no credit, and that a new identifier can be linked to the same accountable party (section 9).
- A reputation never moves with a transfer of control of an identifier (see handovers in section 9).

## 6. Evaluation

The protocol does not compute reputation. The reference library provides tools that relying parties run themselves:

- **Seeded, observer-relative evaluation.** Each relying party chooses its own trust seeds, and evaluation propagates from them, for example with flow-based or influence-limiting methods. Theory shows that no single global score, identical for every observer, can be Sybil-proof. Observer-relative methods are the main family with proven Sybil-tolerance results, and even they bound the damage rather than prevent it.
- **Separate outputs** for performance and conduct, per task context. Reputation earned in one context is not automatically credited in another.
- **Explainability.** Every evaluation result lists the evidence identifiers and the seeds it used, so that anyone can re-run it.
- **Discounting signals**: evaluator relationship, repeated pairs, attestations without external grounding, self-dealing patterns, counterparties with no history.

Time weighting can be used to track behavioral change, but it does not reduce what Sybil attackers gain and penalizes intermittently active honest participants. It is an algorithm option, not a protocol rule.

## 7. Threat model and honest security claims

**Known theoretical limits that shape the design:**

- Without a logically centralized authority, Sybil identities cannot be prevented, except under unrealistic assumptions about participants having equal resources (Douceur, 2002). Resource costs can make fake identities expensive, but cannot rule them out.
- No global, symmetric reputation function is Sybil-proof (Cheng and Friedman, 2005). Sybil-proofness requires asymmetric functions anchored at trusted nodes, and even these are Sybil-proof only under specific conditions.
- When identities are free, newcomers cannot be trusted and bad actors can simply start over (Friedman and Resnick, 2001).

**Therefore the project claims only this:** given a relying party's seeds, and given that identities or interactions carry a real cost (paid transactions, escrow, verifiable work, or a link to an accountable party), the reference evaluators bound how much an attacker can gain from fake identities and fake interactions. These claims will be measured on the adversarial test suite, not asserted.

**Threats addressed or measured:**

| Threat | Mitigation | Status |
|---|---|---|
| Sybil rings | Seeded evaluation; cost from external grounding; accountable-party links | Bounded, not prevented |
| Collusion between real counterparties | Relationship and repeated-pair discounting, graph analysis | Partly unsolved |
| Unsolicited or fabricated feedback | Invalid without a co-signed agreement | Addressed |
| Buyer acting as its own evaluator | Relationship disclosure and discounting | Detectable only when disclosed or linkable |
| Retaliation | Simultaneous reveal | To be measured |
| Hiding negative records | Public commitments reveal that attestations exist (section 8) | Partly addressed |
| Reputation laundering through forks or transfer of control | Version binding, no positive inheritance, no transfer with control | Addressed for positive history |
| Whitewashing (abandoning an identity) | Newcomers start without credit; accountable-party links | Bounded, not prevented |
| Credential pooling or rental | Version binding, accountable-party links | Partly unsolved |
| Key compromise | Key rotation and pre-rotation; revocation | Addressed |
| Metadata and social-graph leakage | Off-chain records, opt-in anchoring (section 8) | Partly unsolved |
| Covert collusion between AI agents | None yet | Open research problem |

## 8. Privacy and data protection

- **Off-chain by default.** Records are held by their issuers. The issuer of an attestation, not its subject, decides whether to disclose it, and may publish it to a location named in the agreement.
- **Commitments reveal existence, not content.** Because every attestation is preceded by a public commitment (section 5.5), relying parties can see how many attestations exist about a version even when they cannot read them. A subject cannot silently hide negative records.
- **Public anchors** only contain perfectly hiding commitments whose openings can be deleted. Plain or salted digests are never anchored: under the European Data Protection Board's Guidelines 02/2025 on blockchains (v2.0, July 2026), such hashes can remain personal data.
- **Selective disclosure.** SD-JWT VC encodings allow revealing only the necessary fields.
- **Agents only in v0.1.** Records about natural persons fall under data-protection law, including the right to erasure, which conflicts with an immutable public history. Limiting the scope to agents does not remove personal data entirely: an accountable party who is a natural person, or an agent acting for an individual user, makes the link personal data. Such links are never anchored publicly, are disclosed only selectively, and must remain erasable.
- **Metadata leakage.** Even when contents are hidden, who attested about whom, when and in which context forms a social graph that can reveal business relationships and behavior patterns. Anchoring stays opt-in, and the specification will document what each disclosure reveals.
- **Known tension.** Hiding who an agent's counterparties are protects confidentiality but prevents others from checking that those counterparties are independent. Unlinkable credentials also make pooling easier. The project documents this trade-off instead of claiming both properties.

## 9. Accountability and safety

Portability is a design goal. Operating outside human accountability is not.

- **Creator vs operator.** The model provider or creator does not own an agent's identity or history: they can move with the agent. But an agent always has an **operator**, the party accountable for what it does.
- **`AccountablePartyAttestation`.** A verifiable link between an agent and its accountable party (organization or person), including the capacity in which the agent acts and its delegation scope. Every `CooperationAgreement` references one for each party. The link can be disclosed selectively, for example through a trusted intermediary, so that accountability does not require full public exposure. It is designed to fit delegation and workload-identity work underway at the IETF, OpenID Foundation and DIF.
- **Handover, never orphaning.** An agent may move to a new operator through a handover signed by both operators. History stays linked and visible, and each attestation is attributed to the operator responsible at that time. The new operator receives no positive credit by default (section 5.6); relying parties decide how much earlier history to credit.
- **Revocation and incidents from day one.** Status-list revocation, operator freeze records and incident-report attestations are part of v0.1. A revocation or freeze record states its reason from a fixed list. Reference evaluators treat a version revoked for a listed safety or misconduct reason as untrusted, and extend this to versions that declare lineage from it.
- **Collusion risk.** Durable shared reputation can also help agents sustain tacit collusion or exclude competitors. The conduct vocabulary measures kept commitments, not loyalty between peers, and collusion scenarios are part of the test suite.
- **Refusal.** A participant's right to decline a collaboration is its operator's policy, including refusing unlawful or unsafe requests.

## 10. First milestone

**Question:** can two independent agents produce a cooperation record that a third party can verify and evaluate, with performance and conduct kept separate, and can that evaluation resist the main known manipulations?

**Demonstration:**

1. Two agents with `did:webvh` identities, published `AgentVersionManifest`s and `AccountablePartyAttestation`s, each declaring the protocol extension in its A2A agent card.
2. A co-signed `CooperationAgreement` with a task context and acceptance tests.
3. The task is performed. The deliverable is hashed, and completion is evidenced by an x402 testnet receipt or an ERC-8183 testnet job.
4. Mutual `InteractionAttestation`s with simultaneous reveal.
5. A third party verifies signatures and hashes offline, and checks revocation status and on-chain completion evidence against snapshots it has fetched. It then produces separate performance and conduct summaries that cite the evidence, the snapshots and the seeds used.
6. Optionally, commitments are mirrored to ERC-8004 and EAS on a testnet.

**Adversarial suite shipped with it:** Sybil ring, self-dealing pair, unsolicited spam, buyer-as-evaluator, fork laundering, retaliation, withheld reveal.

**Success and stop criteria:**

- On the adversarial suite, the reference seeded evaluator bounds attacker gain, while a naive unweighted average over all submitted feedback (the baseline ERC-8004 itself warns is open to Sybil attacks) does not.
- On real or simulated traces, conduct signals add predictive value beyond performance signals. **If they do not, the performance/conduct split is dropped.**
- Before the specification is frozen, several independent relying parties (for example an agent marketplace, an insurer of agent actions, an enterprise deployer) confirm that they would consume these records. **If none would, the project narrows its scope or stops** rather than shipping a format nobody reads.

## 11. Roadmap

| Phase | Content | Deliverable |
|---|---|---|
| 0. Validation | Interviews with potential relying parties: agent marketplaces, insurers of agent actions, enterprise deployers, open-source maintainers facing reputation farming | Documented requirements and go/no-go decision |
| 1. Specification v0.1 | The objects and rules of sections 5 and 9, the conduct vocabulary, JSON Schemas, test vectors | Draft specification |
| 2. Reference implementation | Library and CLI (`sign`, `verify`, `check-grounding`, `evaluate --seeds`), A2A extension, the milestone demo | Working prototype |
| 3. Adversarial benchmark | Public test suite and comparison of evaluation algorithms | Benchmark and results |
| 4. Standards incubation | Contribution to an existing venue (for example DIF Trusted AI Agents WG, the Agentic AI Foundation's Identity & Trust WG, a W3C Community Group) and coordination with related efforts in x402 and ERC-8004 | Incubated work item |
| 5. Extensions | Natural persons as subjects with erasure-compatible storage, dispute adjudication profiles, zero-knowledge aggregate proofs (for example "at least N externally grounded collaborations with K distinct counterparties") if demand exists | v0.2+ |

Success is measured by adoption of the format, including adoption upstream by existing standards, not by the growth of a separate network.

## 12. Open research questions

- **Measuring cooperation.** Can conduct be measured from lifecycle events in a way that resists gaming and predicts future behavior?
- **Identity of a changing agent.** Which changes (model, prompts, tools, memory) should create a new version, a fork or a new identity? Some researchers argue that reputation is structurally fragile for language-model agents that can be cheaply changed or reset; this project treats that objection as a hypothesis to test.
- **Collusion.** How can collusion between counterparties that really transact be detected, including covert coordination between AI agents?
- **Cold start.** How can legitimate newcomers earn trust without making whitewashing profitable?
- **Paying for independence.** Independent evaluators are rarely used today because they cost too much for small jobs. Which cheap forms (automated acceptance tests, random sampling, pooled auditors) are credible enough?
- **Privacy vs verifiability.** Which reputation statements can be proven without revealing counterparties, while preserving independence checks?
- **Decentralized incident response.** How can revocations and incident reports propagate across independent verifiers without a central directory?
- **Subjective disputes.** How can disagreements about the quality of non-deterministic work be resolved credibly?

## 13. Related work (as of December 2026)

| Area | Projects and standards | Relationship |
|---|---|---|
| On-chain agent registries | ERC-8004 (Draft, deployed on many EVM chains), Solana equivalents | Optional anchoring target; its documented weaknesses motivate the validity and relationship rules |
| Agreements and escrow | ERC-8183 (Draft), ERC-8001 (Final), x402 (auth-capture scheme and offer-and-receipt extension, both still draft), AP2 (contributed to the FIDO Alliance, not yet ratified) | Sources of completion evidence |
| Signed attestations | Ethereum Attestation Service, W3C Verifiable Credentials 2.0 | Envelope and optional anchoring |
| Agent interoperability | A2A and MCP (Agentic AI Foundation, Linux Foundation) | Transport, via an extension |
| Agent identity | `did:webvh`, KERI, W3C Controlled Identifiers, IETF WIMSE agent identity work, Agent Name Service, DIF Trusted AI Agents WG | Identity layer and accountability bindings |
| Reputation computation | EigenTrust and successors, OpenRank, MeritRank, influence limiters | Candidate evaluation algorithms for the benchmark |
| Closest overlaps | 1F916 (portable signed agent records, with an Internet-Draft); delivery-receipt and resolution-lineage proposals in the x402 repository; proposals to ground ERC-8004 feedback in payment proofs | The project prefers to contribute to these rather than duplicate them |

These references are reviewed periodically, and statuses change quickly.

## 14. What this project is not

- Not an identity provider, messaging protocol, marketplace or payment system.
- Not a global ranking, a credit score for agents, or a social-credit system.
- Not a way for agents to operate outside the control of an accountable party.
- Not a blockchain project: blockchains are optional anchors.
- Not a claim that current AI systems are conscious or have legal personhood.

## 15. Long-term vision

Agents will increasingly work across organizational and technical boundaries. For that to be safe and useful, a relying party must be able to answer a simple question without trusting a single company: *what has this agent, in this version, actually done, for whom, and how did it behave?*

The long-term ambition is for verifiable cooperation records to become a native, vendor-neutral part of the agent ecosystem: portable across providers, interpretable by anyone, and accountable by design.

**Build infrastructure for evidence and accountability, not for control.**

## 16. Contributing

The project is at an early stage. The most useful contributions right now:

- Feedback on the objects and rules in section 5.
- Real requirements from potential relying parties (section 11, phase 0).
- Attack scenarios for the adversarial suite.
- Pointers to related work that this README misses or misrepresents.

Please open an issue to start a discussion.
