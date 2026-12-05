/**
 * UPLIFT AI answers, shown inline beside the item they are about.
 *
 * An answer is three things: what is on record (each line with its source), what is missing,
 * and — only when there is enough on record — a next step whose text is a draft a person can
 * edit and queue for review. Nothing here sends anything.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatClock, formatWhen } from '../../core/time.ts';
import type { EvidenceRef } from '../../core/types.ts';
import type { AiTurn, AppState } from '../../core/workspace.ts';
import type { Store } from '../../core/store.ts';
import { BRIEF_ASK, visitOfCheckInRef } from '../../seams/ai.ts';
import { VIEW_LABEL } from '../../core/selectors.ts';
import { FOCUS, TID } from '../contract.ts';
import { DRAFT_MARK, DRAFT_WORD, lowerFirst } from '../words.ts';
import { Cloud, Mark } from './icons.tsx';

interface TurnProps {
  turn: AiTurn;
  state: AppState;
  store: Store;
}

/** View names keep their capital in a source ("Today in UPLIFT OS"), so they never read as the word "today". */
const VIEW_NAMES: ReadonlySet<string> = new Set(Object.values(VIEW_LABEL));

/** "text message, studio line, 10:44 AM" / "studio rules" / "check-in in UPLIFT OS" / "Today in UPLIFT OS" */
export function sourceWords(evidence: EvidenceRef, state: AppState): string {
  const first = evidence.sourceLabel.split(' ')[0] ?? '';
  const label = VIEW_NAMES.has(first) ? evidence.sourceLabel : lowerFirst(evidence.sourceLabel);
  return evidence.from === 'motherboard' ? `${label}, ${formatWhen(evidence.observedAt, state.now)}` : label;
}

/** "Brain as apt_1100_okafor"; a check-in is kept on its visit's record. */
function heldIn(evidence: EvidenceRef): string {
  const store = evidence.from === 'brain' ? 'Brain' : 'Motherboard';
  const visitId = evidence.from === 'brain' ? visitOfCheckInRef(evidence.id) : null;
  return visitId ? `${store}, on the visit record ${visitId}` : `${store} as ${evidence.id}`;
}

/** The full provenance of one piece of evidence. */
export function EvidenceDetail({ evidence, state }: { evidence: EvidenceRef; state: AppState }): Child {
  return (
    <dl class="facts facts--fine evidence" data-testid={TID.provenance}>
      <dt>What</dt>
      <dd>{evidence.label}</dd>
      <dt>Source</dt>
      <dd>{evidence.sourceLabel}</dd>
      <dt>Source ID</dt>
      <dd class="t-num">{evidence.sourceId}</dd>
      <dt>Seen</dt>
      <dd>{formatWhen(evidence.observedAt, state.now)}</dd>
      <dt>Checked</dt>
      <dd>{formatWhen(evidence.checkedAt, state.now)}</dd>
      <dt>Held in</dt>
      <dd>{heldIn(evidence)}</dd>
      <dt>Data</dt>
      <dd>{evidence.mode === 'demo' ? 'Demo' : 'Live'}</dd>
    </dl>
  );
}

function SourceLink({ evidence, turn, state, store }: TurnProps & { evidence: EvidenceRef }): Child {
  const id = `source:${turn.id}:${evidence.id}`;
  const open = Boolean(state.expanded[id]);
  return (
    <button
      type="button"
      class="link link--fine"
      data-testid={TID.source}
      data-evidence-id={evidence.id}
      aria-expanded={String(open)}
      onClick={() => store.toggle(id)}
    >
      {sourceWords(evidence, state)}
    </button>
  );
}

function openSources(turn: AiTurn, state: AppState, ids: string[]): EvidenceRef[] {
  const evidence = turn.answer?.evidence ?? [];
  return ids
    .filter((id) => state.expanded[`source:${turn.id}:${id}`])
    .map((id) => evidence.find((e) => e.id === id))
    .filter((e): e is EvidenceRef => Boolean(e));
}

function Draft(props: TurnProps): Child {
  const { turn, state, store } = props;
  const answer = turn.answer!;
  const suggestion = answer.suggestion!;
  const fieldId = `draft-${turn.id}`;
  const proposal = turn.proposalId ? (state.proposals.find((p) => p.id === turn.proposalId) ?? null) : null;

  if (turn.draftStatus === 'queued' && proposal) {
    const queuedStep = proposal.history.filter((step) => step.action === 'queued').pop();
    return (
      <div class="draft draft--queued" key="queued" data-testid={TID.draft} data-draft-status={proposal.status}>
        <p class="draft__lead">{suggestion.nextStep}</p>
        <p class="draft__status">
          <span class="tag">
            <Mark kind={DRAFT_MARK[proposal.status]} />
            {DRAFT_WORD[proposal.status]}
          </span>
          <span>
            {turn.alreadyQueued
              ? `This draft was already in Review, queued at ${formatClock(queuedStep?.at ?? state.now)} by ${proposal.proposedBy.name}. Nothing new was queued. Nothing was sent.`
              : `Queued at ${formatClock(queuedStep?.at ?? state.now)} by ${proposal.proposedBy.name}. Nothing was sent.`}
          </span>
        </p>
        <p class="draft__text">{proposal.text}</p>
        <p class="t-small">
          <a href="#" class="link link--fine" onClick={() => store.openProposal(proposal.id)}>
            Open it in Review
          </a>
        </p>
      </div>
    );
  }

  return (
    <div class="draft" key="draft" data-testid={TID.draft} data-draft-status="draft">
      <p class="draft__lead">{suggestion.nextStep}</p>
      <p class="draft__status">
        <span class="tag tag--dashed">Draft</span>
        <span>Suggested by UPLIFT AI for {suggestion.audience}. Edit it here.</span>
      </p>
      <label class="vh" for={fieldId}>
        Draft text. {suggestion.title}
      </label>
      <textarea
        id={fieldId}
        class="field field--dashed draft__field"
        data-testid={TID.draftText}
        rows="4"
        value={turn.draftText}
        onInput={(event: Event) => store.editDraft(turn.id, (event.target as HTMLTextAreaElement).value)}
      />
      <p class="t-small t-quiet draft__from">
        Drafted from{' '}
        {answer.evidence.map((evidence, index) => (
          <span key={evidence.id}>
            {index > 0 ? (index === answer.evidence.length - 1 ? ' and ' : ', ') : ''}
            <span data-testid={TID.source} data-evidence-id={evidence.id}>
              {sourceWords(evidence, state)}
            </span>
          </span>
        ))}
        .
      </p>
      <div class="draft__go">
        <p class="t-small">Queuing puts it in Review under {state.viewer.name}. Nothing is sent.</p>
        <button type="button" class="btn btn--primary" data-testid={TID.queueDraft} disabled={turn.draftText.trim().length === 0} onClick={() => void store.queueDraft(turn.id)}>
          Queue for review
        </button>
      </div>
    </div>
  );
}

function Answered(props: TurnProps): Child {
  const { turn, state } = props;
  const answer = turn.answer!;
  let line = 0;
  return (
    <dl class="brief" key="answered">
      <dt class="brief__label">On record</dt>
      <dd class="brief__lines">
        {answer.facts.length === 0 ? (
          <p class="brief__line t-quiet">Nothing was found on record.</p>
        ) : (
          <ul>
            {answer.facts.map((fact, index) => {
              const refs = fact.evidenceIds.map((id) => answer.evidence.find((e) => e.id === id)).filter((e): e is EvidenceRef => Boolean(e));
              const open = openSources(turn, state, fact.evidenceIds);
              return (
                <li key={index} class="brief__line settle" style={`--i:${line++}`} data-testid={TID.fact}>
                  <Mark kind="solid" />
                  <div class="brief__text">
                    <span>{fact.text} </span>
                    <span class="t-quiet brief__source">
                      Source:{' '}
                      {refs.map((evidence, i) => (
                        <span key={evidence.id}>
                          {i > 0 ? ', ' : ''}
                          <SourceLink {...props} evidence={evidence} />
                        </span>
                      ))}
                    </span>
                    {open.map((evidence) => (
                      <EvidenceDetail key={evidence.id} evidence={evidence} state={state} />
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </dd>

      <dt class="brief__label">Missing</dt>
      <dd class="brief__lines" data-testid={TID.missing}>
        {answer.missing.length === 0 ? (
          <p class="brief__line t-quiet settle" style={`--i:${line++}`}>
            Nothing needed is missing.
          </p>
        ) : (
          <ul>
            {answer.missing.map((text, index) => (
              <li key={index} class="brief__line settle" style={`--i:${line++}`}>
                <Mark kind="dashed" />
                <div class="brief__text">{text}</div>
              </li>
            ))}
          </ul>
        )}
      </dd>

      <dt class="brief__label">Next step</dt>
      <dd class="brief__lines settle" style={`--i:${line++}`}>
        {answer.suggestion ? (
          <Draft {...props} />
        ) : (
          <p class="brief__line" key="none">
            No suggestion. There is not enough on record to draft a next step.
          </p>
        )}
      </dd>
    </dl>
  );
}

function askWords(turn: AiTurn): string {
  return turn.ask === BRIEF_ASK ? 'You asked for a factual brief and a suggested next step.' : `You asked: “${turn.ask}”`;
}

export function Turn(props: TurnProps): Child {
  const { turn, store } = props;
  const provider = turn.answer?.provider ?? turn.provider;
  const cloud = turn.status === 'answered' ? 'ready' : turn.status;
  return (
    <article class={`turn turn--${turn.status}`} data-testid={TID.turn} data-status={turn.status} data-turn-id={turn.id} data-focus={FOCUS.answer}>
      <header class="turn__head">
        <Cloud state={cloud} size={26} />
        <p class="turn__title">
          {turn.status === 'thinking' ? <b>UPLIFT AI is reading the records.</b> : null}
          {turn.status === 'answered' ? <b>UPLIFT AI answered at {formatClock(turn.answer!.createdAt)}.</b> : null}
          {turn.status === 'busy' ? <b>UPLIFT AI is busy.</b> : null}
          {turn.status === 'unavailable' ? <b>UPLIFT AI is not available.</b> : null}{' '}
          <span class="t-quiet">{askWords(turn)}</span>
        </p>
      </header>

      {turn.status === 'answered' ? <Answered {...props} /> : null}

      {turn.status === 'busy' || turn.status === 'unavailable' ? (
        <div class="turn__held" key="held">
          <p class="t-body">Your question is kept. Everything else on this screen still works.</p>
          <button type="button" class="btn" data-testid={TID.retryTurn} onClick={() => void store.retryTurn(turn.id)}>
            Try again
          </button>
        </div>
      ) : null}

      {provider ? (
        <p class="t-small t-quiet turn__provider" key="provider" data-testid={TID.provider}>
          <span class="tag tag--quiet">
            <Mark kind="hatched" />
            {provider.integration === 'DEMO' ? 'Demo' : provider.integration}
          </span>{' '}
          {provider.label}, {provider.status} at {formatClock(provider.checkedAt)}. {provider.note}
        </p>
      ) : null}
    </article>
  );
}

export function Answers({ turns, state, store }: { turns: AiTurn[]; state: AppState; store: Store }): Child {
  return (
    <div class="answers">
      {turns.map((turn) => (
        <Turn key={turn.id} turn={turn} state={state} store={store} />
      ))}
    </div>
  );
}
