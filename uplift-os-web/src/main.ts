/**
 * Entry point of the single-file artifact.
 *
 *   uplift-os.html                              the handoff page (all surfaces side by side, diagram, test results)
 *   uplift-os.html?view=app                     the front-desk workspace alone, filling the window
 *   uplift-os.html?view=app&surface=artist      the artist calendar alone (also: website, booking)
 *
 * Preview parameters for ?view=app: surface, scenario, role, ai, aiDelay, arrival (auto|manual), artist,
 * and for the booking page open=request (open the visit request), service (open it with that service chosen)
 * and open=message (open the message form).
 */
import type { Role } from './core/types.ts';
import type { ProviderStatus } from './seams/ai.ts';
import type { DemoWorld, Scenario } from './sample/world.ts';
import { SCENARIOS, createDemoWorld } from './sample/world.ts';
import type { Controller } from './mount.ts';
import { mountUpliftOS } from './mount.ts';
import type { MountedSurface, SurfaceKind } from './surfaces.ts';
import { SURFACE_KINDS, mountSurface } from './surfaces.ts';
import { mountHandoff } from './handoff/page.tsx';

declare global {
  interface Window {
    /** Preview-only handle on the desk workspace, used by the browser tests. */
    __uplift?: Controller;
    /** Preview-only handle on a standalone surface and its demo studio. */
    __surface?: { kind: SurfaceKind; world: DemoWorld; mounted: MountedSurface };
  }
}

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function fillWindow(rootEl: HTMLElement): void {
  document.documentElement.style.height = '100%';
  document.body.style.height = '100%';
  document.body.style.overflow = 'hidden';
  rootEl.style.height = '100dvh';
}

/**
 * Same file, different surface: keeps the scenario. Local navigation only. With `request`, the
 * booking page opens on the visit request (with its service chosen when one is given); with
 * 'message', on the message form; without either, the page opens as it is, on the cards.
 */
function goToSurface(kind: SurfaceKind, params: URLSearchParams, request?: { service?: string } | 'message'): void {
  const next = new URLSearchParams(params);
  next.set('view', 'app');
  next.set('surface', kind);
  next.delete('open');
  next.delete('service');
  if (request === 'message') {
    next.set('open', 'message');
  } else if (request) {
    next.set('open', 'request');
    if (request.service) next.set('service', request.service);
  }
  location.search = next.toString();
}

/** The visit request to open as the booking page opens: a service ID, '' for none chosen, or undefined for no request. */
function requestedService(params: URLSearchParams): string | undefined {
  const service = params.get('service');
  if (service) return service;
  return params.get('open') === 'request' ? '' : undefined;
}

function boot(): void {
  const rootEl = document.getElementById('uplift-root');
  if (!rootEl) return;
  const params = new URLSearchParams(location.search);
  const scenario = pick<Scenario>(params.get('scenario'), SCENARIOS, 'default');
  const aiStatus = pick<ProviderStatus>(params.get('ai'), ['ready', 'busy', 'unavailable'], 'ready');
  const delay = Number(params.get('aiDelay'));
  const aiDelayMs = params.has('aiDelay') && Number.isFinite(delay) ? delay : undefined;

  if (params.get('view') === 'app') {
    fillWindow(rootEl);
    const surface = pick<SurfaceKind>(params.get('surface'), SURFACE_KINDS, 'desk');
    if (surface === 'desk') {
      window.__uplift = mountUpliftOS(rootEl, {
        scenario,
        role: pick<Role>(params.get('role'), ['staff', 'owner'], 'staff'),
        aiStatus,
        aiDelayMs,
        arrival: pick(params.get('arrival'), ['auto', 'manual'] as const, 'auto'),
      });
      return;
    }
    // A window of its own gets a demo studio of its own: nothing sent here reaches another window.
    const world = createDemoWorld({ scenario, aiStatus, aiDelayMs });
    const mounted = mountSurface(surface, rootEl, world, {
      shared: false,
      artist: params.get('artist') ?? undefined,
      onBook: (serviceId) => goToSurface('booking', params, { service: serviceId }),
      onCards: () => goToSurface('booking', params),
      onMessage: () => goToSurface('booking', params, 'message'),
      service: requestedService(params),
      message: params.get('open') === 'message',
      onClose: () => goToSurface('website', params),
    });
    window.__surface = { kind: surface, world, mounted };
    return;
  }

  mountHandoff(rootEl);
}

boot();
