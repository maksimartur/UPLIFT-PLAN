/**
 * SYSTEM — owner only. Where MOTHERBOARD's full map and monitors live.
 *
 * The map is an outline set in type and rules, not a canvas. Motherboard is the root line;
 * devices hang from it and the connections each device reads hang from the device. The rule
 * to the left of a node is its relationship to the line above it: solid when a check verified
 * it, dashed when nothing has. Every node opens and closes for its detail.
 *
 * Under the map: what came in by channel, every integration with its label, and the Brain
 * layers as counts. Everything here is demo data and the screen says so.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import type { Stamp } from '../../core/time.ts';
import { formatAgo, formatClock, formatShortDay, formatWhen as formatWhenRaw, sameDay } from '../../core/time.ts';
import type { ConnState, Integration } from '../../core/types.ts';
import { STUDIO_SURFACES } from '../../core/studio-surfaces.ts';
import type { AppState } from '../../core/workspace.ts';
import type { Store } from '../../core/store.ts';
import type { Channel, Connection, Device, DeviceJob, IntakeEvent, Relationship, SystemMap } from '../../seams/motherboard.ts';
import { CHANNELS } from '../../seams/motherboard.ts';
import { CHANNEL_PLURAL, eventsByChannel } from '../../core/selectors.ts';
import type { ViewProps } from '../app.tsx';
import { FOCUS, TID } from '../contract.ts';
import { Chevron, DeviceIcon, Mark, STATE_MARK } from '../parts/icons.tsx';
import type { MarkKind } from '../parts/icons.tsx';
import { CHANNEL_NOUN as ONE_AND_MANY, DRAFT_WORD, STATE_WORD, bareClock, countWord, eventLabel, lowerFirst, plural } from '../words.ts';

/* ---------- words ---------- */

/** "10:44 AM", "Dec 4": held together so a line never breaks inside a time or a date. */
function keepTogether(text: string): string {
  return text.replace(/ (AM|PM)\b/g, '\u00a0$1').replace(/\b([A-Z][a-z]{2}) (\d)/g, '$1\u00a0$2');
}

function clock(stamp: Stamp): string {
  return keepTogether(formatClock(stamp));
}

function whenAt(stamp: Stamp, now: Stamp): string {
  return keepTogether(formatWhenRaw(stamp, now));
}

function capitalFirst(text: string): string {
  return text.length > 0 ? text[0]!.toUpperCase() + text.slice(1) : text;
}

/** "a, b and c" */
function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "two", "twelve", "13" — a count inside a sentence. */
function small(n: number): string {
  return countWord(n).toLowerCase();
}

/** What arrives on each channel, inside a sentence: the desk's words (words.ts), with mail uncounted. */
const CHANNEL_NOUN: Record<Channel, string> = {
  text: ONE_AND_MANY.text[1],
  photo: ONE_AND_MANY.photo[1],
  mail: 'mail',
  dm: ONE_AND_MANY.dm[1],
  booking: ONE_AND_MANY.booking[1],
};

/** "texts and photos" — keeps "DMs" in capitals. */
function channelNouns(channels: Channel[]): string {
  return joinWords(channels.map((channel) => CHANNEL_NOUN[channel]));
}

/** "Texts and photos" */
function channelWords(channels: Channel[]): string {
  return capitalFirst(channelNouns(channels));
}

/** "10:44" today, "Dec 4" on another day — the time column of a list. */
function listTime(stamp: Stamp, now: Stamp): string {
  return sameDay(stamp, now) ? bareClock(stamp) : formatShortDay(stamp);
}

function lastChecked(at: Stamp | null, now: Stamp): string {
  return at ? `Last checked ${whenAt(at, now)}.` : 'Never checked.';
}

const PROBLEM_ORDER: ConnState[] = ['stale', 'offline', 'unknown'];

/** "Three of four connections are current. One is stale." */
function conditionSentence(connections: Connection[]): string {
  const n = connections.length;
  if (n === 0) return 'No connections are set up.';
  const current = connections.filter((c) => c.state === 'connected').length;
  if (n === 1) return current === 1 ? 'The one connection is current.' : `The one connection is ${connections[0]!.state}.`;
  if (current === n) return `All ${small(n)} connections are current.`;
  const first = current === 0 ? `None of the ${small(n)} connections are current.` : `${countWord(current)} of ${small(n)} connections ${plural(current, 'is', 'are')} current.`;
  const problems = PROBLEM_ORDER.map((state) => ({ state, count: connections.filter((c) => c.state === state).length }))
    .filter((p) => p.count > 0)
    .map((p) => `${small(p.count)} ${plural(p.count, 'is', 'are')} ${p.state}`);
  return `${first} ${capitalFirst(joinWords(problems))}.`;
}

/** "the MacBook Air has never been checked" */
function deviceStateClause(device: Device, now: Stamp): string {
  const name = `the ${device.name}`;
  const when = device.lastCheckAt ? whenAt(device.lastCheckAt, now) : null;
  switch (device.state) {
    case 'connected':
      return `${name} reports as connected`;
    case 'stale':
      return when ? `${name} is stale, last checked ${when}` : `${name} is stale`;
    case 'offline':
      return when ? `${name} is offline, last checked ${when}` : `${name} is offline`;
    case 'unknown':
      return when ? `${name} has not been confirmed since ${when}` : `${name} has never been checked`;
  }
}

/**
 * "In the demo data, the Studio iMac reports as connected, and the MacBook Air has never been
 * checked." One sentence, so no device state reads as a claim about the studio's real hardware.
 */
function deviceStatesSentence(devices: Device[], now: Stamp): string {
  const clauses = devices.map((device) => deviceStateClause(device, now));
  // A clause can carry its own comma ("stale, last checked 10:02 AM"), so three or more take semicolons.
  const joined = clauses.length <= 2 ? clauses.join(', and ') : `${clauses.slice(0, -1).join('; ')}; and ${clauses[clauses.length - 1]}`;
  return `In the demo data, ${joined}.`;
}

const JOB_WORD: Record<DeviceJob['state'], string> = {
  running: 'Running',
  queued: 'Queued',
  done: 'Done',
  failed: 'Failed',
};

/** Fill says how far along a job is: done is solid, running half, queued empty, failed broken. */
const JOB_MARK: Record<DeviceJob['state'], MarkKind> = {
  running: 'half',
  queued: 'hollow',
  done: 'solid',
  failed: 'dashed',
};

const JOB_ORDER: DeviceJob['state'][] = ['failed', 'running', 'queued', 'done'];

/** "Three jobs: one running, two done." */
function jobsSummary(jobs: DeviceJob[]): string {
  if (jobs.length === 0) return 'No jobs.';
  const parts = JOB_ORDER.map((state) => ({ state, count: jobs.filter((job) => job.state === state).length }))
    .filter((p) => p.count > 0)
    .map((p) => `${small(p.count)} ${p.state}`);
  return `${countWord(jobs.length)} ${plural(jobs.length, 'job', 'jobs')}: ${parts.join(', ')}.`;
}

function jobWhen(job: DeviceJob, now: Stamp): string {
  const when = whenAt(job.since, now);
  switch (job.state) {
    case 'running':
      return `since ${when}`;
    case 'queued':
      return `waiting since ${when}`;
    case 'done':
      return `finished ${when}`;
    case 'failed':
      return `failed at ${when}`;
  }
}

/** Relationship labels from Motherboard, as the start of a sentence. */
function relVerb(label: string): string {
  if (label === 'events to') return 'Sends events to';
  return capitalFirst(label);
}

function nameOf(map: SystemMap, id: string): string {
  if (id === 'motherboard') return 'Motherboard';
  const device = map.devices.find((d) => d.id === id);
  if (device) return `the ${device.name}`;
  const connection = map.connections.find((c) => c.id === id);
  if (connection) return connection.label;
  return id;
}

function relsFrom(map: SystemMap, id: string): Relationship[] {
  return map.relationships.filter((rel) => rel.from === id);
}

/** A node's rule is solid only when every link it stands for has been verified. */
function allVerified(rels: Relationship[]): boolean {
  return rels.length > 0 && rels.every((rel) => rel.verifiedAt !== null);
}

/* ---------- small parts ---------- */

/** CONNECTED is outlined, DEMO is dashed with the hatched mark, BLOCKED is a solid ink box. */
function IntegrationTag({ value, quiet = false }: { value: Integration; quiet?: boolean }): Child {
  return (
    <span class={`sys-tag sys-tag--${value.toLowerCase()}${quiet ? ' sys-tag--quiet' : ''}`} data-testid={TID.integration}>
      {value === 'DEMO' ? <Mark kind="hatched" /> : null}
      {value}
    </span>
  );
}

function StateWord({ state }: { state: ConnState }): Child {
  return (
    <span class="state">
      <Mark kind={STATE_MARK[state]} />
      {STATE_WORD[state]}
    </span>
  );
}

/** The id of a node's open detail, for the toggle's aria-controls. */
function moreId(id: string): string {
  return `sys-more-${id.replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

function Toggle({ id, open, name, strong, store }: { id: string; open: boolean; name: string; strong: boolean; store: Store }): Child {
  return (
    <button
      type="button"
      class={strong ? 'btn sys-toggle' : 'btn sys-toggle sys-toggle--quiet'}
      data-testid={TID.nodeToggle}
      aria-expanded={String(open)}
      aria-controls={open ? moreId(id) : null}
      onClick={() => store.toggle(id, !open)}
    >
      <Chevron open={open} />
      <span>Details</span>
      <span class="vh"> for {name}</span>
    </button>
  );
}

function RelLines({ rels, map, now }: { rels: Relationship[]; map: SystemMap; now: Stamp }): Child {
  if (rels.length === 0) {
    return (
      <p class="sys-rel t-small" key="no-rel">
        Not verified: no link to the line above is on record.
      </p>
    );
  }
  return rels.map((rel) => {
    const verified = rel.verifiedAt !== null;
    const target = nameOf(map, rel.to);
    return (
      <p class={verified ? 'sys-rel t-small' : 'sys-rel sys-rel--unverified t-small'} key={rel.id} data-testid={TID.relationship} data-verified={String(verified)}>
        {verified
          ? `${relVerb(rel.label)} ${target}. Verified ${whenAt(rel.verifiedAt!, now)} by ${rel.verifiedBy ?? 'a check with no name'}.`
          : `Not verified: ${lowerFirst(relVerb(rel.label))} ${target}.`}
      </p>
    );
  });
}

/** A detail heading at the level under its node's name. */
function DetailLabel({ level, text }: { level: number; text: string }): Child {
  return h(`h${Math.min(level, 6)}`, { class: 'sys-detail__label' }, text);
}

/* ---------- the map ---------- */

function DeviceDetail({ device, state }: { device: Device; state: AppState }): Child {
  const now = state.now;
  const metrics = device.metrics;
  return (
    <div class="sys-detail" key="detail">
      <div class="sys-detail__block" data-testid={TID.jobs}>
        <DetailLabel level={4} text="Jobs and queue" />
        {device.jobs.length > 0 ? (
          <ol class="sys-jobs" key="jobs">
            {device.jobs.map((job) => (
              <li class="sys-jobs__row" key={job.id}>
                <span class="sys-jobs__state state">
                  <Mark kind={JOB_MARK[job.state]} />
                  {JOB_WORD[job.state]}
                </span>
                <span class="sys-jobs__what">
                  {job.name}, {jobWhen(job, now)}.{job.note ? ` ${job.note}` : ''}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p class="t-body" key="none">
            No jobs are listed for this device.
          </p>
        )}
      </div>

      <div class="sys-detail__block" data-testid={TID.metrics} data-measured={String(metrics !== null)}>
        <DetailLabel level={4} text="CPU, memory and swap" />
        {metrics ? (
          <div key="measured">
            <dl class="facts sys-metrics">
              <dt>CPU</dt>
              <dd class="t-num">{metrics.cpuPct}%</dd>
              <dt>Memory</dt>
              <dd class="t-num">{metrics.ramPct}%</dd>
              <dt>Swap</dt>
              <dd class="t-num">{metrics.swapPct}%</dd>
              <dt>Measured at</dt>
              <dd>
                {whenAt(metrics.measuredAt, now)}, {keepTogether(formatAgo(metrics.measuredAt, now))}
              </dd>
            </dl>
            <p class="t-small t-quiet">Demo figures from the sample monitor. Nothing was read from the device itself.</p>
          </div>
        ) : (
          <p class="t-body" key="unmeasured">
            {device.monitoring === 'unsupported'
              ? 'Not measured. Local monitoring is not supported on this device.'
              : 'Not measured. The monitor on this device has not reported, so no figures are shown.'}
          </p>
        )}
      </div>

      <div class="sys-detail__block">
        <DetailLabel level={4} text="What it can do" />
        {device.capabilities.length > 0 ? (
          <ul class="sys-list" key="caps">
            {device.capabilities.map((capability) => (
              <li key={capability}>{capability}.</li>
            ))}
          </ul>
        ) : (
          <p class="t-body" key="no-caps">
            No capabilities are recorded.
          </p>
        )}
      </div>
    </div>
  );
}

function ReconnectGuide({ connection }: { connection: Connection }): Child {
  return (
    <div class="sys-guide" key="guide" data-testid={TID.reconnectGuide}>
      <h5 class="sys-guide__title">RECONNECT GUIDE</h5>
      {connection.reconnectGuide.length > 0 ? (
        <ol class="sys-guide__steps" key="steps">
          {connection.reconnectGuide.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      ) : (
        <p class="t-body" key="no-steps">
          No steps are written down for this connection yet.
        </p>
      )}
      <p class="t-body sys-guide__note">This is a guide for a person. UPLIFT OS does not reconnect anything.</p>
    </div>
  );
}

function ConnectionDetail({ connection, state }: { connection: Connection; state: AppState }): Child {
  const arrived = state.events.filter((event) => event.connectionId === connection.id).length;
  return (
    <div class="sys-detail" key="detail">
      <div class="sys-detail__block">
        <DetailLabel level={5} text="What it can do" />
        <p class="t-body">{connection.capability}</p>
        <p class="t-body">
          Set up by {connection.setUpBy} on {formatShortDay(connection.setUpAt)}.{' '}
          {arrived > 0 ? `${countWord(arrived)} ${plural(arrived, 'arrival', 'arrivals')} on the list came through it.` : 'Nothing on the list came through it.'}
        </p>
      </div>
      {connection.state !== 'connected' ? <ReconnectGuide key="guide" connection={connection} /> : null}
    </div>
  );
}

function ConnectionNode({ connection, map, level, props }: { connection: Connection; map: SystemMap; level: 1 | 2; props: ViewProps }): Child {
  const { state, store } = props;
  const id = `connection:${connection.id}`;
  const open = Boolean(state.expanded[id]);
  const problem = connection.state !== 'connected';
  const rels = relsFrom(map, connection.id);
  const lines = [`sys-node`, `sys-node--l${level}`, `sys-node--connection`];
  if (!allVerified(rels)) lines.push('sys-node--unverified');
  if (problem) lines.push('sys-node--problem');
  return (
    <li class="sys-branch" key={connection.id}>
      <div class={lines.join(' ')} data-testid={TID.connection} data-connection-id={connection.id} data-state={connection.state}>
        <div class="sys-node__marks">
          <StateWord state={connection.state} />
        </div>
        <div class="sys-node__main">
          <div class="sys-node__head">
            <h4 class="sys-node__name sys-node__name--connection">{connection.label}</h4>
            <IntegrationTag value={connection.integration} quiet />
          </div>
          <p class="t-body">
            {channelWords(connection.channels)}. {lastChecked(connection.lastCheckAt, state.now)}{' '}
            {connection.lastEventAt ? `Last event ${whenAt(connection.lastEventAt, state.now)}.` : 'No events yet.'}
          </p>
          {problem && connection.affectsWork ? (
            <p class="t-body sys-node__affects" key="affects">
              {connection.affectsWork}
            </p>
          ) : null}
          <RelLines rels={rels} map={map} now={state.now} />
        </div>
        <div class="sys-node__verb">
          <Toggle id={id} open={open} name={connection.label} strong={problem} store={store} />
        </div>
        {/* After its toggle in reading order, so what opens follows the control that opened it. */}
        {open ? (
          <div class="sys-node__more" key="more" id={moreId(id)}>
            <ConnectionDetail connection={connection} state={state} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

function DeviceNode({ device, map, props }: { device: Device; map: SystemMap; props: ViewProps }): Child {
  const { state, store } = props;
  const id = `device:${device.id}`;
  const open = Boolean(state.expanded[id]);
  const problem = device.state !== 'connected';
  const rels = relsFrom(map, device.id);
  const children = map.connections.filter((c) => c.deviceId === device.id);
  const lines = ['sys-node', 'sys-node--l1', 'sys-node--device'];
  if (!allVerified(rels)) lines.push('sys-node--unverified');
  if (problem) lines.push('sys-node--problem');
  return (
    <li class="sys-branch" key={device.id}>
      <div class={lines.join(' ')} data-testid={TID.device} data-device-id={device.id} data-state={device.state}>
        <div class="sys-node__marks">
          <DeviceIcon kind={device.kind} size={40} />
          <StateWord state={device.state} />
        </div>
        <div class="sys-node__main">
          <div class="sys-node__head">
            <h3 class="sys-node__name">{device.name}</h3>
            <IntegrationTag value={device.integration} quiet />
          </div>
          <p class="t-body">
            For {lowerFirst(device.purpose)}. {lastChecked(device.lastCheckAt, state.now)} {jobsSummary(device.jobs)}
          </p>
          <RelLines rels={rels} map={map} now={state.now} />
        </div>
        <div class="sys-node__verb">
          <Toggle id={id} open={open} name={device.name} strong={problem} store={store} />
        </div>
        {open ? (
          <div class="sys-node__more" key="more" id={moreId(id)}>
            <DeviceDetail device={device} state={state} />
          </div>
        ) : null}
      </div>
      {children.length > 0 ? (
        <ol class="sys-nodes sys-nodes--l2" key="children" aria-label={`Connections read by the ${device.name}`}>
          {children.map((connection) => (
            <ConnectionNode key={connection.id} connection={connection} map={map} level={2} props={props} />
          ))}
        </ol>
      ) : null}
    </li>
  );
}

function MapSection({ map, props }: { map: SystemMap; props: ViewProps }): Child {
  const { state } = props;
  const deviceIds = new Set(map.devices.map((d) => d.id));
  const loose = map.connections.filter((c) => c.deviceId === null || !deviceIds.has(c.deviceId));
  const nodeIds = new Set<string>([...map.devices.map((d) => d.id), ...map.connections.map((c) => c.id)]);
  const otherRels = map.relationships.filter((rel) => !nodeIds.has(rel.from));
  const d = map.devices.length;
  const c = map.connections.length;

  return (
    <section class="sys-section sys-map" key="map" data-testid={TID.systemMap} aria-labelledby="sys-map-title">
      <div class="row sys-section__head">
        <div class="row__when" />
        <h2 class="say say--3 row__say" id="sys-map-title">
          The map has {small(d)} {plural(d, 'device', 'devices')} and {small(c)} {plural(c, 'connection', 'connections')}.
        </h2>
        <div class="row__state" />
        <div class="row__detail">
          <p class="t-body">Only the sources listed here are read. UPLIFT OS does not look at personal accounts and does not add a source on its own.</p>
        </div>
      </div>

      <div class="sys-outline">
        <p class="sys-root t-body">
          <b>Motherboard</b>, in this workspace. It keeps every arrival with where it came from. Map as of {clock(map.checkedAt)}.
        </p>

        {map.devices.length > 0 ? (
          <ol class="sys-nodes sys-nodes--l1" key="devices" aria-label="Devices">
            {map.devices.map((device) => (
              <DeviceNode key={device.id} device={device} map={map} props={props} />
            ))}
          </ol>
        ) : (
          <p class="t-body sys-outline__empty" key="no-devices">
            No devices are on the map. A device shows here once the owner sets it up.
          </p>
        )}

        {loose.length > 0 ? (
          <div class="sys-loose" key="loose">
            <h3 class="sys-loose__title">Connections not read by a device</h3>
            <ol class="sys-nodes sys-nodes--l1" aria-label="Connections not read by a device">
              {loose.map((connection) => (
                <ConnectionNode key={connection.id} connection={connection} map={map} level={1} props={props} />
              ))}
            </ol>
          </div>
        ) : null}

        {otherRels.length > 0 ? (
          <div class="sys-loose" key="other-rels">
            <h3 class="sys-loose__title">Other links on record</h3>
            <div class="sys-loose__rels">
              <RelLines rels={otherRels} map={map} now={state.now} />
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ---------- the source of an open draft ---------- */

function FocusedSource({ eventId, map, props }: { eventId: string; map: SystemMap; props: ViewProps }): Child {
  const { state, store } = props;
  const event = state.events.find((e) => e.id === eventId) ?? null;
  const proposal = state.proposals.find((p) => p.sourceEventId === eventId) ?? null;

  if (!event) {
    return (
      <section class="row sys-source" key="source" data-testid={TID.systemEvent} data-event-id={eventId} data-focused="true">
        <div class="row__when" />
        <h2 class="say say--3 row__say">Source of the draft you opened: not on the intake list.</h2>
        <div class="row__state" />
        <div class="row__detail">
          <p class="t-body">
            Event <span class="t-num">{eventId}</span> is not among the arrivals Motherboard has listed. Nothing was changed.
          </p>
        </div>
      </section>
    );
  }

  const prov = event.provenance;
  const connection = map.connections.find((c) => c.id === event.connectionId) ?? null;
  const label = event.channel === 'dm' ? eventLabel(event) : lowerFirst(eventLabel(event));

  return (
    <section class="row sys-source" key="source" data-testid={TID.systemEvent} data-event-id={event.id} data-focused="true">
      <p class="row__when t-body">{whenAt(prov.observedAt, state.now)}</p>
      <h2 class="say say--2 row__say">
        Source of the draft you opened:{' '}
        <a href="#" class="link" onClick={() => void store.openItem(event.id)}>
          {label}
        </a>
        .
      </h2>
      <div class="row__state" />
      <div class="row__detail">
        <p class="t-body sys-source__quote">“{event.summary}”</p>
        <dl class="facts sys-source__facts">
          <dt>Channel</dt>
          <dd>{CHANNEL_PLURAL[event.channel]}</dd>
          <dt>Source</dt>
          <dd>{prov.sourceLabel}</dd>
          <dt>From</dt>
          <dd>
            {event.from.displayName}
            {event.from.handle !== event.from.displayName ? `, ${event.from.handle}` : ''}
            {event.from.personId ? '' : '. Not linked to a client record'}
          </dd>
          <dt>Source ID</dt>
          <dd class="t-num">{prov.sourceId}</dd>
          <dt>Observed</dt>
          <dd>{whenAt(prov.observedAt, state.now)}</dd>
          <dt>Checked</dt>
          <dd>{whenAt(prov.checkedAt, state.now)}</dd>
          <dt>Recorded by</dt>
          <dd>{prov.recordedBy}</dd>
          <dt>Deliveries</dt>
          <dd>{event.deliveries > 1 ? `Delivered ${event.deliveries} times, kept once` : 'Delivered once, kept once'}</dd>
          <dt>Came through</dt>
          <dd class="sys-source__via">
            {connection ? (
              <span key="via">
                {connection.label}, <StateWord state={connection.state} />
                {connection.mode === 'demo' ? ' (demo)' : ''}
                <span class="t-quiet">, {lowerFirst(lastChecked(connection.lastCheckAt, state.now))}</span>
              </span>
            ) : (
              <span key="no-via">{prov.sourceLabel}, which is not a connection on the map.</span>
            )}
          </dd>
          <dt>Data</dt>
          <dd>{prov.mode === 'demo' ? 'Demo' : 'Live'}</dd>
        </dl>
        {proposal ? (
          <p class="t-body" key="draft">
            The draft is{' '}
            <a href="#" class="link" onClick={() => store.openProposal(proposal.id)}>
              {proposal.title}
            </a>
            , {DRAFT_WORD[proposal.status].toLowerCase()}. Proposed by {proposal.proposedBy.name}.
          </p>
        ) : null}
      </div>
      <div class="row__verb">
        {proposal ? (
          <button type="button" class="btn btn--block" key="back" onClick={() => store.openProposal(proposal.id)}>
            Back to draft
          </button>
        ) : null}
      </div>
    </section>
  );
}

/* ---------- intake by channel ---------- */

function FeedRow({ event, props }: { event: IntakeEvent; props: ViewProps }): Child {
  const { state, store } = props;
  const prov = event.provenance;
  const focused = state.systemFocusEventId === event.id;
  const showHandle = event.channel !== 'booking' && event.from.handle !== event.from.displayName;
  return (
    <li class={focused ? 'sys-events__row sys-events__row--focused' : 'sys-events__row'} key={event.id} data-testid={TID.systemEvent} data-event-id={event.id} data-focused={String(focused)}>
      <time class="sys-events__time" datetime={prov.observedAt}>
        {listTime(prov.observedAt, state.now)}
      </time>
      <div class="sys-events__what">
        <p class="t-body">
          <a href="#" class="link" onClick={() => void store.openItem(event.id)}>
            {event.from.displayName}
          </a>
          {showHandle ? `, ${event.from.handle}` : ''}: “{event.summary}”
        </p>
        <p class="t-small t-quiet">
          Source ID <span class="t-num">{prov.sourceId}</span>. Checked {whenAt(prov.checkedAt, state.now)} by {prov.recordedBy}.
          {event.deliveries > 1 ? ` Delivered ${event.deliveries} times, kept once.` : ''}
        </p>
        {focused ? (
          <p class="t-small t-strong" key="focused">
            Source of the draft you opened.
          </p>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Where a channel's events came through: a connection on the map, or a route of its own that is
 * not on the map (the booking page hands what it sends straight to Motherboard).
 */
interface Route {
  /** The connection ID, or the route the events name in its place. */
  key: string;
  label: string;
  /** Null for a route that is not a connection on the map. */
  connection: Connection | null;
  integration: Integration | null;
  /** Newest first. */
  events: IntakeEvent[];
}

/**
 * A channel's events grouped by where each came through: first the connections on the map that
 * read the channel (even with nothing from them), in map order, then any other route, in the
 * order its newest event arrived. Every event is in exactly one group.
 */
function routesFor(channel: Channel, events: IntakeEvent[], map: SystemMap): Route[] {
  const ofConnection = (connection: Connection): Route => ({ key: connection.id, label: connection.label, connection, integration: connection.integration, events: [] });
  const routes = map.connections.filter((c) => c.channels.includes(channel)).map(ofConnection);
  for (const event of events) {
    let route = routes.find((r) => r.key === event.connectionId);
    if (!route) {
      const connection = map.connections.find((c) => c.id === event.connectionId) ?? null;
      route = connection
        ? ofConnection(connection)
        : { key: event.connectionId, label: event.provenance.sourceLabel, connection: null, integration: event.provenance.mode === 'demo' ? 'DEMO' : null, events: [] };
      routes.push(route);
    }
    route.events.push(event);
  }
  return routes;
}

/** "One arrival." — how many of a channel's events came through one route. */
function routeCount(n: number): string {
  return n === 0 ? 'Nothing today.' : `${countWord(n)} ${plural(n, 'arrival', 'arrivals')}.`;
}

/** "Through Studio line, ■ Connected DEMO." — the state of a connection, with its label beside it. */
function RouteLine({ route, count }: { route: Route; count: boolean }): Child {
  return (
    <p class="t-small t-quiet sys-feed__via">
      Through {route.label}
      {route.connection ? (
        <span key="state">
          , <StateWord state={route.connection.state} />
        </span>
      ) : null}
      {route.integration ? (
        <span class="sys-feed__tag" key="tag">
          {' '}
          <IntegrationTag value={route.integration} quiet />
        </span>
      ) : null}
      .{count ? <span key="count"> {routeCount(route.events.length)}</span> : null}
    </p>
  );
}

function Feed({ channel, map, props }: { channel: Channel; map: SystemMap; props: ViewProps }): Child {
  const { state } = props;
  const events = eventsByChannel(state.events, channel);
  const routes = routesFor(channel, events, map);
  // With more than one route each says how many came through it; the counts add up to the heading's.
  const several = routes.length > 1 && events.length > 0;
  // A plain group under its heading, not a landmark: five more regions would only add noise.
  return (
    <div class="sys-feed" key={channel} data-testid={TID.channelFeed} data-channel={channel}>
      <h3 class="sys-feed__name">
        {CHANNEL_PLURAL[channel]}
        <span class="sys-feed__count t-num">
          <span class="vh">, </span>
          {events.length}
        </span>
      </h3>
      <div class="sys-feed__body">
        {routes.length === 0 ? (
          <p class="t-small t-quiet sys-feed__via" key="no-via">
            No connection reads this channel.
          </p>
        ) : null}
        {routes.map((route) => (
          <div class="sys-feed__route" key={route.key} data-route={route.key} data-count={String(route.events.length)}>
            <RouteLine route={route} count={several} />
            {route.events.length > 0 ? (
              <ol class="sys-events" key="events" aria-label={several ? `${CHANNEL_PLURAL[channel]} through ${route.label}, newest first` : `${CHANNEL_PLURAL[channel]}, newest first`}>
                {route.events.map((event) => (
                  <FeedRow key={event.id} event={event} props={props} />
                ))}
              </ol>
            ) : null}
          </div>
        ))}
        {events.length === 0 ? (
          <p class="t-body" key="none" data-testid={TID.empty}>
            Nothing today.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function IntakeSection({ map, props }: { map: SystemMap; props: ViewProps }): Child {
  const n = props.state.events.length;
  return (
    <section class="sys-section sys-intake" key="intake" aria-labelledby="sys-intake-title">
      <div class="row sys-section__head">
        <div class="row__when" />
        <h2 class="say say--3 row__say" id="sys-intake-title">
          {n > 0 ? `${countWord(n)} ${plural(n, 'arrival', 'arrivals')}, by channel.` : 'Nothing has arrived on any channel.'}
        </h2>
        <div class="row__state" />
        <div class="row__detail">
          {n > 0 ? (
            <p class="t-body" key="some">
              Texts, photos, mail, DMs and booking events, newest first. Each keeps its source ID, when it was checked and what recorded it. One row per source ID, however
              many times it was delivered.
            </p>
          ) : (
            <p class="t-body" key="none">
              Texts and photos to the studio line, studio mail, Instagram DMs and booking events show here by channel as they come in, each with its source ID.
            </p>
          )}
        </div>
      </div>
      <div class="sys-feeds">
        {CHANNELS.map((channel) => (
          <Feed key={channel} channel={channel} map={map} props={props} />
        ))}
      </div>
    </section>
  );
}

/* ---------- integrations ---------- */

interface IntegrationRow {
  key: string;
  value: Integration;
  name: string;
  words: string;
}

function integrationRows(map: SystemMap, state: AppState): IntegrationRow[] {
  const rows: IntegrationRow[] = [];
  for (const connection of map.connections) {
    rows.push({ key: connection.id, value: connection.integration, name: connection.label, words: `Connection for ${channelNouns(connection.channels)}.` });
  }
  for (const device of map.devices) {
    rows.push({ key: device.id, value: device.integration, name: device.name, words: `Device for ${lowerFirst(device.purpose)}.` });
  }
  const provider = state.provider;
  rows.push({
    key: 'uplift-ai',
    value: provider ? provider.integration : 'DEMO',
    name: 'UPLIFT AI',
    words: provider ? `${provider.label}, ${provider.status} at ${clock(provider.checkedAt)}. ${provider.note}` : 'Provider state has not loaded yet.',
  });
  rows.push({ key: 'brain', value: 'DEMO', name: 'Brain', words: 'Studio records, rules, decisions and handoffs. The records in this preview are samples.' });
  // The studio's surfaces and the live services they stand in for: the same rows, labels and
  // words as the handoff page's Integrations table (src/core/studio-surfaces.ts).
  rows.push(...STUDIO_SURFACES);
  rows.push({
    key: 'outbound',
    value: 'BLOCKED',
    name: 'Outbound',
    words: `Sending, charging, rescheduling, restarting and reconnecting are not built. Attempts this session: ${state.outboundAttempts}.`,
  });
  return rows;
}

function IntegrationsSection({ map, props }: { map: SystemMap; props: ViewProps }): Child {
  const rows = integrationRows(map, props.state);
  const live = rows.filter((row) => row.value === 'CONNECTED').length;
  return (
    <section class="sys-section sys-integrations" key="integrations" aria-labelledby="sys-int-title">
      <div class="row sys-section__head">
        <div class="row__when" />
        <h2 class="say say--3 row__say" id="sys-int-title">
          {live === 0 ? 'Nothing is CONNECTED in this build.' : `${countWord(live)} of ${small(rows.length)} integrations ${plural(live, 'is', 'are')} CONNECTED.`}
        </h2>
        <div class="row__state" />
        <div class="row__detail">
          <p class="t-body">CONNECTED would mean a live service. DEMO means sample data stands in for it. BLOCKED means it is not built or not connected, and nothing is read from it or sent to it.</p>
        </div>
      </div>
      <ul class="sys-int" aria-label="Integrations">
        {rows.map((row) => (
          <li class="sys-int__row" key={row.key} data-integration={row.key}>
            <span class="sys-int__label">
              <IntegrationTag value={row.value} />
            </span>
            <p class="sys-int__what t-body">
              <b>{row.name}</b>. {row.words}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Brain layers ---------- */

function BrainSection({ state }: { state: AppState }): Child {
  const stats = state.brainStats;
  if (!stats) {
    return (
      <section class="sys-section sys-brain" key="brain" data-testid={TID.brainLayers} aria-labelledby="sys-brain-title">
        <div class="row sys-section__head">
          <div class="row__when" />
          <h2 class="say say--3 row__say" id="sys-brain-title">
            Brain counts have not loaded.
          </h2>
        </div>
      </section>
    );
  }
  const general = stats.generalRecords;
  const owner = stats.ownerFinancialRecords;
  const dupes = stats.possibleDuplicates;
  return (
    <section class="sys-section sys-brain" key="brain" data-testid={TID.brainLayers} aria-labelledby="sys-brain-title">
      <div class="row sys-section__head">
        <div class="row__when" />
        <h2 class="say say--3 row__say" id="sys-brain-title">
          Brain holds {small(general)} general {plural(general, 'record', 'records')}.
        </h2>
        <div class="row__state" />
        <div class="row__detail">
          <p class="t-body">Counted at {clock(stats.checkedAt)}. {stats.mode === 'demo' ? 'Demo records.' : ''}</p>
        </div>
      </div>
      <dl class="sys-layers">
        <div class="sys-layers__row">
          <dt>General layer</dt>
          <dd>
            <b class="t-num">{general}</b> {plural(general, 'record', 'records')}. Studio records, rules, decisions and handoffs. Staff and UPLIFT AI read from this layer.
          </dd>
        </div>
        <div class="sys-layers__row">
          <dt>Owner financial</dt>
          <dd>
            <b class="t-num">{owner}</b> {plural(owner, 'record', 'records')}, shown as a count only. {plural(owner, 'Its', 'Their')} content is kept out of the general layer and out of UPLIFT AI answers.
          </dd>
        </div>
        <div class="sys-layers__row">
          <dt>Possible duplicates</dt>
          <dd>
            <b class="t-num">{dupes}</b>. Shown, never merged. A person decides whether two records are the same client.
          </dd>
        </div>
      </dl>
    </section>
  );
}

/* ---------- the heading ---------- */

function Head({ map, state }: { map: SystemMap; state: AppState }): Child {
  return (
    <section class="row sys-head" key="head">
      <p class="row__when t-body">as of {clock(map.checkedAt)}</p>
      <h1 class="say say--1 row__say" tabindex="-1" data-focus={FOCUS.viewHeading}>
        <span class="vh">System. </span>
        {conditionSentence(map.connections)}
      </h1>
      <p class="row__state state state--quiet">
        <Mark kind="hatched" />
        Demo
      </p>
      <div class="row__detail">
        <p class="t-body">Demo data. No device or service was contacted, and nothing on this screen was measured from real hardware.</p>
        {map.devices.length > 0 ? (
          <p class="t-body sys-head__devices" key="devices">
            {deviceStatesSentence(map.devices, state.now)}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function SystemView(props: ViewProps): Child {
  const { state } = props;
  const map = state.system;

  if (!map) {
    return (
      <div class="sheet sheet--system">
        <h1 class="say say--4 sys-loading" tabindex="-1" data-focus={FOCUS.viewHeading}>
          Loading the map.
        </h1>
      </div>
    );
  }

  return (
    <div class="sheet sheet--system">
      <Head map={map} state={state} />
      {state.systemFocusEventId ? <FocusedSource eventId={state.systemFocusEventId} map={map} props={props} /> : null}
      <MapSection map={map} props={props} />
      <IntakeSection map={map} props={props} />
      <IntegrationsSection map={map} props={props} />
      <BrainSection state={state} />
      <p class="sheet__foot t-small t-quiet" key="foot">
        Demo data. This screen reads the sample Motherboard and Brain. It reconnects, restarts and sends nothing.
      </p>
    </div>
  );
}
