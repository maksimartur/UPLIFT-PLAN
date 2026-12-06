/**
 * How UPLIFT OS fits together: four surfaces on top, the three internals underneath, and the
 * outbound path that does not exist in this build. Drawn as one SVG so it scales as a unit.
 *
 * The drawing is DIAGRAM_WIDTH units wide. The boxes keep a 20-unit margin on the left; on the
 * right and along the top there are channels for the two edges that go around the others
 * (Motherboard to the artist calendar, and Brain to the booking page, which climbs between the
 * artist calendar and the front desk), so neither crosses a box, a label or another edge.
 */
import { h } from '../core/vdom.ts';
import type { Child } from '../core/vdom.ts';
// One sentence each, also in the artist calendar's and the booking page's rows in SYSTEM and the Integrations table.
import { ARTIST_ARRIVALS, BOOKING_BUSY_TIMES } from '../core/studio-surfaces.ts';

interface BoxProps {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  lines: string[];
  tag?: string;
  dashed?: boolean;
  heavy?: boolean;
}

function Box({ x, y, w, h: height, title, lines, tag, dashed, heavy }: BoxProps): Child {
  return (
    <g class="dg__box">
      <rect x={String(x)} y={String(y)} width={String(w)} height={String(height)} fill="#ffffff" stroke="#000000" stroke-width={heavy ? '3' : '2'} stroke-dasharray={dashed ? '7 6' : null} />
      <text x={String(x + 16)} y={String(y + 30)} class="dg__title">
        {title}
      </text>
      {tag ? (
        <g key="tag">
          <rect
            x={String(x + w - 16 - tag.length * 9.6 - 14)}
            y={String(y + 12)}
            width={String(tag.length * 9.6 + 14)}
            height="24"
            fill={tag === 'BLOCKED' ? '#000000' : '#ffffff'}
            stroke="#000000"
            stroke-width="1.5"
            stroke-dasharray={tag === 'DEMO' ? '4 3' : null}
          />
          <text x={String(x + w - 16 - 7)} y={String(y + 29)} text-anchor="end" class={tag === 'BLOCKED' ? 'dg__tag dg__tag--blocked' : 'dg__tag'}>
            {tag}
          </text>
        </g>
      ) : null}
      {lines.map((line, i) => (
        <text key={String(i)} x={String(x + 16)} y={String(y + 56 + i * 22)} class="dg__line">
          {line}
        </text>
      ))}
    </g>
  );
}

interface EdgeProps {
  d: string;
  label: string;
  lx: number;
  ly: number;
  anchor?: 'start' | 'middle' | 'end';
  both?: boolean;
  dashed?: boolean;
  /** Names the edge for the browser tests. */
  name?: string;
}

function Edge({ d, label, lx, ly, anchor = 'middle', both, dashed, name }: EdgeProps): Child {
  return (
    <g class="dg__edge" data-edge={name ?? null}>
      <path d={d} fill="none" stroke="#000000" stroke-width="2" stroke-dasharray={dashed ? '6 6' : null} marker-end="url(#dg-arrow)" marker-start={both ? 'url(#dg-arrow-start)' : null} />
      <text x={String(lx)} y={String(ly)} text-anchor={anchor} class="dg__label">
        {label}
      </text>
    </g>
  );
}

/**
 * The diagram in words, shown as text under the diagram (the figure's caption), so the
 * relationships can be read on a phone without scrolling sideways. The SVG is named by its title
 * and has no description of its own: a screen reader reads this caption once, in reading order,
 * after the image.
 */
export const DIAGRAM_WORDS =
  'Four surfaces: artist calendar, front desk, booking page and website. They sit on three internals: Brain holds records, rules, decisions and handoffs; UPLIFT AI answers with sources and ' +
  'drafts for Review; Motherboard holds connections, devices and intake events. The booking page sends visit requests and messages into Motherboard, and each reaches the front desk as a booking event. ' +
  `${BOOKING_BUSY_TIMES} The front desk reads intake from Motherboard ` +
  `and records from Brain, and asks UPLIFT AI. The artist calendar reads its day from Brain and writes notes to it. ${ARTIST_ARRIVALS} UPLIFT AI reads Brain without the owner financial layer and ` +
  'reads Motherboard. The outbound path for sending, charging, rescheduling, restarting and reconnecting is blocked and not built.';

/** The drawing's width in SVG units (its viewBox). handoff.css never draws it narrower than 0.68 of this. */
const DIAGRAM_WIDTH = 1224;

export function Diagram(): Child {
  return (
    <svg class="dg" viewBox={`0 -78 ${DIAGRAM_WIDTH} 728`} role="img">
      {/* The name comes from this first-child <title> alone. With aria-labelledby pointing at it as
          well, Chrome names the image from the reference and then uses the <title> again as its
          description, so the name would be read twice. */}
      <title>How UPLIFT OS fits together</title>
      <defs>
        <marker id="dg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#000000" />
        </marker>
        <marker id="dg-arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="9" markerHeight="9" orient="auto">
          <path d="M10,0 L0,5 L10,10 z" fill="#000000" />
        </marker>
      </defs>

      <Box x={20} y={20} w={260} h={96} title="Artist calendar" lines={['One artist’s day, arrivals,', 'handoffs, notes to the desk']} tag="DEMO" />
      <Box x={320} y={20} w={260} h={96} title="Front desk" heavy lines={['Today, Calendar, Inbox, Review', 'System for the owner only']} tag="DEMO" />
      <Box x={620} y={20} w={260} h={96} title="Booking page" lines={['Prepaid cards, requests,', 'messages to the studio']} tag="DEMO" />
      <Box x={920} y={20} w={260} h={96} title="Website" lines={['Services, artists, hours,', 'aftercare, Book a visit']} tag="DEMO" />

      <Box
        x={20}
        y={270}
        w={360}
        h={160}
        title="Brain"
        lines={['Records, rules, decisions, handoffs', 'Identity, source and time on each', 'No silent merges', 'Owner financial layer kept apart']}
        tag="DEMO"
      />
      <Box
        x={420}
        y={270}
        w={360}
        h={160}
        title="UPLIFT AI"
        lines={['Answers beside the item, with sources', 'Says what is missing', 'Drafts go to Review, never out', 'Provider: ready, busy, unavailable']}
        tag="DEMO"
      />
      <Box
        x={820}
        y={270}
        w={360}
        h={160}
        title="Motherboard"
        lines={['Connections, devices, capability', 'Intake events with provenance', 'Deduplicated by source ID', 'Full map in owner-only System']}
        tag="DEMO"
      />

      <Box x={420} y={540} w={360} h={90} title="Outbound" dashed lines={['Send, charge, reschedule, restart,', 'reconnect: not built']} tag="BLOCKED" />

      <Edge d="M150,116 L150,268" both label="day, notes" lx={162} ly={236} anchor="start" />
      {/* Straight down, so the booking page's busy times can climb between the artist calendar and the front desk. */}
      <Edge d="M350,116 L350,268" both label="records," lx={362} ly={168} anchor="start" />
      <text x="362" y="188" class="dg__label">
        check-ins,
      </text>
      <text x="362" y="208" class="dg__label">
        decisions
      </text>
      <Edge d="M470,116 L560,268" both label="questions," lx={548} ly={178} anchor="start" />
      <text x="548" y="198" class="dg__label">
        sourced answers
      </text>
      <Edge d="M860,268 L570,116" label="intake" lx={742} ly={186} anchor="start" />
      <Edge d="M790,116 L930,268" label="requests, messages" lx={880} ly={176} anchor="start" />
      <Edge d="M1010,20 L1010,-2 L790,-2 L790,18" label="Book a visit" lx={900} ly={-10} anchor="middle" />
      {/* Around the right side and over the top, clear of every box, edge and label. */}
      <Edge d="M1180,300 L1202,300 L1202,-64 L120,-64 L120,18" label="arrivals, read only" lx={132} ly={2} anchor="start" name="motherboard-artist" />
      {/* Up between the artist calendar and the front desk, over the front desk, and down into the booking page. One way: read only. */}
      <Edge d="M300,270 L300,-24 L650,-24 L650,18" label="busy times, read only" lx={475} ly={-34} anchor="middle" name="brain-booking" />
      <Edge d="M380,350 L418,350" label="" lx={0} ly={0} />
      <Edge d="M820,350 L782,350" label="" lx={0} ly={0} />
      <text x="400" y="466" text-anchor="middle" class="dg__label">
        evidence, without the
      </text>
      <text x="400" y="486" text-anchor="middle" class="dg__label">
        owner financial layer
      </text>
      <text x="800" y="466" text-anchor="middle" class="dg__label">
        events, read only
      </text>
      <path d="M600,430 L600,538" fill="none" stroke="#000000" stroke-width="2" stroke-dasharray="6 6" />
      <g class="dg__never">
        <line x1="588" y1="472" x2="612" y2="496" stroke="#000000" stroke-width="3" />
        <line x1="612" y1="472" x2="588" y2="496" stroke="#000000" stroke-width="3" />
      </g>
      <text x="622" y="490" class="dg__label">
        never called
      </text>
    </svg>
  );
}
