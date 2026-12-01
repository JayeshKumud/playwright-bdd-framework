/**
 * What an element looked like the last time its selector worked, the same as agentic-qa-java's Fingerprint. Healing
 * compares the elements of the page against it. Empty values are left out, and the scorer ignores what is missing.
 */
export interface Fingerprint {
    /** Lowercase tag name, for example "input". */
    tag?: string;
    /** The id attribute. */
    id?: string;
    /** The name attribute. */
    name?: string;
    /** The type attribute. */
    type?: string;
    /** The placeholder attribute. */
    placeholder?: string;
    /** The aria-label attribute. */
    ariaLabel?: string;
    /** Visible text, whitespace collapsed and cut to 80 characters; never set for input, textarea and select. */
    text?: string;
    /** CSS classes. */
    classes?: string[];
}

/**
 * Browser code that turns an element into a {@link Fingerprint}. Kept as source text, like Java's CAPTURE_JS, so
 * the stored and the live fingerprints are always computed by exactly the same code (see CANDIDATES_SOURCE).
 */
export const CAPTURE_SOURCE = `el => {
  const attr = n => { const v = el.getAttribute(n); return v && v.trim() ? v.trim() : null; };
  const formField = ['input', 'textarea', 'select'].includes(el.tagName.toLowerCase());
  const text = formField ? '' : (el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
  return {
    tag: el.tagName.toLowerCase(),
    id: el.id || null,
    name: attr('name'),
    type: attr('type'),
    placeholder: attr('placeholder'),
    ariaLabel: attr('aria-label'),
    text: text || null,
    classes: [...el.classList]
  };
}`;

/** The most elements one scan looks at, so a huge page cannot stall a step. */
export const MAX_CANDIDATES = 3000;

/**
 * Browser code that lists every element of the page with its fingerprint and a selector that finds exactly that
 * element: `#id` if the id is unique, else `tag[name="..."]` if unique, else a `tag:nth-of-type(n) > ...` path up
 * to the nearest ancestor with a unique id.
 */
export const CANDIDATES_SOURCE = `() => {
  const capture = ${CAPTURE_SOURCE};
  const unique = sel => { try { return document.querySelectorAll(sel).length === 1; } catch (e) { return false; } };
  const selectorFor = el => {
    if (el.id && unique('#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id);
    const tag = el.tagName.toLowerCase();
    const name = el.getAttribute('name');
    if (name) { const s = tag + '[name="' + CSS.escape(name) + '"]'; if (unique(s)) return s; }
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      if (e !== el && e.id && unique('#' + CSS.escape(e.id))) { parts.unshift('#' + CSS.escape(e.id)); break; }
      let i = 1;
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === e.tagName) i++;
      parts.unshift(e.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
    }
    return parts.join(' > ');
  };
  if (!document.body) return [];
  return [...document.body.querySelectorAll('*')].slice(0, ${MAX_CANDIDATES})
    .filter(el => !['script', 'style', 'template'].includes(el.tagName.toLowerCase()))
    .map(el => ({ fingerprint: capture(el), selector: selectorFor(el) }));
}`;

/** The browser functions, built once from their source (Playwright sends a function's source to the browser). */
export const capture = new Function(`return ${CAPTURE_SOURCE}`)() as (el: Element) => Record<string, unknown>;
export const candidates = new Function(`return ${CANDIDATES_SOURCE}`)() as () => {
    fingerprint: Record<string, unknown>;
    selector: string;
}[];

const FIELDS = ['tag', 'id', 'name', 'type', 'placeholder', 'ariaLabel', 'text'] as const;

/**
 * A fingerprint without empty values, its fields in a fixed order, so two equal fingerprints have the same JSON.
 *
 * @param raw what the browser code returned, or a fingerprint read from the baseline file
 */
export function normalize(raw: Record<string, unknown> | Fingerprint): Fingerprint {
    const source = raw as Record<string, unknown>;
    const out: Fingerprint = {};
    for (const field of FIELDS) {
        const value = source[field];
        if (typeof value === 'string' && value.trim()) out[field] = value;
    }
    const classes = Array.isArray(source.classes)
        ? source.classes.filter((c): c is string => typeof c === 'string' && !!c)
        : [];
    if (classes.length) out.classes = classes;
    return out;
}

/** True if both describe the element the same way. */
export function sameFingerprint(a: Fingerprint | undefined, b: Fingerprint | undefined): boolean {
    return !!a && !!b && JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}
