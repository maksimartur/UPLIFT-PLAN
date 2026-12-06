/**
 * Sample data for the preview. Everything here is fictional and marked `mode: 'demo'`.
 *
 * This file is the only place demo content lives. Replacing the sample ports with live ones
 * means this file is no longer imported — nothing else in the workspace knows these names.
 */
import type { Stamp } from '../core/time.ts';
import { formatClock } from '../core/time.ts';
import type { Actor, EvidenceRef, Provenance } from '../core/types.ts';
import type { BrainRecord } from '../seams/brain.ts';
import type { Connection, Device, IntakeDelivery, Relationship } from '../seams/motherboard.ts';
import type { DraftKind } from '../seams/ai.ts';
import type { Proposal } from '../core/workspace.ts';
import type { ConnectionWords } from './connection-gaps.ts';
import { itemGapLine, wordsFor } from './connection-gaps.ts';

/**
 * - `default`   a normal Saturday with one stale channel
 * - `fresh`     everything connected and just checked
 * - `empty`     nothing booked, nothing arrived, nothing waiting
 * - `duplicate` the same photo is delivered twice, and two records share a name
 * - `stale`     stale, offline and unknown connections and devices. The studio line is not
 *               confirmed (so its 10:38 text is not here, and the 10:44 photo does not come
 *               through either: its reader on the iMac has been queued since 10:02), mail went
 *               offline at 9:55 (after the 9:50 mail was read), Instagram is stale since 9:58 and
 *               the iMac that reads them has not reported since 10:02; only the booking app,
 *               which needs no device, is still confirmed.
 */
export type Scenario = 'default' | 'fresh' | 'empty' | 'duplicate' | 'stale';

export const SCENARIOS: Scenario[] = ['default', 'fresh', 'empty', 'duplicate', 'stale'];

/** The demo clock is fixed so the preview and its tests always read the same. */
export const DEMO_NOW: Stamp = '2026-12-05T10:44';
const DAY = '2026-12-05';
const at = (clock: string): Stamp => `${DAY}T${clock}`;

export const DEMO_STAFF: Actor = { id: 'usr_desk_dana', name: 'Dana, front desk', kind: 'staff' };
export const DEMO_OWNER: Actor = { id: 'usr_owner', name: 'Studio owner', kind: 'owner' };

export const PHOTO_EVENT_ID = 'evt_photo_vidal';

function prov(sourceId: string, sourceLabel: string, observedAt: Stamp, checkedAt: Stamp, recordedBy: string): Provenance {
  return { sourceId, sourceLabel, observedAt, checkedAt, recordedBy, mode: 'demo' };
}

/** What the scripted demo provider knows to say about each sample item. */
export interface BriefScript {
  ruleIds: string[];
  missing: string[];
  /** Only offered when the client record and (if listed) the appointment were actually found. */
  suggestion: null | {
    kind: DraftKind;
    title: string;
    nextStep: string;
    text: string;
    audience: string;
    needs: Array<'person' | 'appointment'>;
  };
}

/**
 * What the scripted demo provider knows about a visit request for, or a message about, one
 * booking-page service: the studio rules and decisions in Brain that apply to it, and, when one of
 * them says the service needs no booking, what the reply says instead of "we will confirm it" (or,
 * for a message, instead of "we will get back to you").
 */
export interface ServiceScript {
  ruleIds: string[];
  /** Null when a request for this service is confirmed in the booking app like any other. */
  noBooking: null | { nextStep: string; reply: string };
}

export interface Dataset {
  scenario: Scenario;
  now: Stamp;
  records: BrainRecord[];
  deliveries: IntakeDelivery[];
  /** The photo that arrives during the demo, and how many times it is delivered. */
  photo: IntakeDelivery;
  /** 0 when the photo does not come through in this scenario (see `photoHeld`). */
  photoDeliveries: number;
  /**
   * Why the photo does not come through in this scenario, in plain words for the handoff page's
   * Deliver the photo; null when it arrives. Only `stale`: nothing reads the studio line there, so
   * nothing claims a reader checked it, and the map's "Never checked. No events yet." stays true.
   */
  photoHeld: string | null;
  devices: Device[];
  connections: Connection[];
  relationships: Relationship[];
  proposals: Proposal[];
  scripts: Record<string, BriefScript>;
  /** By booking-page service name (`Service.name` in sample-booking.ts). */
  serviceScripts: Record<string, ServiceScript>;
  /** How UPLIFT AI names each connection while it is not current, by connection ID. */
  connectionWords: Record<string, ConnectionWords>;
}

const BOOKING_SYNC = 'Booking app sync (demo)';
const BOOKING_LABEL = 'Booking app (separate system)';

function people(scenario: Scenario): BrainRecord[] {
  const list: BrainRecord[] = [
    {
      id: 'psn_okafor',
      kind: 'person',
      layer: 'general',
      title: 'Rae Okafor',
      body: 'Client since November 2026.',
      displayName: 'Rae Okafor',
      handles: [{ via: 'phone', value: '(555) 0142' }],
      links: [],
      provenance: prov('bk_client_2041', 'Booking app client record', '2026-11-18T14:20', at('10:41'), BOOKING_SYNC),
    },
    {
      id: 'psn_vidal',
      kind: 'person',
      layer: 'general',
      title: 'Tomás Vidal',
      body: 'New client. First visit is today.',
      displayName: 'Tomás Vidal',
      handles: [{ via: 'phone', value: '(555) 0177' }],
      links: [],
      provenance: prov('bk_client_2088', 'Booking app client record', '2026-11-27T11:05', at('10:41'), BOOKING_SYNC),
    },
    {
      id: 'psn_park',
      kind: 'person',
      layer: 'general',
      title: 'Ines Park',
      body: 'Returning client. Sleeve in three sessions.',
      displayName: 'Ines Park',
      handles: [{ via: 'mail', value: 'ines.park@example.com' }],
      links: [],
      provenance: prov('bk_client_1764', 'Booking app client record', '2026-09-12T16:40', at('10:41'), BOOKING_SYNC),
    },
  ];
  if (scenario === 'duplicate') {
    list.push({
      id: 'psn_vidal_ig',
      kind: 'person',
      layer: 'general',
      title: 'Tomás Vidal',
      body: 'Profile seen on Instagram. Not linked to a booking.',
      displayName: 'Tomás Vidal',
      handles: [{ via: 'instagram', value: '@tomasvidal.ink' }],
      links: [],
      provenance: prov('ig_user_88213', 'Instagram profile', '2026-12-04T19:32', at('09:58'), 'Instagram reader (demo)'),
    });
  }
  return list;
}

function appointments(): BrainRecord[] {
  return [
    {
      id: 'apt_1100_okafor',
      kind: 'appointment',
      layer: 'general',
      title: 'Helix piercing',
      body: 'First piercing at the studio.',
      personId: 'psn_okafor',
      clientName: 'Rae Okafor',
      startsAt: at('11:00'),
      durationMin: 45,
      service: 'Helix piercing',
      withStaff: 'Jun',
      status: 'expected',
      checkedInAt: null,
      checkedInBy: null,
      links: ['psn_okafor'],
      provenance: prov('bk_apt_5512', BOOKING_LABEL, '2026-11-30T09:12', at('10:41'), BOOKING_SYNC),
    },
    {
      id: 'apt_1230_vidal',
      kind: 'appointment',
      layer: 'general',
      title: 'Tattoo consult, forearm script',
      body: 'Consult only. No session booked yet.',
      personId: 'psn_vidal',
      clientName: 'Tomás Vidal',
      startsAt: at('12:30'),
      durationMin: 60,
      service: 'Tattoo consult, forearm script',
      withStaff: 'Mika',
      status: 'expected',
      checkedInAt: null,
      checkedInBy: null,
      links: ['psn_vidal'],
      provenance: prov('bk_apt_5519', BOOKING_LABEL, '2026-11-27T11:09', at('10:41'), BOOKING_SYNC),
    },
    {
      id: 'apt_1400_park',
      kind: 'appointment',
      layer: 'general',
      title: 'Tattoo session 2 of 3',
      body: 'Sleeve, second session.',
      personId: 'psn_park',
      clientName: 'Ines Park',
      startsAt: at('14:00'),
      durationMin: 180,
      service: 'Tattoo session 2 of 3',
      withStaff: 'Mika',
      status: 'expected',
      checkedInAt: null,
      checkedInBy: null,
      links: ['psn_park'],
      provenance: prov('bk_apt_5467', BOOKING_LABEL, '2026-10-21T15:44', at('10:41'), BOOKING_SYNC),
    },
    {
      id: 'apt_1615_walkin',
      kind: 'appointment',
      layer: 'general',
      title: 'Walk-in hold, piercing',
      body: 'Held for walk-ins. No client attached.',
      personId: null,
      clientName: 'Walk-in hold',
      startsAt: at('16:15'),
      durationMin: 30,
      service: 'Walk-in hold, piercing',
      withStaff: 'Jun',
      status: 'expected',
      checkedInAt: null,
      checkedInBy: null,
      links: [],
      provenance: prov('bk_apt_5530', BOOKING_LABEL, '2026-12-01T10:02', at('10:41'), BOOKING_SYNC),
    },
  ];
}

function knowledge(): BrainRecord[] {
  return [
    {
      id: 'rule_reference_photos',
      kind: 'rule',
      layer: 'general',
      title: 'Reference photos go to the artist',
      body: 'Reference photos go to the assigned artist before the appointment. The front desk attaches the photo to the visit.',
      appliesTo: ['photo'],
      links: [],
      provenance: prov('rule_014', 'Studio rules', '2026-10-02T12:00', at('08:00'), 'Studio owner'),
    },
    {
      id: 'rule_review_before_send',
      kind: 'rule',
      layer: 'general',
      title: 'A person approves before anything is sent',
      body: 'Nothing is sent to a client until a person has approved it in Review.',
      appliesTo: ['outbound'],
      links: [],
      provenance: prov('rule_001', 'Studio rules', '2026-09-01T12:00', at('08:00'), 'Studio owner'),
    },
    {
      id: 'rule_consent',
      kind: 'rule',
      layer: 'general',
      title: 'Consent form before any work',
      body: 'A signed consent form is needed before any tattoo or piercing work starts.',
      appliesTo: ['consent'],
      links: [],
      provenance: prov('rule_007', 'Studio rules', '2026-09-01T12:00', at('08:00'), 'Studio owner'),
    },
    {
      id: 'rule_aftercare',
      kind: 'rule',
      layer: 'general',
      title: 'Aftercare answers use the aftercare sheet',
      body: 'Answer aftercare questions with the wording on the printed aftercare sheet. Send medical questions to a doctor.',
      appliesTo: ['aftercare'],
      links: [],
      provenance: prov('rule_019', 'Studio rules', '2026-10-15T12:00', at('08:00'), 'Studio owner'),
    },
    {
      id: 'dec_healed_checks',
      kind: 'decision',
      layer: 'general',
      title: 'Healed-piercing checks are walk-in',
      body: 'Healed-piercing checks do not need a booking. Clients can come by during open hours.',
      decidedBy: 'Studio owner',
      links: [],
      provenance: prov('dec_2026_031', 'Studio decisions', '2026-11-14T12:00', at('08:00'), 'Studio owner'),
    },
    {
      id: 'fin_deposits_w49',
      kind: 'financial',
      layer: 'owner-financial',
      title: 'Deposit ledger, week of November 30',
      body: 'Demo placeholder. No real figures are stored in this preview.',
      links: [],
      provenance: prov('ledger_2026_w49', 'Owner ledger', '2026-12-04T20:00', at('08:00'), 'Studio owner'),
    },
  ];
}

/**
 * Handoff notes already given. Each one is in Brain because it reached the artist: Jun's calendar,
 * the visit page's Handoff notes and UPLIFT AI all show it as given. A handoff still waiting in
 * Review is a proposal (see `prp_handoff_jun`), not one of these, and no artist sees it. (Jun's
 * calendar does show the text that proposal was drafted from, under Arrived.)
 */
function handoffs(): BrainRecord[] {
  return [
    {
      // Given to Jun at 9:20 from the front desk note.
      id: 'hnd_okafor_jewelry',
      kind: 'handoff',
      layer: 'general',
      title: 'Jewelry request for Rae Okafor',
      body: 'Rae Okafor asked for implant-grade titanium, 16 gauge.',
      from: DEMO_STAFF.name,
      to: 'Jun',
      links: ['apt_1100_okafor', 'psn_okafor'],
      provenance: prov('note_0920_desk', 'Front desk note', at('09:20'), at('09:20'), DEMO_STAFF.name),
    },
  ];
}

const STUDIO_LINE_READER = 'Studio line reader (demo)';

/** In `stale`, Studio mail went offline at this time, just after the 9:50 mail was read. */
const STALE_MAIL_LAST_CHECK = at('09:55');

/** In `stale`, the iMac stopped reporting at this time; its studio line reader has been queued since. */
const STALE_IMAC_LAST_CHECK = at('10:02');

/**
 * In `stale` nothing has confirmed the studio line and its reader has not run since 10:02, so the
 * photo sent to it at 10:44 is not held either, like the 10:38 text before it.
 */
const STALE_PHOTO_HELD = `The studio line is not confirmed and its reader on the Studio iMac has been queued since ${formatClock(STALE_IMAC_LAST_CHECK)}, so the photo sent to it does not come through. Today tells the desk to check the studio phone.`;

function deliveries(scenario: Scenario): IntakeDelivery[] {
  const rough = scenario === 'stale';
  const list: IntakeDelivery[] = [
    {
      id: 'evt_text_okafor',
      channel: 'text',
      connectionId: 'con_studio_line',
      from: { displayName: 'Rae Okafor', handle: '(555) 0142', personId: 'psn_okafor' },
      summary: 'On my way, might be 5 minutes late.',
      attachment: null,
      linkedRecordIds: ['apt_1100_okafor'],
      provenance: prov('msg_7f3a02', 'Text message, studio line', at('10:38'), at('10:43'), STUDIO_LINE_READER),
    },
    {
      id: 'evt_booking_reyes',
      channel: 'booking',
      connectionId: 'con_booking',
      from: { displayName: 'Sam Reyes', handle: 'sam.reyes@example.com', personId: null },
      summary: 'New request: Tuesday at 3:00 PM, lobe piercing.',
      attachment: null,
      linkedRecordIds: [],
      provenance: prov('bk_req_9917', BOOKING_LABEL, at('10:05'), at('10:41'), BOOKING_SYNC),
    },
    {
      id: 'evt_mail_park',
      channel: 'mail',
      connectionId: 'con_mail',
      from: { displayName: 'Ines Park', handle: 'ines.park@example.com', personId: 'psn_park' },
      summary: 'Can I keep using the balm from last session before today’s appointment?',
      attachment: null,
      linkedRecordIds: ['apt_1400_park'],
      provenance: prov('mail_c41d7e', 'Studio mail', at('09:50'), rough ? STALE_MAIL_LAST_CHECK : at('10:40'), 'Studio mail reader (demo)'),
    },
    {
      id: 'evt_dm_lowtide',
      channel: 'dm',
      connectionId: 'con_instagram',
      from: { displayName: '@lowtide.ink', handle: '@lowtide.ink', personId: null },
      summary: 'Do I need to book for a healed piercing check, or can I just come by?',
      attachment: null,
      linkedRecordIds: [],
      provenance: prov('ig_dm_31a9', 'Instagram DM', at('09:41'), at('09:58'), 'Instagram reader (demo)'),
    },
  ];
  // In `stale` nothing has confirmed the studio line, so nothing that came through it is held.
  return rough ? list.filter((d) => d.connectionId !== 'con_studio_line') : list;
}

function photo(scenario: Scenario, now: Stamp): IntakeDelivery {
  const known = scenario !== 'empty';
  return {
    id: PHOTO_EVENT_ID,
    channel: 'photo',
    connectionId: 'con_studio_line',
    from: known
      ? { displayName: 'Tomás Vidal', handle: '(555) 0177', personId: 'psn_vidal' }
      : { displayName: '(555) 0177', handle: '(555) 0177', personId: null },
    summary: 'reference for today',
    attachment: {
      kind: 'photo',
      alt: 'Demo line drawing standing in for a reference photo: script lettering along a forearm.',
      demoArt: 'forearm-script',
    },
    linkedRecordIds: known ? ['apt_1230_vidal'] : [],
    provenance: prov('msg_7f3a91', 'Text message, studio line', now, now, STUDIO_LINE_READER),
  };
}

const GUIDE_GENERIC = [
  'Go to the device that reads this channel.',
  'Open the channel’s own app there and check that the studio account is still signed in.',
  'Come back to SYSTEM. The next check shows the new state.',
  'UPLIFT OS cannot reconnect for you. This guide is the whole procedure.',
];

/** Each connection gets its own copy, so no two builds (or two connections) share a list. */
function guide(): string[] {
  return GUIDE_GENERIC.slice();
}

function connections(scenario: Scenario): Connection[] {
  const healthy = scenario === 'fresh' || scenario === 'empty';
  const rough = scenario === 'stale';
  // In `empty` nothing has arrived through any connection, so none claims a last event.
  const nothingArrived = scenario === 'empty';
  const setUpAt: Stamp = '2026-09-01T12:00';
  return [
    {
      id: 'con_studio_line',
      label: 'Studio line',
      channels: ['text', 'photo'],
      deviceId: 'dev_imac',
      // In `stale` the computer that reads the line stopped reporting, so nothing confirms it.
      state: rough ? 'unknown' : 'connected',
      lastCheckAt: rough ? null : at('10:43'),
      lastEventAt: nothingArrived || rough ? null : at('10:38'),
      integration: 'DEMO',
      capability: 'Reads text and photo messages sent to the studio line. Cannot send.',
      affectsWork: rough
        ? 'The studio line has not been confirmed. Texts and photos sent to it may be missing here. Check the studio phone before telling anyone there is nothing new.'
        : null,
      setUpBy: 'Studio owner',
      setUpAt,
      reconnectGuide: guide(),
      mode: 'demo',
    },
    {
      id: 'con_mail',
      label: 'Studio mail',
      channels: ['mail'],
      deviceId: 'dev_imac',
      state: rough ? 'offline' : 'connected',
      lastCheckAt: rough ? STALE_MAIL_LAST_CHECK : at('10:40'),
      lastEventAt: nothingArrived ? null : at('09:50'),
      integration: 'DEMO',
      capability: 'Reads the studio inbox. Cannot send.',
      affectsWork: rough
        ? `Studio mail has been offline since ${formatClock(STALE_MAIL_LAST_CHECK)}. Mail sent after that is not here. Read new mail in the mail app until this is back.`
        : null,
      setUpBy: 'Studio owner',
      setUpAt,
      reconnectGuide: guide(),
      mode: 'demo',
    },
    {
      id: 'con_instagram',
      label: 'Instagram DMs',
      channels: ['dm'],
      deviceId: 'dev_imac',
      state: healthy ? 'connected' : 'stale',
      lastCheckAt: healthy ? at('10:42') : at('09:58'),
      lastEventAt: nothingArrived ? null : at('09:41'),
      integration: 'DEMO',
      capability: 'Reads direct messages to the studio account. Cannot reply.',
      affectsWork: healthy
        ? null
        : 'Instagram DMs were last checked at 9:58 AM. Newer DMs may be missing. Look in the Instagram app before telling anyone there is nothing new.',
      setUpBy: 'Studio owner',
      setUpAt,
      reconnectGuide: guide(),
      mode: 'demo',
    },
    {
      // Needs no studio computer, so it stays confirmed in every scenario.
      id: 'con_booking',
      label: 'Booking app events',
      channels: ['booking'],
      deviceId: null,
      state: 'connected',
      lastCheckAt: at('10:41'),
      lastEventAt: nothingArrived ? null : at('10:05'),
      integration: 'DEMO',
      capability: 'Receives booking events from the separate customer booking app. Cannot create or edit bookings.',
      affectsWork: null,
      setUpBy: 'Studio owner',
      setUpAt,
      reconnectGuide: guide(),
      mode: 'demo',
    },
  ];
}

/**
 * How UPLIFT AI names each connection in a brief while it is not current, and where staff look
 * instead. The state and last check come from Motherboard; these are only the words.
 */
const CONNECTION_WORDS: Record<string, ConnectionWords> = {
  con_studio_line: { name: 'The studio line', plural: false, things: 'texts and photos', lookIn: 'the studio phone' },
  con_mail: { name: 'Studio mail', plural: false, things: 'mail', lookIn: 'the mail app' },
  con_instagram: { name: 'Instagram DMs', plural: true, things: 'DMs', lookIn: 'the Instagram app' },
  con_booking: { name: 'Booking app events', plural: true, things: 'booking events', lookIn: 'the booking app' },
};

/** Each build gets its own copy. */
function connectionWords(): Record<string, ConnectionWords> {
  return JSON.parse(JSON.stringify(CONNECTION_WORDS)) as Record<string, ConnectionWords>;
}

function devices(scenario: Scenario): Device[] {
  const rough = scenario === 'stale';
  const healthy = scenario === 'fresh' || scenario === 'empty';
  return [
    {
      id: 'dev_imac',
      name: 'Studio iMac',
      kind: 'imac',
      purpose: 'Automations',
      state: rough ? 'stale' : 'connected',
      lastCheckAt: rough ? STALE_IMAC_LAST_CHECK : at('10:43'),
      monitoring: 'local',
      metrics: rough
        ? { cpuPct: 91, ramPct: 88, swapPct: 46, measuredAt: STALE_IMAC_LAST_CHECK }
        : { cpuPct: 23, ramPct: 61, swapPct: 4, measuredAt: at('10:43') },
      jobs: [
        { id: 'job_line', name: 'Read studio line', state: rough ? 'queued' : 'running', since: rough ? STALE_IMAC_LAST_CHECK : at('10:43'), note: null },
        {
          id: 'job_mail',
          name: 'Check studio mail',
          state: rough ? 'failed' : 'done',
          since: rough ? STALE_MAIL_LAST_CHECK : at('10:40'),
          note: rough ? `No answer from the mail account since ${formatClock(STALE_MAIL_LAST_CHECK)}.` : null,
        },
        {
          id: 'job_instagram',
          name: 'Check Instagram DMs',
          state: healthy ? 'done' : 'failed',
          since: healthy ? at('10:42') : at('09:58'),
          note: healthy ? null : 'No answer since 9:58 AM.',
        },
      ],
      capabilities: ['Runs the channel readers', 'Reports its own CPU, memory and swap', 'Cannot send messages'],
      integration: 'DEMO',
      mode: 'demo',
    },
    {
      id: 'dev_air',
      name: 'MacBook Air',
      kind: 'macbook-air',
      purpose: 'Builds',
      state: rough ? 'offline' : 'unknown',
      lastCheckAt: rough ? '2026-12-04T18:12' : null,
      monitoring: 'unsupported',
      metrics: null,
      jobs: [],
      capabilities: ['Builds UPLIFT OS', 'Runs no automations'],
      integration: 'DEMO',
      mode: 'demo',
    },
  ];
}

function relationships(scenario: Scenario): Relationship[] {
  const rough = scenario === 'stale';
  const healthy = scenario === 'fresh' || scenario === 'empty';
  const checker = 'Motherboard check (demo)';
  return [
    // In `stale` nothing has confirmed the studio line, so its link to the iMac is assumed, not verified.
    { id: 'rel_line_imac', from: 'con_studio_line', to: 'dev_imac', label: 'read by', verifiedAt: rough ? null : at('10:43'), verifiedBy: rough ? null : checker },
    { id: 'rel_mail_imac', from: 'con_mail', to: 'dev_imac', label: 'read by', verifiedAt: rough ? STALE_MAIL_LAST_CHECK : at('10:40'), verifiedBy: checker },
    { id: 'rel_ig_imac', from: 'con_instagram', to: 'dev_imac', label: 'read by', verifiedAt: healthy ? at('10:42') : at('09:58'), verifiedBy: checker },
    { id: 'rel_booking_mb', from: 'con_booking', to: 'motherboard', label: 'events to', verifiedAt: at('10:41'), verifiedBy: checker },
    { id: 'rel_imac_mb', from: 'dev_imac', to: 'motherboard', label: 'reports to', verifiedAt: rough ? STALE_IMAC_LAST_CHECK : at('10:43'), verifiedBy: checker },
    { id: 'rel_air_mb', from: 'dev_air', to: 'motherboard', label: 'reports to', verifiedAt: null, verifiedBy: null },
  ];
}

/** Evidence that repeats exactly what its Motherboard event says about its source. */
function eventEvidence(deliveries: IntakeDelivery[], id: string, label: string): EvidenceRef {
  const event = deliveries.find((d) => d.id === id);
  if (!event) throw new Error(`Demo proposal evidence points at a missing event: ${id}`);
  const p = event.provenance;
  return { id, from: 'motherboard', kind: event.channel, label, sourceId: p.sourceId, sourceLabel: p.sourceLabel, observedAt: p.observedAt, checkedAt: p.checkedAt, mode: p.mode };
}

/** Evidence that repeats exactly what its Brain record says about its source. */
function recordEvidence(records: BrainRecord[], id: string, label: string): EvidenceRef {
  const record = records.find((r) => r.id === id);
  if (!record) throw new Error(`Demo proposal evidence points at a missing record: ${id}`);
  const p = record.provenance;
  return { id, from: 'brain', kind: record.kind, label, sourceId: p.sourceId, sourceLabel: p.sourceLabel, observedAt: p.observedAt, checkedAt: p.checkedAt, mode: p.mode };
}

/** What UPLIFT AI cannot confirm about the aftercare mail. The draft and the provider both say it. */
const BALM_GAP = 'The mail does not name the balm, so the answer cannot confirm the product.';

/**
 * The reply keeps to its sources: it repeats only what the aftercare sheet says, and because the
 * mail does not name the balm (BALM_GAP) it asks which one she means instead of saying yes to it.
 * Review's waiting proposal and the live draft for the same mail both use this text.
 */
const AFTERCARE_REPLY = {
  title: 'Reply to Ines Park about aftercare',
  nextStep: 'Answer with the aftercare sheet wording, and ask Ines which balm she means.',
  text: 'Hi Ines, our aftercare sheet says to follow the printed aftercare steps you got at the end of your last session. Which balm do you mean? Send us its name and we will check it against the sheet before your visit at 2:00 today.',
  audience: 'Ines Park, by mail',
};

/** What UPLIFT AI cannot confirm about Rae Okafor's 10:38 text. The draft and the provider both say it. */
const LATE_GAP = 'The text does not say when she will arrive, only that she might be 5 minutes late.';

/**
 * Telling Jun that Rae Okafor may be a few minutes late, drafted from her 10:38 text. It waits in
 * Review. Jun's calendar already lists that text under Arrived (the artist calendar shows every
 * arrival linked to a visit), and Review says so; this handoff note itself is not shown there,
 * before or after a decision. Approving, returning or dismissing it records a decision in Brain
 * and changes nothing else. Review's waiting proposal and
 * the live draft for the same text both use this text, so queueing that draft points to it.
 */
const LATE_HANDOFF = {
  title: 'Handoff to Jun: Rae Okafor is running late',
  nextStep: 'Tell Jun the 11:00 may start a few minutes late.',
  text: 'Rae Okafor texted at 10:38 that she is on her way and may be about 5 minutes late for the 11:00 helix piercing.',
  audience: 'Jun, in the studio',
};

/** UPLIFT AI as a drafter, made fresh for each build so no two builds share the object. */
const SCRIPTED_PROVIDER_NAME = 'UPLIFT AI, scripted provider';
function scriptedProvider(): Actor {
  return { id: 'uplift_ai', name: SCRIPTED_PROVIDER_NAME, kind: 'assistant' };
}

/**
 * What UPLIFT AI says is missing about a draft made from this arrival while the connection it came
 * by is not current. The provider says the same (connection-gaps.ts), so the proposal and a fresh
 * draft of the same reply list the same line. Empty while the connection is current.
 */
function connectionGap(connections: Connection[], delivery: IntakeDelivery, kind: DraftKind, now: Stamp): string[] {
  const connection = connections.find((c) => c.id === delivery.connectionId);
  // Only a problem that affects the work is told to the desk (and to UPLIFT AI) as a notice.
  if (!connection || connection.state === 'connected' || connection.affectsWork === null) return [];
  const standing = { connectionId: connection.id, label: connection.label, state: connection.state, lastCheckAt: connection.lastCheckAt };
  const line = itemGapLine(wordsFor(CONNECTION_WORDS, standing), standing, delivery.from.displayName, kind, now);
  return line ? [line] : [];
}

function proposals(records: BrainRecord[], deliveries: IntakeDelivery[], connections: Connection[], now: Stamp): Proposal[] {
  const mail = deliveries.find((d) => d.id === 'evt_mail_park')!;
  // In `stale` the studio-line text never came in, so nothing was drafted from it.
  const text = deliveries.find((d) => d.id === 'evt_text_okafor') ?? null;
  return [
    {
      id: 'prp_aftercare_park',
      title: AFTERCARE_REPLY.title,
      kind: 'reply',
      audience: AFTERCARE_REPLY.audience,
      nextStep: AFTERCARE_REPLY.nextStep,
      text: AFTERCARE_REPLY.text,
      aiText: AFTERCARE_REPLY.text,
      edited: false,
      status: 'queued',
      proposedBy: DEMO_STAFF,
      draftedWith: 'UPLIFT AI, scripted provider',
      sourceEventId: 'evt_mail_park',
      sourceLabel: `${mail.provenance.sourceLabel}, ${formatClock(mail.provenance.observedAt)}`,
      evidence: [
        eventEvidence(deliveries, 'evt_mail_park', 'Mail from Ines Park'),
        recordEvidence(records, 'rule_aftercare', 'Aftercare answers use the aftercare sheet'),
        recordEvidence(records, 'apt_1400_park', 'Ines Park, 2:00 PM, tattoo session 2 of 3'),
      ],
      // In `stale` studio mail has been offline since 9:55, before this was drafted: the draft says so.
      missing: [BALM_GAP, ...connectionGap(connections, mail, 'reply', now)],
      history: [
        { at: at('09:57'), by: scriptedProvider(), action: 'drafted', note: null },
        { at: at('09:58'), by: DEMO_STAFF, action: 'queued', note: null },
      ],
      externalEffects: 'none',
      mode: 'demo',
    },
    ...(text
      ? [
          {
            id: 'prp_handoff_jun',
            title: LATE_HANDOFF.title,
            kind: 'handoff' as const,
            audience: LATE_HANDOFF.audience,
            nextStep: LATE_HANDOFF.nextStep,
            text: LATE_HANDOFF.text,
            aiText: LATE_HANDOFF.text,
            edited: false,
            status: 'queued' as const,
            proposedBy: DEMO_STAFF,
            draftedWith: SCRIPTED_PROVIDER_NAME,
            sourceEventId: text.id,
            sourceLabel: `${text.provenance.sourceLabel}, ${formatClock(text.provenance.observedAt)}`,
            evidence: [
              eventEvidence(deliveries, text.id, 'Text from Rae Okafor'),
              recordEvidence(records, 'psn_okafor', 'Rae Okafor, client record'),
              recordEvidence(records, 'apt_1100_okafor', 'Rae Okafor, 11:00 AM, helix piercing'),
            ],
            missing: [LATE_GAP, ...connectionGap(connections, text, 'handoff', now)],
            history: [
              { at: at('10:40'), by: scriptedProvider(), action: 'drafted' as const, note: null },
              { at: at('10:41'), by: DEMO_STAFF, action: 'queued' as const, note: null },
            ],
            externalEffects: 'none' as const,
            mode: 'demo' as const,
          },
        ]
      : []),
  ];
}

const SCRIPTS: Record<string, BriefScript> = {
  [PHOTO_EVENT_ID]: {
    ruleIds: ['rule_reference_photos'],
    missing: [
      'The message does not say what size or where on the forearm.',
      'No signed consent form is on file for this client.',
      'UPLIFT AI has not looked at the picture itself. Only the caption and where it came from were read.',
    ],
    suggestion: {
      kind: 'reply',
      title: 'Reply to Tomás Vidal about his reference photo',
      // The photo arrives already linked to the 12:30 visit, so the step is to confirm it, not attach it.
      nextStep: 'Confirm the photo is for the 12:30 consult with Mika, and ask Tomás for size and placement.',
      text: 'Thanks Tomás, we have your photo and Mika will have it for your 12:30 consult. Could you tell us roughly what size you want and where on the forearm?',
      audience: 'Tomás Vidal, by text',
      needs: ['person', 'appointment'],
    },
  },
  evt_text_okafor: {
    ruleIds: [],
    missing: [LATE_GAP],
    // The same handoff that waits in Review, so the queued draft and the provider agree.
    suggestion: { kind: 'handoff', ...LATE_HANDOFF, needs: ['person', 'appointment'] },
  },
  evt_mail_park: {
    ruleIds: ['rule_aftercare'],
    missing: [BALM_GAP],
    // The same reply that waits in Review, so the queued draft and the provider agree.
    suggestion: { kind: 'reply', ...AFTERCARE_REPLY, needs: ['person', 'appointment'] },
  },
  evt_dm_lowtide: {
    ruleIds: ['dec_healed_checks'],
    missing: ['With no client record linked, there is no visit history to check.'],
    suggestion: {
      kind: 'reply',
      title: 'Reply to @lowtide.ink about a healed-piercing check',
      nextStep: 'Answer with the studio decision on healed-piercing checks.',
      text: 'Hi! No booking needed for a healed-piercing check — you can come by any time we are open.',
      audience: '@lowtide.ink, by Instagram DM',
      needs: [],
    },
  },
  evt_booking_reyes: {
    ruleIds: [],
    missing: ['Booking requests are handled in the booking app, not here.'],
    suggestion: null,
  },
  apt_1230_vidal: {
    ruleIds: ['rule_consent'],
    missing: ['No signed consent form is on file for this client.'],
    suggestion: null,
  },
  apt_1100_okafor: {
    ruleIds: ['rule_consent'],
    missing: ['No signed consent form is on file for this client.'],
    suggestion: null,
  },
};

/**
 * The studio rules and decisions that apply to a visit request for, or a message about, each
 * booking-page service, by the service's name on the booking page. Brain's decision
 * dec_healed_checks says a healed-piercing check needs no booking, so a request for one, or a
 * message written from its MESSAGE THE STUDIO, is answered with that decision, the way the
 * Instagram DM asking the same thing is (evt_dm_lowtide), and not with "we will confirm it".
 */
const SERVICE_SCRIPTS: Record<string, ServiceScript> = {
  'Healed piercing check': {
    ruleIds: ['dec_healed_checks'],
    noBooking: {
      nextStep: 'Answer with the studio decision on healed-piercing checks.',
      reply: 'No booking is needed for a healed piercing check: you can come by any time we are open.',
    },
  },
};

/** Each build gets its own copy. */
function serviceScripts(): Record<string, ServiceScript> {
  return JSON.parse(JSON.stringify(SERVICE_SCRIPTS)) as Record<string, ServiceScript>;
}

/** Each build gets its own scripts, so a change made through one workspace cannot reach another. */
function scripts(scenario: Scenario): Record<string, BriefScript> {
  const own = JSON.parse(JSON.stringify(SCRIPTS)) as Record<string, BriefScript>;
  // In `stale` the studio-line text never came in, so there is nothing to script about it.
  if (scenario === 'stale') delete own.evt_text_okafor;
  return own;
}

export function buildDataset(scenario: Scenario, now: Stamp = DEMO_NOW): Dataset {
  const empty = scenario === 'empty';
  const records: BrainRecord[] = empty ? knowledge() : [...people(scenario), ...appointments(), ...knowledge(), ...handoffs()];
  const arrived = empty ? [] : deliveries(scenario);
  const links = connections(scenario);
  return {
    scenario,
    now,
    records,
    deliveries: arrived,
    photo: photo(scenario, now),
    photoDeliveries: scenario === 'duplicate' ? 2 : scenario === 'stale' ? 0 : 1,
    photoHeld: scenario === 'stale' ? STALE_PHOTO_HELD : null,
    devices: devices(scenario),
    connections: links,
    relationships: relationships(scenario),
    proposals: empty ? [] : proposals(records, arrived, links, now),
    scripts: scripts(scenario),
    serviceScripts: serviceScripts(),
    connectionWords: connectionWords(),
  };
}
