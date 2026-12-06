/**
 * src/sample/data.ts — the five demo scenarios.
 *
 * R1: every record and every arrival has complete provenance and its own ID and source ID.
 * R10: each scenario is a coherent state — links resolve, times agree with each other, and what
 *      one part of the scenario says (a connection is offline since 8:15) is not contradicted by
 *      another part (a mail read through it at 9:50).
 * Plus the parts of R2, R3, R4, R6 and R7 that are decided by the data itself.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDataset, DEMO_NOW, DEMO_OWNER, DEMO_STAFF, PHOTO_EVENT_ID, SCENARIOS } from '../../src/sample/data.ts';
import type { Dataset, Scenario } from '../../src/sample/data.ts';
import { formatClock, weekdayOf } from '../../src/core/time.ts';
import { createStore } from '../../src/core/store.ts';
import type { ConnState, EvidenceRef, Provenance, Role } from '../../src/core/types.ts';
import type { AppointmentRecord, BrainRecord, PersonRecord } from '../../src/seams/brain.ts';
import { CHANNELS } from '../../src/seams/motherboard.ts';
import type { IntakeDelivery } from '../../src/seams/motherboard.ts';
import { createDemoWorld } from '../../src/sample/world.ts';
import { arrivalsFor } from '../../src/surfaces/artist/model.ts';

const DAY = '2026-12-05';
const ALL_STATES: ConnState[] = ['connected', 'stale', 'offline', 'unknown'];

/* ---------- helpers ---------- */

function isRealStamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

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

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) twice.add(value);
    seen.add(value);
  }
  return Array.from(twice);
}

/** Every arrival the scenario can show: what is there at opening plus the demo photo. */
function arrivals(data: Dataset): IntakeDelivery[] {
  return [...data.deliveries, data.photo];
}

function people(data: Dataset): PersonRecord[] {
  return data.records.filter((r): r is PersonRecord => r.kind === 'person');
}

function visits(data: Dataset): AppointmentRecord[] {
  return data.records.filter((r): r is AppointmentRecord => r.kind === 'appointment');
}

function byId(data: Dataset, id: string): BrainRecord | undefined {
  return data.records.find((r) => r.id === id);
}

function normalise(name: string): string {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Every timestamp written anywhere in the dataset, with a label saying where. */
function everyStamp(data: Dataset): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [['dataset.now', data.now]];
  for (const r of data.records) {
    out.push([`${r.id}.observedAt`, r.provenance.observedAt], [`${r.id}.checkedAt`, r.provenance.checkedAt]);
    if (r.kind === 'appointment') {
      out.push([`${r.id}.startsAt`, r.startsAt]);
      if (r.checkedInAt !== null) out.push([`${r.id}.checkedInAt`, r.checkedInAt]);
    }
  }
  for (const d of arrivals(data)) out.push([`${d.id}.observedAt`, d.provenance.observedAt], [`${d.id}.checkedAt`, d.provenance.checkedAt]);
  for (const c of data.connections) {
    out.push([`${c.id}.setUpAt`, c.setUpAt]);
    if (c.lastCheckAt !== null) out.push([`${c.id}.lastCheckAt`, c.lastCheckAt]);
    if (c.lastEventAt !== null) out.push([`${c.id}.lastEventAt`, c.lastEventAt]);
  }
  for (const dev of data.devices) {
    if (dev.lastCheckAt !== null) out.push([`${dev.id}.lastCheckAt`, dev.lastCheckAt]);
    if (dev.metrics !== null) out.push([`${dev.id}.metrics.measuredAt`, dev.metrics.measuredAt]);
    for (const job of dev.jobs) out.push([`${dev.id}.${job.id}.since`, job.since]);
  }
  for (const rel of data.relationships) if (rel.verifiedAt !== null) out.push([`${rel.id}.verifiedAt`, rel.verifiedAt]);
  for (const p of data.proposals) {
    for (const h of p.history) out.push([`${p.id}.history.${h.action}`, h.at]);
    for (const e of p.evidence) out.push([`${p.id}.evidence.${e.id}.observedAt`, e.observedAt], [`${p.id}.evidence.${e.id}.checkedAt`, e.checkedAt]);
  }
  return out;
}

/* ------------------------------------------------------------------------------------------ */

describe('scenario list and demo clock', () => {
  test('R10: there are exactly five scenarios — default, fresh, empty, duplicate, stale', () => {
    assert.deepEqual(SCENARIOS.slice().sort(), ['default', 'duplicate', 'empty', 'fresh', 'stale']);
    assert.equal(new Set(SCENARIOS).size, 5);
  });

  test('R10: the demo clock is 2026-12-05T10:44, a Saturday, and every scenario uses it', () => {
    assert.equal(DEMO_NOW, '2026-12-05T10:44');
    assert.equal(weekdayOf(DEMO_NOW), 'Saturday');
    for (const scenario of SCENARIOS) {
      const data = buildDataset(scenario);
      assert.equal(data.scenario, scenario);
      assert.equal(data.now, DEMO_NOW);
    }
  });

  test('R6: the two demo people are a staff member and an owner with different IDs — neither is the assistant', () => {
    assert.equal(DEMO_STAFF.kind, 'staff');
    assert.equal(DEMO_OWNER.kind, 'owner');
    assert.notEqual(DEMO_STAFF.id, DEMO_OWNER.id);
    assert.ok(nonEmpty(DEMO_STAFF.name) && nonEmpty(DEMO_OWNER.name));
    assert.notEqual(DEMO_STAFF.name, DEMO_OWNER.name);
  });

  test('R10: building a scenario twice gives the same data', () => {
    for (const scenario of SCENARIOS) {
      assert.deepEqual(buildDataset(scenario), buildDataset(scenario), scenario);
      assert.equal(JSON.stringify(buildDataset(scenario)), JSON.stringify(buildDataset(scenario)), scenario);
    }
  });

  test('R10: the photo arrives at the clock time the scenario is built with', () => {
    const later = buildDataset('default', '2026-12-05T11:30');
    assert.equal(later.now, '2026-12-05T11:30');
    assert.equal(later.photo.provenance.observedAt, '2026-12-05T11:30');
    assert.equal(later.photo.provenance.checkedAt, '2026-12-05T11:30');
    assert.equal(buildDataset('default').photo.provenance.observedAt, DEMO_NOW);
  });

  test('R10: changing a copy of one scenario never changes another build of it', () => {
    const pristine = JSON.stringify(buildDataset('default'));
    const first = buildDataset('default');
    first.records.length = 0;
    first.deliveries.length = 0;
    first.connections.length = 0;
    first.relationships.length = 0;
    first.proposals[0]!.evidence.length = 0;
    first.proposals[0]!.history.length = 0;
    first.proposals[0]!.text = 'tampered';
    first.photo.provenance.sourceId = 'tampered';
    first.photo.from.personId = null;
    first.devices[0]!.jobs.length = 0;
    first.devices[0]!.metrics = null;
    assert.equal(JSON.stringify(buildDataset('default')), pristine);
  });

  test('R10: scenario builds share no changeable data — what one workspace holds cannot be altered through another', () => {
    // The handoff page mounts two workspaces side by side and tests build many scenarios in one
    // process. Anything two builds share by reference must be frozen, or a change made through
    // one build silently rewrites the other. (The two demo people are deliberately one identity
    // each and are left out.) Nothing is modified here: this only compares object identity.
    const reachable = (root: unknown): Map<object, string> => {
      const found = new Map<object, string>();
      const walk = (value: unknown, path: string): void => {
        if (typeof value !== 'object' || value === null || found.has(value)) return;
        if (value === DEMO_STAFF || value === DEMO_OWNER) return;
        found.set(value, path);
        for (const [key, child] of Object.entries(value)) walk(child, Array.isArray(value) ? `${path}[${key}]` : `${path}.${key}`);
      };
      walk(root, 'dataset');
      return found;
    };
    const shared = new Set<string>();
    for (const [a, b] of [['default', 'default'], ['default', 'fresh'], ['stale', 'empty']] as Array<[Scenario, Scenario]>) {
      const first = reachable(buildDataset(a));
      const second = reachable(buildDataset(b));
      for (const [object, path] of first) {
        if (second.has(object) && !Object.isFrozen(object)) shared.add(path.replace(/\[\d+\]/g, '[]').split('.').slice(0, 3).join('.'));
      }
    }
    assert.deepEqual(Array.from(shared).sort(), [], 'shared, unfrozen objects between two builds');
  });
});

/* ------------------------------------------------------------------------------------------ */

for (const scenario of SCENARIOS) {
  describe(`scenario "${scenario}"`, () => {
    const data = buildDataset(scenario);
    const now = data.now;

    /* ----- R1 ----- */

    test(`R1 [${scenario}]: every Brain record has an ID and complete provenance`, () => {
      assert.ok(data.records.length > 0);
      for (const record of data.records) {
        assert.ok(nonEmpty(record.id), 'record ID');
        assert.ok(nonEmpty(record.title), `${record.id} has a title`);
        assert.deepEqual(provenanceProblems(record.provenance), [], record.id);
      }
    });

    test(`R1 [${scenario}]: every arrival, and the demo photo, has an ID and complete provenance`, () => {
      for (const delivery of arrivals(data)) {
        assert.ok(nonEmpty(delivery.id), 'event ID');
        assert.deepEqual(provenanceProblems(delivery.provenance), [], delivery.id);
        assert.ok(nonEmpty(delivery.from.displayName), `${delivery.id} says who it is from`);
        assert.ok(nonEmpty(delivery.from.handle), `${delivery.id} has a handle`);
        assert.ok(CHANNELS.includes(delivery.channel), `${delivery.id} channel`);
      }
    });

    test(`R1 [${scenario}]: everything is marked demo — nothing claims to be live or CONNECTED`, () => {
      for (const record of data.records) assert.equal(record.provenance.mode, 'demo', record.id);
      for (const delivery of arrivals(data)) assert.equal(delivery.provenance.mode, 'demo', delivery.id);
      for (const connection of data.connections) {
        assert.equal(connection.mode, 'demo', connection.id);
        assert.equal(connection.integration, 'DEMO', connection.id);
      }
      for (const device of data.devices) {
        assert.equal(device.mode, 'demo', device.id);
        assert.equal(device.integration, 'DEMO', device.id);
      }
      for (const p of data.proposals) {
        assert.equal(p.mode, 'demo', p.id);
        for (const e of p.evidence) assert.equal(e.mode, 'demo', `${p.id} / ${e.id}`);
      }
    });

    test(`R1 [${scenario}]: record IDs, event IDs and source IDs are each unique, and no ID is used for two things`, () => {
      const recordIds = data.records.map((r) => r.id);
      const eventIds = arrivals(data).map((d) => d.id);
      const recordSources = data.records.map((r) => r.provenance.sourceId);
      const eventSources = arrivals(data).map((d) => d.provenance.sourceId);
      assert.deepEqual(duplicates(recordIds), [], 'record IDs');
      assert.deepEqual(duplicates(eventIds), [], 'event IDs');
      assert.deepEqual(duplicates(recordSources), [], 'record source IDs');
      assert.deepEqual(duplicates(eventSources), [], 'event source IDs');
      assert.deepEqual(duplicates([...recordIds, ...eventIds]), [], 'a record and an event share an ID');
      assert.deepEqual(duplicates([...recordSources, ...eventSources]), [], 'a record and an event share a source ID');
      assert.deepEqual(duplicates(data.connections.map((c) => c.id)), []);
      assert.deepEqual(duplicates(data.devices.map((d) => d.id)), []);
      assert.deepEqual(duplicates(data.relationships.map((r) => r.id)), []);
      assert.deepEqual(duplicates(data.proposals.map((p) => p.id)), []);
      assert.deepEqual(duplicates(data.devices.flatMap((d) => d.jobs.map((j) => j.id))), []);
    });

    test(`R1 [${scenario}]: every timestamp anywhere in the scenario is a real date and time, none later than the demo clock`, () => {
      const bad: string[] = [];
      for (const [where, stamp] of everyStamp(data)) {
        if (!isRealStamp(stamp)) bad.push(`${where} = ${JSON.stringify(stamp)} is not a timestamp`);
        else if (stamp > now && !where.endsWith('.startsAt')) bad.push(`${where} = ${stamp} is in the future`);
      }
      assert.deepEqual(bad, []);
    });

    test(`R1 [${scenario}]: nothing was checked before it was observed`, () => {
      const bad: string[] = [];
      for (const r of data.records) if (r.provenance.checkedAt < r.provenance.observedAt) bad.push(r.id);
      for (const d of arrivals(data)) if (d.provenance.checkedAt < d.provenance.observedAt) bad.push(d.id);
      assert.deepEqual(bad, []);
    });

    /* ----- links ----- */

    test(`R10 [${scenario}]: every link points at a record or arrival that exists`, () => {
      const known = new Set([...data.records.map((r) => r.id), ...arrivals(data).map((d) => d.id)]);
      const broken: string[] = [];
      for (const record of data.records) {
        for (const link of record.links) if (!known.has(link)) broken.push(`${record.id} → ${link}`);
        if (record.kind === 'appointment' && record.personId !== null) {
          const person = byId(data, record.personId);
          if (!person || person.kind !== 'person') broken.push(`${record.id}.personId → ${record.personId}`);
        }
      }
      for (const delivery of arrivals(data)) {
        for (const link of delivery.linkedRecordIds) if (!byId(data, link)) broken.push(`${delivery.id} → ${link}`);
        if (delivery.from.personId !== null) {
          const person = byId(data, delivery.from.personId);
          if (!person || person.kind !== 'person') broken.push(`${delivery.id}.from.personId → ${delivery.from.personId}`);
        }
      }
      assert.deepEqual(broken, []);
    });

    test(`R10 [${scenario}]: every arrival comes through a connection that exists and carries that channel`, () => {
      for (const delivery of arrivals(data)) {
        const connection = data.connections.find((c) => c.id === delivery.connectionId);
        assert.ok(connection, `${delivery.id} → ${delivery.connectionId}`);
        assert.ok(connection.channels.includes(delivery.channel), `${connection.id} does not carry ${delivery.channel}`);
      }
    });

    test(`R2 [${scenario}]: a sender is matched to a client by handle, never by name`, () => {
      for (const delivery of arrivals(data)) {
        const handleOwners = people(data).filter((p) => p.handles.some((h) => h.value === delivery.from.handle));
        if (delivery.from.personId !== null) {
          const person = byId(data, delivery.from.personId) as PersonRecord;
          assert.ok(person.handles.some((h) => h.value === delivery.from.handle), `${delivery.id}: ${delivery.from.handle} is not on ${person.id}`);
          assert.deepEqual(handleOwners.map((p) => p.id), [person.id], `${delivery.id}: the handle belongs to exactly this client`);
        } else {
          assert.deepEqual(handleOwners.map((p) => p.id), [], `${delivery.id}: nobody has this handle, so nobody is matched`);
        }
      }
    });

    test(`R10 [${scenario}]: an arrival linked to a visit is from that visit’s client`, () => {
      for (const delivery of arrivals(data)) {
        for (const link of delivery.linkedRecordIds) {
          const record = byId(data, link);
          if (record?.kind === 'appointment') assert.equal(record.personId, delivery.from.personId, `${delivery.id} → ${link}`);
        }
      }
    });

    /* ----- visits ----- */

    test(`R10 [${scenario}]: every visit is on the demo day, booked from before now, expected, and not yet checked in`, () => {
      for (const visit of visits(data)) {
        assert.equal(visit.startsAt.slice(0, 10), DAY, visit.id);
        assert.ok(isRealStamp(visit.startsAt), visit.id);
        assert.ok(visit.durationMin > 0 && Number.isInteger(visit.durationMin), `${visit.id} duration`);
        assert.equal(visit.status, 'expected', visit.id);
        assert.equal(visit.checkedInAt, null, visit.id);
        assert.equal(visit.checkedInBy, null, visit.id);
        assert.ok(nonEmpty(visit.service) && nonEmpty(visit.withStaff) && nonEmpty(visit.clientName), visit.id);
        assert.equal(visit.layer, 'general');
        assert.ok(visit.provenance.observedAt < now, `${visit.id} was booked before now`);
      }
    });

    test(`R10 [${scenario}]: a visit shows its client’s name exactly as the client record has it, and links to that client`, () => {
      for (const visit of visits(data)) {
        if (visit.personId === null) {
          assert.deepEqual(visit.links, [], `${visit.id}: no client attached`);
          continue;
        }
        const person = byId(data, visit.personId) as PersonRecord;
        assert.equal(visit.clientName, person.displayName, visit.id);
        assert.ok(visit.links.includes(person.id), `${visit.id} links to ${person.id}`);
      }
    });

    test(`R10 [${scenario}]: nobody on the team is booked for two visits at once`, () => {
      const list = visits(data);
      const end = (v: AppointmentRecord): number => Number(v.startsAt.slice(11, 13)) * 60 + Number(v.startsAt.slice(14, 16)) + v.durationMin;
      const start = (v: AppointmentRecord): number => Number(v.startsAt.slice(11, 13)) * 60 + Number(v.startsAt.slice(14, 16));
      const clashes: string[] = [];
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i]!;
          const b = list[j]!;
          if (a.withStaff === b.withStaff && start(a) < end(b) && start(b) < end(a)) clashes.push(`${a.id} / ${b.id} (${a.withStaff})`);
        }
      }
      assert.deepEqual(clashes, []);
      for (const v of list) assert.ok(end(v) <= 24 * 60, `${v.id} ends on the demo day`);
    });

    /* ----- R3 ----- */

    test(`R3 [${scenario}]: the owner-financial layer holds exactly the financial records, and nothing in the general layer points into it`, () => {
      const financial = data.records.filter((r) => r.kind === 'financial');
      assert.equal(financial.length, 1);
      for (const record of data.records) {
        assert.equal(record.layer === 'owner-financial', record.kind === 'financial', `${record.id}: kind ${record.kind} in layer ${record.layer}`);
      }
      const secretIds = new Set(financial.map((r) => r.id));
      const secretSources = new Set(financial.map((r) => r.provenance.sourceId));
      const pointers: string[] = [];
      for (const record of data.records) {
        if (record.kind === 'financial') continue;
        for (const link of record.links) if (secretIds.has(link)) pointers.push(`${record.id}.links`);
      }
      for (const delivery of arrivals(data)) {
        for (const link of delivery.linkedRecordIds) if (secretIds.has(link)) pointers.push(`${delivery.id}.linkedRecordIds`);
        if (delivery.from.personId !== null && secretIds.has(delivery.from.personId)) pointers.push(`${delivery.id}.from.personId`);
      }
      for (const p of data.proposals) {
        for (const e of p.evidence) if (secretIds.has(e.id) || secretSources.has(e.sourceId) || e.kind === 'financial') pointers.push(`${p.id}.evidence`);
        if (p.sourceEventId !== null && secretIds.has(p.sourceEventId)) pointers.push(`${p.id}.sourceEventId`);
      }
      for (const [key, script] of Object.entries(data.scripts)) {
        if (secretIds.has(key)) pointers.push(`scripts.${key}`);
        for (const id of script.ruleIds) if (secretIds.has(id)) pointers.push(`scripts.${key}.ruleIds`);
      }
      for (const [key, script] of Object.entries(data.serviceScripts)) {
        for (const id of script.ruleIds) if (secretIds.has(id)) pointers.push(`serviceScripts.${key}.ruleIds`);
      }
      assert.deepEqual(pointers, []);
    });

    /* ----- R4 ----- */

    test(`R4 [${scenario}]: device metrics are null exactly when nothing measures the device`, () => {
      assert.ok(data.devices.length > 0);
      for (const device of data.devices) {
        assert.equal(device.metrics === null, device.monitoring === 'unsupported', `${device.id}: monitoring ${device.monitoring}, metrics ${JSON.stringify(device.metrics)}`);
        assert.ok(device.monitoring === 'local' || device.monitoring === 'unsupported');
      }
    });

    test(`R4 [${scenario}]: measured values are real percentages taken at the device’s last check — not later, not "now"`, () => {
      for (const device of data.devices) {
        if (device.metrics === null) continue;
        for (const key of ['cpuPct', 'ramPct', 'swapPct'] as const) {
          const value = device.metrics[key];
          assert.ok(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100, `${device.id}.${key} = ${value}`);
        }
        assert.ok(isRealStamp(device.metrics.measuredAt));
        assert.ok(device.lastCheckAt !== null, `${device.id} has measurements, so it was checked`);
        assert.ok(device.metrics.measuredAt <= device.lastCheckAt, `${device.id}: measured ${device.metrics.measuredAt} after its last check ${device.lastCheckAt}`);
        if (device.state !== 'connected') assert.ok(device.metrics.measuredAt < now, `${device.id} is ${device.state}: its numbers are old, not refreshed to now`);
      }
    });

    test(`R4 [${scenario}]: "unknown" means never checked, and every other state has a last-check time`, () => {
      for (const thing of [...data.connections, ...data.devices]) {
        assert.ok(ALL_STATES.includes(thing.state), `${thing.id}: ${thing.state}`);
        assert.equal(thing.state === 'unknown', thing.lastCheckAt === null, `${thing.id}: state ${thing.state}, last check ${thing.lastCheckAt}`);
      }
    });

    test(`R4 [${scenario}]: anything "connected" was checked more recently than anything stale or offline`, () => {
      const things = [...data.connections, ...data.devices];
      const fresh = things.filter((t) => t.state === 'connected').map((t) => t.lastCheckAt as string);
      const old = things.filter((t) => t.state === 'stale' || t.state === 'offline').map((t) => t.lastCheckAt as string);
      for (const f of fresh) for (const o of old) assert.ok(f > o, `connected at ${f} vs stale/offline at ${o}`);
      for (const f of fresh) assert.ok(f <= now && f >= '2026-12-05T10:34', `a connected thing was checked within ten minutes of now (${f})`);
    });

    test(`R4 [${scenario}]: every connection that is not connected explains itself to staff in plain words; connected ones say nothing`, () => {
      for (const connection of data.connections) {
        if (connection.state === 'connected') {
          assert.equal(connection.affectsWork, null, connection.id);
          continue;
        }
        const notice = connection.affectsWork;
        assert.ok(nonEmpty(notice), `${connection.id} is ${connection.state} but has no notice for staff`);
        assert.ok(notice.split('. ').length >= 2, `${connection.id}: says what it means and what to do instead`);
        assert.doesNotMatch(notice, /\b(iMac|MacBook|device|CPU|RAM|swap|job|reader|adapter|motherboard|dev_\w+|con_\w+|rel_\w+)\b/i, `${connection.id}: no infrastructure detail in a staff notice`);
        if (connection.lastCheckAt !== null) {
          assert.ok(notice.includes(formatClock(connection.lastCheckAt)), `${connection.id}: the notice gives the real last-check time ${formatClock(connection.lastCheckAt)}`);
        }
      }
    });

    test(`R4 [${scenario}]: the system map is complete — every connection and device is placed, every relationship has two real ends`, () => {
      const deviceIds = new Set(data.devices.map((d) => d.id));
      const connectionIds = new Set(data.connections.map((c) => c.id));
      const ends = new Set([...deviceIds, ...connectionIds, 'motherboard']);
      for (const rel of data.relationships) {
        assert.ok(ends.has(rel.from), `${rel.id} from ${rel.from}`);
        assert.ok(ends.has(rel.to), `${rel.id} to ${rel.to}`);
        assert.notEqual(rel.from, rel.to);
        assert.ok(nonEmpty(rel.label));
        assert.equal(rel.verifiedAt === null, rel.verifiedBy === null, `${rel.id}: verified time and verifier go together`);
      }
      for (const connection of data.connections) {
        if (connection.deviceId !== null) {
          assert.ok(deviceIds.has(connection.deviceId), `${connection.id} → ${connection.deviceId}`);
          assert.ok(data.relationships.some((r) => r.from === connection.id && r.to === connection.deviceId), `${connection.id} is drawn to its device`);
        } else {
          assert.ok(data.relationships.some((r) => r.from === connection.id), `${connection.id} is drawn somewhere`);
        }
        assert.ok(nonEmpty(connection.label) && nonEmpty(connection.capability) && nonEmpty(connection.setUpBy));
        assert.ok(connection.channels.length > 0);
      }
      for (const device of data.devices) {
        assert.ok(data.relationships.some((r) => r.from === device.id || r.to === device.id), `${device.id} is on the map`);
        assert.ok(nonEmpty(device.name) && nonEmpty(device.purpose));
        assert.ok(device.capabilities.length > 0);
      }
      const carried = data.connections.flatMap((c) => c.channels).sort();
      assert.deepEqual(carried, CHANNELS.slice().sort(), 'each of the five channels has exactly one connection');
    });

    test(`R4 [${scenario}]: a relationship to something never checked is marked unverified, not assumed verified`, () => {
      for (const rel of data.relationships) {
        const from = [...data.connections, ...data.devices].find((t) => t.id === rel.from);
        if (from && from.lastCheckAt === null) assert.equal(rel.verifiedAt, null, `${rel.id}: ${from.id} was never checked`);
      }
    });

    /* ----- R7 ----- */

    test(`R7 [${scenario}]: every connection says what it cannot do, and the reconnect guide says UPLIFT OS cannot reconnect`, () => {
      for (const connection of data.connections) {
        assert.match(connection.capability, /\bCannot\b/, `${connection.id}: ${connection.capability}`);
        assert.doesNotMatch(connection.capability, /\b(sends|replies|charges|reschedules|books)\b/i, connection.id);
        assert.ok(connection.reconnectGuide.length > 0, `${connection.id} has a guide`);
        assert.ok(connection.reconnectGuide.some((line) => /cannot reconnect/i.test(line)), `${connection.id}: the guide is text, not a control`);
      }
      for (const device of data.devices) {
        assert.ok(device.capabilities.every((c) => !/\b(sends|restarts|reconnects)\b/i.test(c)), device.id);
      }
    });

    /* ----- R6 ----- */

    test(`R6 [${scenario}]: every waiting proposal says who proposed it (a person), what drafted it, where it came from, and has no external effect`, () => {
      for (const p of data.proposals) {
        assert.ok(p.proposedBy.kind === 'staff' || p.proposedBy.kind === 'owner', `${p.id}: proposed by ${p.proposedBy.kind}`);
        assert.ok(nonEmpty(p.proposedBy.id) && nonEmpty(p.proposedBy.name));
        assert.equal(p.externalEffects, 'none', p.id);
        assert.equal(p.status, 'queued', p.id);
        assert.ok(nonEmpty(p.title) && nonEmpty(p.text) && nonEmpty(p.audience) && nonEmpty(p.nextStep) && nonEmpty(p.sourceLabel), p.id);
        assert.equal(p.text, p.text.trim(), `${p.id}: text is trimmed`);

        // what drafted it
        assert.equal(p.draftedWith === null, p.aiText === null, `${p.id}: "drafted with" and the AI text go together`);
        const drafted = p.history.filter((h) => h.action === 'drafted');
        assert.equal(drafted.length, p.aiText === null ? 0 : 1, `${p.id}: drafted step`);
        for (const h of drafted) assert.equal(h.by.kind, 'assistant', `${p.id}: drafted by UPLIFT AI`);
        if (p.draftedWith !== null) assert.equal(drafted[0]!.by.name, p.draftedWith);
        // whether the person edited it
        if (p.aiText !== null) assert.equal(p.edited, p.text.trim() !== p.aiText.trim(), `${p.id}: "edited" is truthful`);
        else assert.equal(p.edited, false, `${p.id}: nothing of the AI’s to edit`);
        assert.equal(p.history.some((h) => h.action === 'edited'), p.edited, `${p.id}: edited step matches the flag`);

        // history: in time order, queued last by the proposer, nothing by the assistant except drafting
        const times = p.history.map((h) => h.at);
        assert.deepEqual(times, times.slice().sort(), `${p.id}: history in time order`);
        const last = p.history.at(-1)!;
        assert.equal(last.action, 'queued', p.id);
        assert.equal(last.by.id, p.proposedBy.id, `${p.id}: queued by the proposer`);
        for (const h of p.history) if (h.action !== 'drafted') assert.notEqual(h.by.kind, 'assistant', `${p.id}: UPLIFT AI ${h.action}`);
        assert.ok(p.history.every((h) => h.at.slice(0, 10) === DAY && h.at <= now));
      }
    });

    test(`R6 [${scenario}]: every piece of proposal evidence resolves to a record or arrival and repeats its source faithfully`, () => {
      for (const p of data.proposals) {
        assert.ok(p.evidence.length > 0, `${p.id} has evidence`);
        assert.deepEqual(duplicates(p.evidence.map((e) => e.id)), [], `${p.id}: evidence listed once`);
        for (const e of p.evidence as EvidenceRef[]) {
          const where = `${p.id} / ${e.id}`;
          const source = e.from === 'brain' ? byId(data, e.id)?.provenance : data.deliveries.find((d) => d.id === e.id)?.provenance;
          assert.ok(source, `${where} does not resolve in ${e.from}`);
          assert.equal(e.sourceId, source.sourceId, where);
          assert.equal(e.sourceLabel, source.sourceLabel, where);
          assert.equal(e.observedAt, source.observedAt, where);
          assert.ok(isRealStamp(e.checkedAt) && e.checkedAt <= source.checkedAt, `${where}: checked time is not later than the source’s own`);
          assert.ok(nonEmpty(e.label), where);
          if (e.from === 'brain') {
            const record = byId(data, e.id)!;
            assert.equal(e.kind, record.kind, where);
            assert.equal(record.layer, 'general', where);
          } else {
            assert.equal(e.kind, data.deliveries.find((d) => d.id === e.id)!.channel, where);
          }
        }
        if (p.sourceEventId !== null) {
          const event = data.deliveries.find((d) => d.id === p.sourceEventId);
          assert.ok(event, `${p.id}: source event ${p.sourceEventId} exists`);
          assert.ok(p.evidence.some((e) => e.id === p.sourceEventId), `${p.id}: the source event is among the evidence`);
          assert.equal(p.sourceLabel, `${event.provenance.sourceLabel}, ${formatClock(event.provenance.observedAt)}`, `${p.id}: source label`);
        }
      }
    });

    /* ----- scripts ----- */

    test(`R5 [${scenario}]: what the demo provider is scripted to cite are real general-layer rules or decisions, and every suggestion is a complete draft`, () => {
      for (const [key, script] of Object.entries(data.scripts)) {
        for (const id of script.ruleIds) {
          const record = byId(data, id);
          assert.ok(record, `scripts.${key}: ${id} exists`);
          assert.ok(record.kind === 'rule' || record.kind === 'decision', `scripts.${key}: ${id} is a ${record.kind}`);
          assert.equal(record.layer, 'general');
        }
        assert.deepEqual(duplicates(script.missing), [], `scripts.${key}: each gap is said once`);
        assert.ok(script.missing.every(nonEmpty));
        const s = script.suggestion;
        if (s !== null) {
          assert.ok(nonEmpty(s.title) && nonEmpty(s.nextStep) && nonEmpty(s.text) && nonEmpty(s.audience), `scripts.${key}`);
          assert.ok(['reply', 'handoff', 'note'].includes(s.kind));
        }
      }
    });

    test(`R5 [${scenario}]: each booking-page service script names a service the booking page offers and real general-layer rules or decisions, and a no-booking answer is complete`, async () => {
      const services = await createDemoWorld({ scenario }).booking.services();
      const names = services.map((service) => service.name);
      assert.ok(Object.keys(data.serviceScripts).length > 0);
      for (const [name, script] of Object.entries(data.serviceScripts)) {
        assert.ok(names.includes(name), `serviceScripts.${name} is a service on the booking page (${names.join(', ')})`);
        assert.ok(script.ruleIds.length > 0, `serviceScripts.${name} names the rule it rests on`);
        for (const id of script.ruleIds) {
          const record = byId(data, id);
          assert.ok(record, `serviceScripts.${name}: ${id} exists`);
          assert.ok(record.kind === 'rule' || record.kind === 'decision', `serviceScripts.${name}: ${id} is a ${record.kind}`);
          assert.equal(record.layer, 'general');
        }
        if (script.noBooking) {
          assert.ok(nonEmpty(script.noBooking.nextStep) && nonEmpty(script.noBooking.reply), `serviceScripts.${name}`);
          assert.doesNotMatch(script.noBooking.reply, /confirm|booked/i, `serviceScripts.${name}: a service that needs no booking is not confirmed or booked`);
        }
      }
      // The healed-piercing check rests on the same decision the Instagram DM about it does.
      assert.deepEqual(data.serviceScripts['Healed piercing check']?.ruleIds, ['dec_healed_checks']);
    });

    test(`R5 [${scenario}]: UPLIFT AI has its own words for every connection on the map, so no connection is named by its ID or a made-up phrase`, () => {
      for (const connection of data.connections) {
        const words = data.connectionWords[connection.id];
        assert.ok(words, `${connection.id} has words`);
        for (const key of ['name', 'things', 'lookIn'] as const) assert.ok(nonEmpty(words[key]), `${connection.id}.${key}`);
        assert.ok(words.name.toLowerCase().includes(connection.label.toLowerCase()), `${connection.id}: "${words.name}" names ${connection.label}`);
        assert.doesNotMatch(`${words.name} ${words.things} ${words.lookIn}`, /\b(?:dev|con|job|rel)_/);
      }
    });

    if (scenario !== 'empty') {
      test(`R5 [${scenario}]: every script is about an item that exists, and a draft that needs a client or a visit is only scripted where the item has one`, () => {
        for (const [key, script] of Object.entries(data.scripts)) {
          const event = arrivals(data).find((d) => d.id === key);
          const visit = visits(data).find((v) => v.id === key);
          assert.ok(event || visit, `scripts.${key} is about nothing in this scenario`);
          const s = script.suggestion;
          if (s === null || !event) continue;
          if (s.needs.includes('person')) assert.ok(event.from.personId !== null, `scripts.${key} needs a client the event does not have`);
          if (s.needs.includes('appointment')) assert.ok(event.linkedRecordIds.some((id) => byId(data, id)?.kind === 'appointment'), `scripts.${key} needs a visit the event does not have`);
        }
      });
    }

    /* ----- R10 coherence between the parts of a scenario ----- */

    test(`R10 [${scenario}]: nothing was read through a connection after that connection was last checked`, () => {
      // If Studio mail has been offline since 8:15, a mail observed at 9:50 and "checked" at 10:40
      // cannot be in the inbox; if booking events were never confirmed, a booking record cannot
      // say it was checked today by the booking sync.
      const problems: string[] = [];
      const adapterConnection = new Map<string, string>();
      for (const d of data.deliveries) {
        const connection = data.connections.find((c) => c.id === d.connectionId)!;
        adapterConnection.set(d.provenance.recordedBy, connection.id);
        const last = connection.lastCheckAt;
        const what = `${d.id} (observed ${d.provenance.observedAt}, checked ${d.provenance.checkedAt}) via ${connection.id} (${connection.state}, last check ${last})`;
        if (last === null) problems.push(`${what}: the connection was never checked`);
        else if (d.provenance.observedAt > last) problems.push(`${what}: observed after the last check`);
        else if (d.provenance.checkedAt > last) problems.push(`${what}: checked after the last check`);
      }
      for (const r of data.records) {
        const connectionId = adapterConnection.get(r.provenance.recordedBy);
        if (!connectionId) continue;
        const connection = data.connections.find((c) => c.id === connectionId)!;
        const last = connection.lastCheckAt;
        if (last === null || r.provenance.checkedAt > last) {
          problems.push(`${r.id} says it was checked ${r.provenance.checkedAt} by "${r.provenance.recordedBy}", but ${connection.id} is ${connection.state} (last check ${last})`);
        }
      }
      assert.deepEqual(problems, []);
    });

    test(`R10 [${scenario}]: each connection’s last-event time is the newest arrival actually held for it`, () => {
      const problems: string[] = [];
      for (const connection of data.connections) {
        const observed = data.deliveries.filter((d) => d.connectionId === connection.id).map((d) => d.provenance.observedAt).sort();
        const newest = observed.at(-1) ?? null;
        if (newest !== null) {
          if (connection.lastEventAt !== newest) problems.push(`${connection.id}: lastEventAt ${connection.lastEventAt}, newest arrival ${newest}`);
        } else if (connection.lastEventAt !== null && connection.lastEventAt.slice(0, 10) === DAY) {
          problems.push(`${connection.id}: lastEventAt ${connection.lastEventAt} is today, but no arrival from it exists in this scenario`);
        }
      }
      assert.deepEqual(problems, []);
    });

    test(`R10 [${scenario}]: a connection read by a device is never fresher than the device itself`, () => {
      // "Studio line — connected, checked 10:43, read by the iMac (verified 10:43)" cannot be true
      // if the iMac has not been heard from since 10:02 and its line-reading job is still queued.
      const problems: string[] = [];
      for (const connection of data.connections) {
        if (connection.deviceId === null) continue;
        const device = data.devices.find((d) => d.id === connection.deviceId)!;
        if (connection.lastCheckAt !== null && (device.lastCheckAt === null || connection.lastCheckAt > device.lastCheckAt)) {
          problems.push(`${connection.id} checked ${connection.lastCheckAt} through ${device.id}, last heard from ${device.lastCheckAt} (${device.state})`);
        }
        for (const rel of data.relationships.filter((r) => r.from === connection.id && r.to === device.id)) {
          if (rel.verifiedAt !== null && (device.lastCheckAt === null || rel.verifiedAt > device.lastCheckAt)) {
            problems.push(`${rel.id} verified ${rel.verifiedAt}, but ${device.id} was last heard from ${device.lastCheckAt}`);
          }
        }
      }
      assert.deepEqual(problems, []);
    });

    /* ----- the photo ----- */

    test(`R10 [${scenario}]: the demo photo is a photo on the studio line, observed now, with a described demo drawing`, () => {
      const photo = data.photo;
      assert.equal(photo.id, PHOTO_EVENT_ID);
      assert.equal(photo.channel, 'photo');
      assert.equal(photo.provenance.observedAt, now);
      assert.equal(photo.provenance.checkedAt, now);
      assert.ok(photo.attachment);
      assert.equal(photo.attachment.kind, 'photo');
      assert.ok(nonEmpty(photo.attachment.alt) && nonEmpty(photo.attachment.demoArt));
      assert.match(photo.attachment.alt, /demo/i, 'the description says it is a demo drawing, not a real photograph');
      assert.equal(data.photoDeliveries, scenario === 'duplicate' ? 2 : scenario === 'stale' ? 0 : 1);
      // Only where the studio line is not confirmed does the photo not come through, and the reason is said.
      if (scenario === 'stale') assert.match(data.photoHeld ?? '', /^The studio line is not confirmed and its reader on the Studio iMac has been queued since 10:02 AM, so the photo sent to it does not come through\./);
      else assert.equal(data.photoHeld, null);
      assert.ok(!data.deliveries.some((d) => d.id === photo.id || d.provenance.sourceId === photo.provenance.sourceId), 'the photo is not there before it arrives');
    });

    /* ----- the scenario through the real ports ----- */

    for (const role of ['staff', 'owner'] as Role[]) {
      test(`R10/R7 [${scenario}, ${role}]: the workspace opens on this scenario exactly as the data says, takes the photo once (or not at all where it does not come through), and sends nothing`, async () => {
        const world = createDemoWorld({ scenario, aiDelayMs: 0 });
        const store = createStore({ ports: world.ports, now: world.now, role, viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER }, mode: 'demo', proposals: world.proposals });
        await store.init();
        let state = store.getState();
        assert.equal(state.ready, true);
        assert.equal(state.now, DEMO_NOW);
        assert.deepEqual(
          state.visits.map((v) => v.id),
          visits(data).slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((v) => v.id),
        );
        assert.deepEqual(state.events.map((e) => e.id).sort(), data.deliveries.map((d) => d.id).sort());
        assert.deepEqual(state.proposals.map((p) => p.id), data.proposals.map((p) => p.id));
        assert.deepEqual(state.notices.map((n) => n.connectionId), data.connections.filter((c) => c.state !== 'connected').map((c) => c.id));
        for (const e of state.events) assert.deepEqual(provenanceProblems(e.provenance), [], e.id);
        for (const v of state.visits) assert.deepEqual(provenanceProblems(v.provenance), [], v.id);
        if (role === 'staff') {
          assert.equal(state.system, null);
          assert.equal(state.brainStats, null);
        } else {
          assert.ok(state.system);
          assert.deepEqual(state.system.devices, data.devices);
          assert.deepEqual(state.system.connections, data.connections);
          assert.deepEqual(state.system.relationships, data.relationships);
          assert.equal(state.brainStats?.ownerFinancialRecords, 1);
        }
        assert.equal(state.outboundAttempts, 0);

        const outcomes = world.deliverPhoto();
        assert.equal(outcomes.length, data.photoDeliveries);
        await new Promise((resolve) => setTimeout(resolve, 5));
        state = store.getState();
        if (data.photoHeld !== null) {
          // Nothing reads the studio line here, so nothing came through it: no new row, and the
          // owner's map still says the studio line was never checked and has no events.
          assert.deepEqual(state.events.map((e) => e.id).sort(), data.deliveries.map((d) => d.id).sort());
          if (role === 'owner') assert.deepEqual(state.system?.connections, data.connections);
        } else {
          assert.equal(state.events.length, data.deliveries.length + 1, 'one new row, however many times it was delivered');
          const photo = state.events[0]!;
          assert.equal(photo.id, PHOTO_EVENT_ID);
          assert.equal(photo.deliveries, data.photoDeliveries);
          assert.deepEqual(provenanceProblems(photo.provenance), []);
          if (role === 'owner') {
            // The owner's map follows the arrival: the studio line's last event and last check are
            // the photo's, and the iMac that reads it was heard from no earlier.
            const line = state.system!.connections.find((c) => c.id === photo.connectionId)!;
            assert.equal(line.lastEventAt, photo.provenance.observedAt);
            assert.equal(line.lastCheckAt, photo.provenance.checkedAt);
            const reader = state.system!.devices.find((d) => d.id === line.deviceId)!;
            assert.ok(reader.lastCheckAt !== null && reader.lastCheckAt >= line.lastCheckAt!, `${reader.id} was heard from at ${String(reader.lastCheckAt)}`);
          } else {
            assert.equal(state.system, null, 'staff never get the map, before or after an arrival');
          }
        }
        assert.equal(state.outboundAttempts, 0);
        assert.equal(world.ports.outbound.log().length, 0);
        store.dispose();
      });
    }
  });
}

/* ------------------------------------------------------------------------------------------ */

describe('what makes each scenario what it says it is', () => {
  const all = Object.fromEntries(SCENARIOS.map((s) => [s, buildDataset(s)])) as Record<Scenario, Dataset>;

  test('R4: connected, stale, offline and unknown each appear for connections somewhere across the scenarios', () => {
    const seen = new Set(SCENARIOS.flatMap((s) => all[s].connections.map((c) => c.state)));
    assert.deepEqual(Array.from(seen).sort(), ALL_STATES.slice().sort());
  });

  test('R4: connected, stale, offline and unknown each appear for devices somewhere across the scenarios', () => {
    const seen = new Set(SCENARIOS.flatMap((s) => all[s].devices.map((d) => d.state)));
    assert.deepEqual(Array.from(seen).sort(), ALL_STATES.slice().sort());
  });

  test('R4: a measured device and an unmeasured device both exist in every scenario', () => {
    for (const s of SCENARIOS) {
      assert.ok(all[s].devices.some((d) => d.monitoring === 'local' && d.metrics !== null), `${s}: a measured device`);
      assert.ok(all[s].devices.some((d) => d.monitoring === 'unsupported' && d.metrics === null), `${s}: an unmeasured device shown without numbers`);
    }
  });

  test('R10 [default]: a normal Saturday with exactly one stale channel — Instagram DMs', () => {
    const notConnected = all.default.connections.filter((c) => c.state !== 'connected');
    assert.deepEqual(notConnected.map((c) => [c.id, c.state]), [['con_instagram', 'stale']]);
    assert.equal(visits(all.default).length, 4);
    assert.equal(all.default.deliveries.length, 4);
    assert.equal(all.default.proposals.length, 2);
  });

  test('R10 [fresh]: every connection is connected, checked within five minutes, and no notice is shown', () => {
    for (const c of all.fresh.connections) {
      assert.equal(c.state, 'connected', c.id);
      assert.equal(c.affectsWork, null, c.id);
      assert.ok(c.lastCheckAt !== null && c.lastCheckAt >= '2026-12-05T10:39' && c.lastCheckAt <= DEMO_NOW, `${c.id} checked ${c.lastCheckAt}`);
    }
    for (const d of all.fresh.devices.filter((x) => x.monitoring === 'local')) {
      assert.equal(d.state, 'connected', d.id);
      assert.ok(d.jobs.every((j) => j.state !== 'failed'), `${d.id} has no failed job`);
    }
  });

  test('R10 [stale]: stale, offline and unknown connections are all present, each with its own notice', () => {
    const states = all.stale.connections.map((c) => c.state).sort();
    assert.deepEqual(states, ['connected', 'offline', 'stale', 'unknown']);
    const notices = all.stale.connections.filter((c) => c.affectsWork !== null);
    assert.equal(notices.length, 3);
    assert.equal(new Set(notices.map((c) => c.affectsWork)).size, 3);
    assert.deepEqual(all.stale.devices.map((d) => d.state).sort(), ['offline', 'stale']);
  });

  test('R10 [empty]: nothing booked, nothing arrived, nothing waiting — and no clients on file', () => {
    const data = all.empty;
    assert.deepEqual(visits(data), []);
    assert.deepEqual(data.records.filter((r) => r.kind === 'person'), []);
    assert.deepEqual(data.records.filter((r) => r.kind === 'handoff'), []);
    assert.deepEqual(data.deliveries, []);
    assert.deepEqual(data.proposals, []);
    assert.ok(data.records.some((r) => r.kind === 'rule'), 'the studio rules are still there');
    assert.ok(data.connections.every((c) => c.state === 'connected'));
  });

  test('R10 [empty]: the photo that arrives matches no client and no appointment', () => {
    const photo = all.empty.photo;
    assert.equal(photo.from.personId, null);
    assert.deepEqual(photo.linkedRecordIds, []);
    assert.equal(photo.from.displayName, photo.from.handle, 'shown by its number, not by a guessed name');
    assert.doesNotMatch(photo.from.displayName, /Vidal|Tomás/);
    assert.ok(!all.empty.records.some((r) => r.kind === 'person' && r.handles.some((h) => h.value === photo.from.handle)));
  });

  test('R5/R10 [empty]: asked about that photo, UPLIFT AI says what is missing and suggests nothing', async () => {
    const world = createDemoWorld({ scenario: 'empty', aiDelayMs: 0 });
    world.deliverPhoto();
    for (const role of ['staff', 'owner'] as Role[]) {
      const result = await world.ports.ai.ask({ role, aboutItemId: PHOTO_EVENT_ID, text: 'Brief and next step' });
      assert.ok(result.ok);
      const answer = result.answer;
      assert.equal(answer.suggestion, null, 'no client and no visit: nothing to suggest');
      assert.ok(answer.missing.some((m) => /client record/i.test(m)), `says no client matched: ${answer.missing.join(' | ')}`);
      assert.ok(answer.missing.some((m) => /appointment/i.test(m)), `says no appointment is linked: ${answer.missing.join(' | ')}`);
      assert.doesNotMatch(JSON.stringify(answer), /Vidal|Mika|12:30/);
      for (const fact of answer.facts) {
        assert.ok(fact.evidenceIds.length > 0);
        for (const id of fact.evidenceIds) assert.ok(answer.evidence.some((e) => e.id === id));
      }
      assert.equal(result.answer.provider.status, 'ready');
    }
    const today = await world.ports.ai.ask({ role: 'staff', aboutItemId: null, text: 'Brief and next step' });
    assert.ok(today.ok);
    assert.equal(today.answer.suggestion, null);
    assert.ok(today.answer.missing.some((m) => /visit/i.test(m)), 'says there is no upcoming visit');
    assert.equal(world.ports.outbound.log().length, 0);
  });

  test('R10: in every other scenario the photo is from Tomás Vidal’s number and linked to his 12:30 consult', () => {
    for (const s of SCENARIOS.filter((x) => x !== 'empty')) {
      const data = all[s];
      assert.equal(data.photo.from.personId, 'psn_vidal', s);
      assert.deepEqual(data.photo.linkedRecordIds, ['apt_1230_vidal'], s);
      const person = data.records.find((r) => r.id === 'psn_vidal') as PersonRecord;
      const visit = data.records.find((r) => r.id === 'apt_1230_vidal') as AppointmentRecord;
      assert.ok(person.handles.some((h) => h.value === data.photo.from.handle), s);
      assert.equal(visit.personId, 'psn_vidal', s);
      assert.equal(visit.startsAt, '2026-12-05T12:30', s);
    }
  });

  test('R2 [duplicate]: two client records share the name Tomás Vidal, with different source IDs, record IDs and handles', () => {
    const vidals = all.duplicate.records.filter((r): r is PersonRecord => r.kind === 'person' && normalise(r.displayName) === 'tomas vidal');
    assert.equal(vidals.length, 2);
    assert.notEqual(vidals[0]!.id, vidals[1]!.id);
    assert.notEqual(vidals[0]!.provenance.sourceId, vidals[1]!.provenance.sourceId);
    assert.notEqual(vidals[0]!.provenance.sourceLabel, vidals[1]!.provenance.sourceLabel);
    assert.notDeepEqual(vidals[0]!.handles, vidals[1]!.handles);
    // The photo and the visit point at the booking-app record only: the Instagram one is not merged in.
    assert.equal(all.duplicate.photo.from.personId, 'psn_vidal');
    assert.ok(!all.duplicate.records.some((r) => r.kind === 'appointment' && r.personId === 'psn_vidal_ig'));
    assert.ok(!arrivals(all.duplicate).some((d) => d.from.personId === 'psn_vidal_ig'));
  });

  test('R2: in every scenario except "duplicate", no two client records share a name', () => {
    for (const s of SCENARIOS) {
      const names = all[s].records.filter((r): r is PersonRecord => r.kind === 'person').map((p) => normalise(p.displayName));
      assert.deepEqual(duplicates(names), s === 'duplicate' ? ['tomas vidal'] : [], s);
    }
  });

  test('R2 [duplicate]: only the photo is delivered twice, and it is the very same delivery both times', () => {
    for (const s of SCENARIOS) assert.equal(all[s].photoDeliveries, s === 'duplicate' ? 2 : s === 'stale' ? 0 : 1, s);
    const world = createDemoWorld({ scenario: 'duplicate', aiDelayMs: 0 });
    const outcomes = world.deliverPhoto();
    assert.deepEqual(outcomes.map((o) => o.outcome), ['added', 'duplicate']);
    assert.equal(outcomes[0]!.event.id, outcomes[1]!.event.id);
    assert.equal(outcomes[0]!.event.provenance.sourceId, outcomes[1]!.event.provenance.sourceId);
    assert.equal(outcomes[1]!.event.deliveries, 2);
  });

  test('R5/R10: a waiting proposal that says UPLIFT AI drafted it agrees with what the provider says about the same source', async () => {
    // Review shows "drafted with UPLIFT AI, nothing missing". If the provider, asked about that very
    // mail, says evidence IS missing and declines to draft, the seeded proposal is a suggestion the
    // AI would not have made, with the gap hidden from the reviewer.
    const problems: string[] = [];
    for (const scenario of SCENARIOS) {
      const world = createDemoWorld({ scenario, aiDelayMs: 0 });
      for (const p of world.proposals) {
        if (p.draftedWith === null || p.sourceEventId === null) continue;
        const result = await world.ports.ai.ask({ role: 'staff', aboutItemId: p.sourceEventId, text: 'Brief and next step' });
        assert.ok(result.ok);
        const answer = result.answer;
        if (answer.suggestion === null) {
          problems.push(`[${scenario}] ${p.id}: the provider gives NO draft for ${p.sourceEventId}, yet the proposal carries an AI draft`);
        } else if (answer.suggestion.kind !== p.kind) {
          problems.push(`[${scenario}] ${p.id}: provider drafts a ${answer.suggestion.kind}, proposal is a ${p.kind}`);
        }
        for (const gap of answer.missing) {
          if (!p.missing.includes(gap)) problems.push(`[${scenario}] ${p.id}: the provider reports missing evidence the proposal does not show: "${gap}"`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });
});

describe('Seeded aftercare reply keeps to its sources', () => {
  for (const scenario of SCENARIOS.filter((s) => s !== 'empty')) {
    test(`R5/R6 [${scenario}]: the reply waiting in Review does not say yes to a balm the mail does not name; it asks which one, and keeps to the aftercare sheet`, async () => {
      const world = createDemoWorld({ scenario, aiDelayMs: 0 });
      const proposal = world.proposals.find((p) => p.id === 'prp_aftercare_park')!;
      assert.ok(proposal.missing.some((m) => /does not name the balm/i.test(m)), 'its own evidence says the balm is not named');
      assert.doesNotMatch(proposal.text, /\byes\b/i, 'it does not confirm the product');
      assert.doesNotMatch(proposal.text, /keep using/i, 'it does not tell her to keep using it');
      assert.match(proposal.text, /which balm/i, 'it asks which balm she means');
      assert.match(proposal.text, /aftercare sheet/i, 'it uses the aftercare sheet, as the cited rule says');
      assert.ok(proposal.evidence.some((e) => e.id === 'rule_aftercare'));
      assert.equal(proposal.aiText, proposal.text);
      assert.match(proposal.nextStep, /which balm/i);

      // The live draft for the same mail is the same words, so Review and the item agree.
      const result = await world.ports.ai.ask({ role: 'staff', aboutItemId: 'evt_mail_park', text: 'Brief and next step' });
      assert.ok(result.ok);
      assert.equal(result.answer.suggestion?.text, proposal.text);
      assert.equal(result.answer.suggestion?.nextStep, proposal.nextStep);
    });
  }
});

describe('Seeded handoff to Jun tells one story — Review, the visit page, Jun’s calendar and UPLIFT AI', () => {
  /** What Jun's calendar and the visit page's Handoff notes read: the handoff notes in Brain, to Jun, about Rae Okafor's visit. */
  async function notesToJun(world: ReturnType<typeof createDemoWorld>): Promise<Array<{ id: string; body: string; at: string }>> {
    const found = await world.ports.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['handoff'], linkedTo: 'apt_1100_okafor' });
    return found.records.filter((r) => r.kind === 'handoff' && r.to === 'Jun').map((r) => ({ id: r.id, body: r.body, at: r.provenance.observedAt }));
  }

  for (const scenario of ['default', 'fresh', 'duplicate'] as const) {
    test(`R6/R9 [${scenario}]: the jewelry note was given to Jun at 9:20; the handoff waiting in Review is a different one, drafted from Rae Okafor’s 10:38 text, which Jun’s calendar lists under Arrived while the handoff note itself is not there`, async () => {
      const world = createDemoWorld({ scenario, aiDelayMs: 0 });
      const given = await notesToJun(world);
      assert.deepEqual(given.map((n) => [n.id, n.at]), [['hnd_okafor_jewelry', '2026-12-05T09:20']], 'one note, given to Jun at 9:20');

      // What Jun's calendar lists under Arrived for the 11:00: every arrival linked to the visit.
      // The text the handoff was drafted from is one of them, so Review says Jun's calendar shows
      // it, rather than that the artist calendar knows nothing of it.
      const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
      const arrived = arrivalsFor(events, 'apt_1100_okafor');
      assert.deepEqual(arrived.map((e) => [e.id, e.from.displayName, e.provenance.observedAt]), [['evt_text_okafor', 'Rae Okafor', '2026-12-05T10:38']]);
      const okafor = buildDataset(scenario).records.find((r): r is AppointmentRecord => r.id === 'apt_1100_okafor' && r.kind === 'appointment');
      assert.equal(okafor?.withStaff, 'Jun');

      const waiting = world.proposals.find((p) => p.id === 'prp_handoff_jun')!;
      assert.equal(waiting.kind, 'handoff');
      assert.equal(waiting.status, 'queued');
      assert.equal(waiting.title, 'Handoff to Jun: Rae Okafor is running late');
      assert.match(waiting.nextStep, /^Tell Jun the 11:00 may start a few minutes late\.$/);
      assert.equal(waiting.sourceEventId, 'evt_text_okafor');
      assert.equal(waiting.sourceLabel, 'Text message, studio line, 10:38 AM');
      assert.deepEqual(waiting.evidence.map((e) => e.id), ['evt_text_okafor', 'psn_okafor', 'apt_1100_okafor']);
      assert.equal(waiting.evidence.some((e) => e.id === 'hnd_okafor_jewelry'), false, 'it is not the note Jun already has');
      assert.deepEqual(waiting.missing, ['The text does not say when she will arrive, only that she might be 5 minutes late.']);
      assert.doesNotMatch(`${waiting.title} ${waiting.text} ${waiting.nextStep}`, /jewel|titanium|gauge/i);
      assert.ok(lastStepAt(waiting) > '2026-12-05T10:38', 'drafted and queued after the text came in');

      // UPLIFT AI drafts the same handoff from the same text, with the same gap.
      const result = await world.ports.ai.ask({ role: 'staff', aboutItemId: 'evt_text_okafor', text: 'Brief and next step' });
      assert.ok(result.ok);
      assert.equal(result.answer.suggestion?.title, waiting.title);
      assert.equal(result.answer.suggestion?.text, waiting.text);
      assert.deepEqual(result.answer.missing, waiting.missing);
      // Asked about the visit, UPLIFT AI states the note Jun was given, as given, and nothing about the one in Review.
      const visit = await world.ports.ai.ask({ role: 'staff', aboutItemId: 'apt_1100_okafor', text: 'Brief and next step' });
      assert.ok(visit.ok);
      const handoffFacts = visit.answer.facts.filter((f) => f.evidenceIds.includes('hnd_okafor_jewelry')).map((f) => f.text);
      assert.deepEqual(handoffFacts, ['Handoff note from Dana, front desk to Jun, given at 9:20 AM: Rae Okafor asked for implant-grade titanium, 16 gauge.']);
      assert.equal(visit.answer.facts.some((f) => /running late|5 minutes late/i.test(f.text) && !f.evidenceIds.includes('evt_text_okafor')), false);
    });
  }

  test('R6/R7: approving, returning or dismissing the handoff in Review changes nothing Jun sees — it is a decision kept in Brain, with no external effect', async () => {
    for (const action of ['approve', 'return', 'dismiss'] as const) {
      const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
      const store = createStore({ ports: world.ports, now: world.now, role: 'owner', viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER }, mode: 'demo', review: world.review });
      await store.init();
      const before = await notesToJun(world);
      await store.decide('prp_handoff_jun', action);
      assert.notEqual(store.getState().proposals.find((p) => p.id === 'prp_handoff_jun')!.status, 'queued', action);
      assert.deepEqual(await notesToJun(world), before, `${action}: Jun's calendar and the visit's Handoff notes are unchanged`);
      const decisions = await world.ports.brain.query({ role: 'owner', purpose: 'workspace', kinds: ['decision'], linkedTo: 'evt_text_okafor' });
      assert.equal(decisions.records.length, 1, `${action}: one decision in Brain`);
      assert.match(decisions.records[0]!.body, /No external effect\./);
      assert.equal(world.ports.outbound.log().length, 0);
      store.dispose();
    }
  });

  test('R10 [stale]: the studio line text never came in, so no handoff was drafted from it', () => {
    const data = buildDataset('stale');
    assert.equal(data.proposals.some((p) => p.id === 'prp_handoff_jun'), false);
    assert.deepEqual(data.proposals.map((p) => p.id), ['prp_aftercare_park']);
  });
});

function lastStepAt(p: { history: Array<{ at: string }> }): string {
  return p.history.at(-1)!.at;
}
