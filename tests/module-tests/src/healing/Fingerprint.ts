/** What an element looked like when its locator last worked. Empty values are left out. */
export interface Fingerprint {
    /** Lowercase tag name. */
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
    /** Visible text, up to 80 characters; not for form fields. */
    text?: string;
    /** CSS classes. */
    classes?: string[];
    /** An explicit role attribute. */
    role?: string;
    /** The text of its labels (getByLabel). */
    label?: string;
    /** The alt attribute (getByAltText). */
    alt?: string;
    /** The title attribute (getByTitle). */
    title?: string;
    /** The data-testid attribute (getByTestId). */
    testId?: string;
}

/** Browser code: an element's {@link Fingerprint}. Shared with CANDIDATES_SOURCE so both compute it the same way. */
export const CAPTURE_SOURCE = `el => {
  const attr = n => { const v = el.getAttribute(n); return v && v.trim() ? v.trim() : null; };
  const formField = ['input', 'textarea', 'select'].includes(el.tagName.toLowerCase());
  const text = formField ? '' : (el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
  const textOf = e => (e.innerText || e.textContent || '').trim().replace(/\\s+/g, ' ');
  const labelledBy = (attr('aria-labelledby') || '').split(/\\s+/).map(id => id && document.getElementById(id)).filter(Boolean);
  const label = [...(el.labels || []), ...labelledBy].map(textOf).filter(Boolean).join(' ').slice(0, 80);
  return {
    tag: el.tagName.toLowerCase(),
    id: el.id || null,
    name: attr('name'),
    type: attr('type'),
    placeholder: attr('placeholder'),
    ariaLabel: attr('aria-label'),
    text: text || null,
    classes: [...el.classList],
    role: attr('role'),
    label: label || null,
    alt: attr('alt'),
    title: attr('title'),
    testId: attr('data-testid')
  };
}`;

/** The most elements one scan looks at. */
export const MAX_CANDIDATES = 3000;

/** Browser code: every element with its fingerprint and a unique selector (`#id`, `tag[name]`, or a path). */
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

/**
 * Browser code: Playwright locators for an element, best first, as `[method, ...arguments]`. They are guesses; the
 * healer keeps the first that finds exactly this element.
 */
export const LOCATOR_HINTS_SOURCE = `el => {
  const attr = n => { const v = el.getAttribute(n); return v && v.trim() ? v.trim() : null; };
  const clean = s => (s || '').trim().replace(/\\s+/g, ' ');
  const tag = el.tagName.toLowerCase();
  const type = (attr('type') || '').toLowerCase();
  const implied = () => {
    if (tag === 'button') return 'button';
    if (tag === 'a' && el.hasAttribute('href')) return 'link';
    if (tag === 'input') {
      if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'checkbox' || type === 'radio') return type;
      if (type === 'search') return 'searchbox';
      if (type === 'number') return 'spinbutton';
      if (type === 'range') return 'slider';
      if (['', 'text', 'email', 'tel', 'url', 'password'].includes(type)) return type === 'password' ? null : 'textbox';
      return null;
    }
    if (tag === 'textarea') return 'textbox';
    if (tag === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'img' && attr('alt')) return 'img';
    return { option: 'option', li: 'listitem', tr: 'row', td: 'cell', th: 'columnheader', table: 'table', dialog: 'dialog', nav: 'navigation' }[tag] || null;
  };
  const role = (attr('role') || '').split(/\\s+/)[0] || implied();
  const labelledBy = (attr('aria-labelledby') || '').split(/\\s+/).map(id => id && document.getElementById(id)).filter(Boolean);
  const labels = [...(el.labels || []), ...labelledBy].map(e => clean(e.innerText || e.textContent)).filter(Boolean);
  const fromContent = ['button', 'link', 'heading', 'cell', 'columnheader', 'option', 'menuitem', 'tab', 'checkbox', 'radio', 'row'];
  const name = attr('aria-label') || labels.join(' ') || (tag === 'img' ? attr('alt') : null)
    || (fromContent.includes(role) ? clean(el.innerText).slice(0, 80) : null) || attr('title');
  const text = ['input', 'textarea', 'select'].includes(tag) ? '' : clean(el.innerText);
  const hints = [];
  if (attr('data-testid')) hints.push(['getByTestId', attr('data-testid')]);
  if (role && name) hints.push(['getByRole', role, { name, exact: true }]);
  if (labels.length) hints.push(['getByLabel', labels[0], { exact: true }]);
  if (attr('placeholder')) hints.push(['getByPlaceholder', attr('placeholder'), { exact: true }]);
  if (attr('alt')) hints.push(['getByAltText', attr('alt'), { exact: true }]);
  if (attr('title')) hints.push(['getByTitle', attr('title'), { exact: true }]);
  if (text && text.length <= 80) hints.push(['getByText', text, { exact: true }]);
  return hints;
}`;

/** The browser functions, built from their source. */
export const capture = new Function(`return ${CAPTURE_SOURCE}`)() as (el: Element) => Record<string, unknown>;
export const candidates = new Function(`return ${CANDIDATES_SOURCE}`)() as () => {
    fingerprint: Record<string, unknown>;
    selector: string;
}[];
export const locatorHints = new Function(`return ${LOCATOR_HINTS_SOURCE}`)() as (
    el: Element,
) => [string, ...unknown[]][];

const FIELDS = ['tag', 'id', 'name', 'type', 'placeholder', 'ariaLabel', 'text'] as const;

/** Fields for getBy* locators; stored after the classes. */
const EXTRA_FIELDS = ['role', 'label', 'alt', 'title', 'testId'] as const;

/**
 * A fingerprint without empty values, in a fixed field order.
 *
 * @param raw - from the browser or the baseline file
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
    for (const field of EXTRA_FIELDS) {
        const value = source[field];
        if (typeof value === 'string' && value.trim()) out[field] = value;
    }
    return out;
}

/** Whether both fingerprints are equal. */
export function sameFingerprint(a: Fingerprint | undefined, b: Fingerprint | undefined): boolean {
    return !!a && !!b && JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}
