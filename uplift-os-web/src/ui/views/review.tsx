/**
 * Review — where a person decides what happens to a draft.
 *
 * The queue is a sheet of statements, longest wait first. An open draft shows who proposed
 * it and where it came from beside the text itself, and three verbs: approve, return, dismiss.
 * None of them reaches outside UPLIFT OS: this build has no way to send anything.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatClock, formatWhen } from '../../core/time.ts';
import type { EvidenceRef } from '../../core/types.ts';
import type { AppState, Proposal, ProposalStep } from '../../core/workspace.ts';
import { closedProposals, lastQueuedAt, openProposal, queuedProposals, returnedToViewer } from '../../core/selectors.ts';
import type { ViewProps } from '../app.tsx';
import { FOCUS, TID } from '../contract.ts';
import { EvidenceDetail, sourceWords } from '../parts/answer.tsx';
import { Chevron, Mark } from '../parts/icons.tsx';
import { CHANNEL_WORD, DRAFT_MARK, DRAFT_WORD, bareClock, countWord, eventLabel, lowerFirst, plural } from '../words.ts';

const EXCERPT = 150;

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= EXCERPT) return flat;
  const cut = flat.slice(0, EXCERPT);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 80))}…`;
}

/** "drafted with UPLIFT AI and edited" / "written at the desk" */
function howWritten(proposal: Proposal): string {
  if (!proposal.draftedWith) return 'written at the desk';
  return proposal.edited ? 'drafted with UPLIFT AI and edited by hand' : 'drafted with UPLIFT AI';
}

function lastStep(proposal: Proposal): ProposalStep | null {
  return proposal.history[proposal.history.length - 1] ?? null;
}

/** A handoff in Review is a record in UPLIFT OS; it never reaches the artist, whatever is decided. */
const HANDOFF_STAYS = 'The artist calendar does not show it';

/**
 * What the artist's calendar shows about a handoff in Review, said truthfully, while it waits
 * (`decide`) and once it is decided (`outcome`). The draft never reaches the artist, whatever is
 * decided. But the artist calendar lists every arrival linked to a visit under Arrived, so when
 * the draft was made from one, the artist already sees that arrival, and the words say so:
 * "Jun’s calendar shows Rae’s 10:38 text under Arrived."
 */
function handoffShown(proposal: Proposal, state: AppState): { decide: string; outcome: string } {
  const event = proposal.sourceEventId ? state.events.find((e) => e.id === proposal.sourceEventId) : undefined;
  const visit = event ? state.visits.find((v) => event.linkedRecordIds.includes(v.id)) : undefined;
  if (!event || !visit) {
    return { decide: `${HANDOFF_STAYS}, before or after you decide.`, outcome: `${HANDOFF_STAYS}. It shows only handoff notes already given.` };
  }
  const who = event.from.displayName.split(' ')[0] || event.from.displayName;
  const what = event.channel === 'dm' ? 'DM' : CHANNEL_WORD[event.channel].toLowerCase();
  const shows = `${visit.withStaff}’s calendar shows ${who}’s ${bareClock(event.provenance.observedAt)} ${what} under Arrived`;
  return {
    decide: `${shows}. This handoff note is not shown there, before or after you decide.`,
    outcome: `${shows}. This handoff note is not shown there. Only handoff notes already given are.`,
  };
}

/** One sentence for where a draft stands. */
function standing(proposal: Proposal): string {
  const step = lastStep(proposal);
  const at = step ? formatClock(step.at) : '';
  const by = step ? step.by.name : '';
  switch (proposal.status) {
    case 'queued':
      return `In review since ${formatClock(lastQueuedAt(proposal))}`;
    case 'approved':
      return `Approved at ${at} by ${by}`;
    case 'returned':
      return `Returned to ${proposal.proposedBy.name} at ${at} by ${by}`;
    case 'dismissed':
      return `Dismissed at ${at} by ${by}`;
    case 'draft':
      return 'Draft';
  }
}

const STEP_WORD: Record<ProposalStep['action'], string> = {
  drafted: 'Drafted by',
  edited: 'Edited by',
  queued: 'Queued for review by',
  approved: 'Approved by',
  returned: 'Returned by',
  dismissed: 'Dismissed by',
};

/* ---------- the queue ---------- */

function QueueRow({ proposal, first, props }: { proposal: Proposal; first: boolean; props: ViewProps }): Child {
  const { store } = props;
  const open = () => store.openProposal(proposal.id);
  return (
    <section class="row row--draft" key={proposal.id} data-testid={TID.proposalRow} data-proposal-id={proposal.id} data-status={proposal.status}>
      <p class="row__when t-body">since {bareClock(lastQueuedAt(proposal))}</p>
      <h2 class="say say--3 row__say">
        <a href="#" class="link" onClick={open}>
          {proposal.title}
        </a>
      </h2>
      <p class="row__state state">
        <Mark kind={DRAFT_MARK[proposal.status]} />
        {DRAFT_WORD[proposal.status]}
      </p>
      <div class="row__detail">
        <p class="t-body">
          Proposed by {proposal.proposedBy.name}, {howWritten(proposal)}. From {lowerFirst(proposal.sourceLabel)}.
        </p>
        <p class="t-body t-quiet review__excerpt">“{excerpt(proposal.text)}”</p>
      </div>
      <div class="row__verb">
        <button type="button" class={first ? 'btn btn--primary btn--block' : 'btn btn--block'} onClick={open}>
          Open
        </button>
      </div>
    </section>
  );
}

function ReturnedRow({ proposal, props }: { proposal: Proposal; props: ViewProps }): Child {
  const { store } = props;
  const step = lastStep(proposal);
  const open = () => store.openProposal(proposal.id);
  return (
    <section class="row row--draft" key={proposal.id} data-testid={TID.proposalRow} data-proposal-id={proposal.id} data-status={proposal.status}>
      <p class="row__when t-body">{step ? `back at ${bareClock(step.at)}` : ''}</p>
      <h2 class="say say--3 row__say">
        <a href="#" class="link" onClick={open}>
          {proposal.title}
        </a>{' '}
        came back to you.
      </h2>
      <p class="row__state state">
        <Mark kind={DRAFT_MARK[proposal.status]} />
        {DRAFT_WORD[proposal.status]}
      </p>
      <div class="row__detail">
        <p class="t-body">
          {step ? `${step.by.name} returned it` : 'It was returned'}
          {step?.note ? `: “${step.note}”` : ' without a note.'}
        </p>
      </div>
      <div class="row__verb">
        <button type="button" class="btn btn--block" onClick={open}>
          Edit
        </button>
      </div>
    </section>
  );
}

function Queue(props: ViewProps): Child {
  const { state, store } = props;
  const queued = queuedProposals(state);
  const returned = returnedToViewer(state);
  const closed = closedProposals(state);
  const n = queued.length;

  return (
    <div class="sheet sheet--review" key="queue">
      <section class="row row--lead">
        <div class="row__when" />
        <h1 class="say say--1 row__say" tabindex="-1" data-focus={FOCUS.viewHeading}>
          {n > 0 ? `${countWord(n)} ${plural(n, 'draft', 'drafts')} ${plural(n, 'needs', 'need')} approval.` : 'Nothing needs approval.'}
        </h1>
        <div class="row__state" />
        <div class="row__detail">
          <p class="t-body" data-testid={TID.noEffect}>
            Nothing is sent from Review. A decision is kept in Brain with your name and the time.
          </p>
          {n === 0 ? (
            <p class="t-body" key="empty" data-testid={TID.empty}>
              Drafts show here when someone queues one from an arrival or a visit.
            </p>
          ) : null}
        </div>
      </section>

      {queued.map((proposal, index) => (
        <QueueRow key={proposal.id} proposal={proposal} first={index === 0} props={props} />
      ))}

      {returned.map((proposal) => (
        <ReturnedRow key={proposal.id} proposal={proposal} props={props} />
      ))}

      {closed.length > 0 ? (
        <section class="row row--closed" key="closed">
          <div class="row__when" />
          <h2 class="say say--4 row__say">Decided today</h2>
          <div class="row__state" />
          <div class="row__detail">
            <ol class="times">
              {closed.map((proposal) => {
                const step = lastStep(proposal);
                return (
                  <li class="times__row" key={proposal.id} data-testid={TID.proposalRow} data-proposal-id={proposal.id} data-status={proposal.status}>
                    <span class="times__lead">
                      <Mark kind={DRAFT_MARK[proposal.status]} />
                    </span>
                    <span class="times__time">{step ? bareClock(step.at) : ''}</span>
                    <span class="times__what">
                      {DRAFT_WORD[proposal.status]}:{' '}
                      <a href="#" class="link" onClick={() => store.openProposal(proposal.id)}>
                        {proposal.title}
                      </a>
                      {step ? `, by ${step.by.name}` : ''}. Nothing was sent.
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      ) : null}

      <p class="sheet__foot t-small t-quiet">Demo data. Approving, returning or dismissing changes nothing outside UPLIFT OS.</p>
    </div>
  );
}

/* ---------- one draft, open ---------- */

function EvidenceLine({ evidence, proposal, props }: { evidence: EvidenceRef; proposal: Proposal; props: ViewProps }): Child {
  const { state, store } = props;
  const id = `source:${proposal.id}:${evidence.id}`;
  const open = Boolean(state.expanded[id]);
  return (
    <li class="brief__line" key={evidence.id}>
      <Mark kind="solid" />
      <div class="brief__text">
        <span>{evidence.label}. </span>
        <span class="t-quiet brief__source">
          Source:{' '}
          <button type="button" class="link link--fine" data-testid={TID.source} data-evidence-id={evidence.id} aria-expanded={String(open)} onClick={() => store.toggle(id)}>
            {sourceWords(evidence, state)}
          </button>
        </span>
        {open ? <EvidenceDetail key="detail" evidence={evidence} state={state} /> : null}
      </div>
    </li>
  );
}

function CameFrom({ proposal, props }: { proposal: Proposal; props: ViewProps }): Child {
  const { state, store } = props;
  const eventId = proposal.sourceEventId;
  const event = eventId ? (state.events.find((e) => e.id === eventId) ?? null) : null;
  const sourceRef = eventId ? (proposal.evidence.find((e) => e.id === eventId) ?? null) : null;
  const owner = state.role === 'owner';

  return (
    <section class="review__source" aria-label="Where it came from">
      <dl class="brief">
        <dt class="brief__label">Came from</dt>
        <dd class="brief__lines" data-testid={TID.proposalSource}>
          <p class="brief__line brief__line--plain">
            {proposal.sourceLabel}.{' '}
            {sourceRef ? <span class="t-num">Source ID {sourceRef.sourceId}. </span> : null}
            {event ? (
              <a href="#" class="link" key="open" onClick={() => void store.openItem(event.id, 'review')}>
                {eventLabel(event)}
              </a>
            ) : null}
            {eventId ? null : <span key="none">No arrival is attached to it.</span>}
          </p>
          {owner && eventId ? (
            <div class="review__inspect" key="inspect">
              <button type="button" class="btn" data-testid={TID.inspectSource} onClick={() => store.inspectSource(proposal.id)}>
                Inspect source
              </button>
              <p class="t-small">Owner only. Opens this source in System.</p>
            </div>
          ) : null}
        </dd>

        <dt class="brief__label">On record</dt>
        <dd class="brief__lines">
          {proposal.evidence.length === 0 ? (
            <p class="brief__line brief__line--plain t-quiet">No record is attached.</p>
          ) : (
            <ul>
              {proposal.evidence.map((evidence) => (
                <EvidenceLine key={evidence.id} evidence={evidence} proposal={proposal} props={props} />
              ))}
            </ul>
          )}
        </dd>

        <dt class="brief__label">Missing</dt>
        <dd class="brief__lines">
          {proposal.missing.length === 0 ? (
            <p class="brief__line brief__line--plain t-quiet">Nothing was marked missing.</p>
          ) : (
            <ul>
              {proposal.missing.map((text, index) => (
                <li class="brief__line" key={index}>
                  <Mark kind="dashed" />
                  <div class="brief__text">{text}</div>
                </li>
              ))}
            </ul>
          )}
        </dd>

        <dt class="brief__label">History</dt>
        <dd class="brief__lines">
          <ol class="times review__history">
            {proposal.history.map((step, index) => (
              <li class="times__row" key={index}>
                <span class="times__lead" />
                <span class="times__time">{bareClock(step.at)}</span>
                <span class="times__what">
                  {STEP_WORD[step.action]} {step.by.name}
                  {step.note ? `: “${step.note}”` : '.'}
                </span>
              </li>
            ))}
          </ol>
        </dd>
      </dl>
    </section>
  );
}

function DraftText({ proposal, props }: { proposal: Proposal; props: ViewProps }): Child {
  const { state, store } = props;
  const toggleId = `first:${proposal.id}`;
  const showFirst = Boolean(state.expanded[toggleId]);
  const settled = proposal.status === 'approved';
  return (
    <div class="review__draft">
      <p class={settled ? 'review__text review__text--settled' : 'review__text'}>{proposal.text}</p>
      {proposal.edited && proposal.aiText ? (
        <div class="review__first" key="first">
          <button type="button" class="link link--fine review__toggle" aria-expanded={String(showFirst)} onClick={() => store.toggle(toggleId)}>
            <Chevron open={showFirst} />
            What UPLIFT AI first wrote
          </button>
          {showFirst ? (
            <p class="review__text review__text--first" key="text">
              {proposal.aiText}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function noteFrom(event: Event): string {
  const scope = (event.currentTarget as HTMLElement).closest('.decide');
  const field = scope ? scope.querySelector('textarea') : null;
  return field ? field.value : '';
}

function Decide({ proposal, props }: { proposal: Proposal; props: ViewProps }): Child {
  const { store } = props;
  const noteId = `note-${proposal.id}`;
  return (
    <div class="decide" key="decide">
      <label class="t-small decide__label" for={noteId}>
        Note, if you want one. It is kept with your decision and goes back with a returned draft.
      </label>
      <textarea id={noteId} class="field decide__note" rows="2" data-testid={TID.reviewNote} />
      <div class="decide__verbs">
        <button type="button" class="btn btn--primary" data-testid={TID.approve} onClick={(event: Event) => void store.decide(proposal.id, 'approve', noteFrom(event))}>
          Approve
        </button>
        <button type="button" class="btn" data-testid={TID.returnIt} onClick={(event: Event) => void store.decide(proposal.id, 'return', noteFrom(event))}>
          Return
        </button>
        <button type="button" class="btn" data-testid={TID.dismiss} onClick={(event: Event) => void store.decide(proposal.id, 'dismiss', noteFrom(event))}>
          Dismiss
        </button>
      </div>
      <p class="t-small" data-testid={TID.noEffect}>
        Nothing is sent. Sending is not built into this preview, so approving only records your decision in Brain. Return gives it back to {proposal.proposedBy.name}. Dismiss
        closes it.{proposal.kind === 'handoff' ? ` ${handoffShown(proposal, props.state).decide}` : ''}
      </p>
    </div>
  );
}

function Rework({ proposal, props }: { proposal: Proposal; props: ViewProps }): Child {
  const { store } = props;
  const fieldId = `rework-${proposal.id}`;
  const step = lastStep(proposal);
  return (
    <div class="decide" key="rework">
      {step?.note ? (
        <p class="t-body" key="note">
          Note from {step.by.name}: “{step.note}”
        </p>
      ) : (
        <p class="t-body" key="no-note">
          It came back without a note.
        </p>
      )}
      <label class="t-small decide__label" for={fieldId}>
        Your draft. Change it, then queue it again.
      </label>
      <textarea
        id={fieldId}
        class="field field--dashed decide__note"
        rows="5"
        data-testid={TID.returnedText}
        value={proposal.text}
        onInput={(event: Event) => store.editProposal(proposal.id, (event.target as HTMLTextAreaElement).value)}
      />
      <div class="decide__verbs">
        <button type="button" class="btn btn--primary" data-testid={TID.requeue} disabled={proposal.text.trim().length === 0} onClick={() => void store.requeueProposal(proposal.id)}>
          Queue again
        </button>
      </div>
      <p class="t-small" data-testid={TID.noEffect}>
        Queuing puts it back in Review. Nothing is sent.
      </p>
    </div>
  );
}

function Outcome({ proposal, props }: { proposal: Proposal; props: ViewProps }): Child {
  const { state, store } = props;
  const next = queuedProposals(state)[0] ?? null;
  const step = lastStep(proposal);
  return (
    <div class="decide" key="outcome">
      <p class="t-body" data-testid={TID.noEffect}>
        {standing(proposal)}.{step?.note ? ` Note: “${step.note}”` : ''} Nothing was sent and nothing outside UPLIFT OS changed.
        {proposal.kind === 'handoff' ? ` ${handoffShown(proposal, state).outcome}` : ''}
      </p>
      <p class="t-body">
        {next ? (
          <span key="next">
            Next in Review:{' '}
            <a href="#" class="link" onClick={() => store.openProposal(next.id)}>
              {next.title}
            </a>
            .
          </span>
        ) : (
          <span key="done">
            Nothing else is waiting.{' '}
            <a href="#" class="link" onClick={() => store.openProposal(null)}>
              Back to Review
            </a>
            .
          </span>
        )}
      </p>
    </div>
  );
}

function ProposalPage({ proposal, props }: { proposal: Proposal; props: ViewProps }): Child {
  const { state, store } = props;
  const mine = proposal.proposedBy.id === state.viewer.id;
  const rework = proposal.status === 'returned' && mine;
  const queuedAt = lastQueuedAt(proposal);

  return (
    <div class="context-page review-page" key={proposal.id} data-testid={TID.proposal} data-proposal-id={proposal.id} data-status={proposal.status}>
      <p class="t-small context__back">
        <a href="#" class="link link--fine" onClick={() => store.openProposal(null)}>
          Back to Review
        </a>
      </p>
      <h1 class="say say--2 context__title" tabindex="-1" data-focus={FOCUS.proposalHeading}>
        {proposal.title}.
      </h1>
      <p class="state review__standing">
        <Mark kind={DRAFT_MARK[proposal.status]} />
        {standing(proposal)}
      </p>

      <div class="context context--review">
        <div class="context__item">
          <dl class="facts">
            <dt>Proposed by</dt>
            <dd data-testid={TID.proposedBy}>
              {proposal.proposedBy.name}
              {mine ? ' (you)' : ''}, {formatWhen(queuedAt, state.now)}
            </dd>
            <dt>Written</dt>
            <dd>
              {proposal.draftedWith
                ? `Drafted by ${proposal.draftedWith}${proposal.edited ? `, then edited by ${proposal.proposedBy.name}` : `, queued unchanged by ${proposal.proposedBy.name}`}`
                : `Written by ${proposal.proposedBy.name}`}
            </dd>
            <dt>For</dt>
            <dd>{proposal.audience}</dd>
            <dt>Next step</dt>
            <dd>{proposal.nextStep}</dd>
            <dt>Data</dt>
            <dd>{proposal.mode === 'demo' ? 'Demo' : 'Live'}</dd>
          </dl>

          {rework ? null : <DraftText key="text" proposal={proposal} props={props} />}

          {proposal.status === 'queued' ? <Decide proposal={proposal} props={props} /> : rework ? <Rework proposal={proposal} props={props} /> : <Outcome proposal={proposal} props={props} />}
        </div>

        <CameFrom proposal={proposal} props={props} />
      </div>
    </div>
  );
}

export function ReviewView(props: ViewProps): Child {
  const proposal = openProposal(props.state);
  return proposal ? <ProposalPage proposal={proposal} props={props} /> : <Queue {...props} />;
}
