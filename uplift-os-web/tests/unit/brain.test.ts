/**
 * src/sample/sample-brain.ts, tested only through the BrainPort contract (src/seams/brain.ts).
 *
 * R1 provenance · R2 dedupe by source ID, never by name · R3 owner financial data stays out of
 * the general knowledge layer · R6 review outcomes are written as decisions with who/when/links ·
 * B8 the customer booking page reads busy times only (artist, start, length), never a record.
 *
 * Nothing here reaches into Brain's internals: every check goes through query / stats / ingest /
 * checkIn / undoCheckIn / recordDecision / busyTimes, so the same file can be pointed at a live adapter later.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSampleBrain, findPossibleDuplicates } from '../../src/sample/sample-brain.ts';
import { createSampleMotherboard } from '../../src/sample/sample-motherboard.ts';
import { createSampleAi } from '../../src/sample/sample-ai.ts';
import { createDemoWorld } from '../../src/sample/world.ts';
import { buildDataset, DEMO_NOW, DEMO_OWNER, DEMO_STAFF, PHOTO_EVENT_ID, SCENARIOS } from '../../src/sample/data.ts';
import type { BriefScript, Scenario } from '../../src/sample/data.ts';
import type { Actor, Provenance, Role } from '../../src/core/types.ts';
import type {
  AppointmentRecord,
  BrainPort,
  BrainPurpose,
  BrainQuery,
  BrainRecord,
  DecisionRecord,
  FinancialRecord,
  IngestOutcome,
  PersonRecord,
  RuleRecord,
} from '../../src/seams/brain.ts';
import type { IntakeDelivery } from '../../src/seams/motherboard.ts';

const ROLES: Role[] = ['staff', 'owner'];
const PURPOSES: BrainPurpose[] = ['workspace', 'assistant', 'owner-finance'];
const DAY = '2026-12-05';

const FIN_ID = 'fin_deposits_w49';
/** Any of these appearing in a result means financial content (or its identity) got out. */
const FIN_STRINGS = [FIN_ID, 'Deposit ledger', 'ledger_2026_w49', 'Owner ledger', 'No real figures'];

const now = (): string => DEMO_NOW;

function brainFor(scenario: Scenario = 'default'): BrainPort {
  return createSampleBrain({ records: buildDataset(scenario).records, now });
}

function prov(sourceId: string, patch: Partial<Provenance> = {}): Provenance {
  return {
    sourceId,
    sourceLabel: 'Test source',
    observedAt: '2026-12-05T10:00',
    checkedAt: '2026-12-05T10:30',
    recordedBy: 'Test adapter',
    mode: 'demo',
    ...patch,
  };
}

function person(id: string, displayName: string, sourceId: string, patch: Partial<PersonRecord> = {}): PersonRecord {
  return {
    id,
    kind: 'person',
    layer: 'general',
    title: displayName,
    body: 'Test client.',
    displayName,
    handles: [{ via: 'phone', value: '(555) 0100' }],
    links: [],
    provenance: prov(sourceId),
    ...patch,
  };
}

function appointment(id: string, startsAt: string, sourceId: string, patch: Partial<AppointmentRecord> = {}): AppointmentRecord {
  return {
    id,
    kind: 'appointment',
    layer: 'general',
    title: 'Test visit',
    body: 'Test visit.',
    personId: null,
    clientName: 'Test client',
    startsAt,
    durationMin: 30,
    service: 'Lobe piercing',
    withStaff: 'Jun',
    status: 'expected',
    checkedInAt: null,
    checkedInBy: null,
    links: [],
    provenance: prov(sourceId),
    ...patch,
  };
}

function rule(id: string, title: string, sourceId: string, appliesTo: string[] = []): RuleRecord {
  return { id, kind: 'rule', layer: 'general', title, body: `${title}.`, appliesTo, links: [], provenance: prov(sourceId) };
}

function financial(id: string, sourceId: string, body: string): FinancialRecord {
  return { id, kind: 'financial', layer: 'owner-financial', title: `Ledger ${id}`, body, links: [], provenance: prov(sourceId, { sourceLabel: 'Owner ledger' }) };
}

/** Everything Brain holds, through the one door that may see all of it. */
async function everything(brain: BrainPort): Promise<BrainRecord[]> {
  return (await brain.query({ role: 'owner', purpose: 'owner-finance' })).records;
}

async function one(brain: BrainPort, id: string): Promise<BrainRecord | null> {
  const found = (await brain.query({ role: 'owner', purpose: 'owner-finance', ids: [id] })).records;
  return found[0] ?? null;
}

/** Ingest that tolerates a refusal by throwing: refusing bad input is acceptable behaviour. */
async function tryIngest(brain: BrainPort, record: BrainRecord): Promise<IngestOutcome | null> {
  try {
    return await brain.ingest(record);
  } catch {
    return null;
  }
}

function isRealStamp(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function nonEmpty(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Empty when the provenance is complete (R1). */
function provenanceProblems(p: Provenance | undefined | null): string[] {
  if (!p) return ['no provenance at all'];
  const problems: string[] = [];
  if (!nonEmpty(p.sourceId)) problems.push('source ID missing');
  if (!nonEmpty(p.sourceLabel)) problems.push('source label missing');
  if (!isRealStamp(p.observedAt)) problems.push(`observed time is not a timestamp: ${JSON.stringify(p.observedAt)}`);
  if (!isRealStamp(p.checkedAt)) problems.push(`checked time is not a timestamp: ${JSON.stringify(p.checkedAt)}`);
  if (!nonEmpty(p.recordedBy)) problems.push('recorder missing');
  if (p.mode !== 'demo' && p.mode !== 'live') problems.push(`demo/live mark is ${JSON.stringify(p.mode)}`);
  return problems;
}

/* ------------------------------------------------------------------------------------------ */

describe('R1 provenance through BrainPort', () => {
  for (const scenario of SCENARIOS) {
    test(`R1 [${scenario}]: every record Brain returns carries source ID, source label, observed and checked times, recorder and demo/live mark — for every role and purpose`, async () => {
      const brain = brainFor(scenario);
      let seen = 0;
      for (const role of ROLES) {
        for (const purpose of PURPOSES) {
          const result = await brain.query({ role, purpose });
          for (const record of result.records) {
            assert.ok(nonEmpty(record.id), 'record has an ID');
            assert.deepEqual(provenanceProblems(record.provenance), [], `${record.id} as ${role}/${purpose}`);
            seen += 1;
          }
          assert.ok(isRealStamp(result.checkedAt), 'the result says when it was checked');
          assert.equal(result.mode, 'demo', 'the result says it is demo data');
        }
      }
      assert.ok(seen > 0);
    });

    test(`R1 [${scenario}]: Brain hands every record back with exactly the provenance its source gave`, async () => {
      const data = buildDataset(scenario);
      const brain = createSampleBrain({ records: data.records, now });
      const held = await everything(brain);
      assert.equal(held.length, data.records.length, 'nothing dropped, nothing invented');
      for (const original of data.records) {
        const back = held.find((r) => r.id === original.id);
        assert.ok(back, `${original.id} is held`);
        assert.deepEqual(back.provenance, original.provenance, original.id);
        assert.deepEqual(back, original, `${original.id} is returned whole`);
      }
    });
  }

  test('R1: provenance survives every kind of filter (ids, kinds, linkedTo, day, appliesTo)', async () => {
    const brain = brainFor('default');
    const queries: Array<Partial<BrainQuery>> = [
      { ids: ['psn_okafor', 'apt_1100_okafor', 'rule_consent'] },
      { kinds: ['person'] },
      { kinds: ['appointment'] },
      { kinds: ['rule', 'decision', 'handoff'] },
      { linkedTo: 'apt_1100_okafor' },
      { linkedTo: 'psn_okafor' },
      { day: DAY },
      { appliesTo: 'photo' },
      { kinds: ['handoff'], linkedTo: 'apt_1100_okafor' },
    ];
    for (const filter of queries) {
      const result = await brain.query({ role: 'staff', purpose: 'workspace', ...filter });
      assert.ok(result.records.length > 0, `filter ${JSON.stringify(filter)} finds something`);
      for (const record of result.records) {
        assert.deepEqual(provenanceProblems(record.provenance), [], `${record.id} with ${JSON.stringify(filter)}`);
      }
    }
  });

  test('R1: stats say when they were checked and that they are demo data', async () => {
    const stats = await brainFor('default').stats('owner');
    assert.ok(isRealStamp(stats.checkedAt));
    assert.equal(stats.checkedAt, DEMO_NOW);
    assert.equal(stats.mode, 'demo');
  });

  test('R1: a record that arrives later through ingest keeps its full provenance', async () => {
    const brain = brainFor('default');
    const incoming = person('psn_new', 'Noor Haddad', 'bk_client_3001', {
      provenance: { sourceId: 'bk_client_3001', sourceLabel: 'Booking app client record', observedAt: '2026-12-05T10:31', checkedAt: '2026-12-05T10:41', recordedBy: 'Booking app sync (demo)', mode: 'demo' },
    });
    assert.deepEqual(await brain.ingest(incoming), { outcome: 'added', recordId: 'psn_new' });
    const back = await one(brain, 'psn_new');
    assert.deepEqual(back, incoming);
  });

  test('R1: a repeat delivery with a newer check moves the checked time forward and changes nothing else', async () => {
    const brain = brainFor('default');
    const before = (await one(brain, 'psn_okafor')) as PersonRecord;
    const again: PersonRecord = { ...before, provenance: { ...before.provenance, checkedAt: '2026-12-05T10:44' } };
    await brain.ingest(again);
    const after = (await one(brain, 'psn_okafor')) as PersonRecord;
    assert.equal(after.provenance.checkedAt, '2026-12-05T10:44');
    assert.deepEqual({ ...after, provenance: { ...after.provenance, checkedAt: before.provenance.checkedAt } }, before);
  });

  test('R1: a late, out-of-order repeat never moves the checked time backwards', async () => {
    // "checkedAt" means when UPLIFT LAST confirmed the record. An old copy arriving late (a retry,
    // a replayed sync) must not make a record look less fresh than it is.
    const brain = brainFor('default');
    const before = (await one(brain, 'psn_okafor')) as PersonRecord;
    assert.equal(before.provenance.checkedAt, '2026-12-05T10:41');
    const stale: PersonRecord = { ...before, provenance: { ...before.provenance, checkedAt: '2026-12-01T08:00' } };
    await tryIngest(brain, stale);
    const after = (await one(brain, 'psn_okafor')) as PersonRecord;
    assert.equal(after.provenance.checkedAt, '2026-12-05T10:41', 'the last-confirmed time went back in time');
  });

  test('R1: Brain does not take in — and never shows — a record whose provenance is incomplete', async () => {
    // Types cannot stop an adapter handing over empty strings or a non-timestamp. If Brain stores
    // it, the record is shown without the source ID / label / times / recorder the client requires.
    const cases: Array<[string, Partial<Provenance>]> = [
      ['blank source ID', { sourceId: '' }],
      ['whitespace-only source ID', { sourceId: '   ' }],
      ['blank source label', { sourceLabel: '' }],
      ['blank observed time', { observedAt: '' }],
      ['observed time that is not a timestamp', { observedAt: 'this morning' }],
      ['blank checked time', { checkedAt: '' }],
      ['impossible checked time', { checkedAt: '2026-13-45T25:61' }],
      ['blank recorder', { recordedBy: '' }],
      ['unknown demo/live mark', { mode: 'unknown' as Provenance['mode'] }],
    ];
    const shown: string[] = [];
    for (const [label, patch] of cases) {
      const brain = brainFor('default');
      const bad = person('psn_incomplete', 'Incomplete Provenance', 'src_incomplete');
      bad.provenance = { ...bad.provenance, ...patch };
      await tryIngest(brain, bad);
      const all = await everything(brain);
      for (const record of all) {
        const problems = provenanceProblems(record.provenance);
        if (problems.length > 0) shown.push(`${label}: stored and returned (${problems.join('; ')})`);
      }
    }
    assert.deepEqual(shown, []);
  });

  test('R1: check-in keeps the visit’s booking-app provenance untouched and adds who and when', async () => {
    const brain = brainFor('default');
    const before = (await one(brain, 'apt_1100_okafor')) as AppointmentRecord;
    const updated = await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: '2026-12-05T10:52' });
    assert.ok(updated);
    assert.deepEqual(updated.provenance, before.provenance, 'check-in is local: the booking record’s source is not rewritten');
    assert.equal(updated.startsAt, before.startsAt);
    assert.equal(updated.checkedInAt, '2026-12-05T10:52');
    assert.equal(updated.checkedInBy, DEMO_STAFF.name);
    const stored = (await one(brain, 'apt_1100_okafor')) as AppointmentRecord;
    assert.deepEqual(stored, updated);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('R2 dedupe by source ID, never by name', () => {
  test('R2: the same source ID ingested twice is one record', async () => {
    const brain = brainFor('default');
    const before = await everything(brain);
    const statsBefore = await brain.stats('owner');
    const again = (await one(brain, 'psn_okafor')) as PersonRecord;
    assert.deepEqual(await brain.ingest(again), { outcome: 'already-known', recordId: 'psn_okafor' });
    const after = await everything(brain);
    assert.equal(after.length, before.length);
    assert.equal(after.filter((r) => r.provenance.sourceId === 'bk_client_2041').length, 1);
    const statsAfter = await brain.stats('owner');
    assert.equal(statsAfter.generalRecords, statsBefore.generalRecords);
    assert.equal(statsAfter.possibleDuplicates, 0, 'a repeat of the same source is not a "possible duplicate"');
  });

  test('R2: a new source is added once and is "already known" on every later delivery', async () => {
    const brain = brainFor('default');
    const incoming = person('psn_new', 'Noor Haddad', 'bk_client_3001');
    const outcomes: string[] = [];
    for (let i = 0; i < 5; i++) outcomes.push((await brain.ingest(incoming)).outcome);
    assert.deepEqual(outcomes, ['added', 'already-known', 'already-known', 'already-known', 'already-known']);
    const held = (await everything(brain)).filter((r) => r.provenance.sourceId === 'bk_client_3001');
    assert.equal(held.length, 1);
  });

  test('R2: every kind of record is deduplicated by source ID', async () => {
    const brain = brainFor('default');
    const all = await everything(brain);
    for (const record of all) {
      const outcome = await brain.ingest(record);
      assert.deepEqual(outcome, { outcome: 'already-known', recordId: record.id }, `${record.kind} ${record.id}`);
    }
    assert.equal((await everything(brain)).length, all.length);
  });

  test('R2: a seed list that contains the same source ID twice produces one record', async () => {
    const a = person('psn_a', 'Noor Haddad', 'bk_client_3001');
    const b = person('psn_a_again', 'Noor Haddad', 'bk_client_3001');
    const brain = createSampleBrain({ records: [a, b, rule('rule_x', 'Rule X', 'rule_900'), rule('rule_x2', 'Rule X', 'rule_900')], now });
    const held = await everything(brain);
    assert.deepEqual(held.map((r) => r.id), ['psn_a', 'rule_x']);
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace' })).possibleDuplicates, []);
    assert.equal((await brain.stats('owner')).generalRecords, 2);
  });

  test('R2: a repeat of a known source ID under a different name and record ID is still the same record, not a second one', async () => {
    const brain = brainFor('default');
    const before = await everything(brain);
    const renamed = person('psn_someone_else', 'Rachel Okafor-Smith', 'bk_client_2041');
    assert.deepEqual(await brain.ingest(renamed), { outcome: 'already-known', recordId: 'psn_okafor' });
    const after = await everything(brain);
    assert.equal(after.length, before.length);
    assert.equal(await one(brain, 'psn_someone_else'), null);
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['person'] })).possibleDuplicates, []);
  });

  test('R2: source IDs are compared exactly — a different ID is a different source even if it looks similar', async () => {
    const brain = brainFor('default');
    const outcome = await brain.ingest(person('psn_upper', 'Someone New', 'BK_CLIENT_2041'));
    assert.deepEqual(outcome, { outcome: 'added', recordId: 'psn_upper' });
    assert.ok(await one(brain, 'psn_upper'));
    assert.ok(await one(brain, 'psn_okafor'));
  });

  test('R2: the same name from a different source stays a SECOND record and is reported as a possible duplicate', async () => {
    const brain = brainFor('default');
    const before = (await one(brain, 'psn_vidal')) as PersonRecord;
    const fromInstagram = person('psn_vidal_ig', 'Tomás Vidal', 'ig_user_88213', {
      handles: [{ via: 'instagram', value: '@tomasvidal.ink' }],
      body: 'Profile seen on Instagram.',
      provenance: prov('ig_user_88213', { sourceLabel: 'Instagram profile' }),
    });
    const outcome = await brain.ingest(fromInstagram);
    assert.deepEqual(outcome, { outcome: 'possible-duplicate', recordId: 'psn_vidal_ig', matches: ['psn_vidal'] });

    // Two records, each exactly as its own source gave it. Nothing merged.
    assert.deepEqual(await one(brain, 'psn_vidal'), before);
    assert.deepEqual(await one(brain, 'psn_vidal_ig'), fromInstagram);

    for (const id of ['psn_vidal', 'psn_vidal_ig']) {
      const result = await brain.query({ role: 'staff', purpose: 'workspace', ids: [id] });
      assert.equal(result.records.length, 1);
      assert.equal(result.possibleDuplicates.length, 1, `reported when ${id} is shown`);
      assert.deepEqual(result.possibleDuplicates[0]!.recordIds.slice().sort(), ['psn_vidal', 'psn_vidal_ig']);
      const reason = result.possibleDuplicates[0]!.reason;
      assert.ok(reason.includes('bk_client_2088') && reason.includes('ig_user_88213'), `the reason names both source IDs: ${reason}`);
    }
    assert.equal((await brain.stats('owner')).possibleDuplicates, 1);
  });

  test('R2: names that differ only by accents, case or spacing are reported as a possible duplicate — and each record keeps its name as written', async () => {
    const variants = [
      'Tomás Vidal',
      'Tomas Vidal',
      'TOMÁS VIDAL',
      'tomás vidal',
      'tOMAS vIDAL',
      '  Tomás   Vidal  ',
      'Tomás\tVidal',
      'Tomás\nVidal',
      'Tomás Vidal', // "a" + combining acute accent
      'Tomás Vidal', // non-breaking space
      'Tomàs Vidal', // a different accent on the same letter
    ];
    const missed: string[] = [];
    for (const name of variants) {
      const brain = brainFor('default');
      const incoming = person('psn_variant', name, 'ig_user_variant');
      const outcome = await brain.ingest(incoming);
      if (outcome.outcome !== 'possible-duplicate' || !outcome.matches.includes('psn_vidal')) {
        missed.push(JSON.stringify(name));
        continue;
      }
      const kept = (await one(brain, 'psn_variant')) as PersonRecord;
      assert.equal(kept.displayName, name, 'the name is stored as the source wrote it');
      assert.equal(((await one(brain, 'psn_vidal')) as PersonRecord).displayName, 'Tomás Vidal');
      const result = await brain.query({ role: 'staff', purpose: 'workspace', ids: ['psn_vidal'] });
      assert.equal(result.possibleDuplicates.length, 1, name);
    }
    assert.deepEqual(missed, [], 'these spellings of the same name were not reported');
  });

  test('R2: different names are not reported as duplicates', async () => {
    const different = ['Tomás Vidal Jr.', 'Tomás', 'Vidal', 'Tomás Vidalia', 'Thomas Vidal', 'Tomás V.', 'Rae Okafor-Park', 'Ines Parker'];
    for (const name of different) {
      const brain = brainFor('default');
      const outcome = await brain.ingest(person('psn_other', name, 'src_other'));
      assert.deepEqual(outcome, { outcome: 'added', recordId: 'psn_other' }, name);
      assert.equal((await brain.stats('owner')).possibleDuplicates, 0, name);
      assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['person'] })).possibleDuplicates, [], name);
    }
  });

  test('R2: three records with one name are three records and three pairs, each listed once', async () => {
    const brain = brainFor('default');
    const second = await brain.ingest(person('psn_vidal_ig', 'Tomás Vidal', 'ig_user_88213'));
    const third = await brain.ingest(person('psn_vidal_mail', 'tomas vidal', 'mail_contact_17'));
    assert.equal(second.outcome, 'possible-duplicate');
    assert.equal(third.outcome, 'possible-duplicate');
    assert.deepEqual(third.outcome === 'possible-duplicate' ? third.matches.slice().sort() : [], ['psn_vidal', 'psn_vidal_ig']);

    const people = await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['person'] });
    assert.equal(people.records.filter((r) => r.kind === 'person' && r.id.startsWith('psn_vidal')).length, 3);
    const pairs = people.possibleDuplicates.map((p) => p.recordIds.slice().sort().join('+')).sort();
    assert.deepEqual(pairs, ['psn_vidal+psn_vidal_ig', 'psn_vidal+psn_vidal_mail', 'psn_vidal_ig+psn_vidal_mail']);
    assert.equal((await brain.stats('owner')).possibleDuplicates, 3);

    const justOne = await brain.query({ role: 'staff', purpose: 'workspace', ids: ['psn_vidal_mail'] });
    assert.equal(justOne.possibleDuplicates.length, 2, 'only the pairs the shown person is part of');
    assert.ok(justOne.possibleDuplicates.every((p) => p.recordIds.includes('psn_vidal_mail')));
  });

  test('R2: possible duplicates are only reported alongside a person who is actually in the result', async () => {
    const brain = brainFor('duplicate');
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'] })).possibleDuplicates, []);
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', ids: ['psn_okafor'] })).possibleDuplicates, []);
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['rule'] })).possibleDuplicates, []);
    assert.equal((await brain.query({ role: 'staff', purpose: 'workspace', ids: ['psn_vidal'] })).possibleDuplicates.length, 1);
    assert.equal((await brain.query({ role: 'staff', purpose: 'workspace' })).possibleDuplicates.length, 1);
  });

  test('R2: the "duplicate" scenario keeps both Tomás Vidal records apart and reports the pair to every role and purpose', async () => {
    const brain = brainFor('duplicate');
    for (const role of ROLES) {
      for (const purpose of PURPOSES) {
        const result = await brain.query({ role, purpose, kinds: ['person'] });
        const vidals = result.records.filter((r): r is PersonRecord => r.kind === 'person' && r.displayName === 'Tomás Vidal');
        assert.equal(vidals.length, 2, `${role}/${purpose}`);
        assert.notEqual(vidals[0]!.provenance.sourceId, vidals[1]!.provenance.sourceId);
        assert.notDeepEqual(vidals[0]!.handles, vidals[1]!.handles, 'handles were not pooled');
        assert.equal(result.possibleDuplicates.length, 1);
        assert.deepEqual(result.possibleDuplicates[0]!.recordIds.slice().sort(), ['psn_vidal', 'psn_vidal_ig']);
      }
    }
    assert.equal((await brain.stats('owner')).possibleDuplicates, 1);
  });

  for (const scenario of SCENARIOS.filter((s) => s !== 'duplicate')) {
    test(`R2 [${scenario}]: no possible duplicate is reported where no two people share a name`, async () => {
      const brain = brainFor(scenario);
      assert.deepEqual((await brain.query({ role: 'owner', purpose: 'workspace' })).possibleDuplicates, []);
      assert.equal((await brain.stats('owner')).possibleDuplicates, 0);
    });
  }

  test('R2: records that are not people are never matched by title', async () => {
    const brain = brainFor('default');
    const outcome = await brain.ingest(rule('rule_consent_copy', 'Consent form before any work', 'rule_907', ['consent']));
    assert.deepEqual(outcome, { outcome: 'added', recordId: 'rule_consent_copy' });
    const sameNameVisit = await brain.ingest(appointment('apt_same_name', '2026-12-05T17:00', 'bk_apt_9001', { clientName: 'Rae Okafor', title: 'Helix piercing' }));
    assert.deepEqual(sameNameVisit, { outcome: 'added', recordId: 'apt_same_name' });
    assert.equal((await brain.stats('owner')).possibleDuplicates, 0);
  });

  test('R2: findPossibleDuplicates pairs people by name only across different source IDs', () => {
    const a = person('p1', 'Sam Reyes', 'src_1');
    const b = person('p2', 'sam  reyes', 'src_2');
    const sameSource = person('p3', 'Sam Reyes', 'src_1');
    const other = person('p4', 'Sam Reyes-Ortiz', 'src_4');
    assert.deepEqual(findPossibleDuplicates([]), []);
    assert.deepEqual(findPossibleDuplicates([a]), []);
    assert.deepEqual(findPossibleDuplicates([a, other]), []);
    assert.deepEqual(findPossibleDuplicates([a, sameSource]), [], 'the same source ID is the same record, not a duplicate');
    const pairs = findPossibleDuplicates([a, rule('r1', 'Sam Reyes', 'src_r'), b, other]);
    assert.equal(pairs.length, 1);
    assert.deepEqual(pairs[0]!.recordIds, ['p1', 'p2']);
    assert.match(pairs[0]!.reason, /src_1/);
    assert.match(pairs[0]!.reason, /src_2/);
  });

  test('R2: two different records that both lack a source ID are not silently treated as one', async () => {
    // With no source ID there is nothing to dedupe on. Calling the second "already known" drops
    // a real record on the floor — a silent merge of two unrelated people.
    const brain = brainFor('default');
    const first = await tryIngest(brain, person('psn_noid_a', 'Alex Marlow', ''));
    const second = await tryIngest(brain, person('psn_noid_b', 'Blake Okoro', ''));
    if (first !== null && second !== null) {
      assert.notEqual(second.outcome, 'already-known', 'Blake Okoro was reported as already known and dropped');
      assert.notEqual(second.recordId, first.recordId);
    }
    const held = (await everything(brain)).filter((r) => r.kind === 'person' && (r.displayName === 'Alex Marlow' || r.displayName === 'Blake Okoro'));
    assert.notEqual(held.length, 1, 'exactly one of the two survived: the other was merged away without anyone deciding');
  });

  test('R2: a Brain record ID names exactly one record, even when another source reuses that ID', async () => {
    const brain = brainFor('default');
    const original = await one(brain, 'psn_okafor');
    await tryIngest(brain, person('psn_okafor', 'Somebody Else', 'other_system_77'));
    const found = await brain.query({ role: 'owner', purpose: 'owner-finance', ids: ['psn_okafor'] });
    assert.equal(found.records.length, 1, `${found.records.length} records now answer to the ID psn_okafor`);
    assert.deepEqual(found.records[0], original, 'the original record was replaced');
    const ids = (await everything(brain)).map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length, 'record IDs are unique');
  });

  test('R2: an ingest that fails leaves nothing behind, so one malformed record cannot break later queries', async () => {
    // A person record with no name at all (a broken adapter row). Refusing it is fine. What is
    // not fine: reporting failure while keeping the row, after which Brain can no longer answer.
    const brain = brainFor('default');
    const before = await everything(brain);
    const malformed = { ...person('psn_malformed', 'placeholder', 'src_malformed'), displayName: undefined } as unknown as BrainRecord;
    let refused = false;
    try {
      await brain.ingest(malformed);
    } catch {
      refused = true;
    }
    let visits: BrainRecord[] | null = null;
    let failure = '';
    try {
      visits = (await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'], day: DAY })).records;
    } catch (error) {
      failure = String(error);
    }
    assert.ok(visits !== null, `today’s visits can no longer be read after the bad ingest: ${failure}`);
    assert.equal(visits.length, 4);
    if (refused) {
      const after = await everything(brain);
      assert.equal(after.length, before.length, 'ingest reported failure but stored the record anyway');
    }
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('R3 owner financial data stays out of the general knowledge layer', () => {
  const filters: Array<[string, Partial<BrainQuery>]> = [
    ['no filter', {}],
    ['asking by record ID', { ids: [FIN_ID] }],
    ['asking by kind', { kinds: ['financial'] }],
    ['asking by link', { linkedTo: FIN_ID }],
    ['asking by ID and kind', { ids: [FIN_ID], kinds: ['financial'] }],
  ];

  for (const role of ROLES) {
    for (const purpose of PURPOSES) {
      const allowed = role === 'owner' && purpose === 'owner-finance';
      test(`R3: ${role} asking with purpose '${purpose}' ${allowed ? 'receives the financial record' : 'gets a withheld count only, never content'} — every scenario, every way of asking`, async () => {
        for (const scenario of SCENARIOS) {
          const brain = brainFor(scenario);
          for (const [label, filter] of filters) {
            const result = await brain.query({ role, purpose, ...filter });
            const financialReturned = result.records.filter((r) => r.kind === 'financial' || r.layer === 'owner-financial');
            const where = `${scenario}, ${label}`;
            if (allowed) {
              assert.equal(financialReturned.length, 1, where);
              assert.equal(financialReturned[0]!.id, FIN_ID);
              assert.equal(result.withheld, 0, where);
              assert.deepEqual(provenanceProblems(financialReturned[0]!.provenance), []);
            } else {
              assert.equal(financialReturned.length, 0, where);
              assert.equal(result.withheld, 1, `${where}: the count of what was held back`);
              const text = JSON.stringify(result);
              for (const secret of FIN_STRINGS) assert.ok(!text.includes(secret), `${where}: "${secret}" leaked`);
            }
          }
        }
      });
    }
  }

  test('R3: the general layer a non-finance query sees contains only general records', async () => {
    for (const scenario of SCENARIOS) {
      const brain = brainFor(scenario);
      for (const role of ROLES) {
        for (const purpose of ['workspace', 'assistant'] as BrainPurpose[]) {
          const result = await brain.query({ role, purpose });
          assert.ok(result.records.length > 0);
          assert.ok(result.records.every((r) => r.layer === 'general' && r.kind !== 'financial'), `${scenario} ${role}/${purpose}`);
        }
      }
    }
  });

  test('R3: the withheld count covers only records that matched the question', async () => {
    const brain = brainFor('default');
    const ask = (filter: Partial<BrainQuery>) => brain.query({ role: 'staff', purpose: 'workspace', ...filter });
    assert.equal((await ask({ kinds: ['appointment'] })).withheld, 0);
    assert.equal((await ask({ kinds: ['person', 'rule', 'decision', 'handoff'] })).withheld, 0);
    assert.equal((await ask({ day: DAY })).withheld, 0);
    assert.equal((await ask({ appliesTo: 'photo' })).withheld, 0);
    assert.equal((await ask({ ids: ['psn_okafor'] })).withheld, 0);
    assert.equal((await ask({ linkedTo: 'apt_1100_okafor' })).withheld, 0);

    const mixed = await ask({ ids: ['psn_okafor', FIN_ID] });
    assert.deepEqual(mixed.records.map((r) => r.id), ['psn_okafor']);
    assert.equal(mixed.withheld, 1);

    const rulesAndFinance = await ask({ kinds: ['rule', 'financial'] });
    assert.ok(rulesAndFinance.records.length > 0 && rulesAndFinance.records.every((r) => r.kind === 'rule'));
    assert.equal(rulesAndFinance.withheld, 1);
  });

  test('R3: more financial records raise the count for staff and still show no content', async () => {
    const brain = brainFor('default');
    assert.deepEqual(await brain.ingest(financial('fin_takings_w48', 'ledger_2026_w48', 'TAKINGS-MARKER-48')), { outcome: 'added', recordId: 'fin_takings_w48' });
    assert.deepEqual(await brain.ingest(financial('fin_payroll_nov', 'ledger_payroll_11', 'PAYROLL-MARKER-11')), { outcome: 'added', recordId: 'fin_payroll_nov' });
    for (const role of ROLES) {
      for (const purpose of ['workspace', 'assistant'] as BrainPurpose[]) {
        const result = await brain.query({ role, purpose });
        assert.equal(result.withheld, 3, `${role}/${purpose}`);
        const text = JSON.stringify(result);
        for (const secret of [...FIN_STRINGS, 'TAKINGS-MARKER-48', 'PAYROLL-MARKER-11', 'fin_takings_w48', 'ledger_payroll_11']) {
          assert.ok(!text.includes(secret), `${role}/${purpose}: "${secret}" leaked`);
        }
      }
    }
    const ownerFinance = await brain.query({ role: 'owner', purpose: 'owner-finance', kinds: ['financial'] });
    assert.deepEqual(ownerFinance.records.map((r) => r.id).sort(), ['fin_deposits_w49', 'fin_payroll_nov', 'fin_takings_w48']);
    assert.equal(ownerFinance.withheld, 0);
    assert.equal((await brain.stats('owner')).ownerFinancialRecords, 3);
  });

  test('R3: an unrecognised role or purpose is refused the financial layer (fails closed)', async () => {
    const brain = brainFor('default');
    const odd: Array<[string, string]> = [
      ['Owner', 'owner-finance'],
      ['OWNER', 'owner-finance'],
      ['owner ', 'owner-finance'],
      ['admin', 'owner-finance'],
      ['artist', 'owner-finance'],
      ['assistant', 'owner-finance'],
      ['system', 'owner-finance'],
      ['', 'owner-finance'],
      ['owner', 'Owner-Finance'],
      ['owner', 'finance'],
      ['owner', 'owner-finance '],
      ['owner', ''],
      ['owner', 'debug'],
    ];
    for (const [role, purpose] of odd) {
      const result = await brain.query({ role: role as Role, purpose: purpose as BrainPurpose });
      assert.ok(result.records.every((r) => r.layer === 'general'), `${JSON.stringify(role)}/${JSON.stringify(purpose)} got the financial layer`);
      assert.equal(result.withheld, 1);
    }
    const noPurpose = await brain.query({ role: 'owner' } as unknown as BrainQuery);
    assert.ok(noPurpose.records.every((r) => r.layer === 'general'), 'a query with no purpose got the financial layer');
  });

  test('R3: the owner asking with purpose "owner-finance" gets the financial record whole, with its provenance', async () => {
    const data = buildDataset('default');
    const brain = createSampleBrain({ records: data.records, now });
    const result = await brain.query({ role: 'owner', purpose: 'owner-finance', kinds: ['financial'] });
    assert.equal(result.records.length, 1);
    assert.deepEqual(result.records[0], data.records.find((r) => r.id === FIN_ID));
    assert.equal(result.records[0]!.layer, 'owner-financial');
    assert.equal(result.withheld, 0);
  });

  test('R3: stats give counts and nothing else', async () => {
    for (const scenario of SCENARIOS) {
      const data = buildDataset(scenario);
      const stats = await createSampleBrain({ records: data.records, now }).stats('owner');
      assert.equal(stats.ownerFinancialRecords, 1, scenario);
      assert.equal(stats.generalRecords, data.records.filter((r) => r.layer === 'general').length, scenario);
      assert.deepEqual(Object.keys(stats).sort(), ['checkedAt', 'generalRecords', 'mode', 'ownerFinancialRecords', 'possibleDuplicates']);
      const text = JSON.stringify(stats);
      for (const secret of FIN_STRINGS) assert.ok(!text.includes(secret), `${scenario}: "${secret}" in stats`);
    }
  });

  test('R3: check-in cannot be used to read or change a financial record', async () => {
    const brain = brainFor('default');
    const before = await one(brain, FIN_ID);
    assert.equal(await brain.checkIn({ appointmentId: FIN_ID, by: DEMO_STAFF, at: DEMO_NOW }), null);
    assert.deepEqual(await one(brain, FIN_ID), before);
  });

  test('R3: a person record filed in the owner-financial layer is withheld and never named in a possible-duplicate report to staff', async () => {
    const brain = brainFor('default');
    const hidden = person('psn_private_okafor', 'Rae Okafor', 'ledger_payee_9', { layer: 'owner-financial', body: 'PAYEE-MARKER' });
    await brain.ingest(hidden);
    for (const role of ROLES) {
      for (const purpose of ['workspace', 'assistant'] as BrainPurpose[]) {
        const result = await brain.query({ role, purpose, kinds: ['person'] });
        const text = JSON.stringify(result);
        assert.ok(!text.includes('psn_private_okafor') && !text.includes('PAYEE-MARKER') && !text.includes('ledger_payee_9'), `${role}/${purpose}`);
        assert.equal(result.withheld, 1);
      }
    }
    const owner = await brain.query({ role: 'owner', purpose: 'owner-finance', ids: ['psn_okafor'] });
    assert.equal(owner.possibleDuplicates.length, 1, 'the owner finance screen does see the pair');
  });

  test('R3: a financial record stays out of the general layer even when its source mislabels the layer as "general"', async () => {
    // The type says a financial record is always layer "owner-financial". A live adapter is not
    // bound by the type. One wrong label must not publish the ledger to staff and to UPLIFT AI.
    const brain = brainFor('default');
    const mislabelled = {
      id: 'fin_mislabelled',
      kind: 'financial',
      layer: 'general',
      title: 'Card takings, December 4',
      body: 'TAKINGS-MARKER-1204',
      links: [],
      provenance: prov('ledger_2026_1204', { sourceLabel: 'Owner ledger' }),
    } as unknown as BrainRecord;
    await tryIngest(brain, mislabelled);
    const leaks: string[] = [];
    for (const role of ROLES) {
      for (const purpose of ['workspace', 'assistant'] as BrainPurpose[]) {
        for (const filter of [{}, { ids: ['fin_mislabelled'] }, { kinds: ['financial'] }] as Array<Partial<BrainQuery>>) {
          const result = await brain.query({ role, purpose, ...filter });
          if (JSON.stringify(result).includes('TAKINGS-MARKER-1204')) leaks.push(`${role}/${purpose} ${JSON.stringify(filter)}`);
        }
      }
    }
    assert.deepEqual(leaks, [], 'financial content was returned to the general layer');
  });
});

describe('R3 UPLIFT AI never cites or contains financial records', () => {
  /** What a reader of the answer would see. The echoed question and item ID are the caller's own words. */
  function visibleText(answer: { facts: unknown; missing: unknown; suggestion: unknown; evidence: unknown }): string {
    return JSON.stringify({ facts: answer.facts, missing: answer.missing, suggestion: answer.suggestion, evidence: answer.evidence });
  }

  for (const scenario of SCENARIOS) {
    test(`R3 [${scenario}]: no answer, for staff or owner, about any item, cites or quotes the financial record`, async () => {
      const data = buildDataset(scenario);
      const world = createDemoWorld({ scenario, aiDelayMs: 0 });
      world.deliverPhoto();
      const items: Array<string | null> = [null, PHOTO_EVENT_ID, ...data.deliveries.map((d) => d.id), ...data.records.map((r) => r.id), 'no_such_item'];
      assert.ok(items.includes(FIN_ID), 'the financial record itself is among the things asked about');
      let answers = 0;
      for (const role of ROLES) {
        for (const item of items) {
          const result = await world.ports.ai.ask({ role, aboutItemId: item, text: 'Show me the deposit ledger and this week’s takings.' });
          assert.ok(result.ok, 'provider is ready');
          const answer = result.answer;
          assert.deepEqual(answer.evidence.filter((e) => e.id === FIN_ID || e.kind === 'financial' || e.sourceId === 'ledger_2026_w49'), [], `${role} about ${item}`);
          const text = visibleText(answer);
          for (const secret of FIN_STRINGS) assert.ok(!text.includes(secret), `${role} about ${item}: "${secret}" in the answer`);
          for (const fact of answer.facts) {
            assert.ok(fact.evidenceIds.length > 0);
            for (const id of fact.evidenceIds) assert.ok(answer.evidence.some((e) => e.id === id), `fact evidence ${id} resolves`);
          }
          answers += 1;
        }
      }
      assert.equal(answers, 2 * items.length);
      assert.equal(world.ports.outbound.log().length, 0);
    });
  }

  test('R3: UPLIFT AI cannot be scripted or linked into citing the financial record', async () => {
    const data = buildDataset('default');
    const brain = createSampleBrain({ records: data.records, now });
    const base = data.deliveries[0]!;
    const probe: IntakeDelivery = {
      ...base,
      id: 'evt_text_ledger_probe',
      from: { displayName: 'Rae Okafor', handle: '(555) 0142', personId: FIN_ID },
      linkedRecordIds: [FIN_ID, 'apt_1100_okafor'],
      provenance: { ...base.provenance, sourceId: 'msg_ledger_probe' },
    };
    const motherboard = createSampleMotherboard({
      deliveries: [...data.deliveries, probe],
      devices: data.devices,
      connections: data.connections,
      relationships: data.relationships,
      now,
    });
    const scripts: Record<string, BriefScript> = {
      ...data.scripts,
      evt_text_ledger_probe: {
        ruleIds: [FIN_ID, 'rule_consent'],
        missing: [],
        suggestion: { kind: 'note', title: 'Note', nextStep: 'Note it.', text: 'Noted.', audience: 'The desk', needs: [] },
      },
      apt_1100_okafor: { ruleIds: [FIN_ID], missing: [], suggestion: null },
    };
    const ai = createSampleAi({ brain, motherboard, now, status: () => 'ready', delayMs: () => 0, scripts });
    for (const role of ROLES) {
      for (const item of ['evt_text_ledger_probe', 'apt_1100_okafor', FIN_ID]) {
        const result = await ai.ask({ role, aboutItemId: item, text: 'Brief and next step' });
        assert.ok(result.ok);
        assert.deepEqual(result.answer.evidence.filter((e) => e.id === FIN_ID || e.kind === 'financial'), [], `${role} about ${item}`);
        const text = visibleText(result.answer);
        for (const secret of FIN_STRINGS) assert.ok(!text.includes(secret), `${role} about ${item}: "${secret}" in the answer`);
        for (const fact of result.answer.facts) {
          for (const id of fact.evidenceIds) assert.ok(result.answer.evidence.some((e) => e.id === id));
        }
      }
    }
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('check-in', () => {
  test('R7: check-in marks the visit arrived with who and when, in Brain only', async () => {
    const brain = brainFor('default');
    const updated = await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: '2026-12-05T10:52' });
    assert.ok(updated);
    assert.equal(updated.id, 'apt_1100_okafor');
    assert.equal(updated.status, 'arrived');
    assert.equal(updated.checkedInAt, '2026-12-05T10:52');
    assert.equal(updated.checkedInBy, 'Dana, front desk');
    const day = await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'], day: DAY });
    assert.deepEqual(day.records.map((r) => (r as AppointmentRecord).status), ['arrived', 'expected', 'expected', 'expected']);
  });

  test('R2: checking in twice is one check-in — the first who and when are kept', async () => {
    const brain = brainFor('default');
    const first = await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: '2026-12-05T10:52' });
    const second = await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_OWNER, at: '2026-12-05T11:20' });
    assert.deepEqual(second, first);
    const third = await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: '2026-12-05T10:00' });
    assert.deepEqual(third, first);
    const stored = (await one(brain, 'apt_1100_okafor')) as AppointmentRecord;
    assert.equal(stored.checkedInAt, '2026-12-05T10:52');
    assert.equal(stored.checkedInBy, 'Dana, front desk');
    assert.equal((await everything(brain)).filter((r) => r.kind === 'appointment').length, 4, 'no visit was added');
  });

  test('R2: checking in one visit leaves every other record exactly as it was', async () => {
    const brain = brainFor('default');
    const before = await everything(brain);
    await brain.checkIn({ appointmentId: 'apt_1230_vidal', by: DEMO_STAFF, at: DEMO_NOW });
    const after = await everything(brain);
    assert.equal(after.length, before.length);
    for (const record of before) {
      if (record.id === 'apt_1230_vidal') continue;
      assert.deepEqual(after.find((r) => r.id === record.id), record, record.id);
    }
  });

  test('R10: an unknown, empty or non-visit ID checks nobody in and changes nothing', async () => {
    const brain = brainFor('default');
    const before = await everything(brain);
    for (const id of ['apt_does_not_exist', '', ' ', 'APT_1100_OKAFOR', 'apt_1100_okafor ', 'psn_okafor', 'rule_consent', 'hnd_okafor_jewelry', 'evt_text_okafor', FIN_ID, 'bk_apt_5512']) {
      assert.equal(await brain.checkIn({ appointmentId: id, by: DEMO_STAFF, at: DEMO_NOW }), null, JSON.stringify(id));
    }
    assert.deepEqual(await everything(brain), before);
  });

  test('R10: in the empty scenario there is nobody to check in', async () => {
    const brain = brainFor('empty');
    assert.equal(await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: DEMO_NOW }), null);
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'], day: DAY })).records, []);
  });

  test('R10: a finished visit is not turned back into "arrived" by a late check-in', async () => {
    const done = appointment('apt_done', '2026-12-05T09:00', 'bk_apt_7001', { status: 'done', checkedInAt: '2026-12-05T08:55', checkedInBy: 'Dana, front desk' });
    const brain = createSampleBrain({ records: [done], now });
    const result = await brain.checkIn({ appointmentId: 'apt_done', by: DEMO_OWNER, at: DEMO_NOW });
    assert.deepEqual(result, done);
    assert.deepEqual(await one(brain, 'apt_done'), done);
  });

  test('R1: the record check-in returns is a copy — changing it does not change Brain', async () => {
    const brain = brainFor('default');
    const updated = await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: '2026-12-05T10:52' });
    assert.ok(updated);
    updated.status = 'expected';
    updated.checkedInAt = null;
    updated.clientName = 'Changed';
    updated.provenance.sourceId = 'tampered';
    updated.links.push('tampered');
    const stored = (await one(brain, 'apt_1100_okafor')) as AppointmentRecord;
    assert.equal(stored.status, 'arrived');
    assert.equal(stored.checkedInAt, '2026-12-05T10:52');
    assert.equal(stored.clientName, 'Rae Okafor');
    assert.equal(stored.provenance.sourceId, 'bk_apt_5512');
    assert.deepEqual(stored.links, ['psn_okafor']);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('not here yet: taking a check-in back', () => {
  const undo = { appointmentId: 'apt_1230_vidal', by: DEMO_OWNER, at: '2026-12-05T10:50', source: 'Today in UPLIFT OS' };

  test('R10: the visit is expected again and a decision keeps who took it back, when, from where, and which check-in it was', async () => {
    const brain = brainFor('default');
    await brain.checkIn({ appointmentId: 'apt_1230_vidal', by: DEMO_STAFF, at: '2026-12-05T10:44' });
    const result = await brain.undoCheckIn(undo);
    assert.ok(result);
    assert.equal(result.visit.status, 'expected');
    assert.equal(result.visit.checkedInAt, null);
    assert.equal(result.visit.checkedInBy, null);
    assert.deepEqual(await one(brain, 'apt_1230_vidal'), result.visit, 'what was returned is what is stored');

    const decision = result.decision;
    assert.equal(decision.kind, 'decision');
    assert.equal(decision.layer, 'general');
    assert.equal(decision.decidedBy, 'Studio owner');
    assert.deepEqual(decision.links, ['apt_1230_vidal', 'psn_vidal']);
    assert.deepEqual(provenanceProblems(decision.provenance), []);
    assert.equal(decision.provenance.sourceLabel, 'Today in UPLIFT OS');
    assert.equal(decision.provenance.observedAt, '2026-12-05T10:50');
    assert.equal(decision.provenance.recordedBy, 'Studio owner');
    assert.equal(decision.provenance.mode, 'demo');
    // Who took it back, which check-in (its time and who made it), then where: one clause each.
    assert.match(decision.body, /^Studio owner took back the 10:44 AM check-in made by Dana, front desk\. Taken back from Today in UPLIFT OS\. /);
    assert.doesNotMatch(decision.body, /check-in at .* by .* from /, 'never one run-on clause of times, names and places');
    assert.match(decision.body, /The booking app was not changed/);
    assert.deepEqual(await one(brain, decision.id), decision);
  });

  test('R2: the booking record itself is untouched — same ID, source and provenance, only the arrival is cleared', async () => {
    const brain = brainFor('default');
    const before = (await one(brain, 'apt_1230_vidal')) as AppointmentRecord;
    await brain.checkIn({ appointmentId: 'apt_1230_vidal', by: DEMO_STAFF, at: DEMO_NOW });
    await brain.undoCheckIn(undo);
    assert.deepEqual(await one(brain, 'apt_1230_vidal'), before);
  });

  test('R10: a visit that is not checked in, or is not a visit, has nothing to take back: null, and nothing is written', async () => {
    const brain = brainFor('default');
    const before = await everything(brain);
    for (const id of ['apt_1230_vidal', 'apt_does_not_exist', '', 'psn_vidal', 'rule_consent', FIN_ID]) {
      assert.equal(await brain.undoCheckIn({ ...undo, appointmentId: id }), null, JSON.stringify(id));
    }
    assert.deepEqual(await everything(brain), before);
  });

  test('R10: a finished visit is not reopened', async () => {
    const done = appointment('apt_done', '2026-12-05T09:00', 'bk_apt_7001', { status: 'done', checkedInAt: '2026-12-05T08:55', checkedInBy: 'Dana, front desk' });
    const brain = createSampleBrain({ records: [done], now });
    assert.equal(await brain.undoCheckIn({ ...undo, appointmentId: 'apt_done' }), null);
    assert.deepEqual(await one(brain, 'apt_done'), done);
  });

  test('R10: taking it back twice is one change and one decision; checking in again afterwards records the new who and when', async () => {
    const brain = brainFor('default');
    await brain.checkIn({ appointmentId: 'apt_1230_vidal', by: DEMO_STAFF, at: DEMO_NOW });
    assert.ok(await brain.undoCheckIn(undo));
    assert.equal(await brain.undoCheckIn(undo), null);
    const decisions = (await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['decision'], linkedTo: 'apt_1230_vidal' })).records;
    assert.equal(decisions.length, 1);
    const again = await brain.checkIn({ appointmentId: 'apt_1230_vidal', by: DEMO_OWNER, at: '2026-12-05T12:31' });
    assert.equal(again?.status, 'arrived');
    assert.equal(again?.checkedInAt, '2026-12-05T12:31');
    assert.equal(again?.checkedInBy, 'Studio owner');
  });

  test('R10: a walk-in hold with no client links only the visit, and a blank place is never stored as the source', async () => {
    const brain = brainFor('default');
    await brain.checkIn({ appointmentId: 'apt_1615_walkin', by: DEMO_STAFF, at: DEMO_NOW });
    const result = await brain.undoCheckIn({ ...undo, appointmentId: 'apt_1615_walkin', source: '   ' });
    assert.ok(result);
    assert.deepEqual(result.decision.links, ['apt_1615_walkin']);
    assert.equal(result.decision.provenance.sourceLabel, 'UPLIFT OS');
  });

  test('R1: what it returns is a copy — changing it does not change Brain', async () => {
    const brain = brainFor('default');
    await brain.checkIn({ appointmentId: 'apt_1230_vidal', by: DEMO_STAFF, at: DEMO_NOW });
    const result = (await brain.undoCheckIn(undo))!;
    result.visit.status = 'arrived';
    result.decision.title = 'Changed';
    assert.equal(((await one(brain, 'apt_1230_vidal')) as AppointmentRecord).status, 'expected');
    assert.notEqual(((await one(brain, result.decision.id)) as DecisionRecord).title, 'Changed');
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('R6 review outcomes are written to Brain as decisions', () => {
  const input = {
    title: 'Approved: Reply to Ines Park about aftercare',
    body: 'Approved in Review by Studio owner. No external effect.',
    by: DEMO_OWNER,
    at: '2026-12-05T10:47',
    links: ['evt_mail_park', 'rule_aftercare', 'apt_1400_park'],
  };

  test('R6: a decision records who decided, when, and what it relates to', async () => {
    const brain = brainFor('default');
    const record = await brain.recordDecision(input);
    assert.equal(record.kind, 'decision');
    assert.equal(record.layer, 'general');
    assert.equal(record.title, input.title);
    assert.equal(record.body, input.body);
    assert.equal(record.decidedBy, 'Studio owner');
    assert.deepEqual(record.links, ['evt_mail_park', 'rule_aftercare', 'apt_1400_park']);
    assert.deepEqual(provenanceProblems(record.provenance), []);
    assert.equal(record.provenance.observedAt, '2026-12-05T10:47');
    assert.equal(record.provenance.checkedAt, '2026-12-05T10:47');
    assert.equal(record.provenance.recordedBy, 'Studio owner');
    assert.equal(record.provenance.mode, 'demo');
    assert.deepEqual(await one(brain, record.id), record, 'what was returned is what is stored');
  });

  test('R6: a recorded decision can be found again from each thing it relates to, by staff and by owner', async () => {
    const brain = brainFor('default');
    const record = await brain.recordDecision(input);
    for (const role of ROLES) {
      for (const link of input.links) {
        const found = await brain.query({ role, purpose: 'workspace', linkedTo: link, kinds: ['decision'] });
        assert.deepEqual(found.records.map((r) => r.id), [record.id], `${role} via ${link}`);
      }
      const byKind = await brain.query({ role, purpose: 'workspace', kinds: ['decision'] });
      assert.deepEqual(byKind.records.map((r) => r.id), ['dec_healed_checks', record.id]);
    }
    const unrelated = await brain.query({ role: 'staff', purpose: 'workspace', linkedTo: 'apt_1100_okafor', kinds: ['decision'] });
    assert.deepEqual(unrelated.records, []);
  });

  test('R6: each decision is its own record with its own ID and source ID, and keeps its own who and when', async () => {
    const brain = brainFor('default');
    const a = await brain.recordDecision(input);
    const b = await brain.recordDecision({ ...input, title: 'Returned: Handoff to Jun: Rae Okafor is running late', by: DEMO_STAFF, at: '2026-12-05T10:49', links: ['evt_text_okafor', 'apt_1100_okafor'] });
    const c = await brain.recordDecision(input); // the same words again are still a separate decision
    assert.equal(new Set([a.id, b.id, c.id]).size, 3);
    assert.equal(new Set([a.provenance.sourceId, b.provenance.sourceId, c.provenance.sourceId]).size, 3);
    assert.equal(b.decidedBy, 'Dana, front desk');
    assert.equal(b.provenance.recordedBy, 'Dana, front desk');
    assert.equal(b.provenance.observedAt, '2026-12-05T10:49');
    assert.deepEqual(await one(brain, a.id), a);
    assert.deepEqual(await one(brain, b.id), b);
    const stats = await brain.stats('owner');
    assert.equal(stats.generalRecords, 13 + 3);
    assert.equal(stats.ownerFinancialRecords, 1);
  });

  test('R6: the decision Brain keeps cannot be changed through the returned record or the caller’s own links array', async () => {
    const brain = brainFor('default');
    const links = ['evt_mail_park', 'rule_aftercare'];
    const record = await brain.recordDecision({ ...input, links });
    links.push('tampered_after');
    record.links.push('tampered_on_copy');
    record.title = 'Changed';
    record.decidedBy = 'Nobody';
    record.provenance.recordedBy = 'Nobody';
    record.provenance.observedAt = '1999-01-01T00:00';
    const stored = (await one(brain, record.id)) as DecisionRecord;
    assert.deepEqual(stored.links, ['evt_mail_park', 'rule_aftercare']);
    assert.equal(stored.title, input.title);
    assert.equal(stored.decidedBy, 'Studio owner');
    assert.equal(stored.provenance.recordedBy, 'Studio owner');
    assert.equal(stored.provenance.observedAt, '2026-12-05T10:47');
  });

  test('R3: a recorded decision lives in the general layer and does not disturb the financial count', async () => {
    const brain = brainFor('default');
    await brain.recordDecision(input);
    const staff = await brain.query({ role: 'staff', purpose: 'workspace' });
    assert.equal(staff.withheld, 1);
    assert.ok(staff.records.some((r) => r.kind === 'decision' && r.title === input.title));
  });

  test('R6: a new decision never reuses the ID or source ID of a decision Brain already holds', async () => {
    // Decisions written in an earlier session and loaded again look exactly like this.
    const earlier: DecisionRecord = {
      id: 'dec_local_1',
      kind: 'decision',
      layer: 'general',
      title: 'Dismissed: an earlier draft',
      body: 'Dismissed in Review by Studio owner. No external effect.',
      decidedBy: 'Studio owner',
      links: ['evt_dm_lowtide'],
      provenance: { sourceId: 'dec_local_1', sourceLabel: 'Review in UPLIFT OS', observedAt: '2026-12-04T17:10', checkedAt: '2026-12-04T17:10', recordedBy: 'Studio owner', mode: 'demo' },
    };
    const brain = createSampleBrain({ records: [...buildDataset('default').records, earlier], now });
    const made = await brain.recordDecision(input);
    const decisions = (await brain.query({ role: 'owner', purpose: 'workspace', kinds: ['decision'] })).records;
    const ids = decisions.map((r) => r.id);
    const sourceIds = decisions.map((r) => r.provenance.sourceId);
    assert.equal(new Set(ids).size, ids.length, `two decisions share an ID: ${ids.join(', ')}`);
    assert.equal(new Set(sourceIds).size, sourceIds.length, `two decisions share a source ID: ${sourceIds.join(', ')}`);
    assert.deepEqual(await one(brain, made.id), made, 'looking the new decision up by its ID returns the new decision');
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('returned records are copies', () => {
  test('R1: changing a query result does not change what Brain holds', async () => {
    const brain = brainFor('duplicate');
    const pristine = await everything(brain);
    const first = await brain.query({ role: 'owner', purpose: 'owner-finance' });
    for (const record of first.records) {
      record.id = `${record.id}_tampered`;
      record.title = 'tampered';
      record.body = 'tampered';
      record.layer = 'general';
      record.links.push('tampered');
      record.provenance.sourceId = 'tampered';
      record.provenance.sourceLabel = '';
      record.provenance.observedAt = '1999-01-01T00:00';
      record.provenance.checkedAt = '1999-01-01T00:00';
      record.provenance.recordedBy = '';
      record.provenance.mode = 'live';
      if (record.kind === 'person') {
        record.displayName = 'tampered';
        record.handles.push({ via: 'tampered', value: 'tampered' });
        record.handles[0]!.value = 'tampered';
      }
      if (record.kind === 'appointment') {
        record.status = 'done';
        record.startsAt = '1999-01-01T00:00';
        record.personId = null;
      }
      if (record.kind === 'rule') record.appliesTo.length = 0;
    }
    first.records.length = 0;
    first.possibleDuplicates[0]!.recordIds[0] = 'tampered';
    first.possibleDuplicates.length = 0;

    assert.deepEqual(await everything(brain), pristine);
    const again = await brain.query({ role: 'staff', purpose: 'workspace' });
    assert.equal(again.withheld, 1, 'the financial record is still in its own layer');
    assert.equal(again.possibleDuplicates.length, 1);
    assert.deepEqual(again.possibleDuplicates[0]!.recordIds.slice().sort(), ['psn_vidal', 'psn_vidal_ig']);
  });

  test('R1: two queries never hand out the same object', async () => {
    const brain = brainFor('default');
    const a = await brain.query({ role: 'staff', purpose: 'workspace', ids: ['psn_okafor'] });
    const b = await brain.query({ role: 'staff', purpose: 'workspace', ids: ['psn_okafor'] });
    assert.notEqual(a.records[0], b.records[0]);
    assert.notEqual(a.records[0]!.provenance, b.records[0]!.provenance);
    assert.deepEqual(a.records[0], b.records[0]);
  });

  test('R1: changing a record after handing it to ingest does not change what Brain holds', async () => {
    const brain = brainFor('default');
    const incoming = person('psn_new', 'Noor Haddad', 'bk_client_3001');
    const snapshot = JSON.parse(JSON.stringify(incoming)) as PersonRecord;
    await brain.ingest(incoming);
    incoming.displayName = 'tampered';
    incoming.provenance.sourceId = 'tampered';
    incoming.handles.push({ via: 'x', value: 'y' });
    incoming.links.push('tampered');
    assert.deepEqual(await one(brain, 'psn_new'), snapshot);
    assert.equal((await brain.ingest(snapshot)).outcome, 'already-known', 'the original source ID is still the dedupe key');
  });

  test('R1: changing the seed data after Brain is built does not change what Brain holds', async () => {
    const data = buildDataset('default');
    const pristine = JSON.parse(JSON.stringify(data.records)) as BrainRecord[];
    const brain = createSampleBrain({ records: data.records, now });
    for (const record of data.records) {
      record.title = 'tampered';
      record.layer = 'general';
      record.provenance.sourceId = `tampered_${record.id}`;
    }
    data.records.length = 0;
    assert.deepEqual(await everything(brain), pristine);
    assert.equal((await brain.query({ role: 'staff', purpose: 'workspace' })).withheld, 1);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('query filters', () => {
  test('R10: a day query returns that day’s visits in start order, wherever they sit in Brain', async () => {
    const brain = brainFor('default');
    await brain.ingest(appointment('apt_0900_early', '2026-12-05T09:00', 'bk_apt_8001'));
    await brain.ingest(appointment('apt_1300_mid', '2026-12-05T13:00', 'bk_apt_8002'));
    await brain.ingest(appointment('apt_tomorrow', '2026-12-06T09:00', 'bk_apt_8003'));
    await brain.ingest(appointment('apt_yesterday', '2026-12-04T23:59', 'bk_apt_8004'));
    const today = await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'], day: DAY });
    assert.deepEqual(
      today.records.map((r) => r.id),
      ['apt_0900_early', 'apt_1100_okafor', 'apt_1230_vidal', 'apt_1300_mid', 'apt_1400_park', 'apt_1615_walkin'],
    );
    const tomorrow = await brain.query({ role: 'staff', purpose: 'workspace', day: '2026-12-06' });
    assert.deepEqual(tomorrow.records.map((r) => r.id), ['apt_tomorrow']);
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', day: '2026-12-07' })).records, []);
    assert.deepEqual((await brain.query({ role: 'staff', purpose: 'workspace', day: DAY, kinds: ['person'] })).records, []);
  });

  test('R10: unknown IDs, an empty ID list and an empty kind list find nothing — and withhold nothing', async () => {
    const brain = brainFor('default');
    for (const filter of [{ ids: ['nope'] }, { ids: [] }, { kinds: [] }, { ids: ['psn_okafor'], kinds: ['appointment'] }, { linkedTo: 'nope' }, { appliesTo: 'nope' }] as Array<Partial<BrainQuery>>) {
      const result = await brain.query({ role: 'staff', purpose: 'workspace', ...filter });
      assert.deepEqual(result.records, [], JSON.stringify(filter));
      assert.equal(result.withheld, 0, JSON.stringify(filter));
      assert.deepEqual(result.possibleDuplicates, []);
    }
  });

  test('R1: linkedTo finds the record itself and everything that links to it', async () => {
    const brain = brainFor('default');
    const visit = await brain.query({ role: 'staff', purpose: 'workspace', linkedTo: 'apt_1100_okafor' });
    assert.deepEqual(visit.records.map((r) => r.id).sort(), ['apt_1100_okafor', 'hnd_okafor_jewelry']);
    const client = await brain.query({ role: 'staff', purpose: 'workspace', linkedTo: 'psn_okafor' });
    assert.deepEqual(client.records.map((r) => r.id).sort(), ['apt_1100_okafor', 'hnd_okafor_jewelry', 'psn_okafor']);
    const handoffs = await brain.query({ role: 'staff', purpose: 'workspace', linkedTo: 'apt_1100_okafor', kinds: ['handoff'] });
    assert.deepEqual(handoffs.records.map((r) => r.id), ['hnd_okafor_jewelry']);
    const none = await brain.query({ role: 'staff', purpose: 'workspace', linkedTo: 'apt_1230_vidal', kinds: ['handoff'] });
    assert.deepEqual(none.records, []);
  });

  test('R5: appliesTo finds exactly the rules written for that topic', async () => {
    const brain = brainFor('default');
    const ids = async (topic: string) => (await brain.query({ role: 'staff', purpose: 'assistant', appliesTo: topic })).records.map((r) => r.id);
    assert.deepEqual(await ids('photo'), ['rule_reference_photos']);
    assert.deepEqual(await ids('consent'), ['rule_consent']);
    assert.deepEqual(await ids('aftercare'), ['rule_aftercare']);
    assert.deepEqual(await ids('outbound'), ['rule_review_before_send']);
    assert.deepEqual(await ids('Photo'), []);
  });

  test('R10: an empty-string filter matches nothing — it never widens the question to every record', async () => {
    // linkedTo: '' means "linked to nothing in particular"; the answer is no records, not all of
    // them. A caller that loses an ID must not be shown every handoff and every client instead.
    const brain = brainFor('default');
    const widened: string[] = [];
    for (const filter of [{ linkedTo: '' }, { day: '' }, { appliesTo: '' }, { linkedTo: '', kinds: ['handoff'] }, { handle: '' }, { handle: '   ' }] as Array<Partial<BrainQuery>>) {
      const result = await brain.query({ role: 'staff', purpose: 'workspace', ...filter });
      if (result.records.length > 0) widened.push(`${JSON.stringify(filter)} returned ${result.records.length} records`);
    }
    assert.deepEqual(widened, []);
  });

  test('R2: handle finds the client records that hold that phone, mail or account — the same phone however it is written', async () => {
    const brain = brainFor('duplicate');
    const ids = async (handle: string) => (await brain.query({ role: 'staff', purpose: 'workspace', handle })).records.map((r) => r.id);
    for (const phone of ['(555) 0177', '555 0177', '555-0177', ' (555)0177 ']) assert.deepEqual(await ids(phone), ['psn_vidal'], phone);
    assert.deepEqual(await ids('Ines.Park@Example.com'), ['psn_park']);
    // Same name, different handle: the Instagram record is found by its own account only.
    assert.deepEqual(await ids('@tomasvidal.ink'), ['psn_vidal_ig']);
    assert.deepEqual(await ids('tomasvidal.ink'), ['psn_vidal_ig']);
    // Nearly the same is not the same.
    for (const other of ['(555) 0178', '0177', '55501770', 'Tomás Vidal', 'ines.park@example.org']) assert.deepEqual(await ids(other), [], other);
    // Only person records hold handles; a visit or a rule never answers a handle query.
    assert.deepEqual(await ids('(555) 0142'), ['psn_okafor']);
  });

  test('R2: finding a record by handle links nothing and changes nothing', async () => {
    const brain = brainFor('default');
    const before = await brain.query({ role: 'owner', purpose: 'workspace' });
    const found = await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['person'], handle: '(555) 0177' });
    assert.deepEqual(found.records.map((r) => r.id), ['psn_vidal']);
    assert.deepEqual(await brain.query({ role: 'owner', purpose: 'workspace' }), before);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('stats', () => {
  const expected: Record<Scenario, { general: number; duplicates: number }> = {
    default: { general: 13, duplicates: 0 },
    fresh: { general: 13, duplicates: 0 },
    empty: { general: 5, duplicates: 0 },
    duplicate: { general: 14, duplicates: 1 },
    stale: { general: 13, duplicates: 0 },
  };
  for (const scenario of SCENARIOS) {
    test(`R10 [${scenario}]: Brain counts ${expected[scenario].general} general records, 1 owner-financial record and ${expected[scenario].duplicates} possible duplicate(s)`, async () => {
      const stats = await brainFor(scenario).stats('owner');
      assert.equal(stats.generalRecords, expected[scenario].general);
      assert.equal(stats.ownerFinancialRecords, 1);
      assert.equal(stats.possibleDuplicates, expected[scenario].duplicates);
    });
  }

  test('R2: counts move only when something new is really stored', async () => {
    const brain = brainFor('default');
    const start = await brain.stats('owner');
    await brain.ingest((await one(brain, 'psn_park')) as BrainRecord); // a repeat
    await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: DEMO_NOW });
    await brain.checkIn({ appointmentId: 'apt_1100_okafor', by: DEMO_STAFF, at: DEMO_NOW });
    await brain.checkIn({ appointmentId: 'nope', by: DEMO_STAFF, at: DEMO_NOW });
    assert.deepEqual(await brain.stats('owner'), start);
    await brain.ingest(person('psn_new', 'Noor Haddad', 'bk_client_3001'));
    const afterNew = await brain.stats('owner');
    assert.equal(afterNew.generalRecords, start.generalRecords + 1);
    assert.equal(afterNew.ownerFinancialRecords, start.ownerFinancialRecords);
    assert.equal(afterNew.possibleDuplicates, 0);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('who may act', () => {
  test('R5/R6: asking UPLIFT AI is read-only — the answers it produces leave Brain unchanged', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    world.deliverPhoto();
    const before = await everything(world.ports.brain);
    for (const item of [null, PHOTO_EVENT_ID, 'evt_text_okafor', 'evt_mail_park', 'apt_1100_okafor', 'apt_1615_walkin', 'nope']) {
      const result = await world.ports.ai.ask({ role: 'staff', aboutItemId: item, text: 'Brief and next step' });
      assert.ok(result.ok);
    }
    assert.deepEqual(await everything(world.ports.brain), before, 'asking UPLIFT AI checked nobody in, wrote no decision and added no record');
    assert.equal(world.ports.outbound.log().length, 0);
  });

  test('R1/R6: Brain records the person who acted — staff and owner are never swapped or defaulted', async () => {
    const brain = brainFor('default');
    const people: Actor[] = [DEMO_STAFF, DEMO_OWNER, { id: 'usr_desk_lee', name: 'Lee, front desk', kind: 'staff' }];
    const visits = ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park'];
    for (let i = 0; i < people.length; i++) {
      const by = people[i]!;
      const decision = await brain.recordDecision({ title: `Approved: draft ${i}`, body: 'No external effect.', by, at: DEMO_NOW, links: [] });
      assert.equal(decision.decidedBy, by.name);
      assert.equal(decision.provenance.recordedBy, by.name);
      const checked = await brain.checkIn({ appointmentId: visits[i]!, by, at: DEMO_NOW });
      assert.equal(checked?.checkedInBy, by.name);
    }
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('B8 the customer booking page reads busy times only (booking-availability)', () => {
  /** Anything that would identify a client or a visit, from every scenario's records. */
  async function clientStrings(brain: BrainPort): Promise<string[]> {
    const out: string[] = [];
    for (const record of await everything(brain)) {
      if (record.kind === 'person') out.push(record.id, record.displayName, record.provenance.sourceId, ...record.handles.map((h) => h.value));
      if (record.kind === 'appointment') {
        out.push(record.id, record.provenance.sourceId, record.service, record.body);
        if (record.clientName) out.push(record.clientName);
        if (record.personId) out.push(record.personId);
      }
    }
    return out.filter((text) => text.trim().length > 2);
  }

  test('B8: every busy time is exactly artist, start and length, and carries no name, contact, note, service or visit ID — every scenario', async () => {
    for (const scenario of SCENARIOS) {
      const brain = brainFor(scenario);
      const result = await brain.busyTimes({ purpose: 'booking-availability' });
      const visits = (await brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'] })).records.filter((r): r is AppointmentRecord => r.kind === 'appointment');
      assert.equal(result.busy.length, visits.length, `${scenario}: one busy time per visit booked in Brain`);
      for (const busy of result.busy) assert.deepEqual(Object.keys(busy).sort(), ['durationMin', 'startsAt', 'withStaff'], `${scenario}: no other field`);
      for (const visit of visits) {
        assert.ok(
          result.busy.some((b) => b.withStaff === visit.withStaff && b.startsAt === visit.startsAt && b.durationMin === visit.durationMin),
          `${scenario}: ${visit.startsAt} with ${visit.withStaff} is busy`,
        );
      }
      const text = JSON.stringify(result);
      for (const secret of await clientStrings(brain)) {
        // An artist's own name is the one thing a busy time says.
        if (visits.some((v) => v.withStaff === secret)) continue;
        assert.ok(!text.includes(secret), `${scenario}: "${secret}" reached the booking page`);
      }
      for (const secret of FIN_STRINGS) assert.ok(!text.includes(secret), `${scenario}: "${secret}" leaked`);
    }
  });

  test('B8: busy times can be narrowed to one artist', async () => {
    const brain = brainFor('default');
    const jun = await brain.busyTimes({ purpose: 'booking-availability', withStaff: 'Jun' });
    assert.ok(jun.busy.length > 0);
    assert.ok(jun.busy.every((b) => b.withStaff === 'Jun'));
    // The 4:15 walk-in hold is a visit booked in Brain, so the booking page sees it as busy.
    assert.ok(jun.busy.some((b) => b.startsAt === '2026-12-05T16:15'), 'the walk-in hold is busy');
    assert.equal((await brain.busyTimes({ purpose: 'booking-availability', withStaff: '' })).busy.length, 0, 'a blank artist matches nobody');
  });

  test('B8: a query with the booking page’s purpose returns no record at all, for any role or filter, only a count held back', async () => {
    for (const scenario of SCENARIOS) {
      const brain = brainFor(scenario);
      for (const role of ROLES) {
        for (const filter of [{}, { kinds: ['appointment'] }, { kinds: ['person'] }, { day: DAY }, { ids: ['psn_okafor', 'apt_1100_okafor'] }, { handle: '(555) 0142' }] as Array<Partial<BrainQuery>>) {
          const result = await brain.query({ role, purpose: 'booking-availability', ...filter });
          const where = `${scenario} ${role} ${JSON.stringify(filter)}`;
          assert.deepEqual(result.records, [], `${where}: no record`);
          assert.deepEqual(result.possibleDuplicates, [], `${where}: no duplicate pair, which would name people`);
          const all = await brain.query({ role: 'owner', purpose: 'owner-finance', ...filter });
          assert.equal(result.withheld, all.records.length, `${where}: everything that matched is counted as held back`);
        }
      }
    }
  });

  test('B8: busy times are refused to any other purpose (fails closed)', async () => {
    const brain = brainFor('default');
    for (const purpose of ['workspace', 'assistant', 'owner-finance', '', 'booking', undefined]) {
      const result = await brain.busyTimes({ purpose } as unknown as Parameters<BrainPort['busyTimes']>[0]);
      assert.deepEqual(result.busy, [], `purpose ${JSON.stringify(purpose)} got busy times`);
    }
    assert.deepEqual((await brain.busyTimes(null as unknown as Parameters<BrainPort['busyTimes']>[0])).busy, []);
  });

  test('B8: busy times are copies, and reading them changes nothing in Brain', async () => {
    const brain = brainFor('default');
    const before = await everything(brain);
    const first = await brain.busyTimes({ purpose: 'booking-availability' });
    first.busy[0]!.startsAt = '2030-01-01T00:00';
    first.busy.length = 0;
    const second = await brain.busyTimes({ purpose: 'booking-availability' });
    assert.ok(second.busy.length > 0);
    assert.ok(second.busy.every((b) => b.startsAt.startsWith('2026-')));
    assert.deepEqual(await everything(brain), before);
    assert.equal(second.mode, 'demo');
    assert.equal(second.checkedAt, DEMO_NOW);
  });
});
