/**
 * The review queue, shared by every workspace mounted on the same studio.
 *
 * Drafts put in Review on one screen (an iPhone at the desk) appear on every other screen
 * (the desk computer) because they all read and write this one book. It holds proposals
 * only; it never sends anything.
 */
import type { Proposal } from './workspace.ts';

export interface ReviewBook {
  /** Every proposal, newest first. Copies: changing them changes nothing here. */
  all(): Proposal[];
  /** Add a proposal, or replace the one with the same ID. */
  save(proposal: Proposal): void;
  /** A proposal ID no screen has used yet. */
  nextId(): string;
  subscribe(listener: () => void): () => void;
}

function copy(proposal: Proposal): Proposal {
  return { ...proposal, history: proposal.history.slice(), evidence: proposal.evidence.slice(), missing: proposal.missing.slice() };
}

export function createReviewBook(initial: Proposal[]): ReviewBook {
  let proposals: Proposal[] = initial.map(copy);
  let counter = 0;
  const listeners = new Set<() => void>();

  return {
    all: () => proposals.map(copy),
    save(proposal) {
      const next = copy(proposal);
      const index = proposals.findIndex((p) => p.id === next.id);
      proposals = index === -1 ? [next, ...proposals] : proposals.map((p, i) => (i === index ? next : p));
      for (const listener of Array.from(listeners)) listener();
    },
    nextId() {
      counter += 1;
      return `prp_new_${counter}`;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
