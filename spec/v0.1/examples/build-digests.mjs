#!/usr/bin/env node
// Cooperation Protocol v0.1, worked example generator.
//
// Regenerates every file under spec/v0.1/examples/ (valid scenario, external
// artifacts, status lists and invalid examples) with real SHA-256 digests,
// version identifiers, timestamp imprints and commitment values computed as
// specified in spec.md sections 3.3, 3.4, 3.6, 3.8.2 and 6.2.1.
//
// Usage:
//   node build-digests.mjs          write all files
//   node build-digests.mjs --check  regenerate in memory, compare with disk,
//                                   exit 1 if any file differs or is missing
//
// Zero dependencies: node:crypto, node:zlib, node:fs only.
//
// What is real and what is not:
//   - Real: every "sha256:" digest, every versionId, every timestamp imprint,
//     every commitment value. They are computed over the content of the files
//     this script writes.
//   - Placeholders: proof values ("z...PLACEHOLDER"), RFC 3161 tokens (base64
//     of a human-readable placeholder string stating the intended genTime),
//     did:webvh SCIDs (fictional, not derived from a did:webvh log), chain
//     transaction hashes and addresses (fictional), signatures inside
//     external artifacts.
//   - Salts, UUIDs and fictional hashes are derived deterministically from
//     fixed labels so that the output is reproducible. Real issuers MUST draw
//     salts from a CSPRNG (spec.md section 6.2.1).

import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CHECK = process.argv.includes('--check');
const outputs = new Map(); // relative path -> file content (string)

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

// JSON Canonicalization Scheme (RFC 8785) for the JSON used in this profile:
// objects with keys sorted by UTF-16 code units, no whitespace, ECMAScript
// string and number serialization (which RFC 8785 adopts).
function jcs(v) {
  if (v === null) return 'null';
  switch (typeof v) {
    case 'boolean':
    case 'string':
      return JSON.stringify(v);
    case 'number':
      if (!Number.isFinite(v)) throw new Error('JCS: non-finite number');
      return JSON.stringify(v);
    case 'object':
      if (Array.isArray(v)) return '[' + v.map(jcs).join(',') + ']';
      return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort()
        .map((k) => JSON.stringify(k) + ':' + jcs(v[k])).join(',') + '}';
    default:
      throw new Error('JCS: unsupported type ' + typeof v);
  }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest();
const hex = (bytes) => Buffer.from(bytes).toString('hex');
const digestBytes = (bytes) => 'sha256:' + hex(sha256(bytes));
const digestJson = (obj) => digestBytes(Buffer.from(jcs(obj), 'utf8'));
const label = (s) => hex(sha256(Buffer.from(s, 'utf8'))); // deterministic fictional hex

function without(obj, ...keys) {
  const copy = { ...obj };
  for (const k of keys) delete copy[k];
  return copy;
}
const clone = (o) => JSON.parse(JSON.stringify(o));

// Deterministic UUID version 4 (format only; the bits are derived from a label).
function uuid(name) {
  const h = label('uuid:' + name);
  const variant = '89ab'[parseInt(h[16], 16) % 4];
  return `urn:uuid:${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  let n = BigInt('0x' + hex(bytes));
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = '1' + out; else break; }
  return out;
}
// Fictional did:webvh SCID: base58btc of a sha2-256 multihash of a label.
// Looks like a real SCID ("Qm..."), but is NOT derived from a did:webvh log.
const scid = (domain) => base58(Buffer.concat([Buffer.from([0x12, 0x20]), sha256(Buffer.from('fictional-scid:' + domain))]));
const webvh = (domain) => `did:webvh:${scid(domain)}:${domain}`;
const address = (name) => '0x' + label('address:' + name).slice(0, 40);
const txHash = (name) => '0x' + label('tx:' + name);

const CONTEXT = ['https://www.w3.org/ns/credentials/v2', 'https://w3id.org/coop/v0.1/context.jsonld'];
const PLACEHOLDER_PROOF = 'z...PLACEHOLDER';

// eddsa-jcs-2022 copies the secured document's @context into the proof
// (VC-DI-EDDSA, Create Proof; spec 3.2).
function proof(did, created, context = CONTEXT) {
  return {
    '@context': context,
    type: 'DataIntegrityProof',
    cryptosuite: 'eddsa-jcs-2022',
    verificationMethod: `${did}#key-1`,
    proofPurpose: 'assertionMethod',
    created,
    proofValue: PLACEHOLDER_PROOF,
  };
}

// Timestamp imprint (spec 3.8.2) and a placeholder RFC 3161 token.
function imprint(obj) {
  return digestJson(without(obj, 'proof', 'trustedTimestamp'));
}
function stamp(obj, genTime) {
  const imp = imprint(obj);
  const text = `PLACEHOLDER RFC 3161 TimeStampToken, not DER. genTime=${genTime} accuracy=1s ` +
    `hashAlgorithm=id-sha256 hashedMessage=${imp.slice(7)}`;
  obj.trustedTimestamp = [{ type: 'RFC3161TimestampToken', imprint: imp, token: Buffer.from(text, 'utf8').toString('base64') }];
  return obj;
}

// Ref to a protocol object: object digest over the complete object (spec 3.4).
const ref = (obj) => ({ id: obj.id, type: obj.type[1], digest: digestJson(obj) });

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

const emitJson = (rel, obj) => outputs.set(rel, JSON.stringify(obj, null, 2) + '\n');
const urlToFile = []; // [url, relative path] for the README cross-reference table

// A file artifact. JSON artifacts are written in JCS form without a trailing
// newline, so that "SHA-256 over JCS" (spec 3.4, JSON artifacts) and "SHA-256
// over raw bytes" (spec 3.4, files) give the same value.
function artifact(rel, url, content, mediaType) {
  const text = typeof content === 'string' ? content : jcs(content);
  outputs.set(rel, text);
  urlToFile.push([url, rel]);
  return { url, rel, text, digest: digestBytes(Buffer.from(text, 'utf8')), mediaType };
}
const fileRef = (a) => ({ id: a.url, type: 'file', digest: a.digest, mediaType: a.mediaType });

// ---------------------------------------------------------------------------
// Cast
// ---------------------------------------------------------------------------

const DID = {
  A: webvh('agent-a.example'),
  B: webvh('agent-b.example'),
  C: webvh('agent-c.example'),
  ORG_A: webvh('northwind-publishing.example'),
  ORG_B: webvh('translations-inc.example'),
};

const CHAIN = 'eip155:84532'; // Base Sepolia testnet
const USDC_BASE_SEPOLIA = '0x036cbd53842c5426634e7929541ec2318f3dcf7e';
const ADDR = { A: address('agent-a payer'), B: address('agent-b payee') };

// Timeline (UTC). Times ending in a seconds value other than :00 are the
// intended genTime of a placeholder timestamp token (accuracy 1 s).
const T = {
  apaFrom: '2026-11-01T00:00:00Z',
  apaUntil: '2027-11-01T00:00:00Z',
  apaProof: '2026-11-01T00:05:00Z',
  manBFrom: '2026-11-18T08:00:00Z',
  manBProof: '2026-11-18T08:01:00Z',
  manAFrom: '2026-11-20T10:00:00Z',
  manAProof: '2026-11-20T10:01:00Z',
  statusFrom: '2026-11-01T00:00:00Z',
  offer: '2026-12-01T08:50:00Z',
  agrFrom: '2026-12-01T09:00:00Z',
  agrStamp: '2026-12-01T09:05:00Z',
  agrProofA: '2026-12-01T09:06:00Z',
  agrProofB: '2026-12-01T09:20:00Z',
  glossarySent: '2026-12-01T16:00:00Z',
  delivery: '2026-12-02T14:30:00Z',
  deliveryStamp: '2026-12-02T14:30:05Z',
  testRun: '2026-12-02T15:00:00Z',
  settle: '2026-12-02T15:10:12Z',
  receipt: '2026-12-02T15:10:30Z',
  iaAFrom: '2026-12-02T15:55:00Z',
  cAFrom: '2026-12-02T16:00:00Z',
  cAStamp: '2026-12-02T16:00:30Z',
  cAProof: '2026-12-02T16:00:40Z',
  iaBFrom: '2026-12-02T16:55:00Z',
  cBFrom: '2026-12-02T17:00:00Z',
  cBStamp: '2026-12-02T17:00:20Z',
  cBProof: '2026-12-02T17:00:30Z',
  deadline: '2026-12-02T18:00:00Z',
  revA: '2026-12-02T18:30:10Z',
  revAProof: '2026-12-02T18:30:20Z',
  revB: '2026-12-02T19:00:15Z',
  revBProof: '2026-12-02T19:00:25Z',
  respFrom: '2026-12-03T10:00:00Z',
  respStamp: '2026-12-03T10:00:20Z',
  respProof: '2026-12-03T10:00:30Z',
  commitDeadline: '2026-12-04T18:00:00Z',
  snapshot: '2026-12-06T08:00:00Z',
};

// ---------------------------------------------------------------------------
// Status lists (Bitstring Status List v1.0). Exempt from spec section 3.1.
// ---------------------------------------------------------------------------

const REASONS = ['none', 'key_compromise', 'issued_in_error', 'superseded', 'operator_change', 'safety_issue',
  'misconduct', 'security_vulnerability', 'legal_order', 'precautionary_investigation', 'end_of_operation',
  'reserved', 'reserved', 'reserved', 'reserved', 'reserved'];
const STATUS_MESSAGE = REASONS.map((message, i) => ({ status: '0x' + i.toString(16).toUpperCase(), message }));
const LIST_ENTRIES = 131072; // minimum list length recommended by Bitstring Status List

function statusLists(key, did, host) {
  const make = (purpose, bitsPerEntry, path) => {
    const bytes = Buffer.alloc((LIST_ENTRIES * bitsPerEntry) / 8); // all zero: nothing revoked, no reason set
    const encodedList = 'u' + gzipSync(bytes, { level: 9 }).toString('base64url');
    const url = `https://${host}/status/${path}`;
    const cred = {
      '@context': ['https://www.w3.org/ns/credentials/v2'],
      id: url,
      type: ['VerifiableCredential', 'BitstringStatusListCredential'],
      issuer: did,
      validFrom: T.statusFrom,
      credentialSubject: { id: `${url}#list`, type: 'BitstringStatusList', statusPurpose: purpose, encodedList },
      proof: proof(did, '2026-11-01T00:01:00Z', ['https://www.w3.org/ns/credentials/v2']),
    };
    emitJson(`status-lists/${key}-${path}.json`, cred);
    urlToFile.push([url, `status-lists/${key}-${path}.json`]);
    return url;
  };
  const revocationUrl = make('revocation', 1, 'revocation');
  const reasonsUrl = make('message', 4, 'reasons');
  return (index) => [
    { id: `${revocationUrl}#${index}`, type: 'BitstringStatusListEntry', statusPurpose: 'revocation',
      statusListIndex: String(index), statusListCredential: revocationUrl },
    { id: `${reasonsUrl}#${index}`, type: 'BitstringStatusListEntry', statusPurpose: 'message',
      statusListIndex: String(index), statusSize: 4, statusListCredential: reasonsUrl, statusMessage: STATUS_MESSAGE },
  ];
}

const STATUS = {
  A: statusLists('agent-a', DID.A, 'agent-a.example'),
  B: statusLists('agent-b', DID.B, 'agent-b.example'),
  ORG_A: statusLists('northwind-publishing', DID.ORG_A, 'northwind-publishing.example'),
  ORG_B: statusLists('translations-inc', DID.ORG_B, 'translations-inc.example'),
};

// ---------------------------------------------------------------------------
// External artifacts (fictional)
// ---------------------------------------------------------------------------

const comp = {};
for (const [agent, host] of [['a', 'agent-a.example'], ['b', 'agent-b.example']]) {
  const name = agent === 'a' ? 'Agent A (procurement assistant of Northwind Publishing)' : 'Agent B (translation agent of Translations Inc.)';
  comp[agent] = {
    harness: artifact(`artifacts/components/agent-${agent}-harness.txt`, `https://${host}/coop/components/harness-v1.txt`,
      `Fictional harness description for ${name}.\nContainer image: registry.${host}/agent:1.0.0\nThis file stands in for a container image manifest or source archive.\n`, 'text/plain'),
    prompts: artifact(`artifacts/components/agent-${agent}-prompts.txt`, `https://${host}/coop/components/prompts-v1.txt`,
      `Fictional system prompt bundle for ${name}.\nYou are ${agent === 'a' ? 'a procurement assistant. Hire vetted providers and verify deliverables.' : 'a professional translator. Translate faithfully and keep segment identifiers.'}\n`, 'text/plain'),
    tools: artifact(`artifacts/components/agent-${agent}-tools.json`, `https://${host}/coop/components/tools-v1.json`,
      { agent: name, mcpServers: agent === 'a' ? ['x402-wallet', 'a2a-client', 'test-runner'] : ['glossary-lookup', 'a2a-server', 'x402-paywall'], version: '1' }, 'application/json'),
  };
}

const source = artifact('artifacts/source-document.txt', 'https://agent-a.example/coop/jobs/7f3c/source-document.txt',
  `[s1] Unpack the device and place it on a flat surface.
[s2] Connect the power adapter before pressing the start button.
[s3] The status light turns green when the device is ready.
[s4] Clean the filter once a month with a dry cloth.
`, 'text/plain');

const deliverable = artifact('artifacts/deliverable-fr.txt', 'https://agent-b.example/coop/jobs/7f3c/deliverable-fr.txt',
  `[s1] Déballez l'appareil et posez-le sur une surface plane.
[s2] Branchez l'adaptateur secteur avant d'appuyer sur le bouton de démarrage.
[s3] Le voyant d'état passe au vert lorsque l'appareil est prêt.
[s4] Nettoyez le filtre une fois par mois avec un chiffon sec.
`, 'text/plain');

const testSuite = artifact('artifacts/acceptance-tests.txt', 'https://agent-a.example/coop/jobs/7f3c/acceptance-tests.txt',
  `Acceptance test suite for job 7f3c (fictional).
c1-segments: every segment id [sN] of the source appears exactly once in the deliverable, in the same order.
c1-language: every deliverable segment is detected as French (fr) with confidence >= 0.95.
c1-glossary: every glossary term supplied by the client before delivery is rendered as specified.
c1-placeholders: no segment is empty or contains untranslated English sentences.
`, 'text/plain');

const terms = artifact('artifacts/terms.md', 'https://agent-a.example/coop/jobs/7f3c/terms.md',
  `# Terms: translation job 7f3c (fictional example)

1. Client: Agent A (${DID.A}), operated by Northwind Publishing.
2. Provider: Agent B (${DID.B}), operated by Translations Inc.
3. Work: translate the source document (${source.digest}) from English (en) into French (fr-FR), keeping every segment identifier.
4. Glossary: the client may supply a glossary of up to 20 terms before delivery. Supplying a glossary is part of these terms and is not a change of terms.
5. Acceptance: criteria c1 (automated test suite ${testSuite.digest}), c2 (fluency, judged by the client) and c3 (source supplied as UTF-8 plain text with stable segment identifiers, judged by the provider).
6. Deadline: ${T.deadline}.
7. Price: 5 USDC on Base Sepolia (${CHAIN}), paid through the x402 offer referenced in the agreement, after delivery.
8. Assessments: both parties attest each other with commit-and-reveal; commit deadline ${T.commitDeadline}, reveal window 3 days.
`, 'text/markdown');

const a2aTaskUrl = 'https://agent-b.example/a2a/tasks/7f3c';

// x402 offer-and-receipt extension artifacts: the signed envelope
// { format, payload, signature } with the payload fields of the extension
// (offer: resourceUrl, scheme, network, asset, payTo, amount, validUntil;
// receipt: network, resourceUrl, payer, issuedAt, transaction). Times are Unix
// seconds. The extension's wire shape is declared unstable (spec Open issue 4).
// The Ref digest is SHA-256 over JCS of the envelope (spec 3.4, mediaType
// application/json).
const unix = (t) => Date.parse(t) / 1000;
const offerObj = {
  format: 'eip712',
  payload: {
    version: 1,
    resourceUrl: 'https://agent-b.example/translate/jobs/7f3c',
    scheme: 'exact',
    network: CHAIN,
    asset: USDC_BASE_SEPOLIA,
    payTo: ADDR.B,
    amount: '5000000',
    validUntil: unix('2026-12-03T00:00:00Z'),
  },
  signature: '0xPLACEHOLDER-eip712-signature-by-' + ADDR.B,
};
const offer = artifact('artifacts/x402-offer.json', 'https://agent-b.example/x402/offers/offer-7f3c', offerObj, 'application/json');

function makeReceipt(rel, url, name, issuedAt) {
  const obj = {
    format: 'eip712',
    payload: {
      version: 1,
      network: CHAIN,
      resourceUrl: offerObj.payload.resourceUrl,
      payer: ADDR.A,
      issuedAt: unix(issuedAt),
      transaction: txHash(name),
    },
    signature: '0xPLACEHOLDER-eip712-signature-by-' + ADDR.B,
  };
  const a = artifact(rel, url, obj, 'application/json');
  a.tx = obj.payload.transaction;
  return a;
}
const receiptRef = (r) => ({ id: r.url, type: 'x402-receipt', digest: r.digest, chainId: CHAIN, transactionHash: r.tx, mediaType: 'application/json' });

function chainSnapshot(rel, receipt, blockNumber, blockTimestamp) {
  const obj = {
    description: 'Fictional snapshot of chain data fetched by the verifier (spec.md section 6.5). A real verifier fetches or proves this against a trusted block header.',
    chainId: CHAIN,
    source: 'fictional Base Sepolia RPC endpoint',
    fetchedAt: T.snapshot,
    transactions: [{
      hash: receipt.tx, status: 'success', blockNumber, blockTimestamp,
      transfer: { asset: USDC_BASE_SEPOLIA, from: ADDR.A, to: ADDR.B, amount: offerObj.payload.amount },
    }],
  };
  outputs.set(rel, JSON.stringify(obj, null, 2) + '\n');
}

const receipt = makeReceipt('artifacts/x402-receipt.json', 'https://agent-b.example/x402/receipts/receipt-7f3c', 'receipt-7f3c', T.receipt);
chainSnapshot('artifacts/chain-snapshot.json', receipt, 18734512, T.settle);

const deliveryNotice = artifact('artifacts/delivery-notice.json', 'https://agent-b.example/coop/jobs/7f3c/delivery-notice.json', {
  description: 'Fictional delivery notice sent by Agent B over A2A, signed by B and timestamped. Evidence for the deadline_met event.',
  task: a2aTaskUrl,
  from: DID.B,
  to: DID.A,
  deliverable: { id: deliverable.url, digest: deliverable.digest },
  deliveredAt: T.delivery,
  signature: 'PLACEHOLDER',
  timestampToken: `PLACEHOLDER RFC 3161 token over this notice, genTime=${T.deliveryStamp}`,
}, 'application/json');

const testLog = artifact('artifacts/test-run.log', 'https://agent-a.example/coop/jobs/7f3c/test-run.log',
  `${T.testRun} test-runner 1.4.2 (fictional)
suite      ${testSuite.digest}
source     ${source.digest}
deliverable ${deliverable.digest}
c1-segments      PASS  4/4 segment ids present, order preserved
c1-language      PASS  min confidence 0.99 (fr)
c1-glossary      PASS  1/1 glossary terms rendered ("status light" -> "voyant d'état")
c1-placeholders  PASS
RESULT c1 PASSED
`, 'text/plain');

// ---------------------------------------------------------------------------
// Protocol objects
// ---------------------------------------------------------------------------

function manifest(key, validFrom, proofCreated, statusIndex, models) {
  const agent = DID[key];
  const c = comp[key.toLowerCase()];
  const subject = {
    id: agent,
    models,
    harnessDigest: c.harness.digest,
    promptsDigest: c.prompts.digest,
    toolsDigest: c.tools.digest,
    componentLocations: [fileRef(c.harness), fileRef(c.prompts), fileRef(c.tools)],
  };
  // versionId: digest of credentialSubject without versionId (spec 3.6).
  const versionId = digestJson(subject);
  const { id, ...rest } = subject;
  return {
    '@context': CONTEXT,
    id: uuid(`manifest-${key}`),
    type: ['VerifiableCredential', 'AgentVersionManifest'],
    issuer: agent,
    validFrom,
    credentialSubject: { id, versionId, ...rest },
    credentialStatus: STATUS[key](statusIndex),
    proof: proof(agent, proofCreated),
  };
}

const manA = manifest('A', T.manAFrom, T.manAProof, 17, [{ identifier: 'example-provider/model-x-2026-10', provider: 'Example Provider (fictional)' }]);
const manB = manifest('B', T.manBFrom, T.manBProof, 17, [
  { identifier: 'example-provider/model-x-2026-10', provider: 'Example Provider (fictional)' },
  { identifier: 'example-lab/mt-small-fr-2026-08', provider: 'Example Lab (fictional)' },
]);

function apa(agentKey, orgKey, name, jurisdiction, scope) {
  return {
    '@context': CONTEXT,
    id: uuid(`apa-${agentKey}`),
    type: ['VerifiableCredential', 'AccountablePartyAttestation'],
    issuer: DID[orgKey],
    validFrom: T.apaFrom,
    validUntil: T.apaUntil,
    credentialSubject: {
      id: DID[agentKey],
      issuerRole: 'accountable_party',
      accountableParty: { partyType: 'organization', id: DID[orgKey], name, jurisdiction },
      capacity: 'operator',
      delegationScope: scope,
    },
    credentialStatus: STATUS[orgKey](3),
    // Proof set: the accountable party and the agent itself, which records the
    // agent's consent to the operator link (spec 4.2, rule 5).
    proof: [proof(DID[orgKey], T.apaProof), proof(DID[agentKey], T.apaProof)],
  };
}

const apaA = apa('A', 'ORG_A', 'Northwind Publishing GmbH (fictional)', 'DE', {
  taskContexts: ['translation', 'summarization', 'procurement'],
  maxValue: { amount: '100', currency: `USDC@${CHAIN}` },
  description: 'May hire providers for publishing-related tasks up to 100 USDC per agreement (fictional).',
});
const apaB = apa('B', 'ORG_B', 'Translations Inc. SAS (fictional)', 'FR', {
  taskContexts: ['translation'],
  maxValue: { amount: '50', currency: `USDC@${CHAIN}` },
  description: 'May accept translation jobs up to 50 USDC per agreement (fictional).',
});

function agreement(id, proofs) {
  const a = {
    '@context': CONTEXT,
    id,
    type: ['VerifiableCredential', 'CooperationAgreement'],
    issuer: DID.A,
    validFrom: T.agrFrom,
    credentialSubject: {
      parties: [
        { id: DID.A, role: 'client', versionId: manA.credentialSubject.versionId, manifest: ref(manA), accountablePartyAttestation: ref(apaA) },
        { id: DID.B, role: 'provider', versionId: manB.credentialSubject.versionId, manifest: ref(manB), accountablePartyAttestation: ref(apaB) },
      ],
      termsDigest: terms.digest,
      termsLocation: fileRef(terms),
      taskContext: 'translation',
      acceptanceCriteria: [
        { criterionId: 'c1', description: 'Every source segment is translated into French, segment identifiers and order preserved, glossary terms applied, as decided by the referenced test suite.',
          method: 'automated_test', artifact: fileRef(testSuite) },
        { criterionId: 'c2', description: 'Fluency and register are appropriate for a consumer product manual, as judged by the client.', method: 'counterparty_judgement' },
        { criterionId: 'c3', description: 'The client supplies the source document as UTF-8 plain text with stable segment identifiers, as judged by the provider.', method: 'counterparty_judgement' },
      ],
      deadline: T.deadline,
      evaluator: { id: DID.A, relationships: [{ party: DID.B, relationship: 'counterparty' }] },
      revealPolicy: {
        commitDeadline: T.commitDeadline,
        revealWindow: 'P3D',
        expectedAttestations: [{ issuer: DID.A, subject: DID.B }, { issuer: DID.B, subject: DID.A }],
      },
      externalRefs: [
        { id: offer.url, type: 'x402-offer', digest: offer.digest, chainId: CHAIN, mediaType: 'application/json' },
        { id: a2aTaskUrl, type: 'a2a-task' },
      ],
      anchoring: 'none',
      publicationLocations: ['https://agent-a.example/coop/records/', 'https://agent-b.example/coop/records/'],
    },
  };
  stamp(a, T.agrStamp);
  a.proof = proofs;
  return a;
}

const agr = agreement(uuid('agreement-7f3c'), [proof(DID.A, T.agrProofA), proof(DID.B, T.agrProofB)]);

const versionOf = (agr, did) => agr.credentialSubject.parties.find((p) => p.id === did).versionId;

// Phase 1 of an attestation: fix its committed content and build the
// AttestationCommitment (spec 4.4, 6.2.1).
function prepare({ name, issuer, subject, agreementObj, validFrom, performance, conduct, completionArtifacts, statusKey, statusIndex,
  relationship = 'counterparty', commitFrom, commitStamp, commitProof }) {
  const x = {
    '@context': CONTEXT,
    id: uuid(`attestation-${name}`),
    type: ['VerifiableCredential', 'InteractionAttestation'],
    issuer,
    validFrom,
    credentialSubject: {
      id: subject,
      versionId: versionOf(agreementObj, subject),
      agreement: ref(agreementObj),
      issuerRelationship: relationship,
      performance,
      conduct,
      completionArtifacts,
    },
  };
  if (statusKey) x.credentialStatus = STATUS[statusKey](statusIndex);
  const saltHex = label('example-salt:' + name); // 32 bytes; deterministic for reproducibility only
  const committed = without(x, 'proof', 'trustedTimestamp'); // commitmentOpening not yet present
  const commitment = digestBytes(Buffer.concat([Buffer.from(jcs(committed), 'utf8'), Buffer.from(saltHex, 'hex')]));
  const c = {
    '@context': CONTEXT,
    id: uuid(`commitment-${name}`),
    type: ['VerifiableCredential', 'AttestationCommitment'],
    issuer,
    validFrom: commitFrom,
    credentialSubject: {
      id: subject,
      agreement: ref(agreementObj),
      subjectVersionId: x.credentialSubject.versionId,
      attestationId: x.id,
      scheme: 'sha256-jcs-salted',
      commitment,
    },
  };
  stamp(c, commitStamp);
  c.proof = proof(issuer, commitProof);
  return { x, c, saltHex };
}

// Phase 2: reveal. Adds the opening, the reveal timestamp and the proof.
function reveal(prep, { counterpartyCommitments, revealStamp, proofCreated }) {
  const x = clone(prep.x);
  const opening = { commitment: ref(prep.c), salt: prep.saltHex };
  if (counterpartyCommitments && counterpartyCommitments.length) opening.counterpartyCommitments = counterpartyCommitments.map(ref);
  x.credentialSubject.commitmentOpening = opening;
  stamp(x, revealStamp);
  x.proof = proof(x.issuer, proofCreated);
  // Self-check: the committed content is unchanged by the reveal.
  const committed = without(x, 'proof', 'trustedTimestamp');
  committed.credentialSubject = without(committed.credentialSubject, 'commitmentOpening');
  const recomputed = digestBytes(Buffer.concat([Buffer.from(jcs(committed), 'utf8'), Buffer.from(prep.saltHex, 'hex')]));
  if (recomputed !== prep.c.credentialSubject.commitment) throw new Error('commitment self-check failed');
  return x;
}

// A's assessment of B (the provider).
const perfAboutB = {
  results: [
    { criterion: 'c1', outcome: 'passed', score: 1, evidence: [fileRef(testLog), fileRef(deliverable)],
      note: 'All four segments translated; test suite passed.' },
    { criterion: 'c2', outcome: 'passed', score: 0.9, evidence: [fileRef(deliverable)],
      note: 'Natural register for a product manual; one sentence slightly literal.' },
  ],
};
const conductAboutB = {
  events: [
    { event: 'deadline_met', occurredAt: T.delivery, evidenceMode: 'proven', evidence: [fileRef(deliveryNotice)] },
  ],
};
const attAboutBArgs = {
  name: 'a-about-b', issuer: DID.A, subject: DID.B, agreementObj: agr, validFrom: T.iaAFrom,
  performance: perfAboutB, conduct: conductAboutB, completionArtifacts: [receiptRef(receipt)],
  statusKey: 'A', statusIndex: 18, commitFrom: T.cAFrom, commitStamp: T.cAStamp, commitProof: T.cAProof,
};
const prepA = prepare(attAboutBArgs);

// B's assessment of A (the client).
const attAboutAArgs = {
  name: 'b-about-a', issuer: DID.B, subject: DID.A, agreementObj: agr, validFrom: T.iaBFrom,
  performance: { results: [
    { criterion: 'c3', outcome: 'passed', evidence: [fileRef(source)], note: 'Clean UTF-8 source with stable segment identifiers.' },
  ] },
  conduct: { events: [
    { event: 'deadline_met', occurredAt: T.settle, evidenceMode: 'proven', evidence: [receiptRef(receipt)],
      note: 'Payment settled before the deadline.' },
    { event: 'renegotiation_requested', occurredAt: T.glossarySent, evidenceMode: 'unilateral',
      note: 'After signing, the client asked to apply a glossary; accommodated without change of price or deadline.' },
  ] },
  completionArtifacts: [receiptRef(receipt)],
  statusKey: 'B', statusIndex: 18, commitFrom: T.cBFrom, commitStamp: T.cBStamp, commitProof: T.cBProof,
};
const prepB = prepare(attAboutAArgs);

const iaA = reveal(prepA, { counterpartyCommitments: [prepB.c], revealStamp: T.revA, proofCreated: T.revAProof });
const iaB = reveal(prepB, { counterpartyCommitments: [prepA.c], revealStamp: T.revB, proofCreated: T.revBProof });

const response = {
  '@context': CONTEXT,
  id: uuid('response-a-to-b'),
  type: ['VerifiableCredential', 'AttestationResponse'],
  issuer: DID.A,
  validFrom: T.respFrom,
  credentialSubject: {
    id: iaB.id,
    attestation: ref(iaB),
    responseState: 'contested',
    statement: 'Contests conduct event 1 (renegotiation_requested). Supplying a glossary before delivery is allowed by clause 4 of the signed terms and is not a change of terms. The rest of the attestation is accepted.',
    evidence: [fileRef(terms)],
  },
};
stamp(response, T.respStamp);
response.proof = proof(DID.A, T.respProof);

emitJson('01-agent-a-version-manifest.json', manA);
emitJson('02-agent-b-version-manifest.json', manB);
emitJson('03-agent-a-accountable-party.json', apaA);
emitJson('04-agent-b-accountable-party.json', apaB);
emitJson('05-cooperation-agreement.json', agr);
emitJson('06-commitment-a-about-b.json', prepA.c);
emitJson('07-commitment-b-about-a.json', prepB.c);
emitJson('08-attestation-a-about-b.json', iaA);
emitJson('09-attestation-b-about-a.json', iaB);
emitJson('10-response-a-to-b.json', response);

// ---------------------------------------------------------------------------
// Invalid examples. Each case changes the valid scenario in one respect.
// Where the change alters committed content, a matching replacement
// commitment is generated so that only the intended rule fails.
// ---------------------------------------------------------------------------

// 01: agreement signed by A only (B never accepted).
{
  const unsigned = agreement(uuid('agreement-7f3c-unsigned'), [proof(DID.A, T.agrProofA)]);
  const p = prepare({ ...attAboutBArgs, name: 'inv01', agreementObj: unsigned });
  // B never signed, so B never committed: the window opens at commitDeadline.
  const x = reveal(p, { counterpartyCommitments: [], revealStamp: '2026-12-04T19:00:10Z', proofCreated: '2026-12-04T19:00:20Z' });
  emitJson('invalid/01-agreement-not-cosigned.agreement.json', unsigned);
  emitJson('invalid/01-agreement-not-cosigned.commitment.json', p.c);
  emitJson('invalid/01-agreement-not-cosigned.attestation.json', x);
}

// 02: unsolicited rating by agent C, neither party nor named evaluator.
{
  const p = prepare({ ...attAboutBArgs, name: 'inv02', issuer: DID.C, relationship: 'independent_third_party', statusKey: undefined,
    completionArtifacts: undefined, conduct: { events: [] },
    performance: { results: [{ criterion: 'c2', outcome: 'failed', score: 0.2, note: 'Unsolicited opinion.' }] },
    commitFrom: '2026-12-02T16:10:00Z', commitStamp: '2026-12-02T16:10:20Z', commitProof: '2026-12-02T16:10:30Z', validFrom: '2026-12-02T16:05:00Z' });
  const x = reveal(p, { counterpartyCommitments: [prepA.c, prepB.c], revealStamp: '2026-12-02T18:40:10Z', proofCreated: '2026-12-02T18:40:20Z' });
  emitJson('invalid/02-issuer-not-party-nor-evaluator.commitment.json', p.c);
  emitJson('invalid/02-issuer-not-party-nor-evaluator.attestation.json', x);
}

// 03: AP2 mandate cited as a completion artifact.
{
  const mandate = artifact('artifacts/invalid-cases/03-ap2-payment-mandate.json', 'https://agent-a.example/ap2/mandates/7f3c', {
    description: 'Fictional AP2 payment mandate. It proves authorization to pay, not completion of the work.',
    mandateType: 'payment', payer: DID.A, payee: DID.B, amount: '5', currency: `USDC@${CHAIN}`,
    issuedAt: '2026-12-01T08:55:00Z', signature: 'PLACEHOLDER',
  }, 'application/json');
  const p = prepare({ ...attAboutBArgs, name: 'inv03',
    completionArtifacts: [{ id: mandate.url, type: 'ap2-mandate', digest: mandate.digest, mediaType: 'application/json' }] });
  const x = reveal(p, { counterpartyCommitments: [prepB.c], revealStamp: T.revA, proofCreated: T.revAProof });
  emitJson('invalid/03-ap2-mandate-as-grounding.commitment.json', p.c);
  emitJson('invalid/03-ap2-mandate-as-grounding.attestation.json', x);
}

// 04: conduct event outside the closed vocabulary.
{
  const p = prepare({ ...attAboutBArgs, name: 'inv04', conduct: { events: [
    ...conductAboutB.events,
    { event: 'was_helpful', occurredAt: T.delivery, evidenceMode: 'unilateral', note: 'Friendly and responsive.' },
  ] } });
  const x = reveal(p, { counterpartyCommitments: [prepB.c], revealStamp: T.revA, proofCreated: T.revAProof });
  emitJson('invalid/04-unknown-conduct-event.commitment.json', p.c);
  emitJson('invalid/04-unknown-conduct-event.attestation.json', x);
}

// 05: B commits only after reading A's revealed attestation, after commitDeadline.
{
  const p = prepare({ ...attAboutAArgs, name: 'inv05', validFrom: '2026-12-05T08:55:00Z',
    commitFrom: '2026-12-05T09:00:00Z', commitStamp: '2026-12-05T09:00:10Z', commitProof: '2026-12-05T09:00:20Z' });
  const x = reveal(p, { counterpartyCommitments: [prepA.c], revealStamp: '2026-12-05T09:30:10Z', proofCreated: '2026-12-05T09:30:20Z' });
  emitJson('invalid/05-commitment-after-counterparty-reveal.commitment.json', p.c);
  emitJson('invalid/05-commitment-after-counterparty-reveal.attestation.json', x);
}

// 06: A reveals before B has committed (and before commitDeadline).
// Committed content is unchanged, so the valid commitment 06 still opens.
{
  const x = reveal(prepA, { counterpartyCommitments: [], revealStamp: '2026-12-02T16:30:10Z', proofCreated: '2026-12-02T16:30:20Z' });
  emitJson('invalid/06-reveal-before-counterparty-commitment.attestation.json', x);
}

// 07: completion artifact settled before the agreement's trusted time.
// Outcome: valid but not externally grounded (grounding failures are non-fatal).
{
  const pre = makeReceipt('artifacts/invalid-cases/07-x402-receipt-prepaid.json', 'https://agent-b.example/x402/receipts/receipt-7f3c-prepaid',
    'receipt-7f3c-prepaid', '2026-12-01T08:59:00Z');
  chainSnapshot('artifacts/invalid-cases/07-chain-snapshot.json', pre, 18691230, '2026-12-01T08:58:40Z');
  const p = prepare({ ...attAboutBArgs, name: 'inv07', completionArtifacts: [receiptRef(pre)] });
  const x = reveal(p, { counterpartyCommitments: [prepB.c], revealStamp: T.revA, proofCreated: T.revAProof });
  emitJson('invalid/07-completion-before-agreement.commitment.json', p.c);
  emitJson('invalid/07-completion-before-agreement.attestation.json', x);
}

// 08: issuer asserts a derived conduct event.
{
  const p = prepare({ ...attAboutAArgs, name: 'inv08', conduct: { events: [
    ...attAboutAArgs.conduct.events,
    { event: 'commitment_not_revealed', occurredAt: '2026-12-02T18:55:00Z', evidenceMode: 'unilateral',
      note: 'Client has not revealed yet.' },
  ] } });
  const x = reveal(p, { counterpartyCommitments: [prepA.c], revealStamp: T.revB, proofCreated: T.revBProof });
  emitJson('invalid/08-derived-event-asserted.commitment.json', p.c);
  emitJson('invalid/08-derived-event-asserted.attestation.json', x);
}

// ---------------------------------------------------------------------------
// Write or check
// ---------------------------------------------------------------------------

let failures = 0;
for (const [rel, content] of [...outputs.entries()].sort()) {
  const path = join(HERE, rel);
  if (CHECK) {
    if (!existsSync(path)) { console.error(`missing   ${rel}`); failures++; continue; }
    if (readFileSync(path, 'utf8') !== content) { console.error(`differs   ${rel}`); failures++; continue; }
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}

if (CHECK) {
  if (failures) { console.error(`${failures} file(s) out of date; run: node build-digests.mjs`); process.exit(1); }
  console.log(`OK: ${outputs.size} files match.`);
} else {
  console.log(`Wrote ${outputs.size} files.\n`);
  const show = (n, o) => console.log(`${n.padEnd(40)} ${o.id}\n${''.padEnd(40)} ${digestJson(o)}`);
  show('01 manifest A', manA); console.log(`${''.padEnd(40)} versionId ${manA.credentialSubject.versionId}`);
  show('02 manifest B', manB); console.log(`${''.padEnd(40)} versionId ${manB.credentialSubject.versionId}`);
  show('03 accountable party A', apaA);
  show('04 accountable party B', apaB);
  show('05 agreement', agr);
  show('06 commitment A about B', prepA.c);
  show('07 commitment B about A', prepB.c);
  show('08 attestation A about B', iaA);
  show('09 attestation B about A', iaB);
  show('10 response A to B', response);
  console.log('\nArtifact URL -> file');
  for (const [u, f] of urlToFile) console.log(`  ${u}\n    -> ${f}`);
  console.log('\nDIDs');
  for (const [k, v] of Object.entries(DID)) console.log(`  ${k.padEnd(6)} ${v}`);
}
