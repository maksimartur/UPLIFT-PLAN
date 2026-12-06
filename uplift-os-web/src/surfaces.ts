/**
 * Composition root for every UPLIFT OS surface on one demo studio.
 *
 *   desk     the staff workspace (Today, Calendar, Inbox, Review, owner-only System)
 *   artist   the artist calendar
 *   website  the public studio website
 *   booking  the customer booking page with their prepaid UPLIFT cards
 *
 * Mount several on the same `DemoWorld` and they share one studio: a request from the
 * booking page arrives in the desk's Today, a check-in at the desk shows on the artist's day.
 */
import type { Role } from './core/types.ts';
import type { ProviderStatus } from './seams/ai.ts';
import type { Controller } from './mount.ts';
import { mountUpliftOS } from './mount.ts';
import type { DemoWorld } from './sample/world.ts';
import { ARTIST_NAMES } from './sample/world.ts';
import { mountArtistCalendar } from './surfaces/artist/index.tsx';
import type { ArtistCalendarController } from './surfaces/artist/index.tsx';
import { mountBookingPage } from './surfaces/booking/index.tsx';
import type { BookingPageController } from './surfaces/booking/index.tsx';
import { mountWebsite } from './surfaces/website/index.tsx';
import type { WebsiteController } from './surfaces/website/index.tsx';

export type SurfaceKind = 'desk' | 'artist' | 'website' | 'booking';

export const SURFACE_KINDS: readonly SurfaceKind[] = ['desk', 'artist', 'website', 'booking'];

export const SURFACE_LABEL: Record<SurfaceKind, string> = {
  desk: 'Front desk',
  artist: 'Artist calendar',
  website: 'Website',
  booking: 'Booking page',
};

export interface SurfaceOptions {
  /** desk */
  role?: Role;
  aiStatus?: ProviderStatus;
  aiDelayMs?: number;
  /** artist: whose calendar opens first */
  artist?: string;
  /** website: what BOOK and BOOK A VISIT do: open the visit request, with this service chosen when one is given */
  onBook?: (serviceId?: string) => void;
  /** website: what "See your cards" does: show the booking page's cards, with no request open */
  onCards?: () => void;
  /** website: what MESSAGE THE STUDIO beside a walk-in service does: open the booking page's message form, about that service */
  onMessage?: (serviceId: string) => void;
  /** booking: what the X does */
  onClose?: () => void;
  /** booking: open the visit request as the page opens, with this service chosen; '' opens it with none chosen */
  service?: string;
  /** booking: open the message form as the page opens (when no visit request is asked for) */
  message?: boolean;
  /** booking: with `message`, the service the message is about; used only when it is on the page's service list */
  messageAbout?: string;
  /**
   * booking and artist: false when no desk is mounted on this demo studio (a surface alone in its
   * own window), so a confirmation does not say the request or note reached the desk. Default true.
   */
  shared?: boolean;
}

export type MountedSurface =
  | { kind: 'desk'; controller: Controller; destroy(): void; settled(): Promise<void> }
  | { kind: 'artist'; controller: ArtistCalendarController; destroy(): void; settled(): Promise<void> }
  | { kind: 'website'; controller: WebsiteController; destroy(): void; settled(): Promise<void> }
  | { kind: 'booking'; controller: BookingPageController; destroy(): void; settled(): Promise<void> };

export function mountSurface(kind: SurfaceKind, host: HTMLElement, world: DemoWorld, options: SurfaceOptions = {}): MountedSurface {
  switch (kind) {
    case 'desk': {
      const controller = mountUpliftOS(host, { world, role: options.role, aiStatus: options.aiStatus, aiDelayMs: options.aiDelayMs, arrival: 'manual' });
      return { kind, controller, destroy: () => controller.destroy(), settled: () => controller.settled() };
    }
    case 'artist': {
      const controller = mountArtistCalendar(host, {
        brain: world.ports.brain,
        motherboard: world.ports.motherboard,
        now: world.now,
        changes: (listener) => world.onChange(listener),
        artists: ARTIST_NAMES,
        artist: options.artist,
        shared: options.shared,
      });
      return { kind, controller, destroy: () => controller.destroy(), settled: () => controller.settled() };
    }
    case 'website': {
      const controller = mountWebsite(host, {
        booking: world.booking,
        now: world.now,
        onBook: options.onBook ?? (() => undefined),
        onCards: options.onCards ?? (() => undefined),
        onMessage: options.onMessage ?? (() => undefined),
      });
      return { kind, controller, destroy: () => controller.destroy(), settled: () => controller.settled() };
    }
    case 'booking': {
      const controller = mountBookingPage(host, {
        booking: world.booking,
        now: world.now,
        onClose: options.onClose,
        service: options.service,
        message: options.message,
        messageAbout: options.messageAbout,
        shared: options.shared,
      });
      return { kind, controller, destroy: () => controller.destroy(), settled: () => controller.settled() };
    }
  }
}
