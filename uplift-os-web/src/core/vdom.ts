/**
 * A small virtual-DOM for UPLIFT OS.
 *
 * Why it exists: this build has no third-party dependencies (nothing to install, nothing
 * that can phone home). Views are plain functions that return vnodes; `render` patches the
 * real DOM in place, so focus, caret position and scroll survive every update.
 *
 * Supported: elements, text, fragments, function components (called eagerly — they hold no
 * state; all state lives in the store), keyed children, `ref`, events (`onClick`, `onInput`…),
 * inline SVG.
 */

export type Child = VNode | string | number | boolean | null | undefined | Child[];

export type Props = Record<string, unknown> & { key?: string | number | null; children?: Child };

export type Component<P = Record<string, unknown>> = (props: P & { children?: Child }) => Child;

export interface VNode {
  /** Element tag name, or '#text' for text nodes. */
  tag: string;
  props: Record<string, unknown>;
  children: VNode[];
  key: string | number | null;
  text: string | null;
  el: Node | null;
}

type Ref = (el: Element | null) => void;
type Listener = (event: Event) => void;

const SVG_NS = 'http://www.w3.org/2000/svg';
const TEXT = '#text';

/** Props that must be written as DOM properties, not attributes, to behave correctly. */
const AS_PROPERTY = new Set(['value', 'checked', 'selected', 'indeterminate']);

function textNode(value: string): VNode {
  return { tag: TEXT, props: {}, children: [], key: null, text: value, el: null };
}

function flatten(input: Child, out: VNode[]): void {
  if (input === null || input === undefined || typeof input === 'boolean') return;
  if (Array.isArray(input)) {
    for (const item of input) flatten(item, out);
    return;
  }
  if (typeof input === 'string' || typeof input === 'number') {
    out.push(textNode(String(input)));
    return;
  }
  out.push(input);
}

/** JSX factory. Function components are resolved immediately. */
export function h(tag: string | Component<any>, props: Props | null, ...rest: Child[]): Child {
  const { key = null, children: propChildren, ...own } = props ?? {};
  const rawChildren: Child = rest.length > 0 ? rest : propChildren;
  if (typeof tag === 'function') {
    return tag({ ...own, key, children: rawChildren });
  }
  const children: VNode[] = [];
  flatten(rawChildren, children);
  return { tag, props: own, children, key: key ?? null, text: null, el: null };
}

/** JSX fragment: `<>…</>` simply yields its children. */
export function Fragment(props: { children?: Child }): Child {
  return props.children;
}

/* ---------- DOM writes ---------- */

interface Managed {
  __uosListeners?: Record<string, Listener>;
  __uosVNodes?: VNode[];
}

function eventName(prop: string): string | null {
  if (prop.length > 2 && prop[0] === 'o' && prop[1] === 'n' && prop[2] === prop[2]!.toUpperCase()) {
    return prop.slice(2).toLowerCase();
  }
  return null;
}

function dispatch(this: Element, event: Event): void {
  const listeners = (this as Element & Managed).__uosListeners;
  const listener = listeners?.[event.type];
  if (listener) listener(event);
}

function setStyle(el: Element, value: unknown): void {
  if (value === null || value === undefined || value === false) {
    el.removeAttribute('style');
  } else if (typeof value === 'string') {
    el.setAttribute('style', value);
  } else {
    const parts: string[] = [];
    for (const [name, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === null || v === undefined || v === false) continue;
      parts.push(`${name}:${String(v)}`);
    }
    el.setAttribute('style', parts.join(';'));
  }
}

function setProp(el: Element, name: string, value: unknown, previous: unknown, svg: boolean): void {
  if (name === 'ref' || name === 'key' || name === 'children') return;

  const event = eventName(name);
  if (event) {
    const managed = el as Element & Managed;
    const listeners = (managed.__uosListeners ??= {});
    if (typeof value === 'function') {
      if (!listeners[event]) el.addEventListener(event, dispatch);
      listeners[event] = value as Listener;
    } else if (listeners[event]) {
      el.removeEventListener(event, dispatch);
      delete listeners[event];
    }
    return;
  }

  if (name === 'style') {
    setStyle(el, value);
    return;
  }

  const attr = name === 'className' ? 'class' : name === 'htmlFor' ? 'for' : name;

  if (!svg && AS_PROPERTY.has(attr)) {
    const target = el as unknown as Record<string, unknown>;
    const next = attr === 'value' ? (value === null || value === undefined ? '' : String(value)) : Boolean(value);
    // Only write when different so the caret does not jump while typing.
    if (target[attr] !== next) target[attr] = next;
    return;
  }

  if (value === previous) return;
  if (value === null || value === undefined || value === false) {
    el.removeAttribute(attr);
  } else if (value === true) {
    el.setAttribute(attr, '');
  } else {
    el.setAttribute(attr, String(value));
  }
}

function create(vnode: VNode, svg: boolean): Node {
  if (vnode.tag === TEXT) {
    vnode.el = document.createTextNode(vnode.text ?? '');
    return vnode.el;
  }
  const isSvg = svg || vnode.tag === 'svg';
  const el = isSvg ? document.createElementNS(SVG_NS, vnode.tag) : document.createElement(vnode.tag);
  vnode.el = el;
  // foreignObject children go back to the HTML namespace.
  const childSvg = isSvg && vnode.tag !== 'foreignObject';
  for (const child of vnode.children) el.appendChild(create(child, childSvg));
  // Props after children so <select value> can find its options.
  for (const [name, value] of Object.entries(vnode.props)) setProp(el, name, value, undefined, isSvg);
  const ref = vnode.props.ref as Ref | undefined;
  if (typeof ref === 'function') ref(el);
  return el;
}

function release(vnode: VNode): void {
  for (const child of vnode.children) release(child);
  const ref = vnode.props.ref as Ref | undefined;
  if (typeof ref === 'function') ref(null);
}

function sameNode(a: VNode, b: VNode): boolean {
  return a.tag === b.tag && a.key === b.key;
}

function patchNode(parent: Node, oldV: VNode, newV: VNode, svg: boolean): void {
  const el = oldV.el as Node;
  newV.el = el;
  if (newV.tag === TEXT) {
    if (oldV.text !== newV.text) el.nodeValue = newV.text;
    return;
  }
  const isSvg = svg || newV.tag === 'svg';
  const element = el as Element;
  patchChildren(element, oldV.children, newV.children, isSvg && newV.tag !== 'foreignObject');
  for (const name of Object.keys(oldV.props)) {
    if (!(name in newV.props)) setProp(element, name, undefined, oldV.props[name], isSvg);
  }
  for (const [name, value] of Object.entries(newV.props)) {
    setProp(element, name, value, oldV.props[name], isSvg);
  }
  const oldRef = oldV.props.ref as Ref | undefined;
  const newRef = newV.props.ref as Ref | undefined;
  if (oldRef !== newRef) {
    if (typeof oldRef === 'function') oldRef(null);
    if (typeof newRef === 'function') newRef(element);
  }
  void parent;
}

function patchChildren(parent: Node, oldCh: VNode[], newCh: VNode[], svg: boolean): void {
  const keyed = new Map<string | number, VNode>();
  const unkeyed: VNode[] = [];
  for (const old of oldCh) {
    if (old.key !== null) keyed.set(old.key, old);
    else unkeyed.push(old);
  }
  let unkeyedCursor = 0;
  const reused = new Set<VNode>();

  for (let i = 0; i < newCh.length; i++) {
    const next = newCh[i]!;
    let match: VNode | undefined;
    if (next.key !== null) {
      const candidate = keyed.get(next.key);
      if (candidate && sameNode(candidate, next)) match = candidate;
    } else {
      // Look ahead for the next unkeyed node of the same kind. Nodes skipped over are left
      // unused (and removed below); the cursor only moves forward, so order is preserved.
      let j = unkeyedCursor;
      while (j < unkeyed.length && !sameNode(unkeyed[j]!, next)) j++;
      if (j < unkeyed.length) {
        match = unkeyed[j];
        unkeyedCursor = j + 1;
      }
    }

    let el: Node;
    if (match) {
      reused.add(match);
      patchNode(parent, match, next, svg);
      el = next.el as Node;
    } else {
      el = create(next, svg);
    }
    // Put it in position i without moving nodes that are already there (moving blurs focus).
    const atPosition = parent.childNodes[i] ?? null;
    if (atPosition !== el) parent.insertBefore(el, atPosition);
  }

  for (const old of oldCh) {
    if (reused.has(old)) continue;
    release(old);
    const el = old.el;
    if (el && el.parentNode === parent) parent.removeChild(el);
  }
}

/**
 * Render `content` into `container`, patching whatever a previous `render` call left there.
 * The container must be owned by this function (nothing else may add children to it).
 */
export function render(content: Child, container: Element | ShadowRoot | DocumentFragment): void {
  const managed = container as (Element | ShadowRoot | DocumentFragment) & Managed;
  const next: VNode[] = [];
  flatten(content, next);
  const previous = managed.__uosVNodes ?? [];
  patchChildren(container, previous, next, false);
  managed.__uosVNodes = next;
}

/** Join class names, skipping falsy ones. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
