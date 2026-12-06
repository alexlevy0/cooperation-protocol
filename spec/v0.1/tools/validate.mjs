#!/usr/bin/env node
// Cooperation Protocol v0.1 (Draft) -- zero-dependency validator for the
// companion files of spec/v0.1/spec.md.
//
// Usage (from the repository root):
//
//   node spec/v0.1/tools/validate.mjs              validate schemas, vocab, context coverage, examples
//   node spec/v0.1/tools/validate.mjs --strict     also treat consistency warnings as errors
//   node spec/v0.1/tools/validate.mjs --self-test  run the built-in unit tests only
//
// Requirements: Node 24 or later, no packages (only node: built-ins).
// Paths are resolved relative to this script, so the working directory does
// not matter.
//
// What it checks
// --------------
// 1. Parsing. Every *.json / *.jsonld file under schemas/, vocab/, context/ and
//    examples/ must parse as I-JSON: valid JSON, no byte order mark, no
//    duplicate member names (spec.md section 3.1, last rule).
//
// 2. Schemas. Each schema may use only this JSON Schema 2020-12 keyword subset
//    (fixed by the v0.1 brief):
//      $schema $id $ref $defs type properties required additionalProperties
//      items enum const pattern minItems maxItems minLength oneOf anyOf allOf
//      contains format description title
//    Further constraints: `$ref` must be a local "#/$defs/<name>" pointer that
//    resolves; `$defs` only at the schema root; `additionalProperties` must be a
//    boolean; `items` must be a single schema (no tuple form); `$schema`, if
//    present, must be the 2020-12 meta-schema URI. Any other keyword is an
//    error, so an author cannot silently rely on a keyword this validator does
//    not implement. `format` is an annotation only (never asserted).
//    Every one of the nine object types of spec.md section 2.1 must have a
//    schema at schemas/<ObjectType>.schema.json.
//
// 3. Examples. Every JSON file under examples/ (excluding examples/invalid/)
//    whose top-level `type` array contains one of the nine object types is
//    validated against schemas/<ObjectType>.schema.json and reported PASS or
//    FAIL with JSON-pointer error paths. JSON files without a protocol type
//    (for example a terms document or an x402 receipt used as a digest target)
//    are reported as SKIP and are not errors.
//
// 4. Vocabularies. Schema enums that implement a closed vocabulary must list
//    exactly the terms of the corresponding vocab file. Because unknown
//    keywords are forbidden in schemas, the mapping is by PROPERTY NAME, using
//    the table VOCAB_PROPERTY_MAP below:
//
//      property name        vocab file                         accepted enum
//      -------------------  ---------------------------------  ---------------------------------
//      event                conduct-events.json                all terms (preferred), or the
//                                                              assertable subset (terms whose
//                                                              modes are not only "derived"),
//                                                              which produces a warning
//      taskContext          task-contexts.json                 all terms
//      taskContexts         task-contexts.json                 all terms (enum on `items`)
//      relationship         evaluator-relationships.json       all terms
//      issuerRelationship   evaluator-relationships.json       all terms
//      reason               revocation-reasons.json            all terms
//      category             revocation-reasons.json            terms whose class is safety,
//                                                              misconduct or security (spec 4.9)
//      responseState        response-states.json               all terms
//      relation             version-relations.json             all terms
//      capacity             accountable-party-capacities.json  all terms
//      type                 reference-types.json               special rule, see below
//
//    The effective value set of a property schema is computed through $ref,
//    enum, const and `items` (intersected), allOf (intersected) and
//    anyOf/oneOf (united). Where a mapped property is declared in `properties`
//    of a definition, its effective set must equal an accepted set; a mapped
//    property (other than `type`) without enum/const there is an error, since
//    closed vocabularies must be enforced by the schema. Where it appears in
//    `properties` inside an allOf/anyOf/oneOf/contains branch (a conditional
//    refinement, for example the per-event evidence modes of ConductEvent),
//    its values only need to be terms of the vocabulary.
//    Rule for `type`: if the effective set contains "VerifiableCredential"
//    (the credential type array) or shares no value with the reference-types
//    vocabulary, the property is not a Ref type and is ignored. Otherwise
//    every value must be a reference type (a restricted Ref may list a
//    subset). The definition `$defs/Ref`, when present, must cover exactly the
//    reference types (union over its anyOf/oneOf branches). The reference-types
//    vocab file itself must equal the closed list of spec.md section 3.7.2
//    (REFERENCE_TYPES below).
//    The definition `$defs/StatusMessage`, when present, must map each status
//    value ("const", or an anchored pattern of literal characters and simple
//    classes such as "^0x[aA]$") to the reason with that "status" in
//    revocation-reasons.json and cover all of them; a branch with an
//    unconstrained message may only cover status values that have no reason
//    (0x0 and reserved values); a branch that pins such a value must use the
//    fixed message "none" (0x0) or "reserved" (0xB to 0xF) (spec.md 3.9, 5.4).
//
//    Vocab file shape: the terms are read from the first top-level array among
//    "terms", "values", "entries", "items", "members" (or the only top-level
//    array property, or a top-level array). An element is a string, or an
//    object whose term is in "value", "term", "code", "name" or "id" (in that
//    order; for "id", the part after "#" when it is an IRI). Filters read
//    "modes" (array) or "mode" (string), "class" and "status".
//
// 5. Cross-file references (valid examples only). Every Ref object
//    ({ "id", "type", ... } with `type` from spec.md section 3.7.2) is checked:
//    - type is one of the nine object types: an example with that top-level
//      `id` must exist, have that type, and its object digest (spec.md 3.4:
//      "sha256:" + hex SHA-256 of JCS of the complete object, proof and
//      trustedTimestamp included) must equal the Ref's `digest`;
//    - any other type with `content`: the base64-decoded bytes must match
//      `digest`;
//    - any other type with `digest`, whose `id` is a URL whose last path
//      segment equals the file name of exactly one file under examples/
//      (excluding invalid/): that file must match `digest` (raw-byte digest
//      for type `file`, spec.md 3.4; otherwise JCS digest for .json files and
//      raw-byte digest for other files);
//    - otherwise, if some file under examples/ (excluding invalid/) has
//      exactly that digest, the reference counts as matched by content;
//      otherwise the target is external and reported as not checked (not an
//      error).
//    Placeholder convention: a digest whose 64 hex digits are all the same
//    character (for example "sha256:000...0") is an explicit placeholder; a
//    placeholder that is unresolved or mismatched is a warning, not an error.
//    Duplicate top-level `id`s among valid examples are errors.
//
// 6. Consistency (warnings; errors with --strict), valid examples and each
//    invalid case's evidence set:
//    - AgentVersionManifest: `versionId` equals the recomputed version
//      identifier (spec.md 3.6);
//    - every `trustedTimestamp[*].imprint` equals the recomputed timestamp
//      imprint (spec.md 3.8.2);
//    - InteractionAttestation whose commitment resolves: attestationId matches
//      and the sha256-jcs-salted commitment recomputes (spec.md 6.2.1).
//    Signatures and timestamp tokens are NOT verified (examples carry
//    placeholder proofs; real test vectors come with the reference
//    implementation).
//
// 7. Invalid examples (examples/invalid/). Each is validated against its
//    schema. The expected result for every file is fixed in INVALID_EXPECTED
//    below ("fail" = the case is meant to fail its schema; "pass" = the case
//    breaks a semantic rule that only a verifier checks); a file whose result
//    differs from its expectation, or that has no expectation, is an error.
//    Each case's evidence set (the valid examples plus the case's own files,
//    which replace nothing but add new ids) is then checked for cross-file
//    references and consistency as in items 5 and 6, so that a case breaks only
//    its intended rule.
//
// 8. Context coverage. Every property name used in a schema, and every
//    constant type name (object types, reference types, timestamp evidence
//    types), must be a term of context/v0.1.jsonld or one of the VC 2.0 terms
//    this profile reuses (VC_TERMS below).
//
// 9. Semantic step-4 checks (spec.md 6.1.2), valid examples: score in [0, 1];
//    unique criterionIds and component names; revealWindow between PT1H and
//    P30D; commitDeadline later than deadline; termsLocation.digest equal to
//    termsDigest; erc8183-job chainId equal to its locator prefix; each status
//    value 0x0-0xF exactly once per statusMessage. Also agreement consistency
//    (spec.md 4.3 rules 2 and 3: distinct parties and roles, evaluator
//    relationships, the exact expectedAttestations set, at most one proof per
//    signer). Findings are errors.
//
// Exit code: 0 only if there are no errors; 1 otherwise; 2 on bad usage.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// ---------------------------------------------------------------------------
// Constants from spec.md
// ---------------------------------------------------------------------------

const SPEC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The nine object types (spec.md section 2.1). */
const OBJECT_TYPES = [
  'AgentVersionManifest',
  'AccountablePartyAttestation',
  'CooperationAgreement',
  'AttestationCommitment',
  'InteractionAttestation',
  'AttestationResponse',
  'OperatorHandover',
  'OperatorFreeze',
  'IncidentReport',
];

/** Closed list of reference types (spec.md section 3.7.2). */
const REFERENCE_TYPES = [
  ...OBJECT_TYPES,
  'file',
  'x402-offer',
  'x402-receipt',
  'erc8183-job',
  'a2a-task',
  'ap2-mandate',
  'eas-attestation',
  'erc8004-feedback',
];

const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';

const ALLOWED_KEYWORDS = new Set([
  '$schema', '$id', '$ref', '$defs', 'type', 'properties', 'required',
  'additionalProperties', 'items', 'enum', 'const', 'pattern', 'minItems',
  'maxItems', 'minLength', 'oneOf', 'anyOf', 'allOf', 'contains', 'format',
  'description', 'title',
]);

const JSON_TYPES = new Set(['null', 'boolean', 'object', 'array', 'number', 'integer', 'string']);

/**
 * Property name -> vocabulary file and accepted enum sets (see header, item 4).
 * `accept` lists subset names in order of preference; the first is the
 * preferred one, matching a later one yields a warning.
 */
const VOCAB_PROPERTY_MAP = {
  event: { vocab: 'conduct-events.json', accept: ['all', 'assertable'] },
  taskContext: { vocab: 'task-contexts.json', accept: ['all'] },
  taskContexts: { vocab: 'task-contexts.json', accept: ['all'] },
  relationship: { vocab: 'evaluator-relationships.json', accept: ['all'] },
  issuerRelationship: { vocab: 'evaluator-relationships.json', accept: ['all'] },
  reason: { vocab: 'revocation-reasons.json', accept: ['all'] },
  category: { vocab: 'revocation-reasons.json', accept: ['incident'] },
  responseState: { vocab: 'response-states.json', accept: ['all'] },
  relation: { vocab: 'version-relations.json', accept: ['all'] },
  capacity: { vocab: 'accountable-party-capacities.json', accept: ['all'] },
  type: { vocab: 'reference-types.json', accept: ['ref-type'] },
};

/** Vocabulary files listed in spec.md section 5 (all must exist). */
const VOCAB_FILES = [
  'conduct-events.json',
  'task-contexts.json',
  'evaluator-relationships.json',
  'revocation-reasons.json',
  'response-states.json',
  'version-relations.json',
  'accountable-party-capacities.json',
  'reference-types.json',
];

const INCIDENT_CLASSES = new Set(['safety', 'misconduct', 'security']);

/**
 * Terms defined by the VC 2.0 context (https://www.w3.org/ns/credentials/v2)
 * that this profile reuses without redefining (header, item 8).
 */
const VC_TERMS = new Set([
  '@context', 'id', 'type', 'issuer', 'validFrom', 'validUntil', 'credentialSubject', 'credentialStatus', 'proof',
  'name', 'description', 'mediaType',
  'DataIntegrityProof', 'cryptosuite', 'proofPurpose', 'verificationMethod', 'created', 'proofValue',
  'BitstringStatusListEntry', 'statusPurpose', 'statusListIndex', 'statusListCredential', 'statusSize', 'statusMessage',
  'statusReference', 'status', 'message',
]);

/** Expected schema result of every invalid example (header, item 7). */
const INVALID_EXPECTED = {
  '01-agreement-not-cosigned.agreement.json': 'fail',
  '01-agreement-not-cosigned.attestation.json': 'pass',
  '01-agreement-not-cosigned.commitment.json': 'pass',
  '02-issuer-not-party-nor-evaluator.attestation.json': 'pass',
  '02-issuer-not-party-nor-evaluator.commitment.json': 'pass',
  '03-ap2-mandate-as-grounding.attestation.json': 'fail',
  '03-ap2-mandate-as-grounding.commitment.json': 'pass',
  '04-unknown-conduct-event.attestation.json': 'fail',
  '04-unknown-conduct-event.commitment.json': 'pass',
  '05-commitment-after-counterparty-reveal.attestation.json': 'pass',
  '05-commitment-after-counterparty-reveal.commitment.json': 'pass',
  '06-reveal-before-counterparty-commitment.attestation.json': 'pass',
  '07-completion-before-agreement.attestation.json': 'pass',
  '07-completion-before-agreement.commitment.json': 'pass',
  '08-derived-event-asserted.attestation.json': 'pass',
  '08-derived-event-asserted.commitment.json': 'pass',
};

// ---------------------------------------------------------------------------
// JSON parsing (I-JSON checks)
// ---------------------------------------------------------------------------

function escapePointerToken(token) {
  return String(token).replace(/~/g, '~0').replace(/\//g, '~1');
}

function showPointer(ptr) {
  return ptr === '' ? '(root)' : ptr;
}

/** Returns JSON pointers of members whose name repeats within one object. Text must be valid JSON. */
function findDuplicateKeys(text) {
  const dups = [];
  const n = text.length;
  let i = 0;
  const ws = () => {
    while (i < n && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) i++;
  };
  const str = () => {
    const start = i;
    i++;
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i));
  };
  const val = (ptr) => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++;
      ws();
      if (text[i] === '}') { i++; return; }
      const seen = new Set();
      for (;;) {
        ws();
        const key = str();
        const p = `${ptr}/${escapePointerToken(key)}`;
        if (seen.has(key)) dups.push(p);
        seen.add(key);
        ws();
        i++; // ':'
        val(p);
        ws();
        if (text[i] === ',') { i++; continue; }
        i++; // '}'
        return;
      }
    }
    if (c === '[') {
      i++;
      ws();
      if (text[i] === ']') { i++; return; }
      let idx = 0;
      for (;;) {
        val(`${ptr}/${idx++}`);
        ws();
        if (text[i] === ',') { i++; continue; }
        i++; // ']'
        return;
      }
    }
    if (c === '"') { str(); return; }
    while (i < n && !',]} \t\n\r'.includes(text[i])) i++;
  };
  val('');
  return dups;
}

/** Parses text as I-JSON. Throws an Error with a readable message on failure. */
function parseIJson(text) {
  if (text.charCodeAt(0) === 0xfeff) throw new Error('byte order mark is not allowed');
  const value = JSON.parse(text);
  const dups = findDuplicateKeys(text);
  if (dups.length) throw new Error(`duplicate member name(s) at ${dups.join(', ')}`);
  return value;
}

// ---------------------------------------------------------------------------
// JCS (RFC 8785) and digests (spec.md 3.3, 3.4, 3.6, 3.8.2, 6.2.1)
// ---------------------------------------------------------------------------

/** JCS serialization of a JSON value (as a JS string; encode as UTF-8 for hashing). */
function jcs(value) {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new Error('JCS: non-finite number');
      // ECMAScript Number serialization, as RFC 8785 section 3.2.2.3 requires; -0 becomes "0".
      return JSON.stringify(value);
    case 'string':
      if (!value.isWellFormed()) throw new Error('JCS: string contains a lone surrogate');
      // JSON.stringify escapes exactly as RFC 8785 section 3.2.2.2 requires for well-formed strings.
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(jcs).join(',')}]`;
      // Default sort compares UTF-16 code units, which is the RFC 8785 member order.
      const keys = Object.keys(value).sort();
      return `{${keys.map((k) => {
        if (!k.isWellFormed()) throw new Error('JCS: member name contains a lone surrogate');
        return `${JSON.stringify(k)}:${jcs(value[k])}`;
      }).join(',')}}`;
    }
    default:
      throw new Error(`JCS: unsupported value of type ${typeof value}`);
  }
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** "sha256:<hex>" over JCS of a JSON value. */
function digestJson(value) {
  return `sha256:${sha256Hex(Buffer.from(jcs(value), 'utf8'))}`;
}

/** "sha256:<hex>" over raw bytes. */
function digestBytes(bytes) {
  return `sha256:${sha256Hex(bytes)}`;
}

function without(obj, ...keys) {
  const copy = { ...obj };
  for (const k of keys) delete copy[k];
  return copy;
}

/** Object digest (spec.md 3.4): over the complete object, proof and trustedTimestamp included. */
function objectDigest(obj) {
  return digestJson(obj);
}

/** Version identifier (spec.md 3.6): credentialSubject without versionId. */
function versionIdOf(manifest) {
  return digestJson(without(manifest.credentialSubject, 'versionId'));
}

/** Timestamp imprint (spec.md 3.8.2): object without proof and trustedTimestamp. */
function imprintOf(obj) {
  return digestJson(without(obj, 'proof', 'trustedTimestamp'));
}

/** Committed content (spec.md 6.2.1). */
function committedContent(attestation) {
  const c = without(attestation, 'proof', 'trustedTimestamp');
  if (c.credentialSubject && typeof c.credentialSubject === 'object') {
    c.credentialSubject = without(c.credentialSubject, 'commitmentOpening');
  }
  return c;
}

/** sha256-jcs-salted commitment (spec.md 6.2.1); saltHex is the revealed lowercase hex salt. */
function commitmentOf(attestation, saltHex) {
  if (typeof saltHex !== 'string' || !/^([0-9a-f]{2})+$/.test(saltHex)) {
    throw new Error('salt is not an even-length lowercase hex string');
  }
  const bytes = Buffer.concat([
    Buffer.from(jcs(committedContent(attestation)), 'utf8'),
    Buffer.from(saltHex, 'hex'),
  ]);
  return digestBytes(bytes);
}

function isPlaceholderDigest(d) {
  return typeof d === 'string' && /^sha256:([0-9a-f])\1{63}$/.test(d);
}

// ---------------------------------------------------------------------------
// JSON Schema subset: static check of a schema
// ---------------------------------------------------------------------------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function resolveRef(root, ref) {
  const m = /^#\/\$defs\/([^/]+)$/.exec(ref);
  if (!m) return undefined;
  const name = m[1].replace(/~1/g, '/').replace(/~0/g, '~');
  if (!isPlainObject(root) || !isPlainObject(root.$defs)) return undefined;
  return Object.prototype.hasOwnProperty.call(root.$defs, name) ? root.$defs[name] : undefined;
}

/** Returns a list of error strings ("<schema pointer>: <message>"). Empty means the schema is usable. */
function checkSchema(root) {
  const errors = [];
  const err = (ptr, msg) => errors.push(`#${ptr}: ${msg}`);
  const isNonNegInt = (v) => Number.isInteger(v) && v >= 0;

  const walk = (node, ptr, isRoot) => {
    if (typeof node === 'boolean') return;
    if (!isPlainObject(node)) { err(ptr, 'a schema must be an object or a boolean'); return; }
    for (const key of Object.keys(node)) {
      if (!ALLOWED_KEYWORDS.has(key)) err(ptr, `unsupported keyword "${key}"`);
    }
    if ('$schema' in node) {
      if (!isRoot) err(ptr, '"$schema" is only allowed at the schema root');
      else if (node.$schema !== DRAFT_2020_12) err(ptr, `"$schema" must be "${DRAFT_2020_12}"`);
    }
    if ('$id' in node && typeof node.$id !== 'string') err(ptr, '"$id" must be a string');
    if ('title' in node && typeof node.title !== 'string') err(ptr, '"title" must be a string');
    if ('description' in node && typeof node.description !== 'string') err(ptr, '"description" must be a string');
    if ('format' in node && typeof node.format !== 'string') err(ptr, '"format" must be a string');
    if ('$ref' in node) {
      if (typeof node.$ref !== 'string' || !/^#\/\$defs\/[^/]+$/.test(node.$ref)) {
        err(ptr, `"$ref" must be a local "#/$defs/<name>" reference, got ${JSON.stringify(node.$ref)}`);
      } else if (resolveRef(root, node.$ref) === undefined) {
        err(ptr, `"$ref" ${node.$ref} does not resolve`);
      }
    }
    if ('$defs' in node) {
      if (!isRoot) err(ptr, '"$defs" is only allowed at the schema root');
      if (!isPlainObject(node.$defs)) err(ptr, '"$defs" must be an object');
      else for (const [k, s] of Object.entries(node.$defs)) walk(s, `${ptr}/$defs/${escapePointerToken(k)}`, false);
    }
    if ('type' in node) {
      const types = Array.isArray(node.type) ? node.type : [node.type];
      if (types.length === 0 || !types.every((t) => typeof t === 'string' && JSON_TYPES.has(t))) {
        err(ptr, `"type" must be a JSON type name or an array of them, got ${JSON.stringify(node.type)}`);
      }
    }
    if ('properties' in node) {
      if (!isPlainObject(node.properties)) err(ptr, '"properties" must be an object');
      else for (const [k, s] of Object.entries(node.properties)) walk(s, `${ptr}/properties/${escapePointerToken(k)}`, false);
    }
    if ('required' in node) {
      const r = node.required;
      if (!Array.isArray(r) || !r.every((x) => typeof x === 'string') || new Set(r).size !== r.length) {
        err(ptr, '"required" must be an array of unique strings');
      }
    }
    if ('additionalProperties' in node && typeof node.additionalProperties !== 'boolean') {
      err(ptr, '"additionalProperties" must be a boolean in this profile');
    }
    if ('items' in node) {
      if (Array.isArray(node.items)) err(ptr, '"items" must be a single schema (tuple form is not supported)');
      else walk(node.items, `${ptr}/items`, false);
    }
    if ('contains' in node) walk(node.contains, `${ptr}/contains`, false);
    for (const k of ['oneOf', 'anyOf', 'allOf']) {
      if (k in node) {
        if (!Array.isArray(node[k]) || node[k].length === 0) err(ptr, `"${k}" must be a non-empty array`);
        else node[k].forEach((s, i) => walk(s, `${ptr}/${k}/${i}`, false));
      }
    }
    if ('enum' in node && (!Array.isArray(node.enum) || node.enum.length === 0)) err(ptr, '"enum" must be a non-empty array');
    if ('pattern' in node) {
      if (typeof node.pattern !== 'string') err(ptr, '"pattern" must be a string');
      else {
        try { new RegExp(node.pattern, 'u'); } catch (e) { err(ptr, `"pattern" is not a valid ECMA-262 regular expression: ${e.message}`); }
      }
    }
    for (const k of ['minItems', 'maxItems', 'minLength']) {
      if (k in node && !isNonNegInt(node[k])) err(ptr, `"${k}" must be a non-negative integer`);
    }
  };

  if (!isPlainObject(root) && typeof root !== 'boolean') {
    errors.push('#: the schema root must be an object or a boolean');
    return errors;
  }
  walk(root, '', true);
  return errors;
}

// ---------------------------------------------------------------------------
// JSON Schema subset: instance validation (2020-12 semantics)
// ---------------------------------------------------------------------------

const regexCache = new Map();
function getRegex(pattern) {
  let re = regexCache.get(pattern);
  if (!re) { re = new RegExp(pattern, 'u'); regexCache.set(pattern, re); }
  return re;
}

function matchesType(value, t) {
  switch (t) {
    case 'null': return value === null;
    case 'boolean': return typeof value === 'boolean';
    case 'object': return isPlainObject(value);
    case 'array': return Array.isArray(value);
    case 'number': return typeof value === 'number';
    case 'integer': return typeof value === 'number' && Number.isInteger(value);
    case 'string': return typeof value === 'string';
    default: return false;
  }
}

function jsonTypeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function deepEqual(a, b) {
  return jcs(a) === jcs(b);
}

function short(value) {
  const s = JSON.stringify(value);
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
}

/**
 * Validates `instance` against `schema` (which must have passed checkSchema).
 * Returns an array of { path, schemaPath, message }.
 */
function validateInstance(instance, schema, root = schema) {
  const errors = [];
  validateNode(instance, schema, root, '', '#', errors);
  return errors;
}

function validateNode(inst, s, root, ip, sp, errs) {
  const add = (keyword, message) => errs.push({ path: ip, schemaPath: `${sp}/${keyword}`, message });
  if (s === true) return;
  if (s === false) { errs.push({ path: ip, schemaPath: sp, message: 'no value is allowed here (schema false)' }); return; }

  if (typeof s.$ref === 'string') {
    const target = resolveRef(root, s.$ref);
    validateNode(inst, target, root, ip, s.$ref, errs);
  }

  if ('type' in s) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    if (!types.some((t) => matchesType(inst, t))) {
      add('type', `expected ${types.join(' or ')}, got ${jsonTypeOf(inst)}`);
      return; // further keywords would only add noise
    }
  }
  if ('enum' in s && !s.enum.some((e) => deepEqual(e, inst))) {
    add('enum', `value ${short(inst)} is not one of ${short(s.enum)}`);
  }
  if ('const' in s && !deepEqual(s.const, inst)) {
    add('const', `value ${short(inst)} must equal ${short(s.const)}`);
  }

  if (typeof inst === 'string') {
    if ('pattern' in s && !getRegex(s.pattern).test(inst)) add('pattern', `value ${short(inst)} does not match ${s.pattern}`);
    if ('minLength' in s && [...inst].length < s.minLength) add('minLength', `string is shorter than ${s.minLength} characters`);
  }

  if (Array.isArray(inst)) {
    if ('minItems' in s && inst.length < s.minItems) add('minItems', `array has ${inst.length} items, fewer than ${s.minItems}`);
    if ('maxItems' in s && inst.length > s.maxItems) add('maxItems', `array has ${inst.length} items, more than ${s.maxItems}`);
    if ('items' in s) inst.forEach((el, i) => validateNode(el, s.items, root, `${ip}/${i}`, `${sp}/items`, errs));
    if ('contains' in s) {
      const ok = inst.some((el, i) => {
        const e = [];
        validateNode(el, s.contains, root, `${ip}/${i}`, `${sp}/contains`, e);
        return e.length === 0;
      });
      if (!ok) add('contains', 'no array item matches the "contains" schema');
    }
  }

  if (isPlainObject(inst)) {
    if (Array.isArray(s.required)) {
      for (const r of s.required) {
        if (!Object.prototype.hasOwnProperty.call(inst, r)) add('required', `missing required property "${r}"`);
      }
    }
    const props = isPlainObject(s.properties) ? s.properties : {};
    for (const [k, sub] of Object.entries(props)) {
      if (Object.prototype.hasOwnProperty.call(inst, k)) {
        validateNode(inst[k], sub, root, `${ip}/${escapePointerToken(k)}`, `${sp}/properties/${escapePointerToken(k)}`, errs);
      }
    }
    if (s.additionalProperties === false) {
      for (const k of Object.keys(inst)) {
        if (!Object.prototype.hasOwnProperty.call(props, k)) {
          errs.push({ path: `${ip}/${escapePointerToken(k)}`, schemaPath: `${sp}/additionalProperties`, message: `property "${k}" is not allowed` });
        }
      }
    }
  }

  if (Array.isArray(s.allOf)) s.allOf.forEach((sub, i) => validateNode(inst, sub, root, ip, `${sp}/allOf/${i}`, errs));

  for (const k of ['anyOf', 'oneOf']) {
    if (!Array.isArray(s[k])) continue;
    const results = s[k].map((sub, i) => {
      const e = [];
      validateNode(inst, sub, root, ip, `${sp}/${k}/${i}`, e);
      return e;
    });
    const matching = results.map((e, i) => (e.length === 0 ? i : -1)).filter((i) => i >= 0);
    if (matching.length === 0) {
      const best = results.reduce((a, b) => (b.length < a.length ? b : a));
      add(k, `value matches none of the ${results.length} "${k}" branches; closest branch errors follow`);
      for (const e of best) errs.push({ ...e, message: `  (${k} branch) ${e.message}` });
    } else if (k === 'oneOf' && matching.length > 1) {
      add(k, `value matches ${matching.length} "oneOf" branches (${matching.join(', ')}); exactly one is required`);
    }
  }
}

// ---------------------------------------------------------------------------
// Vocabularies
// ---------------------------------------------------------------------------

/** Extracts [{ value, raw }] from a vocab file. Throws if no term list is found. */
function extractTerms(json) {
  let list;
  if (Array.isArray(json)) list = json;
  else if (isPlainObject(json)) {
    for (const k of ['terms', 'values', 'entries', 'items', 'members']) {
      if (Array.isArray(json[k])) { list = json[k]; break; }
    }
    if (!list) {
      const arrays = Object.values(json).filter(Array.isArray);
      if (arrays.length === 1) list = arrays[0];
    }
  }
  if (!list) throw new Error('no term list found (expected a "terms" array or similar)');
  return list.map((el, i) => {
    if (typeof el === 'string') return { value: el, raw: {} };
    if (isPlainObject(el)) {
      for (const k of ['value', 'term', 'code', 'name']) if (typeof el[k] === 'string') return { value: el[k], raw: el };
      if (typeof el.id === 'string') {
        const h = el.id.lastIndexOf('#');
        return { value: h >= 0 ? el.id.slice(h + 1) : el.id, raw: el };
      }
    }
    throw new Error(`term ${i} has no recognizable value`);
  });
}

/** Named accepted sets for a vocab. Missing metadata yields an Error object instead of a Set. */
function vocabSubsets(entries) {
  const all = new Set(entries.map((e) => e.value));
  const modesOf = (raw) => (Array.isArray(raw.modes) ? raw.modes : typeof raw.mode === 'string' ? [raw.mode] : null);
  let assertable;
  if (entries.every((e) => modesOf(e.raw))) {
    assertable = new Set(entries.filter((e) => modesOf(e.raw).some((m) => m !== 'derived')).map((e) => e.value));
  } else assertable = new Error('vocab entries lack "modes"');
  let incident;
  if (entries.every((e) => typeof e.raw.class === 'string')) {
    incident = new Set(entries.filter((e) => INCIDENT_CLASSES.has(e.raw.class)).map((e) => e.value));
  } else incident = new Error('vocab entries lack "class"');
  let statusPairs;
  if (entries.every((e) => typeof e.raw.status === 'string')) statusPairs = new Map(entries.map((e) => [e.raw.status, e.value]));
  else statusPairs = new Error('vocab entries lack "status"');
  return { all, assertable, incident, statusPairs };
}

function setEquals(a, b) {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function setDiff(a, b) {
  return [...a].filter((x) => !b.has(x));
}

/**
 * Effective set of string values allowed by a property schema, or null when
 * the schema does not restrict values with enum/const. Semantics: $ref, enum,
 * const, `items` and allOf branches intersect; anyOf/oneOf branches unite (a
 * branch without a restriction makes the union unrestricted). Non-string
 * enum/const values are ignored.
 */
function effectiveValues(s, root, seen = new Set()) {
  if (!isPlainObject(s)) return null;
  const sets = [];
  if (typeof s.$ref === 'string' && !seen.has(s.$ref)) {
    const r = effectiveValues(resolveRef(root, s.$ref), root, new Set([...seen, s.$ref]));
    if (r) sets.push(r);
  }
  if (Array.isArray(s.enum)) sets.push(new Set(s.enum.filter((e) => typeof e === 'string')));
  if ('const' in s) sets.push(new Set(typeof s.const === 'string' ? [s.const] : []));
  if (s.items) { const r = effectiveValues(s.items, root, seen); if (r) sets.push(r); }
  if (Array.isArray(s.allOf)) for (const b of s.allOf) { const r = effectiveValues(b, root, seen); if (r) sets.push(r); }
  for (const k of ['anyOf', 'oneOf']) {
    if (!Array.isArray(s[k])) continue;
    const branches = s[k].map((b) => effectiveValues(b, root, seen));
    if (branches.every(Boolean)) sets.push(new Set(branches.flatMap((b) => [...b])));
  }
  if (sets.length === 0) return null;
  return sets.reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
}

/**
 * Visits every subschema object: fn(node, pointer, defName, conditional).
 * `conditional` is true inside allOf/anyOf/oneOf/contains branches, where
 * property schemas refine a property declared elsewhere.
 */
function walkSchemas(root, fn) {
  const visit = (node, ptr, defName, conditional) => {
    if (!isPlainObject(node)) return;
    fn(node, ptr, defName, conditional);
    if (isPlainObject(node.$defs)) for (const [k, s] of Object.entries(node.$defs)) visit(s, `${ptr}/$defs/${escapePointerToken(k)}`, k, false);
    if (isPlainObject(node.properties)) for (const [k, s] of Object.entries(node.properties)) visit(s, `${ptr}/properties/${escapePointerToken(k)}`, defName, false);
    if (node.items) visit(node.items, `${ptr}/items`, defName, conditional);
    if (node.contains) visit(node.contains, `${ptr}/contains`, defName, true);
    for (const k of ['allOf', 'anyOf', 'oneOf']) if (Array.isArray(node[k])) node[k].forEach((s, i) => visit(s, `${ptr}/${k}/${i}`, defName, true));
  };
  visit(root, '', null, false);
}

/** Union of the `type` values of a Ref definition, through its anyOf/oneOf branches. */
function refDefTypes(def, root, seen = new Set()) {
  const out = new Set();
  if (!isPlainObject(def)) return out;
  if (isPlainObject(def.properties) && def.properties.type) {
    for (const v of effectiveValues(def.properties.type, root) || []) out.add(v);
  }
  if (typeof def.$ref === 'string' && !seen.has(def.$ref)) {
    seen.add(def.$ref);
    for (const v of refDefTypes(resolveRef(root, def.$ref), root, seen)) out.add(v);
  }
  for (const k of ['anyOf', 'oneOf', 'allOf']) {
    if (Array.isArray(def[k])) for (const b of def[k]) for (const v of refDefTypes(b, root, seen)) out.add(v);
  }
  return out;
}

/**
 * Expands an anchored pattern made only of literal characters and simple
 * character classes (for example "^0x1$" or "^0x[aA]$") into the set of
 * strings it matches. Returns null for any other pattern.
 */
function patternLiterals(p) {
  if (typeof p !== 'string') return null;
  const m = /^\^(.*)\$$/.exec(p);
  if (!m) return null;
  let out = [''];
  const body = m[1];
  for (let i = 0; i < body.length; i++) {
    let chars;
    if (body[i] === '[') {
      const end = body.indexOf(']', i);
      if (end < 0) return null;
      const cls = body.slice(i + 1, end);
      if (!/^[0-9A-Za-z_-]+$/.test(cls) || cls.startsWith('^')) return null;
      chars = [];
      for (let k = 0; k < cls.length; k++) {
        if (cls[k + 1] === '-' && k + 2 < cls.length) {
          for (let c = cls.charCodeAt(k); c <= cls.charCodeAt(k + 2); c++) chars.push(String.fromCharCode(c));
          k += 2;
        } else chars.push(cls[k]);
      }
      i = end;
    } else if (/[0-9A-Za-z_]/.test(body[i])) chars = [body[i]];
    else return null;
    out = out.flatMap((prefix) => chars.map((c) => prefix + c));
    if (out.length > 256) return null;
  }
  return new Set(out);
}

/**
 * Cross-checks schema enums against vocabularies (header, item 4).
 * `vocabs` maps vocab file name -> subsets (from vocabSubsets) or an Error.
 * Returns { errors: string[], warnings: string[] }.
 */
function checkVocabEnums(root, vocabs) {
  const errors = [];
  const warnings = [];
  const refTypes = new Set(REFERENCE_TYPES);
  const listDiff = (want, have) => `missing [${setDiff(want, have).join(', ')}], extra [${setDiff(have, want).join(', ')}]`;

  // $defs/Ref must cover exactly the reference types.
  if (isPlainObject(root) && isPlainObject(root.$defs) && root.$defs.Ref) {
    const types = refDefTypes(root.$defs.Ref, root);
    if (!setEquals(types, refTypes)) errors.push(`#/$defs/Ref: reference types differ from reference-types.json: ${listDiff(refTypes, types)}`);
  }

  // $defs/StatusMessage must map status values to reasons exactly as revocation-reasons.json does.
  const reasons = vocabs['revocation-reasons.json'];
  if (isPlainObject(root) && isPlainObject(root.$defs) && isPlainObject(root.$defs.StatusMessage)) {
    const def = root.$defs.StatusMessage;
    const where = '#/$defs/StatusMessage';
    if (!(reasons && reasons.statusPairs instanceof Map)) {
      errors.push(`${where}: cannot check against revocation-reasons.json: ${reasons && reasons.statusPairs ? reasons.statusPairs.message : 'vocab not loaded'}`);
    } else {
      // Each branch maps a set of status values to one reason, or leaves the message free
      // (allowed only for status values without a reason: 0x0 and the reserved values).
      // Status values without a reason may also be pinned to their fixed messages:
      // "none" for 0x0 and "reserved" for the reserved values (spec.md 3.9, 5.4).
      const kw = def.anyOf ? 'anyOf' : 'oneOf';
      const branches = (def[kw] || []).map((b) => (isPlainObject(b) && typeof b.$ref === 'string' ? resolveRef(root, b.$ref) : b));
      const have = new Set();
      const free = new Set();
      for (const [i, b] of branches.entries()) {
        const props = isPlainObject(b) && isPlainObject(b.properties) ? b.properties : {};
        const st = props.status;
        const statuses = !isPlainObject(st) ? null : typeof st.const === 'string' ? new Set([st.const]) : patternLiterals(st.pattern);
        const message = props.message ? effectiveValues(props.message, root) : null;
        if (!statuses) { errors.push(`${where}/${kw}/${i}: status must be a const or a pattern of literals and simple classes`); continue; }
        const norm = [...new Set([...statuses].map((x) => x.toLowerCase()))];
        if (message === null) norm.forEach((x) => free.add(x));
        else if (message.size === 1) {
          const m = [...message][0];
          for (const x of norm) {
            if (reasons.statusPairs.has(x) || [...reasons.statusPairs.keys()].some((k) => k.toLowerCase() === x)) have.add(`${x}=${m}`);
            else if (m !== (x === '0x0' ? 'none' : 'reserved')) errors.push(`${where}/${kw}/${i}: status ${x} has no reason; its message must be "${x === '0x0' ? 'none' : 'reserved'}", found "${m}"`);
          }
        }
        else errors.push(`${where}/${kw}/${i}: message must be a single reason or unconstrained`);
      }
      const want = new Set([...reasons.statusPairs].map(([st, v]) => `${st.toLowerCase()}=${v}`));
      if (!setEquals(have, want)) errors.push(`${where}: status/message pairs differ from revocation-reasons.json: ${listDiff(want, have)}`);
      const reasoned = new Set([...reasons.statusPairs.keys()].map((x) => x.toLowerCase()));
      const overlap = [...free].filter((x) => reasoned.has(x));
      if (overlap.length) errors.push(`${where}: status value(s) [${overlap.join(', ')}] carry a reason in revocation-reasons.json but accept any message`);
    }
  }

  walkSchemas(root, (node, ptr, defName, conditional) => {
    if (!isPlainObject(node.properties)) return;
    for (const [name, sub] of Object.entries(node.properties)) {
      if (!Object.prototype.hasOwnProperty.call(VOCAB_PROPERTY_MAP, name)) continue;
      const map = VOCAB_PROPERTY_MAP[name];
      const where = `#${ptr}/properties/${escapePointerToken(name)}`;
      const values = effectiveValues(sub, root);

      if (name === 'type') {
        if (!values || values.has('VerifiableCredential') || ![...values].some((v) => refTypes.has(v))) continue;
        const extra = setDiff(values, refTypes);
        if (extra.length) errors.push(`${where}: reference type value(s) not in ${map.vocab}: [${extra.join(', ')}]`);
        continue;
      }

      const vocab = vocabs[map.vocab];
      if (vocab instanceof Error || vocab === undefined) {
        errors.push(`${where}: cannot check against ${map.vocab}: ${vocab ? vocab.message : 'vocab file not loaded'}`);
        continue;
      }
      if (conditional) {
        // A refinement inside an applicator branch: values must be terms of the vocabulary.
        if (values) {
          const extra = setDiff(values, vocab.all);
          if (extra.length) errors.push(`${where}: value(s) not in ${map.vocab}: [${extra.join(', ')}]`);
        }
        continue;
      }
      if (!values) { errors.push(`${where}: closed-vocabulary property "${name}" has no enum (expected terms of ${map.vocab})`); continue; }
      let matched = -1;
      for (let i = 0; i < map.accept.length; i++) {
        const set = vocab[map.accept[i]];
        if (set instanceof Set && setEquals(values, set)) { matched = i; break; }
      }
      if (matched === 0) continue;
      if (matched > 0) {
        warnings.push(`${where}: enum equals the "${map.accept[matched]}" subset of ${map.vocab}; the full list "${map.accept[0]}" is preferred`);
        continue;
      }
      const primary = vocab[map.accept[0]];
      if (primary instanceof Error) { errors.push(`${where}: cannot build the "${map.accept[0]}" subset of ${map.vocab}: ${primary.message}`); continue; }
      errors.push(`${where}: enum does not match ${map.vocab} (${map.accept[0]}): ${listDiff(primary, values)}`);
    }
  });
  return { errors, warnings };
}

// ---------------------------------------------------------------------------
// Cross-file references and consistency
// ---------------------------------------------------------------------------

/** Calls cb(refObject, pointer) for every Ref-shaped object inside `json`. */
function walkRefs(json, cb, ptr = '') {
  if (Array.isArray(json)) { json.forEach((v, i) => walkRefs(v, cb, `${ptr}/${i}`)); return; }
  if (!isPlainObject(json)) return;
  if (ptr !== '' && typeof json.id === 'string' && typeof json.type === 'string' && REFERENCE_TYPES.includes(json.type)) cb(json, ptr);
  for (const [k, v] of Object.entries(json)) walkRefs(v, cb, `${ptr}/${escapePointerToken(k)}`);
}

function lastPathSegment(id) {
  try {
    const u = new URL(id);
    if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== 'file:') return null;
    const seg = u.pathname.split('/').filter(Boolean).pop();
    return seg ? decodeURIComponent(seg) : null;
  } catch {
    return null;
  }
}

/**
 * Checks Refs in one example document.
 * docsById: Map id -> { file, json, type }. fileIndex: Map basename -> [{ file, digest() }].
 * digestIndex: optional function returning a Map digest -> file of all local files.
 * Returns { errors, warnings, checked, external }.
 */
function checkRefs(doc, file, docsById, fileIndex, digestIndex = null) {
  const errors = [];
  const warnings = [];
  let checked = 0;
  let external = 0;
  walkRefs(doc, (ref, ptr) => {
    const at = `${file}#${ptr}`;
    const placeholder = isPlaceholderDigest(ref.digest);
    const problem = (msg) => (placeholder ? warnings : errors).push(`${at}: ${msg}${placeholder ? ' (placeholder digest)' : ''}`);
    if (OBJECT_TYPES.includes(ref.type)) {
      const target = docsById.get(ref.id);
      if (!target) { problem(`unresolved reference to ${ref.type} ${ref.id} (no example with this id)`); return; }
      if (target.type !== ref.type) { errors.push(`${at}: reference type ${ref.type} but ${target.file} is a ${target.type}`); return; }
      if (typeof ref.digest !== 'string') { errors.push(`${at}: reference to a protocol object has no digest`); return; }
      const actual = objectDigest(target.json);
      if (actual !== ref.digest) problem(`digest mismatch for ${ref.id} (${target.file}): reference has ${ref.digest}, recomputed ${actual}`);
      else checked++;
      return;
    }
    if (typeof ref.content === 'string') {
      const actual = digestBytes(Buffer.from(ref.content, 'base64'));
      if (actual !== ref.digest) problem(`inline content does not match digest: reference has ${ref.digest}, recomputed ${actual}`);
      else checked++;
      return;
    }
    const seg = typeof ref.digest === 'string' ? lastPathSegment(ref.id) : null;
    const candidates = seg ? fileIndex.get(seg) || [] : [];
    if (candidates.length === 1) {
      let actual;
      // spec.md 3.4: a Ref of type `file` is digested over raw bytes, even for JSON content.
      const digestOf = ref.type === 'file' && candidates[0].rawDigest ? candidates[0].rawDigest : candidates[0].digest;
      try { actual = digestOf(); } catch (e) { errors.push(`${at}: cannot digest local file ${candidates[0].file}: ${e.message}`); return; }
      if (actual !== ref.digest) problem(`digest mismatch for local file ${candidates[0].file}: reference has ${ref.digest}, recomputed ${actual}`);
      else checked++;
      return;
    }
    if (candidates.length > 1) warnings.push(`${at}: ${ref.id} matches several local files by name`);
    if (typeof ref.digest === 'string' && digestIndex && digestIndex().has(ref.digest)) { checked++; return; }
    external++;
  });
  return { errors, warnings, checked, external };
}

/** Consistency checks of section 6 of the header. Returns string[] of findings. */
function checkConsistency(doc, file, type, docsById) {
  const findings = [];
  if (type === 'AgentVersionManifest' && isPlainObject(doc.credentialSubject)) {
    const expected = versionIdOf(doc);
    const actual = doc.credentialSubject.versionId;
    if (actual !== expected && !isPlaceholderDigest(actual)) findings.push(`${file}: versionId ${actual} differs from recomputed ${expected} (spec 3.6)`);
  }
  if (Array.isArray(doc.trustedTimestamp)) {
    const expected = imprintOf(doc);
    doc.trustedTimestamp.forEach((t, i) => {
      if (isPlainObject(t) && t.imprint !== expected && !isPlaceholderDigest(t.imprint)) {
        findings.push(`${file}#/trustedTimestamp/${i}/imprint: ${t.imprint} differs from recomputed ${expected} (spec 3.8.2)`);
      }
    });
  }
  if (type === 'InteractionAttestation') {
    const opening = doc.credentialSubject && doc.credentialSubject.commitmentOpening;
    const cref = opening && opening.commitment;
    const target = cref && docsById.get(cref.id);
    if (target && target.type === 'AttestationCommitment' && isPlainObject(target.json.credentialSubject)) {
      const ccs = target.json.credentialSubject;
      if (ccs.attestationId !== doc.id) findings.push(`${file}: commitment ${cref.id} has attestationId ${ccs.attestationId}, attestation id is ${doc.id} (spec 6.2.2)`);
      try {
        const expected = commitmentOf(doc, opening.salt);
        if (ccs.commitment !== expected && !isPlaceholderDigest(ccs.commitment)) {
          findings.push(`${file}: commitment in ${target.file} is ${ccs.commitment}, recomputed from this attestation and its salt ${expected} (spec 6.2.1)`);
        }
      } catch (e) {
        findings.push(`${file}: cannot recompute commitment: ${e.message}`);
      }
    }
  }
  return findings;
}

/** Returns the protocol object type of a parsed document, or null. */
function protocolTypeOf(doc) {
  if (!isPlainObject(doc) || !Array.isArray(doc.type)) return null;
  const found = OBJECT_TYPES.filter((t) => doc.type.includes(t));
  return found.length === 1 ? found[0] : null;
}

// ---------------------------------------------------------------------------
// Context coverage (header, item 8)
// ---------------------------------------------------------------------------

/** Property names and constant type names used in a schema. */
function schemaTerms(root) {
  const names = new Set();
  const types = new Set();
  const visit = (n) => {
    if (Array.isArray(n)) { n.forEach(visit); return; }
    if (!isPlainObject(n)) return;
    if (isPlainObject(n.properties)) {
      for (const [k, sub] of Object.entries(n.properties)) {
        names.add(k);
        if (k === 'type' && isPlainObject(sub)) {
          const vals = effectiveValues(sub, root);
          if (vals) for (const v of vals) types.add(v);
        }
      }
    }
    for (const v of Object.values(n)) visit(v);
  };
  visit(root);
  return { names, types };
}

/** Returns error strings for schema terms that the context does not define (header, item 8). */
function checkContextCoverage(context, schemasByName) {
  const errors = [];
  const ctx = isPlainObject(context) && isPlainObject(context['@context']) ? context['@context'] : null;
  if (!ctx) return ['context/v0.1.jsonld: no "@context" object'];
  const defined = (t) => Object.prototype.hasOwnProperty.call(ctx, t) || VC_TERMS.has(t);
  for (const [name, schema] of schemasByName) {
    const { names, types } = schemaTerms(schema);
    for (const n of names) if (!defined(n)) errors.push(`schemas/${name}.schema.json: property "${n}" has no term in context/v0.1.jsonld or the VC 2.0 context`);
    for (const t of types) if (t !== 'VerifiableCredential' && !defined(t)) errors.push(`schemas/${name}.schema.json: type "${t}" has no term in context/v0.1.jsonld or the VC 2.0 context`);
  }
  return [...new Set(errors)];
}

// ---------------------------------------------------------------------------
// Semantic step-4 checks and agreement consistency (header, item 9)
// ---------------------------------------------------------------------------

/** Seconds in an ISO 8601 duration restricted to days, hours, minutes, seconds (spec.md 3.1), or null. */
function durationSeconds(d) {
  const m = typeof d === 'string' && /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(d);
  if (!m || d === 'P' || d.endsWith('T')) return null;
  return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0);
}

const proofSigner = (p) => (isPlainObject(p) && typeof p.verificationMethod === 'string' ? p.verificationMethod.split('#')[0] : null);

/** Returns findings (strings) for the checks of header item 9 on one protocol object. */
function semanticChecks(doc, type) {
  const out = [];
  const cs = isPlainObject(doc.credentialSubject) ? doc.credentialSubject : {};
  const dupes = (arr) => arr.filter((v, i) => arr.indexOf(v) !== i);
  // Status messages: each value 0x0-0xF exactly once.
  const statuses = Array.isArray(doc.credentialStatus) ? doc.credentialStatus : [];
  statuses.forEach((e, i) => {
    if (!isPlainObject(e) || e.statusPurpose !== 'message' || !Array.isArray(e.statusMessage)) return;
    const vals = e.statusMessage.map((m) => (isPlainObject(m) && typeof m.status === 'string' ? m.status.toLowerCase() : null));
    const want = Array.from({ length: 16 }, (_, k) => `0x${k.toString(16)}`);
    const missing = want.filter((v) => !vals.includes(v));
    if (missing.length || dupes(vals).length) out.push(`/credentialStatus/${i}/statusMessage: each status 0x0-0xF must appear exactly once (missing [${missing.join(', ')}], repeated [${[...new Set(dupes(vals))].join(', ')}]) (spec 3.9)`);
  });
  // Proof sets: at most one proof per signer (spec 3.2).
  if (Array.isArray(doc.proof)) {
    const signers = doc.proof.map(proofSigner).filter(Boolean);
    if (dupes(signers).length) out.push(`/proof: more than one proof by ${[...new Set(dupes(signers))].join(', ')} (spec 3.2, unexpected_proof)`);
  }
  // erc8183-job chainId equals its locator prefix (spec 3.7.3), anywhere in the object.
  walkRefs(doc, (ref, ptr) => {
    if (ref.type === 'erc8183-job' && typeof ref.chainId === 'string' && !ref.id.startsWith(`${ref.chainId}:0x`)) {
      out.push(`${ptr}: erc8183-job chainId ${ref.chainId} differs from the prefix of ${ref.id} (spec 3.7.3)`);
    }
  });
  if (type === 'AgentVersionManifest') {
    const names = (cs.additionalComponents || []).map((c) => c && c.name);
    if (dupes(names).length) out.push(`/credentialSubject/additionalComponents: duplicate component name(s) ${dupes(names).join(', ')} (spec 4.1)`);
  }
  if (type === 'InteractionAttestation') {
    const results = (cs.performance && Array.isArray(cs.performance.results)) ? cs.performance.results : [];
    results.forEach((r, i) => {
      if (isPlainObject(r) && 'score' in r && !(typeof r.score === 'number' && r.score >= 0 && r.score <= 1)) out.push(`/credentialSubject/performance/results/${i}/score: ${r.score} is outside [0, 1] (spec 4.5)`);
    });
  }
  if (type === 'CooperationAgreement') {
    const ids = (cs.acceptanceCriteria || []).map((c) => c && c.criterionId);
    if (dupes(ids).length) out.push(`/credentialSubject/acceptanceCriteria: duplicate criterionId(s) ${dupes(ids).join(', ')} (spec 4.3)`);
    const rp = isPlainObject(cs.revealPolicy) ? cs.revealPolicy : {};
    const w = durationSeconds(rp.revealWindow);
    if (w === null || w < 3600 || w > 30 * 86400) out.push(`/credentialSubject/revealPolicy/revealWindow: ${rp.revealWindow} is not between PT1H and P30D (spec 4.3)`);
    if (!(Date.parse(rp.commitDeadline) > Date.parse(cs.deadline))) out.push(`/credentialSubject/revealPolicy/commitDeadline: ${rp.commitDeadline} is not later than deadline ${cs.deadline} (spec 4.3)`);
    if (isPlainObject(cs.termsLocation) && cs.termsLocation.digest !== cs.termsDigest) out.push('/credentialSubject/termsLocation/digest: differs from termsDigest (spec 4.3)');
    // Rule 3 (agreement_inconsistent).
    const parties = Array.isArray(cs.parties) ? cs.parties : [];
    const pids = parties.map((x) => x && x.id);
    const roles = parties.map((x) => x && x.role);
    if (parties.length === 2 && (pids[0] === pids[1] || roles[0] === roles[1])) out.push('/credentialSubject/parties: parties must have distinct DIDs and roles (spec 4.3 rule 3)');
    const ev = isPlainObject(cs.evaluator) ? cs.evaluator : {};
    const rels = Array.isArray(ev.relationships) ? ev.relationships : [];
    const wantRel = pids.filter((d) => d !== ev.id).sort();
    const haveRel = rels.map((r) => r && r.party).sort();
    if (jcs(wantRel) !== jcs(haveRel)) out.push('/credentialSubject/evaluator/relationships: must have one entry per party other than the evaluator (spec 4.3)');
    if (pids.includes(ev.id) && rels.some((r) => r && r.relationship !== 'counterparty')) out.push('/credentialSubject/evaluator/relationships: a party named as evaluator must declare counterparty (spec 4.3 rule 3)');
    const pairs = (rp.expectedAttestations || []).map((e) => `${e && e.issuer} -> ${e && e.subject}`).sort();
    const wantPairs = [];
    if (pids.length === 2) {
      wantPairs.push(`${pids[0]} -> ${pids[1]}`, `${pids[1]} -> ${pids[0]}`);
      if (typeof ev.id === 'string' && !pids.includes(ev.id)) wantPairs.push(`${ev.id} -> ${pids[0]}`, `${ev.id} -> ${pids[1]}`);
    }
    if (jcs(pairs) !== jcs(wantPairs.sort())) out.push('/credentialSubject/revealPolicy/expectedAttestations: must be exactly the party pairs and, for a third-party evaluator, the evaluator pairs (spec 4.3)');
    // Rule 2: proofs only by parties and the named evaluator.
    if (Array.isArray(doc.proof)) {
      const allowed = new Set([...pids, ev.id]);
      for (const sgn of doc.proof.map(proofSigner)) if (sgn && !allowed.has(sgn)) out.push(`/proof: proof by ${sgn}, who is neither a party nor the named evaluator (spec 4.3 rule 2, unexpected_proof)`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Main run
// ---------------------------------------------------------------------------

function listFiles(dir, exclude = () => false) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const p = join(dir, name);
    if (exclude(p)) continue;
    if (statSync(p).isDirectory()) out.push(...listFiles(p, exclude));
    else out.push(p);
  }
  return out;
}

function formatSchemaErrors(errs, indent = '    ') {
  return errs.map((e) => `${indent}${showPointer(e.path)}: ${e.message}  [schema ${e.schemaPath}]`).join('\n');
}

function run({ strict }) {
  const rel = (p) => relative(SPEC_DIR, p);
  const errors = [];
  const warnings = [];
  const error = (msg) => { errors.push(msg); console.log(`  ERROR ${msg}`); };
  const warn = (msg) => { warnings.push(msg); console.log(`  WARN  ${msg}`); };
  const isJson = (p) => extname(p) === '.json' || extname(p) === '.jsonld';

  const dirs = {
    schemas: join(SPEC_DIR, 'schemas'),
    vocab: join(SPEC_DIR, 'vocab'),
    context: join(SPEC_DIR, 'context'),
    examples: join(SPEC_DIR, 'examples'),
  };
  const invalidDir = join(dirs.examples, 'invalid');

  // 1. Parse ---------------------------------------------------------------
  console.log('== Parsing JSON files');
  const parsed = new Map(); // abs path -> value
  let parsedCount = 0;
  for (const [name, dir] of Object.entries(dirs)) {
    if (!existsSync(dir)) { error(`missing directory ${rel(dir)}/`); continue; }
    for (const p of listFiles(dir).filter(isJson)) {
      try {
        parsed.set(p, parseIJson(readFileSync(p, 'utf8')));
        parsedCount++;
      } catch (e) {
        error(`${rel(p)}: parse error: ${e.message}`);
      }
    }
    if (name === 'context' && existsSync(dir) && !existsSync(join(dir, 'v0.1.jsonld'))) error('missing context/v0.1.jsonld');
  }
  console.log(`  ${parsedCount} file(s) parsed`);

  // 2. Schemas -------------------------------------------------------------
  console.log('== Checking schemas (keyword subset)');
  const schemas = new Map(); // object type or file stem -> schema (only usable ones)
  for (const p of listFiles(dirs.schemas).filter((f) => f.endsWith('.schema.json'))) {
    if (!parsed.has(p)) continue;
    const stem = basename(p, '.schema.json');
    const schemaErrors = checkSchema(parsed.get(p));
    if (schemaErrors.length) for (const e of schemaErrors) error(`${rel(p)}${e}`);
    else { schemas.set(stem, parsed.get(p)); console.log(`  OK    ${rel(p)}`); }
  }
  for (const p of listFiles(dirs.schemas).filter((f) => isJson(f) && !f.endsWith('.schema.json'))) {
    warn(`${rel(p)}: not named *.schema.json; ignored`);
  }
  for (const t of OBJECT_TYPES) {
    if (!existsSync(join(dirs.schemas, `${t}.schema.json`))) error(`missing schema schemas/${t}.schema.json`);
  }

  // 3. Vocabularies ----------------------------------------------------------
  console.log('== Checking vocabularies against schema enums');
  const vocabs = {};
  for (const f of VOCAB_FILES) {
    const p = join(dirs.vocab, f);
    if (!existsSync(p)) { error(`missing vocab/${f}`); vocabs[f] = new Error('file missing'); continue; }
    if (!parsed.has(p)) { vocabs[f] = new Error('file did not parse'); continue; }
    try {
      const entries = extractTerms(parsed.get(p));
      const values = entries.map((e) => e.value);
      const dupTerms = values.filter((v, i) => values.indexOf(v) !== i);
      if (dupTerms.length) error(`vocab/${f}: duplicate term(s) ${[...new Set(dupTerms)].join(', ')}`);
      vocabs[f] = vocabSubsets(entries);
      console.log(`  OK    vocab/${f} (${values.length} terms)`);
    } catch (e) {
      error(`vocab/${f}: ${e.message}`);
      vocabs[f] = e;
    }
  }
  const refVocab = vocabs['reference-types.json'];
  if (refVocab && !(refVocab instanceof Error)) {
    const specSet = new Set(REFERENCE_TYPES);
    if (!setEquals(refVocab.all, specSet)) {
      error(`vocab/reference-types.json differs from spec.md 3.7.2: missing [${setDiff(specSet, refVocab.all).join(', ')}], extra [${setDiff(refVocab.all, specSet).join(', ')}]`);
    }
  }
  for (const [stem, schema] of schemas) {
    const r = checkVocabEnums(schema, vocabs);
    for (const e of r.errors) error(`schemas/${stem}.schema.json${e}`);
    for (const w of r.warnings) warn(`schemas/${stem}.schema.json${w}`);
  }

  // 3b. Context coverage ------------------------------------------------------
  console.log('== Checking context coverage of schema terms');
  const ctxPath = join(dirs.context, 'v0.1.jsonld');
  if (parsed.has(ctxPath)) {
    const cov = checkContextCoverage(parsed.get(ctxPath), schemas);
    cov.forEach(error);
    if (!cov.length) console.log(`  OK    every schema property and type name has a term (${schemas.size} schemas)`);
  }

  // 4. Examples ------------------------------------------------------------
  console.log('== Validating examples');
  const exampleFiles = listFiles(dirs.examples, (p) => p === invalidDir);
  const docsById = new Map();
  const protocolDocs = [];
  let pass = 0;
  let fail = 0;
  let skipped = 0;
  for (const p of exampleFiles.filter(isJson)) {
    if (!parsed.has(p)) continue; // already reported as a parse error
    const doc = parsed.get(p);
    const type = protocolTypeOf(doc);
    if (!type) { skipped++; console.log(`  SKIP  ${rel(p)} (not a protocol object)`); continue; }
    protocolDocs.push({ file: rel(p), json: doc, type });
    if (typeof doc.id === 'string') {
      if (docsById.has(doc.id)) error(`${rel(p)}: duplicate id ${doc.id} (also in ${docsById.get(doc.id).file})`);
      else docsById.set(doc.id, { file: rel(p), json: doc, type });
    }
    const schema = schemas.get(type);
    if (!schema) { fail++; error(`${rel(p)} (${type}): no usable schema schemas/${type}.schema.json`); continue; }
    const errs = validateInstance(doc, schema);
    if (errs.length === 0) { pass++; console.log(`  PASS  ${rel(p)} (${type})`); }
    else {
      fail++;
      errors.push(`${rel(p)}: ${errs.length} schema error(s)`);
      console.log(`  FAIL  ${rel(p)} (${type})\n${formatSchemaErrors(errs)}`);
    }
  }

  // 5. References ----------------------------------------------------------
  console.log('== Checking cross-file references');
  const fileIndex = new Map();
  for (const p of exampleFiles) {
    const name = basename(p);
    if (!fileIndex.has(name)) fileIndex.set(name, []);
    fileIndex.get(name).push({
      file: rel(p),
      digest: () => (isJson(p) ? digestJson(parseIJson(readFileSync(p, 'utf8'))) : digestBytes(readFileSync(p))),
      rawDigest: () => digestBytes(readFileSync(p)),
    });
  }
  let digestMap = null;
  const digestIndex = () => {
    if (!digestMap) {
      digestMap = new Map();
      for (const entries of fileIndex.values()) {
        for (const e of entries) {
          try { digestMap.set(e.rawDigest(), e.file); } catch { /* unreadable file */ }
          try { digestMap.set(e.digest(), e.file); } catch { /* unparsable JSON was reported in step 1 */ }
        }
      }
    }
    return digestMap;
  };
  let refsChecked = 0;
  let refsExternal = 0;
  for (const d of protocolDocs) {
    const r = checkRefs(d.json, d.file, docsById, fileIndex, digestIndex);
    r.errors.forEach(error);
    r.warnings.forEach(warn);
    refsChecked += r.checked;
    refsExternal += r.external;
  }
  console.log(`  ${refsChecked} reference(s) resolved and matched, ${refsExternal} external reference(s) not checked`);

  // 6. Consistency -----------------------------------------------------------
  console.log(`== Consistency checks (${strict ? 'errors, --strict' : 'warnings'})`);
  let consistencyFindings = 0;
  for (const d of protocolDocs) {
    for (const f of checkConsistency(d.json, d.file, d.type, docsById)) {
      consistencyFindings++;
      (strict ? error : warn)(f);
    }
  }
  if (consistencyFindings === 0) console.log('  no findings');

  // 6b. Semantic step-4 checks -------------------------------------------------
  console.log('== Semantic step-4 checks (spec.md 6.1.2) on valid examples');
  let semanticFindings = 0;
  for (const d of protocolDocs) {
    for (const f of semanticChecks(d.json, d.type)) { semanticFindings++; error(`${d.file}#${f}`); }
  }
  if (semanticFindings === 0) console.log(`  no findings (${protocolDocs.length} objects)`);

  // 7. Invalid examples ------------------------------------------------------
  console.log('== Invalid examples (schema result against INVALID_EXPECTED, then each case evidence set)');
  let invalidFailing = 0;
  let invalidPassing = 0;
  const invalidFiles = listFiles(invalidDir).filter(isJson);
  const cases = new Map(); // case prefix -> [{ file, json, type }]
  for (const p of invalidFiles) {
    const name = basename(p);
    const expected = INVALID_EXPECTED[name];
    if (!expected) error(`${rel(p)}: no expected schema result in INVALID_EXPECTED`);
    if (!parsed.has(p)) { invalidFailing++; console.log(`  fails parsing        ${rel(p)}`); continue; }
    const doc = parsed.get(p);
    const type = protocolTypeOf(doc);
    const schema = type && schemas.get(type);
    let result;
    if (!schema) { result = 'fail'; console.log(`  fails schema         ${rel(p)} (no protocol type or no usable schema)`); }
    else {
      const errs = validateInstance(doc, schema);
      result = errs.length ? 'fail' : 'pass';
      if (errs.length) console.log(`  fails schema         ${rel(p)} (${type})\n${formatSchemaErrors(errs, '      ')}`);
      else console.log(`  passes schema        ${rel(p)} (${type}): semantic rule, left to the reference verifier`);
    }
    if (result === 'fail') invalidFailing++; else invalidPassing++;
    if (expected && expected !== result) error(`${rel(p)}: expected to ${expected} its schema, but it ${result}s`);
    if (type) {
      const prefix = name.slice(0, 2);
      if (!cases.has(prefix)) cases.set(prefix, []);
      cases.get(prefix).push({ file: rel(p), json: doc, type });
    }
  }
  let caseRefs = 0;
  for (const [prefix, docs] of [...cases.entries()].sort()) {
    const caseById = new Map(docsById);
    // Case objects are added to the valid set; one that reuses the id of a valid
    // object replaces it (case 06 reuses the id of attestation 08).
    for (const d of docs) if (typeof d.json.id === 'string') caseById.set(d.json.id, d);
    for (const d of docs) {
      const r = checkRefs(d.json, d.file, caseById, fileIndex, digestIndex);
      r.errors.forEach((e) => error(`case ${prefix}: ${e}`));
      r.warnings.forEach((w) => warn(`case ${prefix}: ${w}`));
      caseRefs += r.checked;
      for (const f of checkConsistency(d.json, d.file, d.type, caseById)) (strict ? error : warn)(`case ${prefix}: ${f}`);
    }
  }
  console.log(`  ${cases.size} case(s): ${caseRefs} reference(s) resolved and matched in their evidence sets`);

  // Summary ----------------------------------------------------------------
  const ok = errors.length === 0;
  console.log('');
  console.log(
    `SUMMARY: ${parsedCount} files parsed; examples ${pass} pass, ${fail} fail, ${skipped} skipped; ` +
    `references ${refsChecked} matched, ${refsExternal} external; ` +
    `invalid examples ${invalidFailing} fail schema, ${invalidPassing} pass schema; ` +
    `${errors.length} error(s), ${warnings.length} warning(s) => ${ok ? 'OK' : 'FAILED'}`,
  );
  return ok ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Self-tests (--self-test)
// ---------------------------------------------------------------------------

function selfTest() {
  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });

  // JCS ----------------------------------------------------------------------
  test('JCS member ordering (RFC 8785 section 3.2.3 vector)', () => {
    const input = {
      '€': 'Euro Sign', '\r': 'Carriage Return', 'דּ': 'Hebrew Letter Dalet With Dagesh',
      1: 'One', '😀': 'Emoji: Grinning Face', '\u0080': 'Control', 'ö': 'Latin Small Letter O With Diaeresis',
    };
    // Read the order from the output text (Object.keys would list "1" first, as an array index).
    const order = [...jcs(input).matchAll(/"((?:[^"\\]|\\.)*)":/g)].map((m) => JSON.parse(`"${m[1]}"`));
    assert.deepEqual(order, ['\r', '1', '\u0080', 'ö', '€', '😀', 'דּ']);
  });
  test('JCS number serialization (RFC 8785 vectors)', () => {
    assert.equal(jcs([333333333.33333329, 1e30, 4.50, 2e-3, 0.000000000000000000000000001]), '[333333333.3333333,1e+30,4.5,0.002,1e-27]');
    assert.equal(jcs(-0), '0');
    assert.equal(jcs(1e21), '1e+21');
    assert.equal(jcs(1e-7), '1e-7');
    assert.throws(() => jcs(Infinity));
  });
  test('JCS strings, literals and nesting', () => {
    assert.equal(jcs({ b: [true, null, 'x\u000f"\\ '], a: { d: 1, c: 'é' } }), '{"a":{"c":"é","d":1},"b":[true,null,"x\\u000f\\"\\\\ "]}');
    assert.throws(() => jcs('\ud800'), /lone surrogate/);
  });
  test('SHA-256 digests', () => {
    assert.equal(digestBytes(Buffer.from('abc')), 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(digestJson({}), 'sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a');
    assert.equal(digestJson({ b: 1, a: 2 }), digestBytes(Buffer.from('{"a":2,"b":1}')));
  });
  test('version id, imprint and commitment computations', () => {
    const m = { type: ['VerifiableCredential', 'AgentVersionManifest'], proof: { p: 1 }, credentialSubject: { id: 'did:key:z1', harnessDigest: 'sha256:aa' } };
    m.credentialSubject.versionId = digestJson({ id: 'did:key:z1', harnessDigest: 'sha256:aa' });
    assert.equal(versionIdOf(m), m.credentialSubject.versionId);
    assert.equal(imprintOf({ a: 1, proof: {}, trustedTimestamp: [] }), digestJson({ a: 1 }));
    const x = { id: 'urn:x', proof: {}, trustedTimestamp: [], credentialSubject: { id: 'did:key:z2', commitmentOpening: { salt: 'ff' } } };
    const expected = digestBytes(Buffer.concat([Buffer.from('{"credentialSubject":{"id":"did:key:z2"},"id":"urn:x"}'), Buffer.from([0xff])]));
    assert.equal(commitmentOf(x, '00ff'.slice(2)), expected);
    assert.throws(() => commitmentOf(x, 'FF'));
  });

  // Parsing --------------------------------------------------------------------
  test('I-JSON parsing rejects duplicate member names and BOM', () => {
    assert.deepEqual(parseIJson('{"a":{"b":1,"c":[1,{"d":"}"}]}}'), { a: { b: 1, c: [1, { d: '}' }] } });
    assert.throws(() => parseIJson('{"a":1,"b":{"x":1,"x":2}}'), /\/b\/x/);
    assert.throws(() => parseIJson('\u{FEFF}{}'), /byte order mark/);
    assert.deepEqual(findDuplicateKeys('{"a\\"b":1,"a\\"b":2}'), ['/a"b']);
  });

  // Schema static checks -------------------------------------------------------
  test('schema check rejects unsupported keywords and forms', () => {
    const has = (schema, re) => assert.ok(checkSchema(schema).some((e) => re.test(e)), `expected ${re} in ${JSON.stringify(checkSchema(schema))}`);
    has({ type: 'number', minimum: 0 }, /unsupported keyword "minimum"/);
    has({ properties: { a: { maxLength: 3 } } }, /#\/properties\/a: unsupported keyword "maxLength"/);
    has({ prefixItems: [true] }, /unsupported keyword "prefixItems"/);
    has({ $ref: 'other.json#/$defs/X' }, /must be a local/);
    has({ $ref: '#/$defs/Missing', $defs: {} }, /does not resolve/);
    has({ additionalProperties: { type: 'string' } }, /must be a boolean/);
    has({ items: [true, false] }, /tuple form/);
    has({ properties: { a: { $defs: {} } } }, /only allowed at the schema root/);
    has({ $schema: 'http://json-schema.org/draft-07/schema#' }, /must be "https/);
    has({ pattern: '(' }, /not a valid ECMA-262/);
    has({ type: 'float' }, /JSON type name/);
  });
  test('schema check accepts the whole subset', () => {
    const s = {
      $schema: DRAFT_2020_12, $id: 'https://example.org/s', title: 't', description: 'd',
      type: 'object', required: ['a'], additionalProperties: false,
      properties: {
        a: { $ref: '#/$defs/A' }, b: { type: 'array', items: { type: 'string', format: 'uri' }, minItems: 1, maxItems: 2, contains: { const: 'x' } },
        c: { oneOf: [{ type: 'string', minLength: 1, pattern: '^x' }, { enum: [1, 2] }] }, d: { anyOf: [true] }, e: { allOf: [{ type: 'integer' }] },
      },
      $defs: { A: { type: 'string' } },
    };
    assert.deepEqual(checkSchema(s), []);
  });

  // Instance validation --------------------------------------------------------
  test('validator: type, required, additionalProperties with JSON pointers', () => {
    const s = { type: 'object', required: ['n', 'o'], additionalProperties: false, properties: { n: { type: 'integer' }, 'a/b': { type: 'string' } } };
    const errs = validateInstance({ n: 1.5, 'a/b': 3, extra: true }, s);
    const paths = errs.map((e) => `${e.path}|${e.schemaPath}`).sort();
    assert.deepEqual(paths, ['/a~1b|#/properties/a~1b/type', '/extra|#/additionalProperties', '/n|#/properties/n/type', '|#/required'].sort());
    assert.deepEqual(validateInstance({ n: 2, o: 'x' }, { ...s, properties: { ...s.properties, o: true } }), []);
  });
  test('validator: enum, const, pattern (unanchored), minLength in code points', () => {
    assert.equal(validateInstance('c', { enum: ['a', 'b'] }).length, 1);
    assert.equal(validateInstance({ a: [1] }, { const: { a: [1.0] } }).length, 0);
    assert.equal(validateInstance('abc', { pattern: 'b' }).length, 0);
    assert.equal(validateInstance('abc', { pattern: '^b$' }).length, 1);
    assert.equal(validateInstance('😀', { minLength: 2 }).length, 1);
    assert.equal(validateInstance(5, { pattern: 'x', minLength: 3 }).length, 0); // keywords ignore other types
    assert.equal(validateInstance('x', { format: 'date-time' }).length, 0); // format is annotation only
  });
  test('validator: arrays (items, minItems, maxItems, contains)', () => {
    const s = { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 3, contains: { const: 'k' } };
    assert.deepEqual(validateInstance(['a', 'k'], s), []);
    const errs = validateInstance(['a', 1, 'b', 'c'], s);
    assert.deepEqual(errs.map((e) => e.schemaPath).sort(), ['#/contains', '#/items/type', '#/maxItems']);
    assert.equal(errs.find((e) => e.schemaPath === '#/items/type').path, '/1');
    assert.equal(validateInstance(['a'], s).filter((e) => e.schemaPath === '#/minItems').length, 1);
  });
  test('validator: oneOf exactly one, anyOf at least one, allOf all', () => {
    const one = { oneOf: [{ type: 'string' }, { pattern: '^a' }] };
    assert.equal(validateInstance(1, one).length, 0); // only branch 1 matches (pattern ignores numbers)
    assert.match(validateInstance('abc', one)[0].message, /matches 2 "oneOf" branches/);
    assert.equal(validateInstance('xyz', one).length, 0);
    assert.ok(validateInstance(true, { anyOf: [{ type: 'string' }, { type: 'number' }] }).length > 0);
    assert.equal(validateInstance(3, { anyOf: [{ type: 'string' }, { type: 'number' }] }).length, 0);
    assert.equal(validateInstance(3, { allOf: [{ type: 'integer' }, { enum: [3, 4] }] }).length, 0);
    assert.equal(validateInstance(5, { allOf: [{ type: 'integer' }, { enum: [3, 4] }] }).length, 1);
  });
  test('validator: $ref with siblings, boolean schemas', () => {
    const s = { $defs: { S: { type: 'string' } }, properties: { a: { $ref: '#/$defs/S', minLength: 2 }, b: false } };
    const errs = validateInstance({ a: 'x', b: 1 }, s);
    assert.deepEqual(errs.map((e) => `${e.path}|${e.schemaPath}`).sort(), ['/a|#/properties/a/minLength', '/b|#/properties/b']);
    assert.equal(validateInstance({ a: 7 }, s)[0].schemaPath, '#/$defs/S/type');
  });

  // Vocabularies ---------------------------------------------------------------
  test('vocab term extraction from several shapes', () => {
    assert.deepEqual(extractTerms({ version: '0.1', terms: [{ value: 'a' }, { term: 'b' }] }).map((e) => e.value), ['a', 'b']);
    assert.deepEqual(extractTerms({ version: '0.1', values: ['x', 'y'] }).map((e) => e.value), ['x', 'y']);
    assert.deepEqual(extractTerms({ version: '0.1', list: [{ id: 'https://w3id.org/coop/v0.1#z' }] }).map((e) => e.value), ['z']);
    assert.throws(() => extractTerms({ version: '0.1' }), /no term list/);
  });
  test('vocab cross-check of schema enums', () => {
    const conduct = vocabSubsets(extractTerms({ terms: [{ value: 'a', modes: ['proven'] }, { value: 'b', modes: ['derived'] }] }));
    const reasons = vocabSubsets(extractTerms({ terms: [{ value: 'r1', class: 'safety' }, { value: 'r2', class: 'administrative' }] }));
    const caps = vocabSubsets(extractTerms({ terms: ['operator', 'principal'] }));
    const vocabs = { 'conduct-events.json': conduct, 'revocation-reasons.json': reasons, 'accountable-party-capacities.json': caps };
    const good = {
      $defs: { Cap: { enum: ['principal', 'operator'] } },
      properties: { capacity: { $ref: '#/$defs/Cap' }, event: { enum: ['a', 'b'] }, reason: { enum: ['r1', 'r2'] }, category: { enum: ['r1'] } },
    };
    assert.deepEqual(checkVocabEnums(good, vocabs), { errors: [], warnings: [] });
    const subset = checkVocabEnums({ properties: { event: { enum: ['a'] } } }, vocabs);
    assert.equal(subset.errors.length, 0);
    assert.equal(subset.warnings.length, 1);
    const bad = checkVocabEnums({ properties: { capacity: { enum: ['operator', 'boss'] }, reason: { type: 'string' } } }, vocabs);
    assert.equal(bad.errors.length, 2);
    assert.match(bad.errors.join('\n'), /missing \[principal\], extra \[boss\]/);
    assert.match(bad.errors.join('\n'), /has no enum/);
    // Refinements in applicator branches: subset of the vocab; allOf intersects.
    const branches = {
      properties: { event: { enum: ['a', 'b'] }, category: { allOf: [{ enum: ['r1', 'r2'] }, { enum: ['r1'] }] } },
      anyOf: [{ properties: { event: { const: 'a' } } }, { properties: { event: { const: 'b' } } }],
    };
    assert.deepEqual(checkVocabEnums(branches, vocabs), { errors: [], warnings: [] });
    const badBranch = checkVocabEnums({ properties: { event: { enum: ['a', 'b'] } }, anyOf: [{ properties: { event: { const: 'zz' } } }] }, vocabs);
    assert.match(badBranch.errors.join('\n'), /#\/anyOf\/0\/properties\/event: value\(s\) not in conduct-events.json: \[zz\]/);
  });
  test('vocab cross-check of status message mapping', () => {
    const reasons = { 'revocation-reasons.json': vocabSubsets(extractTerms({ terms: [{ id: 'k', status: '0x1', class: 'security' }, { id: 'm', status: '0x2', class: 'misconduct' }] })) };
    const branch = (st, msg) => ({ type: 'object', properties: { status: { type: 'string', pattern: `^${st}$` }, message: { const: msg } } });
    const freeBranch = { properties: { status: { pattern: '^0x[03-9a-fA-F]$' }, message: { type: 'string' } } };
    const good = { $defs: { StatusMessage: { anyOf: [branch('0x1', 'k'), branch('0x[2]', 'm'), freeBranch] } } };
    assert.deepEqual(checkVocabEnums(good, reasons).errors, []);
    const overlap = { $defs: { StatusMessage: { anyOf: [branch('0x1', 'k'), branch('0x2', 'm'), { properties: { status: { pattern: '^0x[12]$' } } }] } } };
    assert.match(checkVocabEnums(overlap, reasons).errors.join('\n'), /accept any message/);
    assert.deepEqual([...patternLiterals('^0x[aA]$')], ['0xa', '0xA']);
    assert.equal(patternLiterals('^0x.$'), null);
    const bad = { $defs: { StatusMessage: { anyOf: [branch('0x1', 'm'), branch('0x2', 'k')] } } };
    assert.equal(checkVocabEnums(bad, reasons).errors.length, 1);
    const pinned = { $defs: { StatusMessage: { anyOf: [branch('0x0', 'none'), branch('0x1', 'k'), branch('0x2', 'm'), branch('0x[bB]', 'reserved')] } } };
    assert.deepEqual(checkVocabEnums(pinned, reasons).errors, []);
    const misPinned = { $defs: { StatusMessage: { anyOf: [branch('0x0', 'nothing'), branch('0x1', 'k'), branch('0x2', 'm')] } } };
    assert.match(checkVocabEnums(misPinned, reasons).errors.join('\n'), /must be "none"/);
  });
  test('vocab cross-check of Ref types', () => {
    const full = { $defs: { Ref: { properties: { type: { enum: [...REFERENCE_TYPES] } } } } };
    assert.deepEqual(checkVocabEnums(full, {}).errors, []);
    const perType = { $defs: { Ref: { oneOf: REFERENCE_TYPES.map((t) => ({ $ref: `#/$defs/R${t}` })) } } };
    for (const t of REFERENCE_TYPES) perType.$defs[`R${t}`] = { properties: { type: { const: t } } };
    assert.deepEqual(checkVocabEnums(perType, {}).errors, []);
    perType.$defs.Ref.oneOf.pop();
    assert.match(checkVocabEnums(perType, {}).errors.join('\n'), /missing \[erc8004-feedback\]/);
    const short = { $defs: { Ref: { properties: { type: { enum: ['file'] } } } } };
    assert.equal(checkVocabEnums(short, {}).errors.length, 1);
    const restricted = { properties: { a: { properties: { type: { enum: ['x402-receipt', 'erc8183-job'] } } } } };
    assert.deepEqual(checkVocabEnums(restricted, {}).errors, []);
    const wrong = { properties: { a: { properties: { type: { enum: ['file', 'ftp-file'] } } } } };
    assert.equal(checkVocabEnums(wrong, {}).errors.length, 1);
    const credential = { properties: { type: { items: { enum: ['VerifiableCredential', 'IncidentReport'] } } } };
    assert.deepEqual(checkVocabEnums(credential, {}).errors, []);
    const proof = { properties: { proof: { properties: { type: { const: 'DataIntegrityProof' } } } } };
    assert.deepEqual(checkVocabEnums(proof, {}).errors, []);
  });

  // References -----------------------------------------------------------------
  test('cross-file reference integrity', () => {
    const target = { id: 'urn:uuid:t', type: ['VerifiableCredential', 'AttestationCommitment'], credentialSubject: { id: 'did:key:z' }, proof: { proofValue: 'z...PLACEHOLDER' } };
    const docsById = new Map([['urn:uuid:t', { file: 't.json', json: target, type: 'AttestationCommitment' }]]);
    const fileIndex = new Map([['terms.txt', [{ file: 'terms.txt', digest: () => digestBytes(Buffer.from('terms')) }]]]);
    const ok = { credentialSubject: {
      c: { id: 'urn:uuid:t', type: 'AttestationCommitment', digest: objectDigest(target) },
      f: { id: 'https://a.example/x/terms.txt', type: 'file', digest: digestBytes(Buffer.from('terms')) },
      i: { id: 'urn:inline', type: 'file', digest: digestBytes(Buffer.from('hi')), content: Buffer.from('hi').toString('base64') },
      e: { id: 'https://elsewhere.example/doc.pdf', type: 'file', digest: `sha256:${'1'.repeat(63)}2` },
      s: { id: 'urn:uuid:status', type: 'BitstringStatusListEntry' },
    } };
    const r = checkRefs(ok, 'a.json', docsById, fileIndex);
    assert.deepEqual(r.errors, []);
    assert.equal(r.checked, 3);
    assert.equal(r.external, 1);
    const byContent = checkRefs(ok, 'a.json', docsById, fileIndex, () => new Map([[`sha256:${'1'.repeat(63)}2`, 'doc.pdf']]));
    assert.equal(byContent.checked, 4);
    assert.equal(byContent.external, 0);
    const bad = { credentialSubject: {
      c: { id: 'urn:uuid:t', type: 'AttestationCommitment', digest: `sha256:${'ab'.repeat(32)}` },
      m: { id: 'urn:uuid:t', type: 'CooperationAgreement', digest: objectDigest(target) },
      u: { id: 'urn:uuid:missing', type: 'AgentVersionManifest', digest: `sha256:${'cd'.repeat(32)}` },
      p: { id: 'urn:uuid:missing2', type: 'AgentVersionManifest', digest: `sha256:${'0'.repeat(64)}` },
      f: { id: 'https://a.example/terms.txt', type: 'file', digest: `sha256:${'ef'.repeat(32)}` },
    } };
    const rb = checkRefs(bad, 'b.json', docsById, fileIndex);
    assert.equal(rb.errors.length, 4);
    assert.equal(rb.warnings.length, 1);
    assert.match(rb.errors.join('\n'), /digest mismatch for urn:uuid:t/);
    assert.match(rb.errors.join('\n'), /reference type CooperationAgreement/);
    assert.match(rb.errors.join('\n'), /unresolved reference/);
    assert.match(rb.errors.join('\n'), /local file terms.txt/);
  });
  test('consistency checks flag wrong versionId and commitment', () => {
    const m = { type: ['VerifiableCredential', 'AgentVersionManifest'], credentialSubject: { id: 'did:key:z', versionId: `sha256:${'ab'.repeat(32)}` } };
    assert.equal(checkConsistency(m, 'm.json', 'AgentVersionManifest', new Map()).length, 1);
    m.credentialSubject.versionId = versionIdOf(m);
    assert.equal(checkConsistency(m, 'm.json', 'AgentVersionManifest', new Map()).length, 0);
    const x = { id: 'urn:x', credentialSubject: { id: 'did:key:z', commitmentOpening: { commitment: { id: 'urn:c', type: 'AttestationCommitment' }, salt: '00'.repeat(16) } } };
    const c = { credentialSubject: { attestationId: 'urn:x', commitment: commitmentOf(x, '00'.repeat(16)) } };
    const docs = new Map([['urn:c', { file: 'c.json', json: c, type: 'AttestationCommitment' }]]);
    assert.deepEqual(checkConsistency(x, 'x.json', 'InteractionAttestation', docs), []);
    c.credentialSubject.commitment = `sha256:${'12'.repeat(32)}`;
    assert.equal(checkConsistency(x, 'x.json', 'InteractionAttestation', docs).length, 1);
  });
  test('protocol type selection', () => {
    assert.equal(protocolTypeOf({ type: ['VerifiableCredential', 'OperatorFreeze'] }), 'OperatorFreeze');
    assert.equal(protocolTypeOf({ type: ['VerifiableCredential', 'BitstringStatusListCredential'] }), null);
    assert.equal(protocolTypeOf({ type: 'OperatorFreeze' }), null);
  });

  // Context coverage, semantic checks ------------------------------------------
  test('context coverage flags undefined terms', () => {
    const ctx = { '@context': { coop: 'https://w3id.org/coop/v0.1#', known: 'coop:known', MyType: 'coop:MyType' } };
    const ok = { properties: { known: {}, issuer: {}, type: { const: 'MyType' } } };
    assert.deepEqual(checkContextCoverage(ctx, new Map([['A', ok]])), []);
    const bad = { properties: { unknownProp: {}, type: { enum: ['VerifiableCredential', 'OtherType'] } } };
    const errs = checkContextCoverage(ctx, new Map([['B', bad]]));
    assert.equal(errs.length, 2);
    assert.match(errs.join('\n'), /unknownProp/);
    assert.match(errs.join('\n'), /OtherType/);
  });
  test('durations restricted to days, hours, minutes and seconds', () => {
    assert.equal(durationSeconds('P3D'), 259200);
    assert.equal(durationSeconds('PT1H'), 3600);
    assert.equal(durationSeconds('P1DT1M'), 86460);
    assert.equal(durationSeconds('P1M'), null); // months are not allowed
    assert.equal(durationSeconds('P'), null);
    assert.equal(durationSeconds('PT'), null);
  });
  test('semantic step-4 checks and agreement consistency', () => {
    const a = 'did:key:zA';
    const b = 'did:key:zB';
    const msgs = Array.from({ length: 16 }, (_, k) => ({ status: `0x${k.toString(16).toUpperCase()}`, message: 'm' }));
    const agr = {
      credentialStatus: [{ statusPurpose: 'message', statusMessage: msgs }],
      credentialSubject: {
        parties: [{ id: a, role: 'client' }, { id: b, role: 'provider' }],
        termsDigest: 'sha256:aa', termsLocation: { id: 'https://x/t', type: 'file', digest: 'sha256:aa' },
        acceptanceCriteria: [{ criterionId: 'c1' }, { criterionId: 'c2' }],
        deadline: '2026-12-02T18:00:00Z',
        evaluator: { id: a, relationships: [{ party: b, relationship: 'counterparty' }] },
        revealPolicy: { commitDeadline: '2026-12-04T18:00:00Z', revealWindow: 'P3D', expectedAttestations: [{ issuer: a, subject: b }, { issuer: b, subject: a }] },
        externalRefs: [{ id: 'eip155:1:0x1111111111111111111111111111111111111111/job/1', type: 'erc8183-job', chainId: 'eip155:1' }],
      },
      proof: [{ verificationMethod: `${a}#k` }, { verificationMethod: `${b}#k` }],
    };
    assert.deepEqual(semanticChecks(agr, 'CooperationAgreement'), []);
    const bad = JSON.parse(JSON.stringify(agr));
    bad.credentialStatus[0].statusMessage[15].status = '0x0';
    bad.credentialSubject.acceptanceCriteria[1].criterionId = 'c1';
    bad.credentialSubject.revealPolicy.revealWindow = 'PT30M';
    bad.credentialSubject.revealPolicy.commitDeadline = '2026-12-01T00:00:00Z';
    bad.credentialSubject.termsLocation.digest = 'sha256:bb';
    bad.credentialSubject.evaluator.relationships[0].relationship = 'independent_third_party';
    bad.credentialSubject.revealPolicy.expectedAttestations.pop();
    bad.credentialSubject.externalRefs[0].chainId = 'eip155:2';
    bad.proof.push({ verificationMethod: 'did:key:zC#k' }, { verificationMethod: `${a}#k2` });
    const f = semanticChecks(bad, 'CooperationAgreement').join('\n');
    for (const re of [/0x0-0xF/, /duplicate criterionId/, /revealWindow/, /commitDeadline/, /termsDigest/, /must declare counterparty/,
      /expectedAttestations/, /chainId eip155:2/, /neither a party/, /more than one proof/]) assert.match(f, re);
    assert.match(semanticChecks({ credentialSubject: { performance: { results: [{ score: 1.5 }] } } }, 'InteractionAttestation').join(), /outside \[0, 1\]/);
  });

  let failed = 0;
  for (const t of tests) {
    try {
      t.fn();
      console.log(`  ok    ${t.name}`);
    } catch (e) {
      failed++;
      console.log(`  FAIL  ${t.name}\n        ${String(e.message).split('\n').join('\n        ')}`);
    }
  }
  console.log(`\nSELF-TEST SUMMARY: ${tests.length - failed} passed, ${failed} failed => ${failed ? 'FAILED' : 'OK'}`);
  return failed ? 1 : 0;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const known = new Set(['--self-test', '--strict', '--help', '-h']);
const unknown = args.filter((a) => !known.has(a));
if (unknown.length || args.includes('--help') || args.includes('-h')) {
  if (unknown.length) console.error(`unknown argument(s): ${unknown.join(' ')}`);
  console.log('usage: node spec/v0.1/tools/validate.mjs [--strict] | --self-test');
  process.exit(unknown.length ? 2 : 0);
}
process.exitCode = args.includes('--self-test') ? selfTest() : run({ strict: args.includes('--strict') });
