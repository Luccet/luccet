// SPDX-License-Identifier: MIT
// luccet.js 2.2.0: built from src/ by tools/concat.js. Edit the sources, not this file.
//# allFunctionsCalledOnLoad
(function (global) {
  'use strict';
  var defs = {};
  var cache = {};
  function require(name) {
    var id = name.replace(/^\.\//, '').replace(/\.js$/, '');
    if (!cache[id]) {
      cache[id] = { exports: {} };
      defs[id](cache[id], cache[id].exports, require);
    }
    return cache[id].exports;
  }
  // ---- src/diag.js
  defs['diag'] = function (module, exports, require) {
// The diagnostic codes, each with its effect on what the author wrote, and
// report(), behind the parser's ctx.report. The severity follows from the
// effect (docs/diagnostics.html#severity):
//   lost     something the author wrote (text, a line or a block of the note,
//            a footnote's definition) does not reach the page: an error;
//   changed  it reaches the page with another structure or meaning (the rest
//            of the note inside a block, a construct cut short): an error;
//   kept     it reaches the page as written, as text or with an attribute or
//            an option not applied, which is probably not what was meant: a
//            warning;
//   hint     the page is what the author meant: an info.

const LOST = 'lost';
const CHANGED = 'changed';
const KEPT = 'kept';
const HINT = 'hint';
const SEVERITY_OF = { lost: 'error', changed: 'error', kept: 'warning', hint: 'info' };

// Every code the parser and the transforms report (transform.js reads the
// severities too). The runtime and the command line have codes of their own.
const EFFECT = {
  'block.unclosed': CHANGED,
  'block.closer-mismatch': CHANGED,
  'block.stray-closer': KEPT,
  'block.closer-count': HINT,
  'block.opener-junk': CHANGED,
  'block.bad-opener': KEPT,
  'block.spaced-name': KEPT,
  'block.unclosed-fence': CHANGED,
  'fence.info-junk': KEPT,
  'html.unclosed': CHANGED,
  'html.stray-closer': HINT,
  'html.wrapper': KEPT,
  // Verbatim, so kept; a formatting tag such as <b> also carries on into the
  // paragraphs after it in the browser, which an HTML hazard check would split
  // out as an error.
  'html.inline-unclosed': KEPT,
  'html.inline-escaped': HINT,
  'math.unclosed': CHANGED,
  'math.opener-tail': CHANGED,
  'math.closer-tail': KEPT,
  'math.inline-display': KEPT,
  'math.unclosed-inline': KEPT,
  'math.bracket': KEPT,
  'math.suspect-price': KEPT,
  // In a formula (src/tex.js): it is shown as its TeX.
  'tex.unknown': CHANGED,
  'tex.unsupported': CHANGED,
  'tex.unbalanced': CHANGED,
  'tex.argument': CHANGED,
  'tex.script': CHANGED,
  'tex.misplaced': CHANGED,
  'tex.macro': CHANGED,
  'tex.limit': CHANGED,
  'attr.overridden': KEPT,
  'html.self-closed': CHANGED,
  'attr.malformed': KEPT,
  'attributes.orphan': KEPT,
  'attributes.raw': KEPT,
  'table.stray-delimiter': KEPT,
  'table.row-unterminated': KEPT,
  'table.misplaced-separator': KEPT,
  'table.extra-cell': KEPT,
  'cell.orphan': KEPT,
  'leaf.demoted': KEPT,
  'leaf.void-content': KEPT,
  'inline.unclosed': KEPT,
  'inline.glued': KEPT,
  'footnote.undefined': KEPT,
  'footnote.duplicate': LOST,
  'footnote.nested': KEPT,
  'footnote.unused': HINT,
  'latex.delimiters': KEPT,
  'latex.linebreak': KEPT,
  'nesting.limit': CHANGED,
  'doc.frontmatter': KEPT,
  'meta.conflict': KEPT, // the head's value, which is the author's too
  'meta.duplicate': KEPT, // the first value, as an id.duplicate keeps the first id
  'meta.malformed': LOST,
  'meta.nested': LOST,
  'name.reserved': KEPT,
  'tag.not-allowed': KEPT,
  'table.body': KEPT,
  'id.invalid': KEPT,
  'id.duplicate': KEPT,
  'ref.dangling': KEPT,
  'ref.unreferenceable': KEPT,
  'use.late': LOST,
  'name.unknown': HINT,
};

const SEVERITY = {};
for (const code of Object.keys(EFFECT)) SEVERITY[code] = SEVERITY_OF[EFFECT[code]];

// Appends one diagnostic. `start` and `end` are offsets into the normalised
// source (end exclusive; defaults to start). An unknown code is a bug in the
// engine, so it throws rather than reporting something unlisted.
function report(ctx, code, start, end, message, hint) {
  const severity = SEVERITY[code];
  if (!severity) throw new Error(`luccet: unknown diagnostic code ${code}`);
  const d = { code, severity, message, position: ctx.position(start, end == null ? start : end) };
  if (hint) d.hint = hint;
  ctx.diagnostics.push(d);
  return d;
}

// Document order, then code, so output is stable whatever order phases report in.
function sortDiagnostics(list) {
  return list.sort(
    (a, b) =>
      a.position.start.offset - b.position.start.offset ||
      a.position.end.offset - b.position.end.offset ||
      (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
  );
}

module.exports = { EFFECT, SEVERITY_OF, SEVERITY, report, sortDiagnostics };
  };
  // ---- src/scan.js
  defs['scan'] = function (module, exports, require) {
// The lexical pieces the block and inline parsers share: source
// normalisation, the character classes, the `{…}` attribute-group parser,
// and the reserved-name and custom-element tests.

// CRLF and CR become LF, a leading BOM goes, NUL becomes U+FFFD. Every
// offset in the AST and the diagnostics refers to the string this returns.
function normalise(source) {
  let s = String(source == null ? '' : source);
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return s.replace(/\r\n?/g, '\n').replace(/\0/g, '�');
}

// The character classes, as sticky regexes for matchAt: IDENT for ids,
// classes and references (no `:` and no `.`), NAME for element names, KEY
// for attribute names, LABEL for footnote labels (a digit may lead), VALUE
// for an unquoted attribute value.
const IDENT = /[\p{L}_][\p{L}\p{M}\p{N}_-]*/uy;
const NAME = /\p{L}[\p{L}\p{M}\p{N}_-]*/uy;
const KEY = /[\p{L}_][\p{L}\p{M}\p{N}_:.-]*/uy;
const LABEL = /[\p{L}\p{M}\p{N}_-]+/uy;
const VALUE = /[^\s"'=<>`{}]+/y;

// The index just after a match of the sticky `re` at text[i], or -1.
function matchAt(re, text, i) {
  re.lastIndex = i;
  return re.test(text) ? re.lastIndex : -1;
}

function isAsciiAlnum(c) {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

// ASCII punctuation: what a backslash escapes.
function isAsciiPunct(c) {
  return (c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126);
}

// Space, tab or newline: the `ws` of the attribute grammar.
function isWs(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n';
}

function skipWs(text, i, end) {
  while (i < end && isWs(text[i])) i++;
  return i;
}

const asciiLower = (s) => s.replace(/[A-Z]+/g, (m) => m.toLowerCase());

// o[k] = v as an own data property. `__proto__` is an attribute name like any
// other, and a plain assignment would set the prototype instead.
function put(o, k, v) {
  if (k === '__proto__') Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
  else o[k] = v;
  return o;
}

// Elements luccet never produces, whatever the schema says; the names `luccet`,
// `t-*` and `end` are reserved too. `:::meta` is a core block, and
// `:::script`, `:::style`, `:::html` get their own report, so block.js
// handles those names before asking.
const RESERVED_TAGS = new Set('base body head html link main meta noscript script style template title'.split(' '));

function isReservedName(name) {
  return RESERVED_TAGS.has(name) || name === 'luccet' || name === 'end' || name.startsWith('t-');
}

// A class authors may not write, as luccet uses it on its own elements: `luccet`
// and `t-*`, case-sensitively (`.Luccet` is an ordinary class).
function isReservedClass(name) {
  return name === 'luccet' || name.startsWith('t-');
}

// HTML's valid custom-element name, as written: lower-case start, a hyphen,
// and none of the names HTML reserves.
const PCEN =
  /^[a-z][-.0-9_a-z\u00b7\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u037d\u037f-\u1fff\u200c\u200d\u203f\u2040\u2070-\u218f\u2c00-\u2fef\u3001-\ud7ff\uf900-\ufdcf\ufdf0-\ufffd\u{10000}-\u{effff}]*$/u;
const NOT_CUSTOM = new Set('annotation-xml color-profile font-face font-face-src font-face-uri font-face-format font-face-name missing-glyph'.split(' '));
const isCustomName = (n) => n.includes('-') && PCEN.test(n) && !NOT_CUSTOM.has(n);

// ---------------------------------------------------------------- attributes

// Parses the attribute group whose `{` is text[i], looking no further than
// `limit`:
//
//   "{" ws* ITEM (ws+ ITEM)* ws* "}"    ITEM = #IDENT | .IDENT | KEY=VALUE | KEY
//
// A quote opens only right after `=`, and inside quotes nothing is special
// (no escapes). Returns
//
//   null                          no candidate: no unquoted `}` follows, or
//                                 an unquoted `{` comes first (abort, which
//                                 keeps `{{{{…` linear);
//   {end, empty: true}            `{}`, or only whitespace inside: not a group;
//   {end, ok: false, bad}         a candidate that does not parse; `bad` is
//                                 the index of the first rejected character;
//   {end, ok: true, strong, attrs, idAt, classAt, keyAt, reserved}
//
// `end` is the index just after the `}`. `strong`: the group holds an `#id`,
// a `.class` or a `key=value`; one of bare keys only (`{open}`) is weak, and
// several positions take strong groups only. `attrs` is flat and in emission
// order: `id` (the last wins), then `class` (space-separated, accumulated),
// then the other keys, ASCII-lower-cased as the browser does, in the order
// first written (the last value wins); a bare key's value is ''. `idAt` is
// the index of the winning id (its `#`, or the first letter of `id=`), or -1;
// `classAt` that of the first class kept (its `.`, or the first letter of
// `class=`), or -1; `keyAt` maps each other key to the index of its last
// occurrence. Callers point diagnostics at them. `reserved` lists what was
// dropped for `name.reserved` (the key `data-t`, the classes `luccet` and
// `t-*`), as {at, length, text, kind}.
function parseAttrs(text, i, limit) {
  let j = i + 1;
  let q = '';
  for (; j < limit; j++) {
    const c = text[j];
    if (q) {
      if (c === q) q = '';
      continue;
    }
    if (c === '}') break;
    if (c === '{') return null;
    if ((c === '"' || c === "'") && text[j - 1] === '=') q = c;
  }
  if (j >= limit) return null;
  const end = j + 1;
  let k = skipWs(text, i + 1, j);
  if (k === j) return { end, empty: true };

  let id;
  let idAt = -1;
  let classAt = -1;
  const classes = [];
  const rest = Object.create(null);
  const keyAt = Object.create(null);
  const reserved = [];
  const overridden = []; // an id or a key written again in the group: {at, length, text, kind}
  let idEnd = -1;
  let strong = false;
  const fail = (at) => ({ end, ok: false, bad: at });
  const addClasses = (list, at, length) => {
    for (const c of list) {
      if (isReservedClass(c)) reserved.push({ at, length, text: c, kind: 'class' });
      else if (classes.push(c) === 1) classAt = at;
    }
  };

  while (k < j) {
    const c = text[k];
    if (c === '#' || c === '.') {
      const e = matchAt(IDENT, text, k + 1);
      if (e < 0) return fail(k + 1);
      const name = text.slice(k + 1, e);
      strong = true;
      if (c === '#') {
        if (id !== undefined) overridden.push({ at: idAt, length: idEnd - idAt, text: id, kind: 'id', now: name });
        id = name;
        idAt = k;
        idEnd = e;
      } else addClasses([name], k, e - k);
      k = e;
    } else {
      const e = matchAt(KEY, text, k);
      if (e < 0) return fail(k);
      const at = k;
      const key = asciiLower(text.slice(k, e));
      k = e;
      let value = '';
      if (text[k] === '=') {
        strong = true;
        k++;
        const quote = text[k];
        if (quote === '"' || quote === "'") {
          const close = text.indexOf(quote, k + 1);
          value = text.slice(k + 1, close);
          k = close + 1;
        } else {
          const v = matchAt(VALUE, text, k);
          if (v < 0) return fail(k);
          value = text.slice(k, v);
          k = v;
        }
      }
      if (key === 'id') {
        if (id !== undefined) overridden.push({ at: idAt, length: idEnd - idAt, text: id, kind: 'id', now: value });
        id = value;
        idAt = at;
        idEnd = k;
      } else if (key === 'class') addClasses(value.split(/[ \t\n]+/).filter(Boolean), at, e - at);
      else if (key === 'data-t') reserved.push({ at, length: e - at, text: text.slice(at, e), kind: 'key' });
      else {
        if (key in rest) overridden.push({ at: keyAt[key], length: key.length, text: key, kind: 'key' });
        rest[key] = value;
        keyAt[key] = at;
      }
    }
    if (k < j && !isWs(text[k])) return fail(k);
    k = skipWs(text, k, j);
  }

  const attrs = {};
  if (id !== undefined) attrs.id = id;
  if (classes.length) attrs.class = classes.join(' ');
  for (const key in rest) put(attrs, key, rest[key]);
  return { end, ok: true, strong, attrs, idAt, classAt, keyAt, reserved, overridden };
}

// Reports `name.reserved` for what parseAttrs dropped from a group that was
// used, and `attr.overridden` for an id or a key it holds twice (the last
// wins). `toOffset(index)` maps a text index to a source offset.
function reportReserved(ctx, res, toOffset) {
  for (const o of res.overridden || []) {
    const at = toOffset(o.at);
    if (o.kind === 'id') ctx.report('attr.overridden', at, at + o.length, `the id "${o.text}" is replaced by "${o.now}", written later in the same group; an element has one id`, `keep one: remove #${o.text}, or #${o.now}`);
    else ctx.report('attr.overridden', at, at + o.length, `\`${o.text}\` is written again later in the same group, and that value wins`, 'keep one of them');
  }
  for (const r of res.reserved) {
    const at = toOffset(r.at);
    if (r.kind === 'key')
      ctx.report('name.reserved', at, at + r.length, `the attribute "${r.text}" is reserved for luccet's own use and is dropped`, 'remove it; luccet sets data-t itself');
    else
      ctx.report('name.reserved', at, at + r.length, `the class "${r.text}" is reserved for luccet's own use and is dropped`, 'choose a class that is not "luccet" and does not start with "t-"');
  }
}

// ---------------------------------------------------------------- raw HTML hazards

// What in raw HTML would hide the rest of the page once the browser reads it
// (docs/elements.html#raw-hazards), read as the browser's tokenizer reads
// it, with no DOM: a comment, or a CDATA section in svg or math, never
// closed; a tag never ended with `>` (a quote left open in it, say); an
// element whose content is text (script, style, textarea, title, xmp,
// iframe, noembed, noframes, noscript) without its end tag, or a plaintext,
// which has none; a template or a select left open; and `/>` on an element
// that is not void, which HTML ignores, outside svg and math, where it
// closes. Returns the first, {kind, name, at, end} with offsets in s
// (kind: 'comment', 'tag', 'text', 'open' or 'self'), or null.
const TEXT_ELEMENT = new Set('script style textarea title xmp iframe noembed noframes noscript'.split(' '));
const VOID_ELEMENT = new Set('area base br col embed hr img input link meta source track wbr param keygen'.split(' '));
const HELD = new Set(['template', 'select']);
const textEnd = new Map(); // a text element's name -> its end tag, as a sticky-free global regex
const isTagSpace = (c) => c === 32 || c === 9 || c === 10 || c === 12 || c === 13;
const isAlpha = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
function htmlHazard(s) {
  let i = s.indexOf('<');
  if (i < 0) return null;
  const n = s.length;
  const open = { template: [], select: [] }; // each one's start tags still open: at, end
  let foreign = 0; // svg or math depth
  for (; i >= 0 && i < n; i = s.indexOf('<', i)) {
    if (s.startsWith('<!--', i)) {
      if (s.startsWith('<!-->', i) || s.startsWith('<!--->', i)) {
        i += s[i + 4] === '>' ? 5 : 6;
        continue;
      }
      const e = s.indexOf('-->', i + 4);
      if (e < 0) return { kind: 'comment', name: '<!--', at: i, end: i + 4 };
      i = e + 3;
      continue;
    }
    if (foreign && s.startsWith('<![CDATA[', i)) {
      const e = s.indexOf(']]>', i + 9);
      if (e < 0) return { kind: 'comment', name: '<![CDATA[', at: i, end: i + 9 };
      i = e + 3;
      continue;
    }
    const c = s.charCodeAt(i + 1);
    if (c === 33 || c === 63) {
      // `<!…>` or `<?…>`: a bogus comment, to the next `>`
      const e = s.indexOf('>', i + 2);
      if (e < 0) return { kind: 'tag', name: s.slice(i, i + 2), at: i, end: i + 2 };
      i = e + 1;
      continue;
    }
    const close = c === 47;
    const k0 = close ? i + 2 : i + 1;
    if (!isAlpha(s.charCodeAt(k0))) {
      i++;
      continue;
    }
    let k = k0;
    while (k < n && !isTagSpace(s.charCodeAt(k)) && s[k] !== '/' && s[k] !== '>') k++;
    const name = s.slice(k0, k).toLowerCase();
    // The attributes, to the `>`: a `/` right before it, outside a value, self-closes.
    let j = k;
    let self = false;
    while (j < n && s[j] !== '>') {
      const ch = s.charCodeAt(j);
      if (ch === 47) {
        self = s[j + 1] === '>';
        j++;
      } else if (isTagSpace(ch)) j++;
      else {
        const a0 = j; // an attribute's name; an `=` that starts it is part of it
        while (j < n && !isTagSpace(s.charCodeAt(j)) && s[j] !== '/' && s[j] !== '>' && (s[j] !== '=' || j === a0)) j++;
        while (j < n && isTagSpace(s.charCodeAt(j))) j++;
        if (s[j] !== '=') continue;
        j++;
        while (j < n && isTagSpace(s.charCodeAt(j))) j++;
        if (s[j] === '"' || s[j] === "'") {
          const e = s.indexOf(s[j], j + 1);
          if (e < 0) return { kind: 'tag', name, at: i, end: k };
          j = e + 1;
        } else while (j < n && !isTagSpace(s.charCodeAt(j)) && s[j] !== '>') j++; // unquoted: a `/` is part of it
        self = false;
      }
    }
    if (j >= n) return { kind: 'tag', name, at: i, end: k };
    const after = j + 1;
    i = after;
    if (close) {
      if (name === 'svg' || name === 'math') foreign = Math.max(0, foreign - 1);
      else if (!foreign && HELD.has(name)) open[name].length -= open[name].length ? 2 : 0;
      continue;
    }
    if (name === 'svg' || name === 'math') {
      if (!self) foreign++;
      continue;
    }
    if (foreign) continue; // there `/>` closes, and no element's content is text
    if (self && !VOID_ELEMENT.has(name)) return { kind: 'self', name, at: k0 - 1, end: after };
    if (name === 'plaintext') return { kind: 'text', name, at: k0 - 1, end: after };
    if (TEXT_ELEMENT.has(name)) {
      let re = textEnd.get(name);
      if (!re) textEnd.set(name, (re = new RegExp(`</${name}[\\t\\n\\f\\r />]`, 'gi')));
      re.lastIndex = after;
      const m = re.exec(s);
      if (!m) return { kind: 'text', name, at: k0 - 1, end: after };
      i = m.index;
      continue;
    }
    if (HELD.has(name)) open[name].push(k0 - 1, after);
  }
  const t = open.template;
  const sel = open.select;
  if (!t.length && !sel.length) return null;
  const name = !sel.length || (t.length && t[0] < sel[0]) ? 'template' : 'select';
  return { kind: 'open', name, at: open[name][0], end: open[name][1] };
}

module.exports = {
  normalise,
  IDENT,
  NAME,
  LABEL,
  matchAt,
  isAsciiAlnum,
  isAsciiPunct,
  skipWs,
  put,
  isReservedName,
  isCustomName,
  parseAttrs,
  reportReserved,
  htmlHazard,
};
  };
  // ---- src/ast.js
  defs['ast'] = function (module, exports, require) {
// The parse context, positions, inline source spans and visit(). Positions
// are unist's: 1-based line and column, 0-based offset into the normalised
// source, end exclusive; a column counts UTF-16 code units, a tab being one.

const diag = require('./diag');

function lineStarts(src) {
  const starts = [0];
  for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

// Everything one parse shares: the normalised source, its line table, the
// options and schema, the diagnostics, and once-per-note flags.
function createContext(src, opts) {
  const starts = lineStarts(src);
  let last = 0; // the line found last time: lookups mostly move forward
  const ctx = {
    src,
    starts,
    opts,
    schema: (opts && opts.schema) || { block: {}, leaf: {}, inline: {} },
    diagnostics: [],
    flags: Object.create(null),
    point(offset) {
      let lo;
      const n = starts.length;
      if (offset >= starts[last] && (last + 1 >= n || offset < starts[last + 1])) lo = last;
      else if (last + 1 < n && offset >= starts[last + 1] && (last + 2 >= n || offset < starts[last + 2])) lo = ++last;
      else {
        lo = 0;
        let hi = starts.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (starts[mid] <= offset) lo = mid;
          else hi = mid - 1;
        }
        last = lo;
      }
      return { line: lo + 1, column: offset - starts[lo] + 1, offset };
    },
    position(start, end) {
      return { start: ctx.point(start), end: ctx.point(end == null ? start : end) };
    },
    report(code, start, end, message, hint) {
      return diag.report(ctx, code, start, end, message, hint);
    },
  };
  return ctx;
}

// ---------------------------------------------------------------- spans

// A span is inline source handed from the block parser to the inline parser:
// `text`, the characters after prefixes and stripping, and `segs`, a flat
// array of pairs [at, offset, at, offset, …]: text[at] and the characters
// after it, up to the next pair, were copied from the source starting at
// `offset`. A joining '\n' is its own pair, at the offset of the line's
// newline. `empty` is the offset to use when the text is empty. So every
// inline node and diagnostic gets exact source columns, across quote
// prefixes, list indentation and joined lines.
function createSpan(empty) {
  return { text: '', segs: [], empty: empty || 0 };
}

function spanAdd(span, str, offset) {
  if (!str) return span;
  span.segs.push(span.text.length, offset);
  span.text += str;
  return span;
}

// The source offset of text[i]. For i = text.length, the offset just after
// the last character.
function spanStart(span, i) {
  const n = span.text.length;
  if (!n) return span.empty;
  if (i >= n) return spanStart(span, n - 1) + 1;
  const s = span.segs;
  let lo = 0;
  let hi = s.length / 2 - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s[mid * 2] <= i) lo = mid;
    else hi = mid - 1;
  }
  return s[lo * 2 + 1] + (i - s[lo * 2]);
}

// The source offset just after text[i - 1]: the end of a node whose text
// ends before index i.
function spanEnd(span, i) {
  return i > 0 ? spanStart(span, i - 1) + 1 : spanStart(span, 0);
}

// The position of text[a…b). An empty range is a point at a.
function spanPosition(ctx, span, a, b) {
  const start = spanStart(span, a);
  return ctx.position(start, b > a ? spanEnd(span, b) : start);
}

// ---------------------------------------------------------------- trees

// unist-util-visit, the subset luccet needs: visit(tree, [type,] fn), with
// fn(node, index, parent). Returning false skips the node's children. The
// walk keeps its own stack, so a deep tree cannot overflow the call stack;
// a child list is read live, as a loop would, so fn may change it.
function visit(tree, type, fn) {
  if (typeof type === 'function') {
    fn = type;
    type = null;
  }
  const frames = []; // [node, next child index] for each node whose children are being visited
  const enter = (node, index, parent) => {
    const r = !type || node.type === type ? fn(node, index, parent) : undefined;
    if (r !== false && node.children) frames.push(node, 0);
  };
  enter(tree, null, null);
  while (frames.length) {
    const k = frames.length - 2;
    const node = frames[k];
    const i = frames[k + 1];
    const kids = node.children;
    if (!kids || i >= kids.length) {
      frames.length = k;
      continue;
    }
    frames[k + 1] = i + 1;
    enter(kids[i], i, node);
  }
}

module.exports = { createContext, createSpan, spanAdd, spanStart, spanEnd, spanPosition, visit };
  };
  // ---- src/entities.js
  defs['entities'] = function (module, exports, require) {
// Generated by tools/entities.py from Python's html.entities.html5; do not
// edit. The 2125 named character references HTML defines, compressed
// as the generator describes, and decode() for the body of a reference,
// between `&` and `;`.

const P = '!"#$%&()*+,-./:;<=>?@[]^_`{|}~';
const T = ['rrow', 'ar', 'Equal', 'ight', 'Vector', 'dot', 'acute', 'le', 'ilde', 'on', 'er', 'nt', 'irc', 'cy', 'im', 'edil', 'ac', 'set'];
const BASES = { fr: 0x1D504, opf: 0x1D538, scr: 0x1D49C };
const D =
  '!ÆAElig"&MP"Á>"Ăbreve"Âc_#Аy"Àgrave"Αlpha"Ām}r"⩓nd"Ąog["ҿpplyFuncti["Åring"ڲssign"Ãt@"Äuml!ٴB}kslash#⫧rv$ݤwed"Б`"ړecause#֊rnoullis#Βta"˘reve"֊scr"ڬumpeq!ЧCH`"©OPY"Ć>#ܰp$֣italDiff]e^ialD#֋y?ys"Čc/[#Ç|#Ĉ_#ڎ[i^"Ċ="¸|la#·^]Dot"֋fr"Χhi"۷_?Dot(۴Minus(۳Plus(۵T{es"ڐlockwiseC[tourI^egral$ѻseCurlyDoub?Quote,ѷQuote"ڕol[&⩴e#ڿngrue^$ڍi^$ڌtourI^egral#ՠpf$ٮroduct#ڑu^]ClockwiseC[tourI^egral"⨯ross"ܱup$ګCap!֣DD#⤑otrahd"ЂJ`"ЅS`"ЏZ`"ѿagg]#׿rr#⫤shv"Ďc/[#Дy"٥el$Δta"´i}riticalAcute-˙Dot-˝Doub?Acute-`Grave-˜T@$ܢm[d#֤ff]e^ialD"¨ot$ԺDot$ڮ:#ڍub?C[tourI^egral(¨Dot*رwnA.(خLeftA.,زR;A.,⫤Tee)⟸[gLeftA.-⟺eftR;A.,⟹R;A.(ذR;A.-܆Tee(دUpA.*سDownA.(ڃV]ticalB/#ױwnA.+⤓B/+ٓUpA.%̑Breve%⥐LeftR;<*⥞Tee<*؛<-⥖torB/%⥟R;Tee<+؟<-⥗ctorB/%܂Tee)؅A.%رa."Đstrok!ŊENG"ÐTH"É>"Ěc/[#Ê_#Эy"Ė="Ègrave"٦?me^"Ēm}r#◻ptySmallSqu/e&▫V]ySmallSqu/e"Ęog["Εpsil["⩵qual&ڠT@$تilibrium"֎scr#⩳{"Ηta"Ëuml"١xists#֥p[e^ialE!ФF`"◼il?dSmallSqu/e(▪V]ySmallSqu/e"ٞorAll#֏uri]trf"֏scr!ЃGJ`">T"Γamma&Ϝd"Ğbreve"Ģc|#Ĝ_#Гy"Ġ="ܷg"ۃreat]:-ܹlLess)ۅFull:)⪢Great])ەLess)⩾Sla^:)ۑT@"ۉt!ЪHARD`"ˇ}ek#^t"Ĥc_"ժfr"թilb]tSp}e"իopf#─riz[talLine"թscr#Ħtrok"ڬumpDownHump%ڭ:!ЕIE`"ĲJlig"ЁO`"Í>"Îc_#Иy"İ="կfr"Ìgrave"կm#Ī}r$֦gin/yI#ذplies"ڊ^$ډegral%ܠrsecti[#Ӂvisib?Comma+ӀT{es"Įog[#Ιta"ծscr"Ĩt@"Іuk`#Ïml!ĴJc_#Йy"Јs]`"Єuk`!ХKH`"ЌJ`"Κappa"Ķc|#Кy!ЉLJ`"<T"Ĺ>#Λmbda#⟪ng#հpl}etrf#׼rr"Ľc/[#Ļ|#Лy"⟨eftAng?Br}ket&׮.+قB/+ؤR;A.%ݦCeiling%⟦Doub?Br}ket(⥡wnTee<*ء<-⥙torB/%ݨFloor%ײR;A.+⥎<%܁Tee)؂A.)⥚<&ܐriang?-⧏eB/-ܒe:%⥑UpDown<(⥠Tee<(؝<-⥘rB/%ؚ<,⥒B/%خa.%زr;a.#ܸss:Great]%ۄFull:%۔Great]%⪡Less%⩽Sla^:%ېT@"ܶl#ظefta."Ŀmi="⟵[gLeftA.*⟷R;A.%⟶R;A.%⟸?fta.*⟺r;a.%⟹r;a.#׷w]LeftA.&׶R;A."հscr#؎h#Łtrok"ۈt!⤅Map"М`"ҽediumSp}e#֑lli^rf"ٱinusPlus"֑scr"Μu!ЊNJ`"Ń>"Ňc/[#Ņ|#Нy"ѩegativeMediumSp}e*ѩThickSp}e-ѩnSp}e*ѩV]yThinSp}e#ۉstedGreat]Great](ۈLessLess#\nwLine"ҾoBreak# nBreakingSp}e#ճpf#⫬t$ۀC[grue^%ۋupCap$ڄDoub?V]ticalB/$٧E?me^%ھqual*ڠ̸T@%٢xists$ۍGreat],ۏ:,ۅ̸Full:,ۉ̸Great],ۗLess,⩾̸Sla^:,ۓT@$ڬ̸HumpDownHump)ڭ̸:$݈LeftTriang?-⧏̸ng?B/-݊ng?:&یss)ێ:)ۖGreat])ۈ̸Less)⩽̸Sla^:)ےT@$⪢̸NestedGreat]Great]+⪡̸LessLess$۞Precedes-⪯̸:-ܾSla^:$٪Rev]seE?me^%݉;Triang?-⧐̸ang?B/-݋ang?:$̸ۭSqu/eSub~-݀b~:-ۮ̸p]~-݁p]~:%⃒۠ub~+ۦ:&۟cceeds-⪰̸:-ܿSla^:-۝̸T@&⃒ۡp]~-ۧ:$ڟT@*ڢ:*ڥFull:*ڧT@$ڂV]ticalB/"Ñt@"Νu!ŒOElig"Ó>"Ôc_#Оy"Ődbl}"Ògrave"Ōm}r#Ωega#Οicr["ѺpenCurlyDoub?Quote+ѶQuote"⩔r"Øslash"Õt@$⨷mes"Öuml"Ҝv]B/&⏞r}e*⎴ket%⏜P/e^hesis!٠P/tialD"П`"Φhi"Πi"±lusMinus"ժoinc/eplane#շpf"⪻r#ۘecedes*⪯:*ۚSla^:*ۜT@#ґ{e#٭oduct$ڕporti[,ٻal"Ψsi!"QUOT"ոopf!⤐RB/r"®EG"Ŕ>#⟫ng#׾rr%⤖tl"Řc/[#Ŗ|#Рy"պe#٩v]seE?me^*ةquilibrium)⥯UpEquilibrium"պfr"Ρho"⟩;Ang?Br}ket(װ.,كB/,آLeftA.&ݧCeiling&⟧Doub?Br}ket)⥝wnTee<+ؠ<-⥕ctorB/&ݩFloor&܀Tee*؄A.*⥛<(ܑriang?-⧐?B/-ܓ?:&⥏UpDown<)⥜Tee<)؜<-⥔orB/&؞<-⥓B/&ذa."ջopf#⥰undImplies"عr;a."չscr#؏h"⧴u?Delayed!ЩSHCH`#Ш`"ЬOFT`"Ś>"⪼c#Š/[#Ş|#Ŝ_#Сy"ױhortDownA.&׮LeftA.&װR;A.&ׯUpA."Σigma"ٶmallC_?"ٸqrt#□u/e(۱I^]secti[(ۭSub~-ۯt:*ۮp]~-۰~:(۲Uni["ܤt/"ܮub$ܮ~(ۤ:#ۙcceeds*⪰:*ۛSla^:*۝T@$٩hThat#ٯm#ܯp$ۡ]~*ۥ:$ܯ~!ÞTHORN"րRADE"ЋSH`#Ц`"\tab#Τu"Ťc/[#Ţ|#Тy"ڒh]efore$Θta#ҽ ickSp}e$ѧnSp}e"ښ@&ڡ:&ڣFull:&ڦT@"Թrip?Dot"Ŧstrok!ÚU>#׽rr%⥉ocir"Ўbr`$Ŭeve"Ûc_#Уy"Űdbl}"Ùgrave"Ūm}r"_nd]B/(⏟r}e+⎵ket&⏝P/e^hesis#ܡi[&۬Plus"Ųog["ׯpA.)⤒B/)أDownA.#׳DownA.#⥮Equilibrium#܃Tee&؃A.#دa.#سdowna.#״p]LeftA.&׵R;A.#ϒsi%Υl["Ůring"Ũt@"Üuml!܉VDash"⫫b/"В`"܇dash&⫦l"ܟee#Ѵrb/$Ѵt%ځicalB/*|Line*❘Sep/ator*ڞT@$ѨyThinSp}e"܈vdash!ŴWc_"ܞedge!ΞXi!ЯYA`"ЇI`"ЮU`"Ý>"Ŷc_#Ыy"Ÿuml!ЖZH`"Ź>"Žc/[#Зy"Ż="ѩ]oWidthSp}e#Ζta"ֆfr"ւopf!áa>"ăbreve"ڜc#ڜ̳E#ڝd#â_#´ute#аy"æelig"ҿf"àgrave"֓?fsym$֓ph#αpha"ām}r$⨿lg#&p"څnd$⩕and$⩜d$⩘slope$⩚v#پg$⦤e$پ?$ٿmsd(⦨aa)⦩b)⦪c)⦫d)⦬e)⦭f)⦮g)⦯h$ٽrt&ܜvb)⦝d$ڀsph%Åt$ߚz/r"ąog["ڦp#⩰E#⩯}ir#ڨe#کid#\'os#ڦprox(ڨeq"åring"*st#ڦymp&ګeq"ãt@"äuml"ڑwc[i^#⨑i^!⫭bNot"ڪ}kc[g%϶epsil[%ғpr{e%ڛs{)ܫeq#ܛrvee$ݣwed(ݣge"⎵brk%⎶tbrk"ڪc[g#бy"Ѽdquo"ړecaus(ړe#⦰mptyv#϶psi#֊rnou#βta$֔h$ۊween"ܠigcap%◯_%ܡup$⨀o=%⨁plus%⨂t{es$⨆sqcup%★t/$▽triang?down-△up$⨄uplus$ܟvee$ܞwedge"⤍k/ow"⧫l}klozenge&▪squ/e&▴triang?-▾?down-◂??ft-▸?r;$␣nk#▒k12%░4$▓34#█ock"=⃥ne$ڿ⃥quiv#ݮot"܃ot$܃tom#ܦwtie#╗xDL%╔R%╖l%╓r$═H%╦D%╩U%╤d%╧u$╝UL%╚R%╜l%╙r$║V%╬H%╣L%╠R%╫h%╢l%╟r$⧉box$╕dL%╒R%┐l%┌r$─h%╥D%╨U%┬d%┴u$۽minus$ۼplus$۾t{es$╛uL%╘R%┘l%└r$│v%╪H%╡L%╞R%┼h%┤l%├r"ғpr{e"˘reve#¦vb/"ҭsemi#ڛ{%ܫe#\\ol%⧅b%⟈hsub"Ҁull%Ҁet#ڬmp%⪮E%ڭe&ڭq!ćc>#ڇp$⩄and$⩉brcup$⩋cap%⩇up$⩀=$ڇ︀s#ҟret$ˇ["⩍caps$čr[#ç|#ĉ_#⩌ups&⩐sm"ċ="¸|#⦲mptyv#¢^%·]="чh`#✓eck&✓m/k#χi"○ir$⧃E$ˆc%ڵeq%ؘ?a.?ft-ؙr;(®dR)ⓈS)۹ast)۸c_)ۻdash$ڵe$⨐fni^$⫯mid$⧂scir"♣lubs&♣uit":ol[&ڲe(ڲq#,mma&@t$ٟp%ٶfn%ٟ?me^(ՠxes#ڣng%⩭=$ڌi^#ٮprod$©y%յsr"ؓr/r#✗oss"⫏sub%⫑e$⫐p%⫒e"ݍt="⤸ud/rl(⤵r#ܼepr$ܽsc#ؔl/r(⤽p#ڈp$⩈brcap$⩆cap%⩊up$۫=$⩅or$ڈ︀s#ؕr/r(⤼m$ܼlyeqprec)ܽsucc&ܬvee&ܭwedge$¤ren$ؔvea.?ft,ؕr;#ܬvee#ܭwed"ڐwc[i^#ڏi^"ދylcty!رdArr"⥥H/"Ѿagg]#֖?th#ױrr#Ѯsh%܁v"⤏bk/ow#˝l}"ďc/[#дy"֤d#ѿagg]$بrr#⩷otseq"°eg#δlta#⦱mptyv"⥿fisht"ءh/l%ؠr"ܢiam%ܢ[d)♦suit%♦s#¨e#ϝgamma#ݐsin#÷v$÷ide(ܥ[t{es$ܥ[x"ђj`"ݼlcorn$ݫrop"$oll/#˙t$ڮeq&گ=$ږminus$ٲplus$ۿsqu/e#ݤub?b/wedge#ױwna.%بdowna.s%ءh/po[?ft-ؠr;"⤐rbk/ow#ݽcorn$ݪrop"ѕs`#⧶ol#đtrok"ݏt=#▿ri%▾f"ٓu/r#⥯h/"⦦wang?"џz`#⟿igr/r!⩷eDDot#گot"é>#⩮st]"ěc/[#ڴir%êc#ڳol[#эy"ė="֥e"ڰfDot"⪚g#èrave#⪖s$⪘="⪙l#⏧i^]s#ձl#⪕s$⪗="ēm}r#٣pty&٣~&٣v#ѡsp%Ѣ13&ѣ4"ŋng#Ѡsp"ęog["ܳp/%⧣sl#⩱lus#εsi%εl[%ϵv"ڴqc_$ڳol[#ڠs{$⪖la^gtr)⪕?ss#=uals$ڽest$ڿiv&⩸DD#⧥vp/sl"ڱrDot#⥱/r"֍scr#ڮ=#ڠ{"ηta#ðh"ëuml#Ԋro"!xcl#١ist#֎pectati[$֥[e^ia?!ڰfalling=seq"ф`"♀ema?"ﬃfilig#ﬀlig$ﬄlig"ﬁilig"♭lat#ﬂlig#▱tns"ƒnof"ٞorall$ܲk%⫙v"⨍p/ti^"½r}12&ֱ3&¼4&ֳ5&ַ6&ֹ8%ֲ23&ִ5%¾34&ֵ5&ֺ8%ֶ45%ָ56&ֻ8%ּ78$Ңsl#ހown!ۅgE#⪌l"ǵ>#γmma&ϝd#⪆p"ğbreve"ĝc_#гy"ġ="ۃe#ܹl#ۃq$ۅq$⩾sla^#⩾s$⪩cc$⪀=(⪂o)⪄l$ܹ︀l%⪔es"ۉg#ܷg"֕{el"ѓj`"ەl#⪒E#⪥a#⪤j"ۇnE#⪊ap%⪊prox#⪈e$⪈q%ۇq#݅s{"`rave"ըscr#ۑ{%⪎e%⪐l">t#⪧cc$⩺ir#ܵ=#⦕lP/#⩼quest#⪆rapprox%⥸rr$ܵ=$ܹeq?ss&⪌q?ss$ە?ss$ۑs{"ۇ︀v]tneqq#ۇ︀nE!زhArr"Ѩairsp#½lf#թmilt#ъrd`$ײr%⥈cir%؋w"խb/"ĥc_"♥e/ts(♥uit#҄llip#ܗrc["⤥kse/ow$⤦w/ow"ٝo/r#ڙmtht#؇ok?fta.%؈r;a.#ѳrb/"խslash#ħtrok"ҡybull#Ѯphen!íi>"Ӂc#î_#иy"еe`#¡xcl"زff"ìgrave"֦i#⨌ii^$ڋ^#⧜nfin#ևota"ĳjlig"īm}r$կge%ծline%կp/t$ıth#ܕof#Ƶped"٦n#գc/e#ټfin&⧝tie#ıo=#ډt$ܘcal$ւeg]s%ܘrcal$⨗l/hk$⨼prod"ёo`#įg[#ιta"⨼prod"¿quest"٦sin%ݗE%ݓ=%ݒs&ݑv%٦v"Ӏt#ĩ@"іuk`#ïml!ĵjc_#йy"ȷmath"јs]`"єuk`!κkappa&ϰv"ķc|#кy"ĸgreen"хh`"ќj`!ظlA/r#خrr#⤛tail"⤎B/r"ۄE#⪋g"⥢H/"ĺ>#⦴emptyv#հgran#λmbda#⟨ng%⦑d%⟨?#⪅p#«quo#׮rr%قb&⤟fs%⤝fs%؇hk%؉lp%⤹pl%⥳s{%؀tl#⪫t$⤙ail$⪭e%⪭︀s"⤌b/r#❲brk#{r}e&[k$⦋ke%⦏sld(⦍u"ľc/[#ļ|$ݦil#{ub#лy"⤶dca#Ѻquo&Ѽr#⥧rdh/$⥋ush/#ؐsh"ۂe#׮fta.+؀tail%؛h/po[down-ؚup%إ?fta.s%ײr;a.-ؤrows+ةh/po[s+؋squiga.%ܩthreet{es#ܸg#ۂq$ۄq$⩽sla^#⩽s$⪨cc$⩿=(⪁o)⪃r$ܸ︀g%⪓es$⪅sapprox%ܴ=%ܸeqgtr(⪋qgtr%۔gtr%ېs{"⥼fisht#ݨloor"۔g#⪑E"؛h/d%ؚu&⥪l#▄blk"љj`"ۈl#إ/r#ݼcorn]#⥫h/d#◺tri"ŀmi=#⎰oust(⎰}he"ۆnE#⪉ap%⪉prox#⪇e$⪇q%ۆq#݄s{"⟬oang$ٛrr#⟦brk#⟵ng?fta.*⟷r;a.%⟼mapsto%⟶r;a.#؉opa.?ft+؊r;#⦅p/$⨭lus#⨴t{es#ٵwast$_b/#◊z$◊enge$⧫f"(p/%⦓lt"ؤr/r#ݽcorn]#ةh/&⥭d#Ѭm#ܝtri"җsaquo#؎h#ې{%⪍e%⪏g#[qb$Ѷuo&Ѹr#łtrok"<t#⪦cc$⩹ir#ܴ=#ܩhree#ܧ{es#⥶l/r#⩻quest#⦖rP/$◃i%ܒe%◂f"⥊urdsh/$⥦uh/"ۆ︀v]tneqq#ۆ︀nE!ژmDDot"¯}r#♂?$✠t%✠ese#؄p$؄sto(؅down(؂?ft(؃up#▮rk]"⨩comma#мy"Ѳdash"ٿeasuredang?"օho"µicro#ځd$*ast$⫰cir$·=#ٰnus&۽b&ږd(⨪u"⫛lcp#҄dr"ٱnplus"܅odels"ٱp"ڜstpos"μu#ܖlt{ap#ܖmap!̸ܷnGg#ۉ⃒t$ۉ̸v"ثLefta.&جr;a.#̸ܶl#ۈ⃒t$ۈ̸v"حR;a."܍VDash#܌dash"٥abla#ńcute#پ⃒ng#ڧp$⩰̸E$ک̸id$ŉos$ڧprox#♮tur&♮al)ճs" bsp#ڬ̸ump&ڭ̸e"⩃cap$ňr[#ņ|#ڥ[g&⩭̸=#⩂up#нy"ѱdash"ھe#صArr#⤤/hk%׵r&׵ow#ڮ̸=#ۀquiv#⤨se/$ڠ̸{#٢xist(٢s"ۅ̸gE#ۏe$ۏq%ۅ̸q%⩾̸sla^$⩾̸s#ۓs{#ۍt$ۍr"جhArr#،/r#⫲p/"٩i#ݚs$ݘd#٩v"њj`"ثlArr#ۄ̸E#׸/r#҃dr#ێe$׸fta.&،r;a.$ێq%ۄ̸q%⩽̸sla^$⩽̸s%یs#ےs{#یt$݈ri&݊e"ڂmid"¬ot$٧in&ݗ̸E&ݓ̸=&٧va(ݕb(ݔc$٪ni&٪va(ݜb(ݛc"ڄp/%ڄal?l%⫽⃥sl%٠̸t#⨔oli^#۞r$ܾcue$⪯̸e%۞c&⪯̸eq"حrArr#׹/r&⤳̸c&׻̸w#׹;a.#݉tri&݋e"۟sc$ܿcue$⪰̸e#ڂhortmid(ڄp/al?l#ڟ{%ڢe&ڢq#ڂmid#ڄp/#݀qsube&݁pe#ۢub%⫅̸E%ۦe%⃒۠~)ۦeq+⫅̸q$۟cc&⪰̸eq$ۣp%⫆̸E%ۧe%⃒ۡ~)ۧeq+⫆̸q"ۗtgl#ñ@#ۖlg#݈riang??ft-݊fteq+݉r;-݋ghteq"νu##m$մ]o$ѥsp"܋vDash#⤄H/r#ګ⃒ap#܊dash#ۃ⃒ge$>⃒t#⧞infin#⤂lArr$ۂ⃒e$<⃒t%ܒ⃒rie#⤃rArr$ܓ⃒trie#ښ⃒s{"شwArr#⤣/hk%״r&״ow#⤧ne/!ⓈoS"ó>#۹st"۸cir%ôc#оy"ۻdash#őbl}#⨸iv#۷ot#⦼sold"œelig"⦿fcir"˛g[#òrave#⧁t"⦵hb/#Ωm"ڌi^"ؘl/r#⦾cir$⦻ross#Ҝine#⧀t"ōm}r#ωega#οicr[$⦶d$۴nus"⦷p/#⦹]p#۳lus"چr#ؙ/r#⩝d$֒]&֒of$ªf$ºm#ܔigof#⩖or#⩗slope#⩛v"֒scr#ølash#۶ol"õt@$۵mes(⨶as"öuml"ޛvb/!ڃp/$¶a%ڃl?l$⫳s{%⫽l$٠t"п`"%]c^$.iod$Ҏmil$܃p$ҏtenk"φhi$ϕv#֑mmat#☎[e"πi#ܲtchfork#ϖv"խlanck(լh%խkv#+us%⨣}ir%ۼb%⨢cir%ٲdo&⨥u%⩲e%±mn%⨦s{%⨧two"±m"⨕oi^i^#£und"ۘr#⪳E#⪷ap#ۚcue#⪯e$ۘc%⪷approx%ۚcurlyeq%⪯eq%⪹napprox&⪵eqq&݆s{%ۜs{#Ґ{e&շs#⪵nE$⪹ap$݆s{#٭od$ތfal/%ݰline%ݱsurf$ٻp%ٻto#ۜs{#܎urel"ψsi"Ѧuncsp!⨌qi^"ҵpr{e"իuat]ni[s%⨖i^#?est&ڽeq#"ot!عrA/r#ذrr#⤜tail"⤏B/r"⥤H/"ڛ̱}e$ŕute#ٸdic#⦳emptyv#⟩ng%⦒d%⦥e%⟩?#»quo#װrr%⥵ap%كb&⤠fs%⤳c%⤞fs%؈hk%؊lp%⥅pl%⥴s{%؁tl%׻w#⤚tail$ڔio&ոnals"⤍b/r#❳brk#}r}e&]k$⦌ke%⦎sld(⦐u"řc/[#ŗ|$ݧil#}ub#рy"⤷dca#⥩ldh/#ѻquo&ѻr#ؑsh"պeal%չine%պp/t%ջs#▭ct#®g"⥽fisht#ݩloor"؟h/d%؞u&⥬l#ρo$ϱv"װ;a.,؁tail&؟h/po[down-؞nup&آ?fta.s+تh/po[s&اr;a.s&׻squiga.&ܪthreet{es#˚ng#ڱsing=seq"آl/r#تh/#ѭm"⎱moust(⎱}he"⫮nmid"⟭oang$ٜrr#⟧brk#⦆p/$⨮lus#⨵t{es")p/%⦔gt#⨒poli^"اr/r"Ҙsaquo#؏h#]qb$ѷuo&ѷr"ܪthree#ܨ{es#▹ri%ܓe%▸f%⧎ltri"⥨uluh/"ռx!śs>"Ѹbquo"ۙc#⪴E#⪸ap$šr[#ۛcue#⪰e$şdil#ŝ_#⪶nE$⪺ap$݇s{#⨓poli^#۝s{#сy"ܣ=%ۿb%⩦e"ضeArr#⤥/hk%׶r&׶ow#§ct#;mi#⤩sw/#ٴtminus%ٴn#✶xt"ހfrown"♯h/p#щch`$шy#ځortmid&ڃp/al?l#­y"σigma&ςf&ςv#ښm$⩪=$ڡe%ڡq$⪞g%⪠E$⪝l%⪟E$ڤne$⨤plus$⥲r/r"׮l/r"ٴmall~minus$⨳shp#⧤ep/sl#ځid$ށ?#⪪t$⪬e%⪬︀s"ьoft`#/l$⧄b%ޝ/"♠pades(♠uit$ڃr"۱qcap&۱︀s$۲up&۲︀s#ۭsub&ۯe&ۭ~*ۯeq%ۮp&۰e&ۮ~*۰eq#□u$□/e&▪f$▪f"װr/r"ٴ~mn#ށmi?#ܤt/f"☆t/%★f#ϵra;epsil[*ϕphi$¯ns"۠ub$⫅E$⪽=$ۤe%⫃=$⫁mult$⫋nE%ۨe$⪿plus$⥹r/r$۠~(ۤeq*⫅q(ۨneq+⫋q%⫇{%⫕ub&⫓p#ۙcc%⪸approx%ۛcurlyeq%⪰eq%⪺napprox&⪶eqq&݇s{%۝s{#ٯm#♪ng#ۡp$¹1$²2$³3$⫆E$⪾=%⫘sub$ۥe%⫄=$⟉hsol&⫗ub$⥻l/r$⫂mult$⫌nE%۩e$⫀plus$ۡ~(ۥeq*⫆q(۩neq+⫌q%⫈{%⫔ub&⫖p"طwArr#⤦/hk%׷r&׷ow#⤪nw/"ßzlig!ݴt/get#τu"⎴brk"ťc/[#ţ|#тy"Թ="ݳelrec"ڒh]e4&ڒfore$θta&ϑsym&ϑv#ڦickapprox&ښs{$ѧnsp#ڦkap$ښs{#þorn"˜@#×mes&۾b(⨱/&⨰d#ڋ^"⤨oea#܂p$ޔbot$⫱cir$⫚fork#⤩sa"Ғpr{e"րrade#▵iang?*▿down*◃?ft-ܒteq*ںq*▹r;-ܓhteq$◬=$ںe$⨺minus$⨹plus$⧍sb$⨻t{e#⏢pezium"цs`#ћh`#ŧtrok"ۊwixt#׼ohead?fta.)׾r;a.!دuArr"⥣H/"ú>#ׯrr"ўbr`$ŭeve"ûc_#уy"أd/r#űbl}#⥮h/"⥾fisht"ùgrave"؝h/l%؜r#▀blk"ݺlcorn(ݺ]$ݭrop#◸tri"ūm}r#¨l"ųog["ׯpa.#׳downa.#؝h/po[?ft+؜r;#۬lus#υsi%ϒh%υl[#ئupa.s"ݻrcorn(ݻ]$ݬrop#ůing#◹tri"ݎt=#ũ@#▵ri%▴f"ئu/r#üml"⦧wang?!سvArr"⫨B/%⫩v"܆Dash"⦜angrt#ϵrepsil[$ϰkappa$٣nothing$ϕphi%ϖi%ٻropto$׳r%ϱho$ςsigma%ۨ︀ub~neq-⫋︀qq&۩︀p~neq-⫌︀qq$ϑtheta%ܐriang??ft-ܑr;"в`"܀dash"چee$ܙb/$ڸeq#݌llip#|rb/$|t"ܐltri"⃒۠nsub%⃒ۡp"ٻprop"ܑrtri"⫋︀subnE&ۨ︀e$⫌︀pnE&۩︀e"⦚zigzag!ŵwc_"⩟edb/$څge&ڷq#նi]p"նp"ڞr#ڞeath!ܠxcap#◯_#ܡup"▽dtri"⟺hArr#⟷/r"ξi"⟸lArr#⟵/r"⟼map"ݙnis"⨀o=#⨁plus#⨂t{e"⟹rArr#⟶/r"⨆sqcup"⨄uplus#△tri"ܟvee"ܞwedge!ýy>$яy"ŷc_#ыy"¥en"їi`"юu`#ÿml!źz>"žc/[#зy"ż="ֆeetrf#ζta"жh`"ػigr/r"ѫwj#Ѫnj';

let map = null;

function build() {
  map = Object.create(null);
  const code = new Int8Array(128).fill(-1);
  for (let k = 0; k < P.length; k++) code[P.charCodeAt(k)] = k;
  let name = '';
  for (let i = 0; i < D.length; ) {
    name = name.slice(0, code[D.charCodeAt(i++)]);
    let c = D.codePointAt(i);
    i += c > 0xffff ? 2 : 1;
    if (c >= 0x460 && c < 0x800) c += 0x1ba2;
    let v = String.fromCodePoint(c);
    if (D.charCodeAt(i) >= 0x80) v += D[i++];
    for (let k; i < D.length && !((k = code[D.charCodeAt(i)]) >= 0 && k < 12); i++) name += k >= 12 ? T[k - 12] : D[i];
    map[name] = v;
  }
  map.fjlig = 'fj';
}

// '#35', '#x23' or a name -> the characters it stands for, or null when it is
// not a reference HTML defines. A numeric reference to 0, a surrogate or past
// U+10FFFF is U+FFFD, as in CommonMark.
function decode(body) {
  if (body[0] === '#') {
    const hex = body[1] === 'x' || body[1] === 'X';
    const digits = body.slice(hex ? 2 : 1);
    if (!(hex ? /^[0-9a-fA-F]{1,6}$/ : /^[0-9]{1,7}$/).test(digits)) return null;
    const c = parseInt(digits, hex ? 16 : 10);
    return c === 0 || c > 0x10ffff || (c >= 0xd800 && c <= 0xdfff) ? '\ufffd' : String.fromCodePoint(c);
  }
  if (!map) build();
  const v = map[body];
  if (v !== undefined) return v;
  const m = /^([A-Za-z])(fr|opf|scr)$/.exec(body);
  if (!m) return null;
  const c = m[1].charCodeAt(0);
  return String.fromCodePoint(BASES[m[2]] + (c < 97 ? c - 65 : c - 71));
}

module.exports = { decode };
  };
  // ---- src/inline.js
  defs['inline'] = function (module, exports, require) {
// The inline parser: one left-to-right pass, no recursion, linear time. `]`
// is resolved on the bracket stack as it is met, delimiter runs by CommonMark
// 0.31.2's process_emphasis. Atoms (escapes, code, math, autolinks, raw tags,
// entities, references, footnote references) are opaque to every other rule.
//
//   parseInline(ctx, span, opts) -> node[]
//     opts.context: 'paragraph' | 'heading' | 'title' | 'leaf' | 'cell'; a
//     `\` before a newline is a hard break in paragraphs and cells only.
//     opts.footnote: inside a footnote definition (references stay text).
//   atomRanges(text) -> [start, end, ...]
//     the atoms of text, found by the same pass with no brackets resolved,
//     so atoms inside a link destination or a glued group, which the parser
//     reads as such, are listed too. block.js splits table rows and matches
//     title brackets with it, so it sees the atoms this parser will.
//
// AST conventions beyond mdast (data.luccet fields: docs/api.html#data-luccet):
//   - text and soft breaks merge into one text node; a hard break includes
//     its line ending;
//   - an entity is its own text node: `value` is the decoded character(s),
//     `data.luccet.entity` the source spelling (`&nbsp;`), which the emitter
//     writes back unchanged; entities never merge with neighbouring text;
//   - a bare span `[x]{.c}` is {type: 'span', attributes, children};
//   - inline elements are textDirective, references ref {id}, footnote
//     references footnoteReference {identifier, label} (identifier
//     case-folded and lower-cased, as mdast; label as written), raw tags and
//     comments html with data.luccet.kind 'inline';
//   - a glued group is `attributes`, inside the node's position;
//   - a link's url is normalised and its title is present only when given;
//     an image has a plain-text alt and no children, and its bracket
//     content as inline nodes in data.luccet.caption; an autolink is a
//     link whose url is as written (`mailto:` added to an e-mail address).

const { spanStart, spanEnd, spanPosition } = require('./ast');
const scan = require('./scan');
const { decode } = require('./entities');
const { matchAt, isAsciiAlnum, isAsciiPunct, parseAttrs, isReservedName } = scan;
const words = (s) => new Set(s.split(' '));
// Raw inline HTML: the phrasing tags that pass through (lower-case only, so
// generics such as `List<B>` stay text), those taken verbatim to their end
// tag, and the current HTML elements, for which an escaped start tag gets
// html.inline-escaped.
const PHRASING = words(
  'a abbr audio b bdi bdo br button canvas cite code data datalist del dfn em embed i iframe img input ins kbd label mark meter object optgroup option output picture progress q rp rt ruby s samp select small source span strong sub sup time track u var video wbr',
);
const VERBATIM = words('svg math textarea');
const UNTRACKED = words('br embed img input source track wbr rt rp option optgroup'); // void, or end tag optional: never unclosed or stray
// Phrasing tags that, left open, take the rest of the page with them: an
// iframe's content is text, a select's is options only. Unclosed in their
// paragraph, they are shown as text (html.unclosed).
const SWALLOW = words('iframe select');
const CURRENT = words(
  'address area article aside base blockquote body caption col colgroup dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html legend li link main map menu meta nav noscript ol p pre script search section slot style summary table tbody td template tfoot th thead title tr ul svg math textarea',
);
for (const t of PHRASING) CURRENT.add(t);
const NOT_CUSTOM = words('annotation-xml color-profile font-face font-face-src font-face-uri font-face-format font-face-name missing-glyph');
// The custom-element rule in ASCII: OPEN_TAG only matches ASCII names anyway.
const isCustom = (name) => /^[a-z][a-z0-9]*-[a-z0-9-]*$/.test(name) && !NOT_CUSTOM.has(name);
const passes = (name) => PHRASING.has(name) || isCustom(name);

const SPECIAL = new Uint8Array(128); // what can start an atom, a bracket or a delimiter run; the rest is copied as text
for (const c of '\\`$<&hH@[!:]*~=') SPECIAL[c.charCodeAt(0)] = 1;
const special = (k) => k < 128 && SPECIAL[k] === 1;
// Whether anything can start in t; most cells and short paragraphs are one
// text node, with no atoms.
function starts(t) {
  for (let k = 0; k < t.length; k++) {
    const c = t.charCodeAt(k);
    if (special(c) && c !== 104 && c !== 72) return true; // h, H: only in http(s)://
  }
  return t.includes('://') && /https?:\/\//i.test(t);
}
// CommonMark's grammars for angle autolinks and raw tags; a quoted attribute
// value may hold `>`.
const AUTO_URI = /<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^<>\x00-\x20\x7f]*)>/y;
const AUTO_MAIL = /<([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)>/y;
const OPEN_TAG = /<([A-Za-z][A-Za-z0-9-]*)(?:[ \t\n]+[A-Za-z_:][A-Za-z0-9_.:-]*(?:[ \t\n]*=[ \t\n]*(?:[^ \t\n"'=<>`]+|'[^']*'|"[^"]*"))?)*[ \t\n]*\/?>/y;
const CLOSE_TAG = /<\/([A-Za-z][A-Za-z0-9-]*)[ \t\n]*>/y;
const END_TAG = new Map(); // name -> the regex for its end tag
const ENTITY = /&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{0,47});/y;
const BARE = /https?:\/\//iy;
const BARE_TAIL = /[^\s<>[\]{}|`"]*/y;
const ESCAPES = /\\([!-/:-@[-`{-~])|&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{0,47});/g;
const URL_UNSAFE = /%(?![0-9a-fA-F]{2})|[^\w;/?:@&=+$,\-.!~*'()#%]+/g;
// Surrogates: a pair is kept, a lone one becomes U+FFFD. Matched as pairs
// first, with no lookbehind, which Safari before 16.4 cannot parse at all.
const SURROGATES = /[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udbff]|[\udc00-\udfff]/g;
const fixSurrogates = (s) => s.replace(SURROGATES, (m) => (m.length === 2 ? m : '�'));
const UNI_WS = /[\t\n\f\r\p{Zs}]/u;
const UNI_PUNCT = /[\p{P}\p{S}]/u;
const REF_TEXT = words('label number title full');
const ID_VALUE = /[^\s"'=<>`{}]*/y; // an unquoted id= value, as block.js measures it

// Which `{…}` a construct takes when the group is glued right after it.
const STRONG = 0; // strong groups only: code, math, autolinks, footnote references, `*` `~~` `==` closers
const ANY = 1; // any group: links, images, inline elements
const REF = 2; // like ANY, and `{}` is consumed as a terminator: `@kernel{}です`

// Item kinds. TXT is text, its source slice when v is null; OWN is source
// text a delimiter run or a held-aside group still owns, so nothing merges
// into it; ENT is an entity (v decoded, n the spelling); LEAF holds node n;
// PARENT holds node n and its children, the item list starting at v.
const TXT = 0;
const OWN = 1;
const ENT = 2;
const LEAF = 3;
const PARENT = 4;
const isWs = (c) => c === ' ' || c === '\t' || c === '\n';
const JS_SPACE = /\s/;

// Backslash escapes and entities, for link destinations and titles.
const unescape = (s) =>
  s.replace(ESCAPES, (m, p, body) => {
    const v = p ? p : decode(body);
    return v === null ? m : v;
  });

// CommonMark's normalisation: percent-encode what is unsafe or non-ASCII,
// keep an existing %XX. A lone surrogate, which encodeURIComponent rejects,
// becomes U+FFFD.
const normaliseUrl = (url) => url.replace(URL_UNSAFE, (m) => (m === '%' ? '%25' : encodeURIComponent(fixSurrogates(m))));

// A code span's content: newlines become spaces; one space is stripped from
// each end when both are there and the content is not all spaces.
function codeContent(s) {
  s = s.replace(/\n/g, ' ');
  return s.length > 1 && s[0] === ' ' && s[s.length - 1] === ' ' && /[^ ]/.test(s) ? s.slice(1, -1) : s;
}

// The first entry of the sorted array `a` that is >= q, or -1.
function after(a, q) {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < q) lo = mid + 1;
    else hi = mid;
  }
  return lo < a.length ? a[lo] : -1;
}

// For math.suspect-price: whether the TeX holds a run of three or more ASCII
// letters after whitespace, outside control words and their arguments
// (every braced group that follows a control word, whitespace allowed
// before each: `\frac{ abc}{ def}`). After a `$` and a digit, words suggest
// the `$` is a price: `$5 then x$`.
function suspect(tex) {
  const letter = (k) => /[A-Za-z]/.test(tex[k] || '');
  for (let k = 0; k < tex.length; ) {
    if (tex[k] === '\\') {
      if (!letter(++k)) {
        k++;
        continue;
      }
      while (letter(k)) k++;
      for (;;) {
        let j = k;
        while (isWs(tex[j])) j++;
        if (tex[j] !== '{') break;
        let depth = 0;
        for (k = j; k < tex.length; k++) {
          if (tex[k] === '\\') k++;
          else if (tex[k] === '{') depth++;
          else if (tex[k] === '}' && !--depth) break;
        }
        k++;
      }
    } else if (letter(k)) {
      const s = k;
      while (letter(k)) k++;
      if (k - s >= 3 && isWs(tex[s - 1])) return true;
    } else k++;
  }
  return false;
}
const NO_OPTS = {};
function parseInline(c, sp, o) {
  const t = sp.text;
  if (!t) return [];
  if (!starts(t)) return [{ type: 'text', value: t, position: spanPosition(c, sp, 0, t.length) }];
  return run(c, sp, t, 0, o || NO_OPTS, false);
}
function atomRanges(t) {
  if (!starts(t)) return [];
  return run(null, null, t, 0, NO_OPTS, true);
}

// ---- the state of one call, at module level so the functions below are made
// once and keep their optimised code. The parser is not reentrant: run()
// sets all of it, and drops what it holds on to when it returns.
let ctx, span, opts, text, from, to, atomMode; // atomMode: atomRanges' pass, which builds no items
let ranges; // the atoms found, in atom mode
let ticks; // run length -> sorted starts of maximal backtick runs, built on first use
let dollarQ, dollarAt, commentQ, commentAt; // forward-only caches: a search from q is reused while its answer lies ahead
let endTags; // tag name -> {q, at, end} for its next end tag
let openTags; // tag name -> start and end of each open tag not yet closed
let head, tail; // the item list
let dtop; // top of the delimiter stack
// Each bracket opener gets a serial number. One numbered below linkSerial was
// pushed before the last link closed, so it encloses that link and cannot
// become a link itself (no links in links); images, spans and elements can.
let serial, linkSerial;
const brackets = []; // the bracket stack, four slots per opener: its text item, index, serial, dtop
const linkables = []; // bare URLs and references so far; those inside a link's text turn back into text
const bottoms = Array.from({ length: 18 }, () => null); // openers_bottom by character, can-open, length % 3
let bottomsSet = false; // whether bottoms needs clearing
const latexOpen = [-1, -1]; // the pending `\(` and `\[` escapes
let latexAt; // where latex.delimiters would go, or Infinity

function run(c, sp, t, f, o, atoms) {
  (ctx = c), (span = sp), (opts = o), (text = t), (from = f), (to = t.length), (atomMode = atoms), (ranges = atoms ? [] : null);
  dollarQ = dollarAt = commentQ = commentAt = latexOpen[0] = latexOpen[1] = -1;
  latexAt = Infinity;
  serial = linkSerial = 0;
  head = tail = dtop = null;
  const out = scanAll();
  ctx = span = opts = ranges = ticks = endTags = openTags = head = tail = dtop = null;
  text = '';
  if (brackets.length) brackets.length = 0; // setting length is slow, even to what it is
  if (linkables.length) linkables.length = 0;
  return out;
}

// ---- searches ahead. They go through a table built on first use or a cache
// that only moves forward, so the scan stays linear.

// The first backtick run of exactly `len` that starts at or after q, or -1.
function closingRun(len, q) {
  if (!ticks) {
    ticks = [];
    for (let i = text.indexOf('`', from), j; i !== -1; i = text.indexOf('`', j)) {
      for (j = i + 1; text[j] === '`'; ) j++;
      (ticks[j - i] || (ticks[j - i] = [])).push(i);
    }
  }
  return ticks[len] ? after(ticks[len], q) : -1;
}
// Whether text[i] is escaped: an odd number of backslashes before it.
function escaped(i) {
  let k = i - 1;
  while (k >= from && text[k] === '\\') k--;
  return (i - 1 - k) % 2 === 1;
}
// The next unescaped `$` from q, or -1.
function nextDollar(q) {
  if (dollarQ < 0 || dollarQ > q || (dollarAt >= 0 && dollarAt < q)) {
    dollarAt = text.indexOf('$', (dollarQ = q));
    while (dollarAt !== -1 && escaped(dollarAt)) dollarAt = text.indexOf('$', dollarAt + 1);
  }
  return dollarAt;
}
// The line breaks in text[a, b), up to 2. No unescaped `$` lies between an
// opener and its candidate, so the ranges counted are disjoint.
function lineBreaks(a, b) {
  let n = 0;
  for (let k = a; k < b && n < 2; k++) if (text.charCodeAt(k) === 10) n++;
  return n;
}
// The next `-->` from q, or -1; cached as nextDollar is.
function commentEnd(q) {
  if (commentQ < 0 || commentQ > q || (commentAt >= 0 && commentAt < q)) commentAt = text.indexOf('-->', (commentQ = q));
  return commentAt;
}
// The next end tag of `name` from q, as {q, at, end}; cached per name.
function endTag(name, q) {
  if (!endTags) endTags = new Map();
  let c = endTags.get(name);
  if (!c || c.q > q || (c.at >= 0 && c.at < q)) {
    let re = END_TAG.get(name);
    if (!re) END_TAG.set(name, (re = new RegExp(`</${name}[ \\t\\n]*>`, 'gi')));
    re.lastIndex = q;
    const m = re.exec(text);
    endTags.set(name, (c = { q, at: m ? m.index : -1, end: m ? re.lastIndex : -1 }));
  }
  return c;
}
const exec = (re, i) => ((re.lastIndex = i), re.exec(text));

// ---- the item list: a doubly linked list of items in source order. Brackets
// and emphasis wrap a run of items into a PARENT item; build() turns the list
// into nodes.
const item = (k, s, e) => ({ k, s, e, v: null, n: null, prev: null, next: null });
function append(it) {
  it.prev = tail;
  if (tail) tail.next = it;
  else head = it;
  return (tail = it);
}
function insertAfter(a, it) {
  it.prev = a;
  it.next = a.next;
  if (a.next) a.next.prev = it;
  else tail = it;
  a.next = it;
}
// Makes text[a, b) of the source text item X an item of its own.
function split(X, a, b) {
  if (X.e > b) {
    insertAfter(X, item(TXT, b, X.e));
    X.e = b;
  }
  if (X.s === a) return X;
  const it = item(TXT, a, b);
  insertAfter(X, it);
  X.e = a;
  return it;
}
function unlink(it) {
  if (it.prev) it.prev.next = it.next;
  else head = it.next;
  if (it.next) it.next.prev = it.prev;
  else tail = it.prev;
}
// Moves the items between a and b (b null: to the end) into C, and puts C there.
function wrap(a, b, C) {
  const first = a.next;
  if (first && first !== b) {
    C.v = first;
    first.prev = null;
    (b ? b.prev : tail).next = null;
  }
  a.next = C;
  C.prev = a;
  C.next = b;
  if (b) b.prev = C;
  else tail = C;
}
// Adds text[s, e), or v standing for it; returns e.
function lit(s, e, v) {
  if (atomMode) return e;
  if (v === undefined && tail && tail.k === TXT && tail.v === null && tail.e === s) tail.e = e;
  else append(item(TXT, s, e)).v = v === undefined ? null : v;
  return e;
}
const str = (it) => (it.v === null ? text.slice(it.s, it.e) : it.v);
const pos = (s, e) => spanPosition(ctx, span, s, e);
// JavaScript's \s, at text[k], with an ASCII fast path.
const spaceAt = (k) => {
  const c = text.charCodeAt(k);
  return c < 128 ? c === 32 || (c >= 9 && c <= 13) : JS_SPACE.test(text[k]);
};
const offset = (k) => spanStart(span, k);
function rep(code, s, e, message, hint) {
  if (atomMode) return;
  const a = spanStart(span, s);
  ctx.report(code, a, e > s ? spanEnd(span, e) : a, message, hint);
}

// ---- glued groups: a `{…}` right after a construct is its attributes

// Whether a backtick in text[a, b) would open a code span. Code spans bind
// tighter than groups and link destinations, so such a group or destination
// is not one.
function codeInside(a, b) {
  for (let k = text.indexOf('`', a); k !== -1 && k < b; ) {
    let e = k + 1;
    while (text[e] === '`') e++;
    const s = escaped(k) ? k + 1 : k;
    if (s < e && closingRun(e - s, e) >= 0) return true;
    k = text.indexOf('`', e);
  }
  return false;
}
const malformed = (res) =>
  rep('attr.malformed', res.bad, res.bad + 1, `this attribute group does not parse at "${text[res.bad]}"`, 'attributes are {#id .class key=value}; quote a value that holds spaces');
// A failed group where only strong ones bind is reported only when it starts with `#` or `.`.
const hashOrDot = (at) => /[#.]/.test(text[scan.skipWs(text, at + 1, to)]);
// Gives the item's node the group's attributes, and extends the item over it.
// Under data.luccet it records where the author's id is written (idPosition)
// and where reserved keys that may not apply are (tagPosition, refPosition,
// rawPosition, colsPosition): the transforms point their diagnostics there.
function bind(it, res) {
  const n = it.n;
  n.attributes = res.attrs;
  it.e = res.end;
  scan.reportReserved(ctx, res, offset);
  const a = res.idAt; // the `#id` item, or the whole `id=value` one, as block.js records it
  if (a >= 0) {
    const q = text[a + 3];
    const e = text[a] === '#' ? matchAt(scan.IDENT, text, a + 1) : q === '"' || q === "'" ? text.indexOf(q, a + 4) + 1 : matchAt(ID_VALUE, text, a + 3);
    ((n.data || (n.data = {})).luccet || (n.data.luccet = {})).idPosition = pos(a, Math.max(e, a + 1)); // kept beside what the node has (a formula's texAt)
  }
  const { ref, tag } = res.attrs;
  if (tag !== undefined) {
    const k = res.keyAt.tag; // for tag.not-allowed, on any node: off an inline element, `tag=` is refused
    ((n.data || (n.data = {})).luccet || (n.data.luccet = {})).tagPosition = pos(k, k + 3);
  }
  // Reserved keys where they do not apply, for attr.malformed: `ref` off
  // references, `raw` anywhere inline, `cols` off inline elements.
  const keys = res.keyAt;
  if (ref !== undefined && n.type !== 'ref') keyPosition(n, 'refPosition', keys.ref, 3);
  if (keys.raw !== undefined) keyPosition(n, 'rawPosition', keys.raw, 3);
  if (keys.cols !== undefined && n.type !== 'textDirective') keyPosition(n, 'colsPosition', keys.cols, 4);
  if (n.type === 'ref' && ref !== undefined && !REF_TEXT.has(ref)) {
    const at = res.keyAt.ref + 4 + (/["']/.test(text[res.keyAt.ref + 4]) ? 1 : 0);
    rep('attr.malformed', at, at + Math.max(ref.length, 1), `ref=${ref} is not one of label, number, title, full`, 'write {ref=label}, {ref=number}, {ref=title} or {ref=full}');
  }
  if (n.type === 'textDirective' && tag !== undefined && isReservedName(tag))
    rep('name.reserved', res.keyAt.tag, res.keyAt.tag + 3, `tag=${tag} names a reserved element and is ignored`, 'choose a phrasing element such as kbd or abbr');
}
const keyPosition = (n, field, k, length) => (((n.data || (n.data = {})).luccet || (n.data.luccet = {}))[field] = pos(k, k + length));
// Binds the group at `at`, if there is one that `mode` takes, to item it;
// returns where the scan goes on.
function glue(it, at, mode) {
  if (text[at] !== '{') return at;
  const res = parseAttrs(text, at, to);
  if (!res) return at;
  if (res.empty) return mode === REF ? (it.e = res.end) : at; // `{}` ends a reference
  if (res.ok) {
    if ((mode === STRONG && !res.strong) || codeInside(at, res.end)) return at;
    bind(it, res);
    return res.end;
  }
  if (mode !== STRONG || hashOrDot(at)) malformed(res);
  return at;
}
// An atom over text[s, e): a range in atom mode, else a leaf item holding
// node, which takes a glued group when `mode` is given.
function atom(s, e, node, mode) {
  if (atomMode) {
    ranges.push(s, e);
    return e;
  }
  const it = append(item(LEAF, s, e));
  it.n = node;
  return mode === undefined ? e : glue(it, e, mode);
}

// ---- delimiter runs: `*` runs of any length, `~~` and `==` runs of exactly
// two (other lengths are text); `_` is never a delimiter. A run's record
// holds its item (whose first character and length are the run's), its
// original length, whether it can open and close, its neighbours on the
// stack, and g: a group glued after it, held aside until the run closes, or
// a malformed one. Which node the group belongs to is known only then, and
// if the run never closes the group stays text.

function dremove(d) {
  if (d.prev) d.prev.next = d.next;
  if (d.next) d.next.prev = d.prev;
  else dtop = d.prev;
}
// CommonMark's character classes for flanking, with an ASCII fast path:
// 1 whitespace (and the edges), 2 punctuation, 0 anything else. A low
// surrogate is classed by the whole character it ends.
function flankClass(i) {
  if (i < from || i >= to) return 1;
  const c = text.charCodeAt(i);
  if (c < 128) return c === 32 || (c >= 9 && c <= 13) ? 1 : isAsciiPunct(c) ? 2 : 0;
  const ch = String.fromCodePoint(c >= 0xdc00 && c <= 0xdfff && i > from ? text.codePointAt(i - 1) : text.codePointAt(i));
  return UNI_WS.test(ch) ? 1 : UNI_PUNCT.test(ch) ? 2 : 0;
}
// A run can open when the next character is not whitespace, nor punctuation
// unless whitespace or punctuation comes before (left-flanking); closing is
// the mirror. `~~` and `==` also cannot open after an ASCII letter or digit,
// nor close before one, so `a==b` is text; ASCII only, so `これは==重要==です`
// works.
function delim(i) {
  const ch = text[i];
  let k = i + 1;
  while (text[k] === ch) k++;
  if (atomMode) return k;
  if (ch !== '*' && k - i !== 2) return lit(i, k);
  const b = flankClass(i - 1);
  const a = flankClass(k);
  let open = a !== 1 && (a !== 2 || b !== 0);
  let close = b !== 1 && (b !== 2 || a !== 0);
  if (ch !== '*') {
    open = open && !isAsciiAlnum(text.charCodeAt(i - 1));
    close = close && !isAsciiAlnum(text.charCodeAt(k));
  }
  if (!open && !close) return lit(i, k);
  const d = { it: append(item(OWN, i, k)), orig: k - i, open, close, prev: dtop, next: null, g: null };
  if (dtop) dtop.next = d;
  dtop = d;
  if (!close || text[k] !== '{') return k;
  const res = parseAttrs(text, k, to);
  if (res && res.ok && res.strong && !codeInside(k, res.end)) {
    d.g = { res, it: append(item(OWN, k, res.end)) };
    return res.end;
  }
  if (res && res.ok === false && hashOrDot(k)) d.g = { res, it: null };
  return k;
}
// CommonMark 0.31.2 process_emphasis over the delimiters above `bottom`.
// `bottoms` records how far down an opener search already failed, so no
// search repeats: that keeps it linear. The rule of three applies to `*`
// only.
function processEmphasis(bottom) {
  if (dtop === bottom) return;
  if (bottomsSet) for (let k = 0; k < 18; k++) bottoms[k] = null;
  bottomsSet = false;
  let closer = dtop;
  while (closer && closer.prev !== bottom) closer = closer.prev;
  while (closer) {
    if (!closer.close) {
      closer = closer.next;
      continue;
    }
    const ch = text[closer.it.s];
    const key = (ch === '*' ? 0 : ch === '~' ? 6 : 12) + (closer.open ? 3 : 0) + (closer.orig % 3);
    let op = closer.prev;
    while (op && op !== bottom && op !== bottoms[key]) {
      if (text[op.it.s] === ch && op.open && !(ch === '*' && (closer.open || op.close) && closer.orig % 3 && !((op.orig + closer.orig) % 3))) break;
      op = op.prev;
    }
    if (!op || op === bottom || op === bottoms[key]) {
      bottoms[key] = closer.prev;
      bottomsSet = true;
      const next = closer.next;
      if (!closer.open) dremove(closer);
      closer = next;
      continue;
    }
    const use = ch === '*' && (closer.it.e - closer.it.s < 2 || op.it.e - op.it.s < 2) ? 1 : 2;
    op.it.e -= use;
    closer.it.s += use;
    const C = item(PARENT, op.it.e, closer.it.s);
    C.n = { type: ch === '~' ? 'delete' : ch === '=' ? 'mark' : use === 2 ? 'strong' : 'emphasis', children: null, position: null };
    wrap(op.it, closer.it, C);
    op.next = closer;
    closer.prev = op;
    if (op.it.s === op.it.e) {
      unlink(op.it);
      dremove(op);
    }
    if (closer.it.s === closer.it.e) {
      unlink(closer.it);
      dremove(closer);
      const g = closer.g; // the group binds to the outermost node: `***x***{.c}` to the em
      if (g && g.it) {
        unlink(g.it);
        bind(C, g.res);
      } else if (g) malformed(g.res);
      closer = closer.next;
    }
  }
  dtop = bottom;
  if (bottom) bottom.next = null;
}

// ---- brackets. An opener stays plain text, so one that never closes costs
// nothing; it is split out of its text item when it closes.

function pushBracket(i, len) {
  if (atomMode) return i + len;
  lit(i, i + len);
  brackets.push(tail, i, serial++, dtop);
  return i + len;
}
// Ends a bracket construct: the items after the opener become C's children.
function finish(op, bottom, C, keepBang) {
  processEmphasis(bottom);
  wrap(op, null, C);
  if (keepBang) op.e = op.s + 1;
  else unlink(op);
}
function skipWs(j) {
  while (isWs(text[j])) j++;
  return j;
}
// A link's `(destination "title")` from the `(` at `at`, as CommonMark's:
// `<…>`, or a run with no space or control character whose parentheses
// balance, at most 32 deep. Returns {url, title, end} or null.
function destination(at) {
  let j = skipWs(at + 1);
  let raw;
  if (text[j] === '<') {
    let k = j + 1;
    for (; k < to && text[k] !== '>' && text[k] !== '<' && text[k] !== '\n'; k++) if (text[k] === '\\' && isAsciiPunct(text.charCodeAt(k + 1))) k++;
    if (text[k] !== '>') return null;
    raw = text.slice(j + 1, k);
    j = k + 1;
  } else {
    let k = j;
    let depth = 0;
    for (; k < to; k++) {
      const c = text[k];
      if (c === '\\' && isAsciiPunct(text.charCodeAt(k + 1))) k++;
      else if (c <= ' ') break;
      else if (c === '(' && ++depth > 32) return null;
      else if (c === ')') {
        if (!depth) break;
        depth--;
      }
    }
    if (depth) return null;
    raw = text.slice(j, k);
    j = k;
  }
  let title;
  const k0 = j;
  j = skipWs(j);
  const q = text[j];
  if ((q === '"' || q === "'") && j > k0) {
    let k = j + 1;
    for (; k < to && text[k] !== q; k++) if (text[k] === '\\' && isAsciiPunct(text.charCodeAt(k + 1))) k++;
    if (k >= to) return null;
    title = unescape(text.slice(j + 1, k));
    j = skipWs(k + 1);
  }
  if (text[j] !== ')' || codeInside(at, j + 1)) return null;
  return { url: normaliseUrl(unescape(raw)), title, end: j + 1 };
}
// The plain text of an item list, for an image's alt.
function plain(first) {
  let out = '';
  const stack = [first];
  while (stack.length) {
    const it = stack.pop();
    if (!it) continue;
    stack.push(it.next);
    if (it.k <= ENT) out += str(it);
    else if (it.k === PARENT) stack.push(it.v);
    else {
      const n = it.n;
      if (n.type === 'inlineCode' || n.type === 'inlineMath') out += n.value;
      else if (n.type === 'image') out += n.alt;
      else if (n.type === 'link') out += n.children[0].value;
      else if (n.type === 'break') out += '\n';
    }
  }
  return out;
}
// `]` closes the nearest opener: `:NAME[` always makes an element; otherwise
// `](…)` makes a link or image, else `]{…}` a span (`![x]{.c}` is `!` and a
// span); else the `]` and its opener stay text.
function closeBracket(i) {
  if (atomMode) return i + 1;
  if (!brackets.length) return lit(i, i + 1);
  const bottom = brackets.pop();
  const ser = brackets.pop();
  const s = brackets.pop();
  const X = brackets.pop();
  const kind = text[s]; // `[`, `!` or `:`
  const e = kind === '[' ? s + 1 : kind === '!' ? s + 2 : text.indexOf('[', s) + 1;
  if (kind === ':') {
    const name = text.slice(s + 1, e - 1);
    const C = item(PARENT, s, i + 1);
    C.n = { type: 'textDirective', name, children: null, position: null };
    finish(split(X, s, e), bottom, C);
    if (isReservedName(name)) rep('name.reserved', s + 1, e - 1, `:${name}[ uses a reserved name, so it is a plain span`, 'choose another name');
    return glue(C, i + 1, ANY);
  }
  if (text[i + 1] === '(' && (kind === '!' || ser >= linkSerial)) {
    const d = destination(i + 1);
    if (d) {
      while (linkables.length && linkables[linkables.length - 1].s > s) {
        const it = linkables.pop();
        it.k = TXT;
        it.n = null;
      }
      const C = item(PARENT, s, d.end);
      C.n = { type: kind === '!' ? 'image' : 'link', url: d.url };
      if (d.title !== undefined) C.n.title = d.title;
      finish(split(X, s, e), bottom, C);
      if (kind === '!') C.n.alt = plain(C.v); // its items become data.luccet.caption (build)
      else linkSerial = serial;
      return glue(C, d.end, ANY);
    }
  }
  if (text[i + 1] === '{') {
    const res = parseAttrs(text, i + 1, to);
    if (res && res.ok && !codeInside(i + 1, res.end)) {
      const C = item(PARENT, kind === '!' ? s + 1 : s, res.end);
      C.n = { type: 'span', children: null, position: null };
      finish(split(X, s, e), bottom, C, kind === '!');
      bind(C, res);
      return res.end;
    }
    if (res && res.ok === false) malformed(res);
  }
  return lit(i, i + 1);
}

// ---- atoms and openers, one function per special character

// `\`: an escape before ASCII punctuation, a hard break before a newline
// (paragraphs and cells only), else a literal backslash. It also watches for
// LaTeX's `\(…\)`, `\[…\]` and a `\begin{` at a line start, for the
// once-per-note latex.delimiters hint.
function backslash(i) {
  const nx = text[i + 1];
  if (i + 1 < to && isAsciiPunct(text.charCodeAt(i + 1))) {
    if (atomMode) return atom(i, i + 2);
    const p = '(['.indexOf(nx);
    const q = ')]'.indexOf(nx);
    if (p >= 0 && latexOpen[p] < 0) latexOpen[p] = i;
    if (q >= 0 && latexOpen[q] >= 0) {
      if (latexOpen[q] < latexAt && texInside(latexOpen[q] + 2, i, q)) latexAt = latexOpen[q];
      latexOpen[q] = -1;
    }
    if (nx === '\\' && text[i + 2] === '\n')
      rep('latex.linebreak', i, i + 2, '`\\\\` at the end of a line is a backslash followed by a soft break, not a line break', 'a line break is a single trailing `\\`');
    return lit(i, i + 2, nx);
  }
  if (nx === '\n' && (!opts.context || opts.context === 'paragraph' || opts.context === 'cell')) return atomMode ? i + 2 : atom(i, i + 2, { type: 'break', position: null });
  if (i < latexAt && (i === from || text[i - 1] === '\n') && text.startsWith('\\begin{', i)) latexAt = i;
  return lit(i, i + 1);
}
// LaTeX's delimiters: what lies between `\(` and `\)` counts when it is not
// blank, between `\[` and `\]` when it holds one of TeX's marks: `\` before a
// letter, or `{` `}` `^` `_` `&`. `\[` is also the escape for `[`, so
// `\[not a span\]` gets no hint. Escape pairs are skipped.
function texInside(a, b, square) {
  for (let k = a; k < b; k++) {
    const c = text[k];
    if (c === '\\' && isAsciiPunct(text.charCodeAt(k + 1))) k++;
    else if (square ? '{}^_&'.includes(c) || (c === '\\' && /[A-Za-z]/.test(text[k + 1] || '')) : !isWs(c)) return true;
  }
  return false;
}
// A code span: a run of n backticks closes at the next run of exactly n;
// without one, the run is text.
function backticks(i) {
  let k = i + 1;
  while (text[k] === '`') k++;
  const j = closingRun(k - i, k);
  if (j < 0) return lit(i, k);
  return atom(i, j + k - i, { type: 'inlineCode', value: codeContent(text.slice(k, j)), position: null }, STRONG);
}
// `$`. A `$$` inside a line is text. `$` then a backtick run is verbatim math,
// closed by a run of the same length, with no other rule (without one, the
// `$` is text). Otherwise the dollar rule: an opener is a `$` not next to
// another and not followed by whitespace, and the first unescaped `$` after
// it is its only candidate, so `$5 and $10` stays text. The candidate closes
// when it is not after whitespace, not before a digit or `$`, and at most one
// line break away. The bracket clause also rejects an opener followed by one
// of `) ] } , . ; :` and a candidate after an unescaped `( [ {`, as in
// `Price ($)`. A rejected opener is text, and the candidate gets its own
// chance to open. Examples: docs/syntax-inline.html#dollar-rule.
function dollar(i) {
  let d = i + 1;
  while (text[d] === '$') d++;
  if (d - i > 1) {
    rep('math.inline-display', i, d, '`$$` inside a line is text: display math goes on its own lines', 'for an inline display style write `$\\displaystyle …$`');
    return lit(i, d);
  }
  const nx = text[i + 1];
  if (nx === '`') {
    let k = i + 2;
    while (text[k] === '`') k++;
    const j = closingRun(k - i - 1, k);
    if (j >= 0) {
      const raw = text.slice(k, j);
      const value = codeContent(raw);
      return atom(i, j + k - i - 1, mathNode(value, k + (value.length < raw.length ? 1 : 0)), STRONG);
    }
    return lit(i, i + 1);
  }
  if (i + 1 >= to || spaceAt(i + 1) || (i > from && text[i - 1] === '$' && !escaped(i - 1))) return lit(i, i + 1);
  const openBad = ')]},.;:'.includes(nx) ? nx : '';
  const j = nextDollar(i + 1);
  const pre = j < 0 ? '' : text[j - 1];
  const closeBad = j > 0 && '([{'.includes(pre) && !escaped(j - 1) ? pre : '';
  const other = j < 0 || spaceAt(j - 1) || /[0-9$]/.test(text[j + 1] || '') || lineBreaks(i, j) > 1;
  if (openBad || closeBad || other) {
    if (!other && (!openBad || openBad === ']') && (!closeBad || closeBad === '['))
      rep('math.bracket', i, i + 1, 'a `]` after the opening `$` or a `[` before the closing one keeps this from being math', `for an interval write verbatim math: $\`${text.slice(i + 1, j)}\``);
    if (!openBad && nx === '\\') rep('math.unclosed-inline', i, i + 1, 'this `$` is followed by TeX, but nothing closes it', 'close the formula with `$`, or write `\\$` for a dollar sign');
    return lit(i, i + 1);
  }
  const value = text.slice(i + 1, j);
  if (!atomMode && /[0-9]/.test(nx) && suspect(value))
    rep('math.suspect-price', i, i + 1, 'this formula starts with a digit and holds words: is the `$` a price?', 'if `$` is a price, write `\\$`');
  return atom(i, j + 1, mathNode(value, i + 1), STRONG);
}
// An inlineMath node; texAt is where its TeX starts in the source, for the
// math transform's diagnostics inside the formula.
function mathNode(value, at) {
  const node = { type: 'inlineMath', value, position: null };
  if (!atomMode) node.data = { luccet: { texAt: [ctx.point(spanStart(span, at))] } };
  return node;
}
// `<`: a comment (`<!-->` and `<!--->` are complete), an angle autolink, or
// a raw tag; else text. A tag passes when its name is lower-case and
// phrasing or custom; `<svg>`, `<math>`, `<textarea>` are taken verbatim to
// their end tag. Open tags are tracked for html.stray-closer and
// html.inline-unclosed. A single capital (`<B>`) gets html.inline-escaped only
// when its end tag follows, so `List<B>` stays silent.
const rawNode = (s, e) => {
  const node = { type: 'html', value: text.slice(s, e), data: { luccet: { kind: 'inline' } }, position: null };
  if (!atomMode && /\bid\s*=/i.test(node.value)) node.data.luccet.htmlAt = htmlAt(s, e); // where its ids are (the ids transform)
  return node;
};
const rawHtml = (s, e) => atom(s, e, rawNode(s, e));
// Where each line of text[s, e) starts in the source.
function htmlAt(s, e) {
  const at = [ctx.point(offset(s))];
  for (let k = text.indexOf('\n', s); k !== -1 && k < e; k = text.indexOf('\n', k + 1)) at.push(ctx.point(offset(k + 1)));
  return at;
}
const autolink = (s, e, url, label) => atom(s, e, { type: 'link', url, children: [{ type: 'text', value: label, position: atomMode ? null : pos(s + 1, e - 1) }], position: null }, STRONG);
function angle(i) {
  let m;
  if (text.startsWith('<!--', i)) {
    const e = text.startsWith('<!-->', i) ? i + 5 : text.startsWith('<!--->', i) ? i + 6 : commentEnd(i + 4) + 3;
    if (e > i + 2) return rawHtml(i, e);
  } else if ((m = exec(AUTO_URI, i))) return autolink(i, AUTO_URI.lastIndex, m[1], m[1]);
  else if ((m = exec(AUTO_MAIL, i))) return autolink(i, AUTO_MAIL.lastIndex, 'mailto:' + m[1], m[1]);
  else if ((m = exec(OPEN_TAG, i))) {
    const e = OPEN_TAG.lastIndex;
    const name = m[1];
    const lower = name.toLowerCase();
    if (name === lower && VERBATIM.has(name)) {
      const c = endTag(name, e);
      if (c.at >= 0) return rawHtml(i, c.end);
    } else if (name === lower && passes(name)) {
      const node = rawNode(i, e);
      if (!UNTRACKED.has(name) && !atomMode) {
        if (!openTags) openTags = new Map();
        if (!openTags.has(name)) openTags.set(name, []);
        openTags.get(name).push(i, e, node);
      }
      return atom(i, e, node);
    }
    if (name === lower && CURRENT.has(name)) rep('html.inline-escaped', i, e, `<${name}> is not an inline tag, so it is shown as text`, 'put block HTML on its own line');
    else if (name !== lower && CURRENT.has(lower) && (name.length > 1 || endTag(lower, e).at >= 0))
      rep('html.inline-escaped', i, e, `<${name}> is shown as text: inline tags are lower-case`, `inline tags are lower-case: write <${lower}>`);
  } else if ((m = exec(CLOSE_TAG, i)) && passes(m[1])) {
    const e = CLOSE_TAG.lastIndex;
    const open = openTags && openTags.get(m[1]);
    if (open && open.length) open.splice(-3);
    else if (!UNTRACKED.has(m[1])) rep('html.stray-closer', i, e, `</${m[1]}> closes no open <${m[1]}> in this paragraph`, `open it with <${m[1]}> earlier in the paragraph, or remove it`);
    return rawHtml(i, e);
  }
  return lit(i, i + 1);
}
// `&`: a numeric reference, or a named one HTML defines, is an entity item;
// any other `&` is text.
function amp(i) {
  const m = exec(ENTITY, i);
  const v = m ? decode(m[1]) : null;
  if (v === null) return lit(i, i + 1);
  const e = ENTITY.lastIndex;
  if (atomMode) return atom(i, e);
  const it = append(item(ENT, i, e));
  it.v = v;
  it.n = m[0];
  return e;
}
// A bare `http://` or `https://` URL, in any case, at the start or after
// whitespace or one of `( [ | * ~ = " ' >`; -1 when there is none at i. It
// stops at whitespace and ``< > [ ] { } | ` "``, then gives back trailing
// punctuation and an unbalanced final `)`, so a row-final `\` stays a table
// continuation.
function bare(i) {
  if (i > from && !/[\s([|*~="'>]/.test(text[i - 1])) return -1;
  if (!exec(BARE, i)) return -1;
  const s0 = BARE.lastIndex;
  exec(BARE_TAIL, s0);
  let e = BARE_TAIL.lastIndex;
  let opens = 0;
  let closes = 0;
  for (let k = s0; k < e; k++) {
    if (text[k] === '(') opens++;
    else if (text[k] === ')') closes++;
  }
  for (;;) {
    const c = text[e - 1];
    if (e > s0 && ".,:;!?'*~=\\".includes(c)) e--;
    else if (e > s0 && c === ')' && closes > opens) {
      e--;
      closes--;
    } else break;
  }
  if (e <= s0) return -1;
  if (atomMode) return atom(i, e);
  const url = text.slice(i, e);
  const it = append(item(LEAF, i, e));
  it.n = { type: 'link', url, children: [{ type: 'text', value: url, position: pos(i, e) }], position: null };
  linkables.push(it);
  return glue(it, e, STRONG);
}
// `@IDENT`, unless the `@` follows an ASCII letter or digit or one of
// `_ - . / @` (`me@x.org`); trailing `-` go back to the text. -1 when there
// is none at i.
function reference(i) {
  if (i > from && (isAsciiAlnum(text.charCodeAt(i - 1)) || '_-./@'.includes(text[i - 1]))) return -1;
  let e = matchAt(scan.IDENT, text, i + 1);
  if (e < 0) return -1;
  while (text[e - 1] === '-') e--;
  if (atomMode) return atom(i, e);
  const it = append(item(LEAF, i, e));
  it.n = { type: 'ref', id: text.slice(i + 1, e), position: null };
  linkables.push(it);
  return glue(it, e, REF);
}
// `[^LABEL]`, a footnote reference (text inside a footnote definition),
// else a bracket opener.
function bracket(i) {
  if (text[i + 1] === '^') {
    const e = matchAt(scan.LABEL, text, i + 2);
    if (e > 0 && text[e] === ']') {
      const label = text.slice(i + 2, e);
      const identifier = /^[a-z0-9_-]*$/.test(label) ? label : label.toLowerCase().toUpperCase().toLowerCase(); // micromark's case fold, lower-cased as mdast; definitions fold the same way
      if (!opts.footnote || atomMode) return atom(i, e + 1, { type: 'footnoteReference', identifier, label, position: null }, STRONG);
      rep('footnote.nested', i, e + 1, `[^${label}] is inside a footnote definition, so it stays text`, 'footnotes cannot nest: put the text in this footnote, or move the reference into the main text');
      return lit(i, e + 1);
    }
  }
  return pushBracket(i, 1);
}
// `:NAME[` opens an inline element, unless the `:` follows an ASCII letter
// or digit (text, with inline.glued: `press:kbd[S]`) or `_`, `:` or `/`
// (silent text: `http://x[1]`).
function colon(i) {
  const e = matchAt(scan.NAME, text, i + 1);
  if (e > 0 && text[e] === '[') {
    const p = i > from ? text[i - 1] : '';
    if (p && isAsciiAlnum(p.charCodeAt(0))) {
      const name = text.slice(i + 1, e);
      rep('inline.glued', i, i + 1, `":${name}[" follows a letter or digit, so it is text`, `put a space before ":${name}["`);
    } else if (p !== '_' && p !== ':' && p !== '/') return pushBracket(i, e + 1 - i);
  }
  return lit(i, i + 1);
}

// ---- the pass
function scanAll() {
  for (let i = from; i < to; ) {
    const c = text[i];
    let j = -1;
    if (c === '\\') i = backslash(i);
    else if (c === '`') i = backticks(i);
    else if (c === '$') i = dollar(i);
    else if (c === '<') i = angle(i);
    else if (c === '&') i = amp(i);
    else if ((c === 'h' || c === 'H') && (j = bare(i)) > 0) i = j;
    else if (c === '@' && (j = reference(i)) > 0) i = j;
    else if (c === '[') i = bracket(i);
    else if (c === '!' && text[i + 1] === '[' && text[i + 2] !== '^') i = pushBracket(i, 2);
    else if (c === ':') i = colon(i);
    else if (c === ']') i = closeBracket(i);
    else if (c === '*' || c === '~' || c === '=') i = delim(i);
    else {
      for (j = i + 1; j < to; j++) if (special(text.charCodeAt(j))) break;
      i = lit(i, j);
    }
  }
  if (atomMode) return ranges;

  // Openers still on the stack never closed: they stay text, and an
  // unclosed `:NAME[` is reported.
  for (let k = 1; k < brackets.length; k += 4) {
    const s = brackets[k];
    if (text[s] !== ':') continue;
    const e = text.indexOf('[', s) + 1;
    rep('inline.unclosed', e - 1, e, `${text.slice(s, e)} is never closed`, 'close it with `]`; a literal `]` inside is written `\\]`');
  }
  processEmphasis(null);
  if (openTags)
    for (const [name, at] of openTags)
      for (let k = 0; k < at.length; k += 3) {
        if (!SWALLOW.has(name)) {
          rep('html.inline-unclosed', at[k], at[k + 1], `<${name}> is never closed in this paragraph`, `close it with </${name}> before the paragraph ends`);
          continue;
        }
        const node = at[k + 2];
        node.type = 'text';
        delete node.data;
        rep('html.unclosed', at[k], at[k + 1], `<${name}> is never closed in this paragraph, so the browser would hide the rest of the page inside it; it is shown as text`, `close it with </${name}> before the paragraph ends`);
      }
  if (latexAt < Infinity && !ctx.flags['latex.delimiters']) {
    ctx.flags['latex.delimiters'] = true;
    rep('latex.delimiters', latexAt, latexAt + 2, "LaTeX's delimiters are not math in luccet; the backslash is an escape", 'math is `$…$` and `$$`');
  }
  return build();
}

// ---- items to nodes, walking the item tree with explicit stacks; adjacent
// text and soft breaks merge
const stackIt = [];
const stackOut = [];
// Inline constructs nest at most this deep. The scan never recurses, but the
// tree it builds is read by recursive code (JSON.stringify, for one), so past
// the limit a construct is its source text, children and all, with
// nesting.limit once per run (docs/diagnostics.html#nesting-limit).
const NEST = 1000;
const textNode = (ts, te, parts) => ({ type: 'text', value: parts ? parts.join('') : text.slice(ts, te), position: pos(ts, te) });
function build() {
  const root = [];
  let next = head; // the list being built, into out; the outer ones are on the stacks
  let out = root;
  let ts = -1; // the pending text runs from ts to te; it is that slice of
  let te = -1; // the source while parts is null
  let parts = null;
  let deep = false; // nesting.limit reported
  for (;;) {
    const it = next;
    if (!it) {
      if (ts >= 0) out.push(textNode(ts, te, parts));
      ts = -1;
      if (!stackIt.length) return root;
      next = stackIt.pop();
      out = stackOut.pop();
      continue;
    }
    next = it.next;
    if (it.k <= OWN) {
      if (it.s === it.e) continue;
      if (ts < 0) {
        ts = it.s;
        parts = it.v === null ? null : [it.v];
      } else if (parts) parts.push(str(it));
      else if (it.v !== null || it.s !== te) parts = [text.slice(ts, te), str(it)];
      te = it.e;
      continue;
    }
    if (ts >= 0) out.push(textNode(ts, te, parts));
    ts = -1;
    if (it.k === PARENT && stackIt.length >= NEST) {
      if (!deep) {
        deep = true;
        rep('nesting.limit', it.s, it.e, `inline constructs nest at most ${NEST} deep; this one is shown as text`, 'flatten the structure');
      }
      (ts = it.s), (te = it.e), (parts = null); // its source, as pending text
      continue;
    }
    const node = it.k === ENT ? { type: 'text', value: it.v, data: { luccet: { entity: it.n } }, position: null } : it.n;
    node.position = pos(it.s, it.e);
    out.push(node);
    if (it.k === PARENT && (it.v || node.type !== 'image')) {
      stackIt.push(next);
      stackOut.push(out);
      next = it.v;
      // An image has no children: its bracket content, as inline nodes, is
      // data.luccet.caption, which becomes an implicit figure's caption.
      out = node.type === 'image' ? (((node.data || (node.data = {})).luccet || (node.data.luccet = {})).caption = []) : (node.children = []);
    }
  }
}

module.exports = { parseInline, atomRanges };
  };
  // ---- src/block.js
  defs['block'] = function (module, exports, require) {
// The block parser: parseBlocks(ctx) -> root, positioned from 0 to the end
// of the source. One pass over the lines (see line()), with a stack of open
// frames (quotes, list items, footnote definitions, `:::` containers, cells)
// and at most one open leaf.
//
// AST conventions beyond mdast, for the emitter and transforms (every
// data.luccet field is listed in docs/api.html#data-luccet):
//   - an attribute line is merged into its block's `attributes` and the
//     block's position starts at it; one that binds to nothing is an
//     `attributes` node whose `value` is its lines, rendered as text;
//   - an author id has `data.luccet.idPosition`, its `#id` or `id=value` item;
//   - reserved keys (`raw`, `cols`, `tag`, `lines` …) stay in `attributes`;
//     `code.meta` is a fence's info junk (`data-meta`), else null;
//   - a container has `data.luccet.colons`; opener junk is a paragraph with
//     `data.luccet.junk` holding one text node, after the label; a container
//     with a verbatim body (`:::meta`, `{raw}`, `:::script` …) has it as
//     `value`;
//   - `root.data.luccet.meta` exists when a top-level `:::meta` does;
//   - an unclosed `$$` has `data.luccet.unclosed` and `data.luccet.source`;
//   - a row holds the cells it has (missing ones are not in the tree, so the
//     column count is `align.length`); a continuation is a `break` in a cell.

const { createSpan, spanAdd } = require('./ast');
const { IDENT, NAME, LABEL, matchAt, isAsciiPunct, parseAttrs, reportReserved, isReservedName, isCustomName, put, htmlHazard } = require('./scan');
const { parseInline, atomRanges } = require('./inline');

// Tags that start a raw HTML block, as custom elements do. A raw-text tag's
// block ends at its end tag; a one-line tag (void, or with an end tag HTML
// lets you omit) is a block of one line; any other is generic, ending where
// its openings and closings balance.
const BLOCK_TAGS = new Set(
  ('address article aside audio blockquote canvas details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 ' +
    'header hgroup hr iframe link math menu nav noscript object ol picture search section summary svg table template ul video ' +
    'script style pre textarea p li dd dt tr td th thead tbody tfoot').split(' '),
);
const RAW_TEXT = new Set(['script', 'style', 'pre', 'textarea']);
// A raw-text block's end tag: `</NAME`, optional spaces or tabs, `>`, any case, as a generic closing is.
const RAW_END = {};
for (const n of RAW_TEXT) RAW_END[n] = new RegExp(`</${n}[ \\t]*>`, 'i');
const ONE_LINE = new Set('hr link p li dd dt tr td th thead tbody tfoot'.split(' '));
const isCustom = isCustomName; // HTML's valid custom-element name
const TAG = /[A-Za-z][-.\w\u00b7-\uffff]*/y;
const LANG = /[^\s[\]{}`]+/y;
const DELIM = /\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?/y;
const VALUE = /[^\s"'=<>`{}]*/y;
const META = /^([A-Za-z][-\w.:]*?): (.*)$/; // a `:::meta` line; the separator is the first `: `
// Containers whose body is verbatim, kept as `value`: the core `:::macros`
// and `:::meta`, and the reserved `:::script`, `:::style`, `:::html`, whose
// body is shown as text.
const RAW_BODY = new Set(['macros', 'meta', 'use', 'script', 'style', 'html']);
const RESERVED_HINT = { script: 'write `<script>` … `</script>`', style: 'write `<style>` … `</style>`', html: 'use a ```=html fence' };
const isPrefix = (k) => k === 'quote' || k === 'item' || k === 'fn'; // the frames with a line prefix
// parseInline's options, shared, as inline.js only reads them: IO[context][footnote ? 1 : 0]
const IO = {};
for (const c of ['paragraph', 'heading', 'title', 'leaf', 'cell']) IO[c] = [false, true].map((footnote) => Object.freeze({ context: c, footnote }));
// The paragraph row. OWN starts a paragraph of its own: a closer or `+++`
// line that falls back to text still interrupts the open paragraph.
const PARA = Object.freeze({ k: 'para' });
const OWN = Object.freeze({ k: 'para', own: true });
const GROUP = 'write `{#id .class key=value}`';

const isSp = (c) => c === ' ' || c === '\t';
const metaLine = (s) => {
  const m = META.exec(s);
  return m && !m[1].endsWith(':') ? m : null;
};

// The parse in progress. Parses never nest, so its state lives here and the
// functions below are made once; made per parse, as closures, they would lose
// their optimised code from one parse to the next.
let ctx = null, src = '', N = 0, MAX = 64, root = null, stack = null; // N: src.length; MAX: the nesting limit; stack[0]: the root's frame
let leaf = null; // the open leaf, a child of the top frame
let depth = 0; // open quotes, items, footnotes and containers, against MAX; cells and lists do not count
// The line [ls, le); the cursor's offset and column, and the columns of a
// tab at pos not yet consumed. A tab advances to the next multiple of 4;
// columns matter only for list items, footnotes and dedenting fence and
// math content.
let ls = 0, le = 0, pos = 0, col = 0, partial = 0, lineNo = 0;
let prevBlank = false;
let unclosedWhat = null; // a verbatim leaf that just ran out unclosed, named in the hint of the block.unclosed that follows
let meta = null, use = null, head = null, front = null; // `:::meta`'s keys; `:::use`'s entries; what the preserved head sets; a `---` that may open front matter
const cuts = [], cells = [], one = [0, 0, 0]; // a table row's cells, as text ranges and as nodes; a one-line row
let rl = null, rq = 0, rf = 0; // off()'s forward cursor in the row being cut

const top = () => stack[stack.length - 1];
const lineOf = (o) => ctx.point(o).line;
const same = (i) => i; // index to offset, where the text is src itself
const report = (code, a, b, message, hint) => ctx.report(code, a, b, message, hint);
const luccet = (node) => (node.data = node.data || {}).luccet || (node.data.luccet = {});
const skipSp = (i, e) => {
  while (i < e && isSp(src[i])) i++;
  return i;
};
const trimEnd = (a, e) => {
  while (e > a && isSp(src[e - 1])) e--;
  return e;
};
const atoms = (a, b) => atomRanges(src.slice(a, b)).map((x) => x + a); // the inline parser's atoms in [a, b), as offsets
// A span (ast.js) of one piece of the source, with an exact-size segment list (an array grown by push from empty reserves ~17 slots)
const lineSpan = (a, b) => ({ text: src.slice(a, b), segs: b > a ? [0, a] : [], empty: a });
const inline = (a, b, context) => parseInline(ctx, lineSpan(a, b), IO[context][+(top().fn > 0)]);

// ------------------------------------------------------------ the cursor

// The whitespace run at the cursor, [runAt, runEnd), and the column where it
// ends; cached, since nested list items measure the same run.
let runAt = -1, runEnd = 0, runCol = 0;
function run() {
  if (runAt >= 0 && runAt <= pos && pos <= runEnd) return;
  let c = col + partial, i = partial ? pos + 1 : pos;
  for (; i < le && isSp(src[i]); i++) c = src[i] === ' ' ? c + 1 : c + 4 - (c % 4);
  runAt = pos;
  runEnd = i;
  runCol = c;
}
const indentAt = () => (run(), runCol - col);
const firstNB = () => (run(), runEnd);

// Consumes up to n columns of indentation; a tab partly consumed leaves its other columns pending in `partial`.
function advance(n) {
  while (n > 0 && (partial || isSp(src[pos]))) {
    const w = partial || (src[pos] === '\t' ? 4 - (col % 4) : 1); // the columns left in this character
    const k = Math.min(n, w);
    col += k;
    n -= k;
    partial = w - k;
    if (!partial) pos++;
  }
}

function moveTo(i) {
  if (partial && i > pos) col += partial, (partial = 0), pos++;
  for (; pos < i; pos++) col = src[pos] === '\t' ? col + 4 - (col % 4) : col + 1;
}

// The remainder as written; a partly consumed tab becomes spaces.
const rest = () => (partial ? ' '.repeat(partial) + src.slice(pos + 1, le) : src.slice(pos, le));
// The offset rest()'s first character stands for: under a partial tab, the
// spaces it adds stand before pos + 1.
const lineAt = () => (partial ? pos + 1 - partial : pos);

// Matches and consumes frame f's prefix: a quote's `>` (after any indent)
// and one space or tab; a list item's indent to its content column; a
// footnote's 2 columns. A blank line matches an item or a footnote; an item
// still empty takes none (it begins with at most one blank line, as in
// CommonMark), but an empty footnote does: its content may start on an
// indented line after a blank one.
// Containers and cells have no prefix.
function matchPrefix(f) {
  if (f.kind === 'quote') {
    const i = firstNB();
    if (src[i] !== '>') return false;
    return moveTo(i + 1 + isSp(src[i + 1])), true; // a tab after `>` is consumed whole, unlike CommonMark
  }
  if (f.kind !== 'item' && f.kind !== 'fn') return true;
  const need = f.kind === 'fn' ? 2 : f.indent;
  const w = indentAt();
  if (firstNB() < le) return w >= need && (advance(need), true);
  return (f.kind === 'fn' || !!f.node.children.length) && (advance(Math.min(w, need)), true);
}

// ------------------------------------------------------------ the tree

function addChild(node) {
  const f = top();
  const kids = f.node.children;
  if (f.kind === 'item' && prevBlank && kids.length) loose(f.list);
  if (kids.length) kids.push(node);
  else f.node.children = [node]; // exact-size, as lineSpan
}

// A blank line between items, or between blocks directly in an item, makes
// the list loose: its items' paragraphs get <p>.
function loose(li) {
  if (li.node.spread) return;
  li.node.spread = true;
  for (const it of li.node.children) it.spread = true;
}

function push(f) {
  f.fn = top().fn + (f.kind === 'fn' ? 1 : 0);
  if (f.kind !== 'cell') depth++;
  stack.push(f);
}

// A node's attributes: an attribute line's, then its own group, which wins
// for the id and the other keys; classes accumulate. Records under data.luccet
// where the id is written (idPosition) and where reserved keys that may not
// apply are (tagPosition, refPosition, rawPosition, colsPosition), for the
// transforms' diagnostics. Returns them with where each key was written.
function attach(node, pa, res) {
  const groups = pa ? pa.groups.concat(res || []) : res ? [res] : [];
  if (!groups.length) return null;
  let id, idAt = -1, classAt = -1;
  const cls = [], other = Object.create(null), keyAt = Object.create(null); // no prototype: `__proto__` is a key
  for (const g of groups) {
    reportReserved(ctx, g, same);
    // An attribute line's id or key that the opener's group writes again is replaced: said, not silent.
    if (g.attrs.id !== undefined && id !== undefined) overridden(idAt, id, g.attrs.id);
    for (const k in g.attrs) if (k !== 'id' && k !== 'class' && k in other) overriddenKey(keyAt[k], k);
    if (g.attrs.id !== undefined) (id = g.attrs.id), (idAt = g.idAt);
    if (g.attrs.class && classAt < 0) classAt = g.classAt;
    if (g.attrs.class) cls.push(g.attrs.class);
    for (const k in g.attrs) if (k !== 'id' && k !== 'class') (other[k] = g.attrs[k]), (keyAt[k] = g.keyAt[k]);
  }
  const attrs = {};
  if (id !== undefined) attrs.id = id;
  if (cls.length) attrs.class = cls.join(' ');
  for (const k in other) put(attrs, k, other[k]);
  if (Object.keys(attrs).length) node.attributes = attrs;
  if (idAt >= 0) {
    const q = src[idAt + 3];
    const e = src[idAt] === '#' ? matchAt(IDENT, src, idAt + 1) : q === '"' || q === "'" ? src.indexOf(q, idAt + 4) + 1 : matchAt(VALUE, src, idAt + 3);
    luccet(node).idPosition = ctx.position(idAt, Math.max(e, idAt + 1));
  }
  if (keyAt.tag !== undefined) luccet(node).tagPosition = ctx.position(keyAt.tag, keyAt.tag + 3); // for tag.not-allowed
  // Reserved keys where they may not apply, for attr.malformed: `ref` off
  // references, `raw` off containers, `cols` off containers and leaves (and
  // on raw-body containers).
  if (keyAt.ref !== undefined) luccet(node).refPosition = ctx.position(keyAt.ref, keyAt.ref + 3);
  if (keyAt.raw !== undefined && node.type !== 'containerDirective') luccet(node).rawPosition = ctx.position(keyAt.raw, keyAt.raw + 3);
  if (keyAt.cols !== undefined && node.type !== 'leafDirective' && (node.type !== 'containerDirective' || RAW_BODY.has(node.name))) luccet(node).colsPosition = ctx.position(keyAt.cols, keyAt.cols + 4);
  return { attrs, keyAt, classAt };
}

// A block starts: the open leaf closes, and an attribute line before it is returned.
function begin() {
  const pa = leaf && leaf.kind === 'attrs' ? leaf : null;
  if (pa) leaf = null;
  else closeLeaf(-1);
  return pa;
}

// An attribute line that binds to nothing stays visible as text.
function orphan(pa, raw) {
  const value = [];
  for (let k = 0; k < pa.parts.length; k += 2) value.push(src.slice(pa.parts[k], pa.parts[k + 1]));
  addChild({ type: 'attributes', value: value.join('\n'), position: ctx.position(pa.start, pa.end) });
  if (raw) report('attributes.raw', pa.at, pa.parts[1], 'attributes do not apply to raw HTML; this line is shown as text', 'put them in the tag');
  else report('attributes.orphan', pa.at, pa.parts[1], 'no block follows this attribute line; it is shown as text', 'put it right above its block');
}

// ------------------------------------------------------------ lines

// One line, [ls, le):
//   1. the frames' prefixes are matched, outermost first; what is left is
//      the remainder;
//   2. an open verbatim leaf (fence, raw HTML, display math, raw-body
//      container) takes the remainder when every prefix matched, and closes
//      unclosed when one failed, so `:::` inside a fence is never structure;
//   3. when a prefix failed after a paragraph line, a remainder that would
//      be a paragraph line continues that paragraph (lazy continuation); the
//      limits on interrupting a paragraph do not apply here, so `1. one` ⏎
//      `2. two` is two items;
//   4. otherwise the frames whose prefix failed close, and the remainder is
//      classified into a row (classify) and acted on (blocks).
// What is still open closes at the end of the note, each with its
// diagnostic. The rows are listed in docs/syntax-blocks.html#rows.
function line() {
  unclosedWhat = null;
  let m = 1;
  while (m < stack.length && matchPrefix(stack[m])) m++;
  const all = m === stack.length;
  const end = trimEnd(ls, le);
  for (let k = 1; k < m; k++) if (stack[k].kind === 'quote') stack[k].end = end;
  const fi = firstNB();
  const te = trimEnd(fi, le);
  const blank = fi >= te;
  if (leaf && leaf.verbatim) {
    if (!all) closeLeaf(ls, 'the end of its container');
    else if (feed(fi, te)) return void (prevBlank = blank);
  }
  let r = null;
  if (!all && !blank && leaf && leaf.kind === 'para') {
    r = classify(fi, te, false, true, m);
    if (r.k === 'para') return paraLine(fi, te, r, true), void (prevBlank = false);
  }
  if (!all) {
    const c = stack[m].kind === 'item' && src[fi] === ':' ? colonRow(fi, te) : null;
    closeFrames(m, c && c.k === 'closer' ? 'indent the closer to the item’s content column' : null);
  }
  blocks(r); // once the failed frames close, the lazy test's row is the line's row
  prevBlank = blank;
}

// Classifies the remainder and acts on it, again after each quote, item or
// footnote it opens (`> - item`); `r` is the row if already known. An open
// table sees the line first.
function blocks(r) {
  for (;; r = null) {
    const fi = firstNB();
    const te = trimEnd(fi, le);
    if (fi >= te) return leaf && closeLeaf(-1);
    if (leaf && leaf.kind === 'table' && tableLine(fi, te)) return;
    r = r || classify(fi, te, !!leaf && leaf.kind === 'para', false, stack.length);
    if (!isPrefix(r.k)) return ACT[r.k](r, fi, te);
    if (!container(r, fi, te)) return;
  }
}

// The row that the remainder [fi, te) matches, chosen by its first
// character; where rows share one, the earlier row wins: a thematic break
// before a list item (`- - -`), a cell before a `+` item. The row's `k`
// names its handler in ACT. `inPara`: it would continue a paragraph, which
// only a non-empty bullet or an item numbered 1 may interrupt (`2019. was`
// stays prose); `lazy`: it follows a failed prefix, after a paragraph line.
// In both, a delimiter row starts no table. `nf`: the frames it lies in.
function classify(fi, te, inPara, lazy, nf) {
  const c = src[fi];
  let r = null;
  if (c === ':') r = colonRow(fi, te);
  else if (c === '`' || c === '~') r = fenceRow(fi, te);
  else if (c === '<') r = htmlRow(fi, te);
  else if (c === '#') r = headingRow(fi, te);
  else if (c === '-' || c === '*' || c === '_') r = hrRow(fi, te) || (c !== '_' && itemRow(fi, te));
  else if (c === '+') r = cellRow(fi, te) || itemRow(fi, te);
  else if (c === '|') r = tableRow(fi, te, inPara || lazy, nf);
  else if (c === '>') r = fi + 1 >= te || isSp(src[fi + 1]) ? { k: 'quote' } : null;
  else if (c === '$') r = mathRow(fi, te);
  else if (c === '[') r = fnRow(fi, te, nf);
  else if (c === '{') r = attrRow(fi, te);
  else if (c >= '0' && c <= '9') r = itemRow(fi, te);
  return !r || (inPara && r.k === 'item' && !r.int) ? PARA : r;
}

// ------------------------------------------------------------ rows

// A construct-shaped line that falls back to paragraph text; `d` reports why,
// wherever the line lands, continuation lines included.
const textRow = (code, a, b, message, hint) => ({ k: 'para', d: () => report(code, a, b, message, hint) });

// `[title]` then `{attrs}`, each optional, spaces allowed; the first thing
// that does not parse starts the junk, `bad` being a group that failed.
function tail(i, te) {
  const o = { tb: -1, tc: -1, res: null, junk: -1, bad: null };
  i = skipSp(i, te);
  if (src[i] === '[') {
    o.tc = closeBracket(i, te);
    if (o.tc < 0) return (o.junk = i), o;
    o.tb = i;
    i = skipSp(o.tc + 1, te);
  }
  if (src[i] === '{') {
    const g = parseAttrs(src, i, te);
    if (!g || !g.ok) return (o.junk = i), (o.bad = g), o;
    o.res = g;
    i = skipSp(g.end, te);
  }
  if (i < te) o.junk = i;
  return o;
}

// `:::` closers and openers, and `::` leaves. A `:::` line that is neither is
// text, with a hint: the name must be glued to the colons.
function colonRow(fi, te) {
  let k = fi;
  while (k < te && src[k] === ':') k++;
  const n = k - fi;
  if (n === 2) return leafRow(fi, te);
  if (n < 3) return null;
  if (k === te) return { k: 'closer', n, name: '' };
  const e = matchAt(NAME, src, src[k] === '/' ? k + 1 : k);
  if (src[k] === '/' && e === te) return { k: 'closer', n, name: src.slice(k + 1, e) };
  if (src[k] !== '/' && e > 0) return { k: 'opener', n, ne: e, name: src.slice(k, e) };
  const j = skipSp(k, te);
  const e2 = j > k ? matchAt(NAME, src, j) : -1;
  if (e2 > 0) return textRow('block.spaced-name', pos, te, 'a space after the colons makes this text, not a block', `write \`${src.slice(fi, k)}${src.slice(j, e2)}\``);
  const t = src.slice(k, te);
  return textRow('block.bad-opener', pos, te, 'this opens no block: a name must follow the colons', t[0] === '{' ? `write \`:::div${t}\`` : 'a name starts with a letter: `:::name`');
}

// A leaf: the whole line is `::NAME[content]{attrs}`; else the line is text
// (leaf.demoted, or attr.malformed alone when only a trailing group fails).
function leafRow(fi, te) {
  const k = fi + 2;
  const e = matchAt(NAME, src, k);
  if (e < 0) {
    const j = skipSp(k, te);
    const e2 = j > k ? matchAt(NAME, src, j) : -1;
    return e2 > 0 ? textRow('block.spaced-name', pos, te, 'a space after `::` makes this text, not a leaf', `write \`::${src.slice(j, e2)}\``) : PARA;
  }
  const name = src.slice(k, e);
  const o = tail(e, te);
  if (o.junk < 0) return { k: 'leaf', name, ns: k, o };
  const g = o.bad;
  if (g && g.ok === false && skipSp(g.end, te) === te) {
    const r = textRow('attr.malformed', g.bad, g.bad + 1, 'the attribute group does not parse; the line is text', GROUP);
    r.once = g.bad; // `[content]{bad}` is a failed bare span to the inline parser too, which would report it again
    return r;
  }
  return textRow('leaf.demoted', fi, e, `\`::${name}\` is a leaf only when it fills the line; this is text`, `write \`::${name}[…]\` for a one-line element, or \`:::${name}\` … \`:::\``);
}

// A fence: 3 or more backticks or tildes. A backtick fence's info may not
// hold a backtick (the line is then a paragraph with a code span).
function fenceRow(fi, te) {
  let k = fi;
  while (k < te && src[k] === src[fi]) k++;
  if (k - fi < 3 || (src[fi] === '`' && src.slice(k, te).includes('`'))) return null;
  return { k: 'fence', c: src[fi], len: k - fi, ie: k };
}

// A raw HTML block. Its kind, fixed on this line, is a comment, raw text, a
// one-line tag (an end tag, which is stray, a void or end-tag-optional tag,
// or a self-closed one) or generic. Tag names are case-insensitive; phrasing
// tags start no block.
function htmlRow(fi, te) {
  if (src.startsWith('<!--', fi)) return { k: 'html', hk: 'comment' };
  const close = src[fi + 1] === '/';
  const ns = fi + (close ? 2 : 1);
  const ne = matchAt(TAG, src, ns);
  const name = ne > 0 ? src.slice(ns, ne) : '';
  const lower = name.toLowerCase();
  if (!name || (!BLOCK_TAGS.has(lower) && !isCustom(name))) return null;
  if (close) return src[skipSp(ne, te)] === '>' ? { k: 'html', hk: 'oneline', stray: lower } : null;
  const b = ne < te ? src[ne] : '';
  if (b && !isSp(b) && b !== '>' && b !== '/') return null;
  if (RAW_TEXT.has(lower) && b !== '/') return { k: 'html', hk: 'rawtext', name: lower };
  if (ONE_LINE.has(lower) || selfClosed(src, ne, te)) return { k: 'html', hk: 'oneline' };
  return b === '/' ? null : { k: 'html', hk: 'generic', name: lower };
}

// A heading: 1 to 6 `#`, then a space, a tab or the end (`#tag` is text).
function headingRow(fi, te) {
  let k = fi;
  while (k < te && src[k] === '#') k++;
  return k - fi > 6 || (k < te && !isSp(src[k])) ? null : { k: 'heading', depth: k - fi, cs: skipSp(k, te) };
}

// A thematic break: three or more of one mark, spaces and tabs allowed, nothing else.
function hrRow(fi, te) {
  let n = 0;
  for (let i = fi; i < te; i++) {
    if (src[i] === src[fi]) n++;
    else if (!isSp(src[i])) return null;
  }
  return n >= 3 ? { k: 'hr' } : null;
}

// A list item: a bullet, or 1–9 digits and `.` or `)`; then a space, a tab
// or the end. `int`: it may interrupt a paragraph.
function itemRow(fi, te) {
  let k = fi;
  const ordered = src[fi] >= '0' && src[fi] <= '9';
  while (ordered && k < te && k - fi < 10 && src[k] >= '0' && src[k] <= '9') k++;
  if (ordered && (k - fi > 9 || (src[k] !== '.' && src[k] !== ')'))) return null;
  const num = ordered ? Number(src.slice(fi, k)) : 0;
  if (++k < te && !isSp(src[k])) return null;
  const empty = k >= te;
  return { k: 'item', ordered, num, ch: src[k - 1], me: k, empty, int: !empty && (!ordered || num === 1) };
}

// A cell separator: `+{3,}` alone, or with one group (any).
function cellRow(fi, te) {
  let k = fi;
  while (k < te && src[k] === '+') k++;
  const i = skipSp(k, te);
  if (k - fi < 3 || (i < te && src[i] !== '{')) return null;
  const res = i < te ? parseAttrs(src, i, te) : null;
  return i === te || (res && res.ok && skipSp(res.end, te) === te) ? { k: 'cell', res } : null;
}

// A table: (a) a header, not continued, with a delimiter row next in the
// same frames, the grammar's one lookahead, which moves the line state to
// the next line and back; (b) a delimiter row at a block start, headerless.
function tableRow(fi, te, inPara, nf) {
  if (delimAt(fi, te)) return inPara ? null : { k: 'delim' };
  if (continues(fi, te) || le >= N) return null;
  const save = [ls, le, pos, col, partial];
  ls = pos = le + 1;
  le = src.indexOf('\n', ls);
  if (le < 0) le = N;
  col = partial = 0;
  runAt = -1;
  let ok = true;
  for (let m = 1; m < nf && ok; m++) ok = matchPrefix(stack[m]);
  const i = firstNB();
  ok = ok && src[i] === '|' && delimAt(i, trimEnd(i, le));
  [ls, le, pos, col, partial] = save;
  runAt = -1;
  return ok ? { k: 'table' } : null;
}

// Whether [fi, te) is shaped like a delimiter row: the start is checked before the regex.
function delimAt(fi, te) {
  let k = src[fi] === '|' ? fi + 1 : fi;
  while (isSp(src[k])) k++;
  return src[k + (src[k] === ':')] === '-' && matchAt(DELIM, src, fi) === te;
}

// A row continues onto the next line when it ends with an unescaped single `\` outside atoms.
function continues(a, te) {
  let k = te;
  while (k > a && src[k - 1] === '\\') k--;
  if ((te - k) % 2 === 0) return false;
  const at = atomRanges(src.slice(a, te));
  for (let i = 0; i < at.length; i += 2) if (at[i] < te - a && te - a - 1 < at[i + 1]) return false;
  return true;
}

// Display math: complete on the line when an unescaped `$$` follows with
// nothing after it but an optional group (math1); not math when other text
// follows (a paragraph, where the inline parser reports the `$$`); else
// multi-line.
function mathRow(fi, te) {
  if (src[fi + 1] !== '$') return null;
  const k = dollars(fi + 2, te);
  if (k < 0) return { k: 'math' };
  const j = skipSp(k + 2, te);
  const res = src[j] === '{' ? parseAttrs(src, j, te) : null;
  return j === te || (res && res.ok && skipSp(res.end, te) === te) ? { k: 'math1', close: k, res } : null;
}

// The first unescaped `$$` in [i, e); `\x` pairs are skipped.
function dollars(i, e) {
  for (; i < e - 1; i++) {
    if (src[i] === '\\') i++;
    else if (src[i] === '$' && src[i + 1] === '$') return i;
  }
  return -1;
}

// A footnote definition: `[^LABEL]:` and a space or the end, except inside a definition.
function fnRow(fi, te, nf) {
  if (src[fi + 1] !== '^' || stack[nf - 1].fn) return null;
  const e = matchAt(LABEL, src, fi + 2);
  if (e < 0 || src[e] !== ']' || src[e + 1] !== ':' || (e + 2 < te && !isSp(src[e + 2]))) return null;
  return { k: 'fn', label: src.slice(fi + 2, e), me: e + 2 };
}

// An attribute line: strong groups only (`{x}` is text); a line starting `{#` or `{.` that does not parse is attr.malformed.
function attrRow(fi, te) {
  const groups = [];
  let i = fi, res = null;
  while (src[i] === '{' && (res = parseAttrs(src, i, te)) && res.ok && res.strong) groups.push(res), (i = skipSp(res.end, te)), (res = null);
  if (i === te) return { k: 'attrs', groups };
  if (src[fi + 1] !== '#' && src[fi + 1] !== '.') return null;
  const bad = res && res.ok === false ? res.bad : i;
  return textRow('attr.malformed', bad, bad + 1, 'this attribute line does not parse; it is text', GROUP);
}

// The `]` closing the `[` at i, for titles: brackets nest; escapes and atoms are skipped (`[See $f[x]$]`).
function closeBracket(i, e) {
  const at = atoms(i + 1, e);
  for (let j = i, k = 0, d = 0; j < e; j++) {
    while (k < at.length && at[k + 1] <= j) k += 2;
    if (k < at.length && j >= at[k]) j = at[k + 1] - 1;
    else if (src[j] === '\\' && isAsciiPunct(src.charCodeAt(j + 1))) j++;
    else if (src[j] === '[') d++;
    else if (src[j] === ']' && --d === 0) return j;
  }
  return -1;
}

// The `{` of a group candidate closing at e, or -1: an unquoted `{`
// restarts the candidate; escapes and atoms do not count.
function lastGroup(a, e) {
  if (src[e - 1] !== '}') return -1;
  const at = atoms(a, e);
  let open = -1, q = '';
  for (let i = a, k = 0; i < e; i++) {
    const c = src[i];
    while (k < at.length && at[k + 1] <= i) k += 2;
    if (q) q = c === q ? '' : q;
    else if (k < at.length && i >= at[k]) i = at[k + 1] - 1;
    else if (c === '\\' && isAsciiPunct(src.charCodeAt(i + 1))) i++;
    else if (c === '{') open = i;
    else if (open >= 0 && (c === '"' || c === "'") && src[i - 1] === '=') q = c;
    else if (c === '}' && open >= 0) {
      if (i === e - 1) return open;
      open = -1;
    }
  }
  return -1;
}

// ------------------------------------------------------------ leaves

// A paragraph line, lazy or not: `r.d` reports the line's own diagnostic,
// `r.own` starts a paragraph of its own. Lines are stripped and joined by a
// '\n' that maps to the previous line's newline (p.nl); p.kv tracks whether
// every line is `key: value`, for front matter.
function paraLine(fi, te, r, lazy) {
  if (r.d) r.d();
  const p = leaf && leaf.kind === 'para' && !r.own ? leaf : null;
  if (delimAt(fi, te) && src.slice(fi, te).includes('|')) {
    const cont = p && !lazy && src[p.end - 1] === '\\';
    report('table.stray-delimiter', pos, te, 'this line is shaped like a delimiter row, but no table starts here', cont ? 'the header row cannot continue onto the next line' : 'table rows start with `|`: write `| Keys | Action |`');
  }
  const kv = !!front && !!metaLine(src.slice(fi, te));
  if (p) {
    spanAdd(p.span, '\n', p.nl);
    spanAdd(p.span, src.slice(fi, te), fi);
    p.end = te;
    p.nl = le;
    p.kv = p.kv && kv;
    if (r.once !== undefined) (p.once || (p.once = [])).push(r.once);
    return;
  }
  const pa = begin();
  const node = { type: 'paragraph', children: [] };
  attach(node, pa, null);
  addChild(node);
  leaf = { kind: 'para', node, span: lineSpan(fi, te), start: pa ? pa.start : fi, end: te, nl: le, fn: top().fn, kv, once: r.once === undefined ? null : [r.once] };
}

// Parses the paragraph's inline content. `front.ok`: the note so far is a
// `---` and this all-`key: value` paragraph, so a `---` next is front matter.
function finishPara(p) {
  const k = ctx.diagnostics.length;
  p.node.children = parseInline(ctx, p.span, IO.paragraph[+(p.fn > 0)]);
  if (p.once) once(p.once, k);
  p.node.position = ctx.position(p.start, p.end);
  if (front) front.ok = root.children.length === 2 && root.children[1] === p.node && p.kv;
}

// Drops the inline parser's attr.malformed at an offset the line already
// reported it at (leafRow, heading), from the diagnostics after the k-th.
function once(at, k) {
  const list = ctx.diagnostics;
  for (let i = list.length - 1; i >= k; i--) if (list[i].code === 'attr.malformed' && at.includes(list[i].position.start.offset)) list.splice(i, 1);
}

// A heading: a trailing strong group is the heading's; a `{#…` or `{.…` one that does not parse is text.
function heading(r, fi, te) {
  const pa = begin();
  const g = lastGroup(r.cs, te);
  const t = g >= 0 ? parseAttrs(src, g, te) : null;
  const res = t && t.ok && t.strong ? t : null;
  const bad = t && t.ok === false && (src[g + 1] === '#' || src[g + 1] === '.');
  if (bad) report('attr.malformed', t.bad, t.bad + 1, 'the attribute group does not parse; it stays heading text', GROUP);
  const node = { type: 'heading', depth: r.depth, children: [] };
  attach(node, pa, res);
  const k = ctx.diagnostics.length;
  node.children = inline(r.cs, res ? Math.max(r.cs, trimEnd(r.cs, g)) : te, 'heading');
  if (bad) once([t.bad], k); // the group glued to `]` or a closer is also the inline parser's to report
  node.position = ctx.position(pa ? pa.start : fi, te);
  addChild(node);
}

// A thematic break. At the top level it also catches front matter, which is
// not supported: `---`, `key: value` lines and `---` as the note's first
// blocks stay a rule, a paragraph and a rule, with doc.frontmatter.
function hr(_r, fi, te) {
  const pa = begin();
  const node = { type: 'thematicBreak' };
  attach(node, pa, null);
  node.position = ctx.position(pa ? pa.start : fi, te);
  if (stack.length === 1) {
    const dashes = te - fi === 3 && src.startsWith('---', fi);
    if (dashes && !root.children.length && !pa) front = { at: fi, end: te };
    else if (dashes && front && front.ok && root.children.length === 2)
      report('doc.frontmatter', front.at, front.end, 'front matter is not supported: this is a rule, a paragraph and a rule', 'write metadata in a `:::meta` block'), (front = null);
    else front = null;
  }
  addChild(node);
}

// A fence's info: LANG, `[Title]`, `{attrs}`, in that order; anything else is
// junk, kept as `code.meta`. An `=html` fence is raw HTML and takes neither
// title nor attributes; any other `=FORMAT` is code in language FORMAT.
function fence(r, fi, te) {
  const ind = indentAt();
  let i = skipSp(r.ie, te);
  const e = matchAt(LANG, src, i);
  const lang = e > i ? src.slice(i, e) : '';
  if (lang) i = skipSp(e, te);
  const o = lang === '=html' ? { tb: -1, res: null, junk: i < te ? i : -1 } : tail(i, te);
  const kept = lang === '=html' ? 'it is dropped, as an `=html` fence has no `<pre>` to keep it on' : 'it is kept in data-meta';
  if (o.junk >= 0) report('fence.info-junk', o.junk, te, `this is not part of the fence info; ${kept}`, 'the info is a language, a `[Title]` and a `{…}` group, in that order');
  let pa = begin();
  let node;
  if (lang === '=html') {
    if (pa) orphan(pa, true);
    pa = null;
    node = { type: 'html', value: '', data: { luccet: { kind: 'fence' } } };
  } else {
    node = { type: 'code', lang: (lang[0] === '=' ? lang.slice(1) : lang) || null, meta: o.junk >= 0 ? src.slice(o.junk, te) : null, value: '' };
    attach(node, pa, o.res);
    if (o.tb >= 0) luccet(node).title = inline(o.tb + 1, o.tc, 'title');
  }
  addChild(node);
  leaf = { kind: 'fence', verbatim: true, node, c: r.c, len: r.len, indent: ind, lines: [], at: node.type === 'html' ? [] : null, start: pa ? pa.start : fi, end: te, open: fi };
}

// Raw HTML, a block or an `=html` fence, that would hide what follows it in
// the page (scan.js htmlHazard) is shown as its source, pre.t-error: the
// browser would otherwise take the rest of the note into a comment, a
// script's text, a video's fallback. `at` holds where each line of the
// value starts in the source.
const HAZARD = {
  comment: (h) => [`this \`${h.name}\` is never closed, so the browser would hide everything after it`, `end it with \`${h.name === '<!--' ? '-->' : ']]>'}\``],
  tag: (h) => [`this \`${h.name.startsWith('<') ? h.name : `<${h.name}`}\` tag is never ended with \`>\`, so the browser would read what follows as part of it`, 'end the tag with `>`, and close every quote in it'],
  text: (h) => (h.name === 'plaintext' ? ['`<plaintext>` has no end, so the browser would show the rest of the page as its text', 'use `<pre>` for preformatted text'] : [`\`<${h.name}>\` is never closed here, so the browser would take the rest of the page as its text`, `end it with \`</${h.name}>\``]),
  open: (h) => [`\`<${h.name}>\` is never closed here, so the browser would hide the rest of the page inside it`, `end it with \`</${h.name}>\``],
  self: (h) => [`\`/>\` does not close a \`<${h.name}>\`: HTML ignores it on an element that is not void, so the rest of the page would be its content`, `write \`<${h.name} …></${h.name}>\``],
};
function hazard(node, at) {
  const h = htmlHazard(node.value || '');
  if (!h) return;
  luccet(node).unclosed = true;
  const v = node.value;
  const offset = (o) => {
    let line = 0;
    let nl = -1;
    for (let k = v.indexOf('\n'); k !== -1 && k < o; k = v.indexOf('\n', k + 1)) line++, (nl = k);
    return at && at[line] !== undefined ? at[line] + o - nl - 1 : node.position ? node.position.start.offset : 0;
  };
  const [message, hint] = HAZARD[h.kind](h);
  report(h.kind === 'self' ? 'html.self-closed' : 'html.unclosed', offset(h.at), offset(h.end), `${message}; the raw HTML is shown as source`, hint);
}

// A raw HTML block: the kind, and with it the end condition, is fixed on the first line, which counts too.
function html(r, fi) {
  const pa = begin();
  if (pa) orphan(pa, true);
  const a = pos;
  const node = { type: 'html', value: rest(), data: { luccet: { kind: r.hk } } };
  addChild(node);
  if (r.hk === 'oneline') {
    node.position = ctx.position(a, le);
    hazard(node, [lineAt()]);
    const hint = r.stray === 'table' ? 'write a pipe table or a whole raw `<table>` block' : `to wrap Luccet content write \`:::${r.stray}{…}\` … \`:::\``;
    if (r.stray) report('html.stray-closer', a, trimEnd(a, le), `\`</${r.stray}>\` closes nothing that is open; it is passed through`, hint);
    return;
  }
  const v = (leaf = { kind: 'html', verbatim: true, node, hk: r.hk, name: r.name, lines: [node.value], at: [lineAt()], start: a, end: le, first: le, open: a, d: 0 });
  const s = src.slice(fi, le);
  if (r.hk === 'comment' ? s.includes('-->', 2) : r.hk === 'rawtext' ? RAW_END[r.name].test(s.slice(1)) : (v.d = balance(r.name, fi, le)) <= 0) finish(v);
}

// Openings minus closings of NAME in [a, e), any case: a generic block ends
// on the line where the count from its opener returns to 0. An opening is
// `<NAME` then whitespace, `/`, `>` or the end, not self-closed (so
// `<divider>` is no `div`); a closing is `</NAME`, spaces, `>`.
function balance(name, a, e) {
  const s = src.slice(a, e).toLowerCase();
  let d = 0;
  for (let i = s.indexOf('<'); i !== -1; i = s.indexOf('<', i + 1)) {
    if (s[i + 1] === '/') {
      if (!s.startsWith(name, i + 2)) continue;
      let k = i + 2 + name.length;
      while (isSp(s[k])) k++;
      if (s[k] === '>') d--;
    } else if (s.startsWith(name, i + 1)) {
      const k = i + 1 + name.length;
      if ((k >= s.length || /[\s/>]/.test(s[k])) && !selfClosed(s, k, s.length)) d++;
    }
  }
  return d;
}

// Whether the tag whose name ends at i ends with `/>` on this line; quoted values are skipped.
function selfClosed(s, i, e) {
  for (let q = ''; i < e; i++) {
    const c = s[i];
    if (q) q = c === q ? '' : q;
    else if (c === '"' || c === "'") q = c;
    else if (c === '>') return s[i - 1] === '/';
    else if (c === '<') return false;
  }
  return false;
}

// `html.wrapper`: the first non-tag line of a generic block after a blank
// line or holding Luccet syntax, a sign the author expects Luccet inside an
// HTML wrapper. Once per block.
function wrapper(v, fi, te) {
  if (v.warned || fi >= te) return void (v.blank = v.blank || fi >= te);
  const s = src.slice(fi, te);
  if (s[0] === '<' || (!v.blank && !/[*`$[]|:::/.test(s) && !/^(?:#{1,6}(?:[ \t]|$)|[-*+](?:[ \t]|$)|\d{1,9}[.)](?:[ \t]|$)|>|\|)/.test(s))) return;
  v.warned = true;
  report('html.wrapper', fi, te, `This line is inside the raw \`<${v.name}>\` opened on line ${lineOf(v.open)} and is shown as HTML, not parsed as Luccet.`, `To put Luccet inside an element write \`:::${v.name}{…}\` … \`:::\`.`);
}

// Multi-line display math: the rest of the opener line is the first TeX line,
// a strong `{#…`/`{.…` group included (attributes go after the closing `$$`).
function math(_r, fi, te) {
  const pa = begin();
  const node = { type: 'math', value: '' };
  addChild(node);
  leaf = { kind: 'math', verbatim: true, node, pa, indent: indentAt(), tex: [], texAt: [], lines: [src.slice(fi, te)], start: pa ? pa.start : fi, end: te, open: fi };
  const f = skipSp(fi + 2, te);
  if (f < te) leaf.tex.push(src.slice(f, te)), leaf.texAt.push(f);
  const g = src[f] === '{' && (src[f + 1] === '#' || src[f + 1] === '.') ? parseAttrs(src, f, te) : null;
  if (g && g.ok && g.strong && g.end === te) report('math.opener-tail', f, te, 'a group on the opening `$$` line is TeX, not attributes', 'attributes go after the closing `$$`: `$$ {#eq}`');
}

// One-line display math: `$$ TeX $$ {attrs}`.
function math1(r, fi, te) {
  const pa = begin();
  const f = skipSp(fi + 2, r.close);
  const node = { type: 'math', value: src.slice(f, trimEnd(fi + 2, r.close)) };
  attach(node, pa, r.res);
  luccet(node).texAt = [ctx.point(f)];
  node.position = ctx.position(pa ? pa.start : fi, te);
  addChild(node);
}

// What ends display math early, named for the message. TeX forbids blank
// lines in display math, so no valid equation is cut, and an unclosed `$$`
// swallows at most one paragraph.
function mathStop(fi, te) {
  const c = src[fi];
  if (fi >= te) return 'the blank line';
  if (c === '#' && headingRow(fi, te)) return 'the heading';
  if ((c === '`' || c === '~') && fenceRow(fi, te)) return 'the fence';
  if (c === ':' && colonLine(fi, te)) return 'the `:::` line';
  if (c === '+' && cellRow(fi, te)) return 'the `+++` line';
  return null;
}

// A `:::` opener or closer line, which ends display math and generic raw HTML.
const colonLine = (fi, te) => src[fi] === ':' && ['closer', 'opener'].includes((colonRow(fi, te) || PARA).k);

// A leaf `::NAME[content]{attrs}`.
function leafLine(r, fi, te) {
  const pa = begin();
  const node = { type: 'leafDirective', name: r.name, children: [] };
  reserved(r.name, r.ns, attach(node, pa, r.o.res));
  luccet(node).namePosition = ctx.position(r.ns, r.ns + r.name.length);
  if (r.o.tb >= 0) node.children = inline(r.o.tb + 1, r.o.tc, 'leaf');
  node.position = ctx.position(pa ? pa.start : fi, te);
  addChild(node);
}

// Reports a reserved name, or `{tag=…}` naming a reserved element.
function reserved(name, at, m) {
  if (isReservedName(name)) report('name.reserved', at, at + name.length, `\`${name}\` is reserved; the element falls back to a \`div\``, 'choose another name');
  const t = m && m.attrs.tag;
  if (t && isReservedName(t)) report('name.reserved', m.keyAt.tag, m.keyAt.tag + 3, `\`tag=${t}\` names a reserved element and is ignored`, 'choose another element');
}

// An attribute line is held as the open leaf until the next block takes it
// (begin()) or anything else makes it an orphan. Consecutive lines merge.
function attrLine(r, fi, te) {
  if (leaf && leaf.kind === 'attrs') return leaf.groups.push(...r.groups), leaf.parts.push(fi, te), void (leaf.end = te);
  closeLeaf(-1);
  leaf = { kind: 'attrs', groups: r.groups, parts: [fi, te], start: fi, end: te, at: pos };
}

// ------------------------------------------------------------ tables

// A table, opened by its header (the delimiter row comes next: t.delim) or by
// a delimiter row alone (headerless), which sets the column count.
function table(r, fi, te) {
  const pa = begin();
  const node = { type: 'table', align: [], children: [] };
  attach(node, pa, null);
  addChild(node);
  const t = (leaf = { kind: 'table', node, start: pa ? pa.start : fi, end: te, cols: 0, delim: r.k === 'table', row: null, at: 0, io: IO.cell[+(top().fn > 0)] });
  if (t.delim) t.cols = row(t, [fi, te, le]).children.length;
  else (luccet(node).headerless = true), (node.align = aligns(fi, te, -1)), (t.cols = node.align.length);
}

// A line while a table is open: its delimiter row, a continuation, or a row.
// A continuation joins whatever the next line holds, unless it is a closer or
// a `+++` line.
function tableLine(fi, te) {
  const t = leaf;
  if (t.delim) return (t.node.align = aligns(fi, te, t.cols)), (t.delim = false), (t.end = te), true;
  if (t.row) {
    const r = src[fi] === ':' ? colonRow(fi, te) : src[fi] === '+' ? cellRow(fi, te) : null;
    if (r && (r.k === 'closer' || r.k === 'cell')) return closeLeaf(-1), false;
  } else if (src[fi] !== '|') return closeLeaf(-1), false;
  else if (delimAt(fi, te)) report('table.misplaced-separator', pos, te, 'a delimiter row in the table body is shown as a text row', 'a table has one delimiter row, under its header');
  t.at = pos;
  t.end = te;
  const more = continues(fi, te);
  if (t.row || more) (t.row = t.row || []).push(fi, te, le);
  if (!more) row(t, t.row || ((one[0] = fi), (one[1] = te), (one[2] = le), one)), (t.row = null);
  return true;
}

// A delimiter row's alignments, one per column; extra ones are dropped,
// missing ones are null.
function aligns(fi, te, cols) {
  const out = src.slice(fi + 1, src[te - 1] === '|' && te - 1 > fi ? te - 1 : te).split('|').map((c) => {
    const l = c.trim()[0] === ':', r = c.trim().endsWith(':');
    return l && r ? 'center' : l ? 'left' : r ? 'right' : null;
  });
  if (cols < 0) return out;
  while (out.length < cols) out.push(null);
  return out.slice(0, cols);
}

// A logical row, `lines` being [start, end, newline, …] per line: the lines
// joined with each continuation's `\` and newline, so the inline parser makes
// the hard break, and cut into cells at `|` outside atoms and escapes; a
// trailing `|` adds no cell.
function row(t, lines) {
  let text = src.slice(lines[0], lines[1]);
  for (let q = 3; q < lines.length; q += 3) text += '\n' + src.slice(lines[q], lines[q + 1]);
  const at = atomRanges(text);
  let s = 1, j, nc = 0;
  for (let i = 1, k = 0; i < text.length; i++) {
    while (k < at.length && at[k + 1] <= i) k += 2;
    const c = text.charCodeAt(i);
    if (k < at.length && i >= at[k]) i = at[k + 1] - 1;
    else if (c === 92 && isAsciiPunct(text.charCodeAt(i + 1))) i++; // `\`
    else if (c === 124) (cuts[nc++] = s), (cuts[nc++] = i), (s = i + 1); // `|`
  }
  for (j = s; j < text.length && isSp(text[j]); ) j++;
  if (j < text.length) (cuts[nc++] = s), (cuts[nc++] = text.length);
  (rl = lines), (rq = rf = 0);
  for (let k = 0; k < nc; k += 2) {
    let a = cuts[k], b = cuts[k + 1];
    const sep = k === t.cols * 2 && t.cols ? off(a - 1) : -1;
    if (sep >= 0) report('table.extra-cell', sep, sep + 1, `this row has more cells than the header's ${t.cols}; the extra ones are kept`, 'add a header cell, or remove this one');
    while (a < b && isSp(text[a])) a++;
    while (b > a && isSp(text[b - 1])) b--;
    const x = off(a);
    let kids = [];
    if (b > a && b <= rf + lines[rq + 1] - lines[rq]) kids = parseInline(ctx, lineSpan(x, x + b - a), t.io);
    else if (b > a) {
      const span = createSpan(x); // the cell crosses joints: a segment per line and the joints between
      for (let q = rq, f = rf, i = a; i < b; q += 3) {
        const e = Math.min(b, f + lines[q + 1] - lines[q]);
        spanAdd(span, text.slice(i, e), lines[q] + i - f);
        if (e < b) spanAdd(span, '\n', lines[q + 2]);
        i = f += lines[q + 1] - lines[q] + 1;
      }
      kids = parseInline(ctx, span, t.io);
    }
    cells[k >> 1] = { type: 'tableCell', children: kids, position: ctx.position(x, b > a ? off(b - 1) + 1 : x) };
  }
  const node = { type: 'tableRow', children: cells.slice(0, nc >> 1), position: ctx.position(lines[0], lines[lines.length - 2]) };
  t.node.children.push(node);
  return node;
}

// A row's text index as a source offset, moving forward only: line rq of `rl`
// starts at text index rf, and a joint is its line's newline.
function off(i) {
  while (rq + 3 < rl.length && i > rf + rl[rq + 1] - rl[rq]) (rf += rl[rq + 1] - rl[rq] + 1), (rq += 3);
  return i === rf + rl[rq + 1] - rl[rq] && rq + 3 < rl.length ? rl[rq + 2] : rl[rq] + i - rf;
}

function finishTable(t) {
  if (t.row) report('table.row-unterminated', t.at, t.row[t.row.length - 2], 'this row ends with `\\` but nothing can continue it; the `\\` is literal', 'continue the row on the next line, in the same block'), row(t, t.row);
  t.node.position = ctx.position(t.start, t.end);
}

// ------------------------------------------------------------ verbatim leaves

// The remainder goes to the open verbatim leaf; fence and math lines lose up
// to the opener's indentation. Returns false when a terminator closed it and
// the line is to be classified.
function feed(fi, te) {
  const v = leaf;
  if (v.kind === 'math') return feedMath(v, fi, te);
  if (v.kind === 'html' && v.hk === 'generic' && colonLine(fi, te)) return closeLeaf(ls, ''), false;
  if (fi < te) v.mark = null;
  else if (!v.mark) v.mark = [v.lines.length, v.end]; // blank lines are held: if the parent ends next, the leaf ends before them
  if (v.kind === 'fence') {
    let k = fi;
    while (k < te && src[k] === v.c) k++;
    if (k === te && k - fi >= v.len) return (v.end = te), finish(v), true;
    advance(Math.min(v.indent, indentAt()));
  } else if (v.kind === 'raw') {
    const r = src[fi] === ':' ? colonRow(fi, te) : null;
    if (r && r.k === 'closer' && (!r.name || r.name === v.name)) return (v.end = te), finish(v), true;
    advance(Math.min(v.indent, indentAt()));
  }
  const a = pos;
  if (v.at) v.at.push(lineAt());
  v.lines.push(rest());
  v.end = le;
  if (v.kind !== 'html') return true;
  const s = src.slice(a, le);
  if (v.hk === 'comment' ? s.includes('-->') : v.hk === 'rawtext' ? RAW_END[v.name].test(s) : (wrapper(v, fi, te), (v.d += balance(v.name, a, le)) <= 0)) finish(v);
  return true;
}

// Display math: terminators, then the closer; after it nothing, a group, or junk that starts a paragraph.
function feedMath(v, fi, te) {
  const why = mathStop(fi, te);
  if (why) return closeLeaf(ls, why), false;
  const k = dollars(fi, te);
  if (k < 0) {
    advance(Math.min(v.indent, indentAt()));
    const t = rest();
    return v.tex.push(t), v.texAt.push(partial ? pos + 1 : pos), v.lines.push(t), (v.end = le), true;
  }
  if (trimEnd(fi, k) > fi) v.tex.push(src.slice(fi, trimEnd(fi, k))), v.texAt.push(fi);
  const j = skipSp(k + 2, te);
  const g = src[j] === '{' ? parseAttrs(src, j, te) : null;
  const ok = j === te || (g && g.ok && skipSp(g.end, te) === te);
  v.res = ok ? g : null;
  v.end = ok ? te : k + 2;
  finish(v);
  if (!ok) report('math.closer-tail', j, te, 'text after the closing `$$` is not part of the equation; it starts a paragraph', 'only an attribute group may follow the closing `$$`'), paraLine(j, te, PARA, false);
  return true;
}

// Closes the open leaf. A verbatim leaf closed here did not reach its end
// condition: `at` is where the line that ended it starts (-1 at the end of
// the note), `why` names that line.
function closeLeaf(at, why) {
  const v = leaf;
  if (!v) return;
  leaf = null;
  if (v.kind === 'para') return finishPara(v);
  if (v.kind === 'table') return finishTable(v);
  if (v.kind === 'attrs') return orphan(v);
  if (v.mark && at >= 0) {
    v.lines.length = v.mark[0];
    if (v.at) v.at.length = v.mark[0];
    v.end = v.mark[1];
  }
  Object.assign(v, { unclosed: true, why, stop: at });
  finish(v);
}

// Completes a verbatim leaf, closed or not: its value, attributes and
// unclosed diagnostics. An unclosed fence or raw block sets unclosedWhat for
// the block.unclosed hint of the containers that close with it.
function finish(v) {
  if (leaf === v) leaf = null;
  const node = v.node;
  const opened = lineOf(v.open);
  node.value = (v.tex || v.lines).join('\n');
  if (v.kind === 'math') attach(node, v.pa, v.res), (luccet(node).texAt = v.texAt.map(ctx.point));
  else if (node.type === 'html' && /\bid\s*=/i.test(node.value)) luccet(node).htmlAt = v.at.map(ctx.point); // where its ids are (the ids transform)
  if (v.kind === 'raw' && v.unclosed) unclosedDir(v, '');
  if (v.kind === 'raw' && v.name === 'meta') readMeta(v);
  if (v.kind === 'raw' && v.name === 'use') readUse(v);
  if (v.kind === 'math' && v.unclosed) {
    Object.assign(luccet(node), { unclosed: true, source: v.lines.join('\n') });
    const where = v.stop >= 0 ? `ends at ${v.why} on line ${lineOf(v.stop)} without a closing \`$$\`` : 'is never closed';
    const tex = v.why === 'the blank line' ? '; TeX forbids blank lines in display math' : '';
    report('math.unclosed', v.open, v.stop >= 0 ? v.stop : v.end, `\`$$\` opened on line ${opened} ${where}${tex}`, 'add a line holding only `$$`');
  } else if (v.kind === 'fence' && v.unclosed) {
    report('block.unclosed-fence', v.open, v.open + v.len, `the fence opened on line ${opened} is never closed`, `add a closing \`${v.c.repeat(v.len)}\``);
    unclosedWhat = `the fence opened on line ${opened} is unclosed`;
  } else if (v.kind === 'html' && v.unclosed) {
    const what = v.hk === 'comment' ? '`<!--`' : `\`<${v.name}>\``;
    if (v.hk !== 'generic') (luccet(node).unclosed = true), (unclosedWhat = `the ${what} opened on line ${opened} is unclosed`);
    report('html.unclosed', v.start, v.first, `the raw ${what} opened on line ${opened} is never closed`, v.hk === 'comment' ? 'end it with `-->`' : `end it with \`</${v.name}>\``);
  }
  if (node.type === 'html' && !luccet(node).unclosed) hazard(node, v.at);
  node.position = ctx.position(v.start, v.end);
}

// ------------------------------------------------------------ containers

// A quote, list item or footnote definition opens a frame; returns whether
// the rest of the line is to be classified inside it.
function container(r, fi, te) {
  if (depth >= MAX) return nesting(fi, r.k === 'quote' ? fi + 1 : r.me, te), false;
  const pa = begin();
  if (r.k === 'item') return item(r, fi, te, pa);
  if (pa && r.k === 'fn') orphan(pa);
  const quote = r.k === 'quote';
  const node = quote ? { type: 'blockquote', children: [] } : { type: 'footnoteDefinition', identifier: r.label.toLowerCase().toUpperCase().toLowerCase(), label: r.label, children: [] };
  if (quote) attach(node, pa, null);
  addChild(node);
  push({ kind: r.k, node, start: pa && quote ? pa.start : fi, end: quote ? trimEnd(ls, le) : r.me });
  if (!quote) return moveTo(skipSp(r.me, le)), pos < te;
  return moveTo(fi + 1 + isSp(src[fi + 1])), true; // `>` and a space or a whole tab
}

// Past MAX open frames, an opener becomes paragraph text.
function nesting(fi, e, te) {
  report('nesting.limit', fi, e, `blocks nest at most ${MAX} deep; this opener is shown as text`, 'flatten the structure');
  paraLine(fi, te, PARA, false);
}

// A list item. It joins the list before it when that is the last block and
// has the same bullet or delimiter; an attribute line starts a new list. The
// content column is the marker's end plus the spaces after it, or plus one
// when the item starts blank or more than four follow. `[ ]`, `[x]` make a
// task item.
function item(r, fi, te, pa) {
  const parent = top();
  const kids = parent.node.children;
  let li = parent.lastList;
  if (!li || li.node !== kids[kids.length - 1] || li.ch !== r.ch || pa) {
    li = parent.lastList = { node: { type: 'list', ordered: r.ordered, start: r.ordered ? r.num : null, spread: false, children: [] }, ch: r.ch, start: pa ? pa.start : fi };
    attach(li.node, pa, null);
    addChild(li.node);
  } else if (prevBlank) loose(li);
  const base = col; // the content column counts from where this remainder starts
  moveTo(r.me);
  const w = indentAt();
  const pad = r.empty || w > 4 ? 1 : w;
  const node = { type: 'listItem', spread: li.node.spread, checked: null, children: [] };
  const f = { kind: 'item', node, start: fi, end: r.me, indent: col - base + pad, list: li };
  advance(pad);
  li.node.children.push(node);
  push(f);
  if (r.empty) return false;
  const t = firstNB();
  const x = src[t + 1];
  if (src[t] === '[' && (x === ' ' || x === 'x' || x === 'X') && src[t + 2] === ']' && (t + 3 >= te || isSp(src[t + 3]))) {
    node.checked = x !== ' ';
    f.end = t + 3;
    moveTo(t + 3 + isSp(src[t + 3]));
  }
  return firstNB() < te;
}

// A container opener `:::NAME[title]{attrs}`. Anything after that is junk,
// shown as an error paragraph; `:::end` alone acts as a bare closer, and with
// anything after it the line is text, as `::: words` is. The body is
// verbatim for `:::macros`, `:::meta`, `:::script`, `:::style`, `:::html`,
// `{raw}` and a schema entry with `body: 'raw'`.
function opener(r, fi, te) {
  if (r.name === 'end') {
    if (skipSp(r.ne, te) < te) {
      report('name.reserved', r.ne - 3, r.ne, '`:::end` is reserved, and with text after it the line is text, not a closer', 'close with `:::` or `:::/name` alone on its line');
      return paraLine(fi, te, OWN, false);
    }
    report('name.reserved', r.ne - 3, r.ne, '`:::end` is reserved; it is read as `:::`', 'write `:::` or `:::/name`');
    return closer({ k: 'closer', n: r.n, name: '' }, fi, te);
  }
  if (depth >= MAX) return nesting(fi, r.ne, te);
  const ind = indentAt(); // a raw body loses up to this much, as a fence's does
  const o = tail(r.ne, te);
  const pa = begin();
  const name = r.name;
  const ns = r.ne - name.length;
  const node = { type: 'containerDirective', name, children: [], data: { luccet: { colons: r.n, namePosition: ctx.position(ns, r.ne) } } };
  const m = attach(node, pa, o.res);
  if (RESERVED_HINT[name]) report('name.reserved', ns, r.ne, `\`:::${name}\` is reserved: its body is shown as text, not run`, RESERVED_HINT[name]);
  reserved(RESERVED_HINT[name] || name === 'meta' ? '' : name, ns, m);
  if ((name === 'meta' || name === 'use') && m) metaAttrs(node, m, name);
  const cols = m && m.attrs.cols;
  if (/^\s*-?\d+(?:\.\d+)?\s*$/.test(cols) && Number(cols) <= 0) {
    let v = m.keyAt.cols + 4;
    while (src[v] === '=' || src[v] === '"' || src[v] === "'") v++;
    report('attr.malformed', v, v + cols.length, '`cols` must be a positive number or a list of widths; it is ignored', 'write `cols=2` or `cols="2 1"`');
  }
  if (o.tb >= 0) node.children.push({ type: 'paragraph', data: { directiveLabel: true }, children: inline(o.tb + 1, o.tc, 'title'), position: ctx.position(o.tb, o.tc + 1) });
  if (o.junk >= 0) {
    const text = src.slice(o.junk, te);
    const position = ctx.position(o.junk, te);
    node.children.push({ type: 'paragraph', data: { luccet: { junk: true } }, children: [{ type: 'text', value: text, position }], position });
    const title = o.tb >= 0 ? src.slice(o.tb, o.tc + 1) : '';
    const c = text[0];
    const hint =
      c === '#' || c === '.' ? `attributes go in braces: \`:::${name}${title}{${text}}\``
      : c === '{' ? GROUP
      : title ? 'this text is not part of the opener: remove it, or put it in the title or the body' // the title is already there
      : c === '[' ? 'close the title with `]` on this line'
      : `a title goes in brackets: \`:::${name}[${text}]\``;
    report('block.opener-junk', o.junk, te, 'this is not part of the opener; it is shown as an error paragraph', hint);
  }
  addChild(node);
  const start = pa ? pa.start : fi;
  if (RAW_BODY.has(name) || (node.attributes && 'raw' in node.attributes) || rawBody(name)) leaf = { kind: 'raw', verbatim: true, node, name, indent: ind, lines: [], at: [], start, end: te, open: fi, ne: r.ne };
  else push({ kind: 'dir', node, start, end: te, name, n: r.n, open: fi, ne: r.ne, body: node.children.length });
}

// `:::meta` emits nothing, so its id, classes and ordinary keys apply to no
// element: attr.malformed at each item (the ids transform does not register
// the id). The reserved keys have their own reports (transform.js
// misplaced: `tag`, `cols`, `ref`); `raw` changes nothing on a body that is
// verbatim already.
function metaAttrs(node, m, name = 'meta') {
  const hint = name === 'meta' ? 'remove it; metadata goes in the body, as `key: value` lines' : 'remove it; add-ons go in the body, one per line';
  const dropped = (at, e, what, many) =>
    report('attr.malformed', at, e, `${what} ${many ? 'apply' : 'applies'} to no element here, as \`:::${name}\` emits nothing; ${many ? 'they are' : 'it is'} dropped`, hint);
  const idp = luccet(node).idPosition;
  if (idp) dropped(idp.start.offset, idp.end.offset, `the id "${m.attrs.id}"`, false);
  const cls = m.attrs.class;
  const many = m.classAt >= 0 && cls.includes(' ');
  if (m.classAt >= 0) dropped(m.classAt, src[m.classAt] === '.' ? matchAt(IDENT, src, m.classAt + 1) : m.classAt + 5, `the class${many ? 'es' : ''} "${cls}"`, many);
  for (const k in m.keyAt) if (k !== 'tag' && k !== 'cols' && k !== 'ref' && k !== 'raw') dropped(m.keyAt[k], m.keyAt[k] + k.length, `\`${k}\``);
}

// attr.overridden for an attribute line's id or key that a later group on the
// same block writes again (the later one wins).
function overridden(at, was, now) {
  const e = src[at] === '#' ? matchAt(IDENT, src, at + 1) : at + 2;
  report('attr.overridden', at, Math.max(e, at + 1), `the id "${was}" is replaced by "${now}", written later for the same block; an element has one id`, `keep one: remove {#${was}}, or {#${now}}`);
}
function overriddenKey(at, key) {
  report('attr.overridden', at, at + key.length, `\`${key}\` is written again later for the same block, and that value wins`, 'keep one of them');
}

// A schema entry with `body: 'raw'` makes the body verbatim, as `{raw}` does.
function rawBody(name) {
  const b = ctx.schema.block;
  return !!b && Object.prototype.hasOwnProperty.call(b, name) && !!b[name] && b[name].body === 'raw' && !isReservedName(name);
}

// A closer: bare `:::` closes the innermost container, `:::/NAME` the
// nearest of that name, and those inside it close as unclosed; colon counts
// do not choose. It sees only the containers above the innermost quote,
// list item or footnote. A closer that closes nothing is text.
function closer(r, fi, te) {
  let lo = stack.length - 1;
  while (lo > 0 && !isPrefix(stack[lo].kind)) lo--;
  const open = stack.slice(lo + 1).filter((f) => f.kind === 'dir').reverse();
  const f = open.find((x) => !r.name || x.name === r.name);
  if (!f && !r.name) report('block.stray-closer', pos, te, 'this `:::` closes nothing: no container is open here', 'remove it, or open a container above it');
  else if (!f) {
    const names = open.map((x) => `\`:::${x.name}\``).join(', ') || 'none';
    report('block.closer-mismatch', fi, te, `no \`:::${r.name}\` is open to close (open: ${names}); the line is text`, open.length ? `write \`:::/${open[0].name}\` or \`:::\`` : 'remove it');
  }
  if (!f) return paraLine(fi, te, OWN, false);
  const alt = open.find((x) => x !== f && x.n === r.n);
  if (!r.name && r.n !== f.n) report('block.closer-count', fi, te, `this \`${':'.repeat(r.n)}\` closes \`:::${f.name}\` (line ${lineOf(f.open)}); colon counts do not choose the block`, `write \`:::/${(alt || f).name}\``);
  closeFrames(stack.indexOf(f) + 1, null);
  f.end = te;
  if (leaf) closeLeaf(-1);
  popFrame(false);
}

// A `+++` at a container's own level starts a cell; the first one wraps what came before.
function cell(r, fi, te) {
  let k = stack.length - 1;
  while (stack[k].kind === 'cell') k--;
  const d = stack[k];
  if (d.kind !== 'dir') return report('cell.orphan', pos, te, '`+++` separates cells only directly inside a container; this is text', 'move it to the container’s own level'), paraLine(fi, te, OWN, false);
  const pa = begin();
  if (pa) orphan(pa);
  closeFrames(k + 1, null);
  const kids = d.node.children;
  const body = d.cells ? [] : kids.splice(d.body);
  d.cells = true;
  if (body.length) kids.push({ type: 'cell', children: body, position: ctx.position(body[0].position.start.offset, body[body.length - 1].position.end.offset) });
  const node = { type: 'cell', children: [] };
  attach(node, null, r.res);
  kids.push(node);
  push({ kind: 'cell', node, start: fi, end: te });
}

function closeFrames(m, hint) {
  if (stack.length > m && leaf) closeLeaf(-1);
  while (stack.length > m) popFrame(true, hint);
  unclosedWhat = null;
}

// A frame's position runs at least to its last child's end; a list's to its last item's.
function popFrame(unclosed, hint) {
  const f = stack.pop();
  if (f.kind !== 'cell') depth--;
  const kids = f.node.children;
  const end = Math.max(f.end, kids.length ? kids[kids.length - 1].position.end.offset : 0);
  f.node.position = ctx.position(f.start, end);
  if (f.kind === 'item') f.list.node.position = { start: f.list.p0 || (f.list.p0 = ctx.point(f.list.start)), end: f.node.position.end };
  if (f.kind === 'dir' && unclosed) unclosedDir(f, [unclosedWhat, hint].filter(Boolean).join('; '));
}

function unclosedDir(f, extra) {
  report('block.unclosed', f.open, f.ne, `\`:::${f.name}\` opened on line ${lineOf(f.open)} is still open at line ${lineNo}`, `add \`:::\` or \`:::/${f.name}\`${extra ? `; ${extra}` : ''}`);
}

// ------------------------------------------------------------ metadata

// A top-level `:::meta` body: `key: value` lines into root.data.luccet.meta.
// The first value of a key wins, and a value the preserved head sets wins
// over it (meta.conflict).
function readMeta(v) {
  if (stack.length > 1) return report('meta.nested', v.open, v.ne, '`:::meta` counts only at the top level; this one is ignored', 'move it to the top of the note');
  meta = meta || Object.create(null);
  v.lines.forEach((s, k) => {
    const at = v.at[k];
    const m = metaLine(s);
    const value = m && m[2].replace(/[ \t]+$/, '');
    if (!/[^ \t]/.test(s)) return;
    if (!m) return report('meta.malformed', at, at + s.replace(/[ \t]+$/, '').length, 'a `:::meta` line is `key: value`', 'write `key: value`, indented no further than `:::meta`, the key starting with a letter');
    if (m[1] in meta) return report('meta.duplicate', at, at + m[1].length, `\`${m[1]}\` is already set; the first value wins`, 'remove one of them');
    const h = headValue(m[1]);
    const differs = h !== undefined && (m[1] === 'lang' ? h.toLowerCase() !== value.toLowerCase() : h !== value);
    if (differs) report('meta.conflict', at, at + m[1].length, `the head sets \`${m[1]}\` to "${h}"; the head wins`, 'set each key in one place');
    meta[m[1]] = differs ? h : value;
  });
}

// A leading `:::use` body: the add-ons the note loads, one or more per line,
// into root.data.luccet.use as [{url, position}]. The runtime and the tools read
// the same block from the text (src/use.js), before parsing, to load them.
// Leading: at the top level, before any content; only `:::meta`, blank lines
// and other `:::use` blocks may come first. One elsewhere is use.late and
// ignored, as its add-ons could not have been loaded in time.
function readUse(v) {
  const prior = stack.length > 1 ? null : root.children.slice(0, root.children.indexOf(v.node));
  const late = !prior || prior.some((c) => !(c.type === 'containerDirective' && (c.name === 'meta' || c.name === 'use')));
  if (late) return report('use.late', v.open, v.ne, '`:::use` counts only at the top of the note, before any content; this one is ignored', 'move it to the top of the note, after `:::meta` at most');
  use = use || [];
  v.lines.forEach((s, k) => {
    const re = /\S+/g;
    for (let m; (m = re.exec(s)); ) use.push({ url: m[0], position: ctx.position(v.at[k] + m.index, v.at[k] + m.index + m[0].length) });
  });
}

// What the preserved head (opts.head) sets: <title>, <html lang dir>, <meta name content>.
function headValue(key) {
  if (!head) {
    head = Object.create(null);
    const h = String(ctx.opts.head || '');
    const attr = (tag, name) => (new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag) || []).slice(1).find((x) => x !== undefined);
    const t = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(h);
    if (t) head.title = t[1].trim();
    const html = /<html\b[^>]*>/i.exec(h);
    for (const k of html ? ['lang', 'dir'] : []) if (attr(html[0], k) !== undefined) head[k] = attr(html[0], k);
    for (const tag of h.match(/<meta\b[^>]*>/gi) || []) {
      const n = attr(tag, 'name'), c = attr(tag, 'content');
      if (n !== undefined && c !== undefined && !(n in head)) head[n] = c;
    }
  }
  return head[key];
}

// ------------------------------------------------------------ the pass

// opts.maxDepth as a limit: a finite number of 1 or more (a numeric string
// counts), rounded down; anything else, Infinity included, means 64.
function depthLimit(v) {
  const d = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(d) && d >= 1 ? Math.floor(d) : 64;
}

// Each row kind's handler, (r, fi, te).
const ACT = { para: (r, fi, te) => paraLine(fi, te, r, false), closer, opener, fence, html, heading, hr, table, delim: table, cell, leaf: leafLine, math, math1, attrs: attrLine };

function parseBlocks(c) {
  (ctx = c), (src = c.src), (N = src.length), (MAX = depthLimit(c.opts.maxDepth));
  root = { type: 'root', children: [] };
  stack = [{ kind: 'root', node: root, start: 0, end: 0, fn: 0 }];
  leaf = unclosedWhat = meta = use = head = front = null;
  (depth = lineNo = 0), (prevBlank = false);
  for (ls = 0; ls < N; ls = le + 1) {
    le = src.indexOf('\n', ls);
    if (le < 0) le = N;
    lineNo++;
    pos = ls;
    col = partial = 0;
    runAt = -1;
    line();
  }
  if (leaf) closeLeaf(-1);
  closeFrames(1, null);
  root.position = ctx.position(0, N);
  if (meta || use) root.data = { luccet: Object.assign(meta ? { meta } : {}, use ? { use } : {}) };
  const out = root;
  (ctx = root = stack = rl = meta = use = head = front = null), (src = ''), (cells.length = 0); // keep nothing of this note alive
  return out;
}

module.exports = { parseBlocks };
  };
  // ---- src/outline.js
  defs['outline'] = function (module, exports, require) {
// outline(ast) -> {headings, blocks, refs, math, tables, raw, inline}: the
// editor digest, one walk over the AST, sent by the LSP as `luccet/outline` so
// the editor never re-parses. It reads whatever the tree holds: on a parse
// AST, explicit ids only; after the transforms, slugs, labels, numbers and
// resolved references too.

const { visit } = require('./ast');

// The plain text of inline content: text, code and math values, with tags
// dropped. Entities give their decoded value.
function plainText(nodes) {
  let out = '';
  const lists = [nodes || []]; // the child lists being read, with the index of each
  const at = [0];
  while (lists.length) {
    const k = lists.length - 1;
    const list = lists[k];
    const i = at[k]++;
    if (i >= list.length) {
      lists.pop(), at.pop();
      continue;
    }
    const n = list[i];
    if (n.type === 'text' || n.type === 'inlineCode' || n.type === 'inlineMath') out += n.value;
    else if (n.type === 'image') out += n.alt || '';
    else if (n.type === 'break') out += '\n';
    else if (n.children) lists.push(n.children), at.push(0);
  }
  return out;
}

const luccet = (n) => (n.data && n.data.luccet) || {};
const line = (n) => n.position.start.line;
const endLine = (n) => n.position.end.line;
const id = (n) => (n.attributes && n.attributes.id) || undefined;

function outline(ast) {
  const out = { headings: [], blocks: [], refs: [], math: [], tables: [], raw: [], inline: [] };
  visit(ast, (n) => {
    if (!n.position) return false; // text the transforms copied (a reference's, a toc entry's): not in the source
    const t = luccet(n);
    switch (n.type) {
      case 'heading':
        out.headings.push({ line: line(n), depth: n.depth, id: id(n), text: plainText(n.children) });
        break;
      case 'containerDirective':
      case 'leafDirective': {
        const label = n.type === 'containerDirective' && n.children && n.children[0] && n.children[0].data && n.children[0].data.directiveLabel ? n.children[0] : null;
        out.blocks.push({
          line: line(n),
          endLine: endLine(n),
          kind: n.type === 'containerDirective' ? 'container' : 'leaf',
          name: n.name,
          id: id(n),
          title: label ? plainText(label.children) : n.type === 'leafDirective' && n.children.length ? plainText(n.children) : undefined,
          label: t.text,
          colons: t.colons,
        });
        break;
      }
      case 'ref':
        out.refs.push({ line: line(n), col: n.position.start.column, end: n.position.end.column, id: n.id, text: n.children ? plainText(n.children) : undefined, resolved: t.resolved });
        break;
      case 'math':
      case 'inlineMath':
        out.math.push({ line: line(n), col: n.position.start.column, endLine: endLine(n), end: n.position.end.column, display: n.type === 'math', number: t.text, tex: n.value });
        break;
      case 'table':
        out.tables.push({ line: line(n), endLine: endLine(n) });
        break;
      case 'html':
        if (t.kind !== 'inline') out.raw.push({ line: line(n), endLine: endLine(n), kind: t.kind });
        break;
      case 'textDirective':
        out.inline.push({ line: line(n), col: n.position.start.column, end: n.position.end.column, name: n.name });
        break;
    }
  });
  return JSON.parse(JSON.stringify(out)); // drop undefined fields
}

module.exports = { outline };
  };
  // ---- src/search.js
  defs['search'] = function (module, exports, require) {
// Search over notes (docs/api.html#search): the pipeline behind the search
// add-on (github.com/Luccet/wiki), `luccet search` and `luccet index`. records()
// splits a transformed AST into entries — one per heading's section and one
// per named block with an id — index() builds a lexical index over the
// entries of any number of notes, query() ranks them BM25-style, snippet()
// cuts a passage around the first hit; describe() is what a catalogue of
// notes holds for one. Pure functions over the tree and plain data: the
// add-ons fetch and draw, the command line reads and writes files.
//
// An index is written out by `luccet index` and read back by the add-on and
// `luccet search --index`, so its words must be the reader's. The file
// records the format of its words and its data (`format`, FORMAT below)
// beside the version that wrote it (`luccet`), and a reader takes a file of
// its own format whatever version wrote it: the folding, the segmentation
// and the stemmer change only with the number, in a major release.

const { decode } = require('./entities');

// The format of an index file: the words' folding, segmentation and
// stemming, and the shape of the data. 1 since 1.0; the next number comes
// with a major release.
const FORMAT = 1;

// The plain text of a node's content: words, code and TeX as written; raw
// HTML and footnote marks left out; an image by its alt; a hard break a
// space.
function plain(node) {
  if (!node) return '';
  // A node's own text, or null for one whose text is its children's, joined
  // by the separator (none in a paragraph or heading, a space elsewhere).
  const own = (n) => {
    switch (n.type) {
      case 'text':
      case 'inlineCode':
      case 'inlineMath':
      case 'code':
      case 'math':
        return n.value || '';
      case 'image':
        return n.alt || '';
      case 'break':
        return ' ';
      case 'html':
      case 'footnoteReference':
        return '';
      default:
        return n.children && n.children.length ? null : '';
    }
  };
  const top = own(node);
  if (top !== null) return top;
  // Explicit frames, so a deep tree cannot overflow the call stack.
  const frames = [{ n: node, i: 0, parts: [] }];
  for (;;) {
    const f = frames[frames.length - 1];
    const kids = f.n.children;
    if (f.i < kids.length) {
      const c = kids[f.i++];
      const s = c && typeof c === 'object' ? own(c) : '';
      if (s !== null) f.parts.push(s);
      else frames.push({ n: c, i: 0, parts: [] });
      continue;
    }
    frames.pop();
    const s = f.parts.join(f.n.type === 'paragraph' || f.n.type === 'heading' ? '' : ' ');
    if (!frames.length) return s;
    frames[frames.length - 1].parts.push(s);
  }
}

const entities = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, body) => decode(body) ?? m);

// title(head, ast) -> the note's title: the head's <title>, else the
// `:::meta` title, else the first heading's text, else ''.
function title(head, ast) {
  const m = /<title[^>]*>([^<]*)<\/title>/i.exec(head || '');
  if (m && m[1].trim()) return entities(m[1].trim());
  const meta = (ast && ast.data && ast.data.luccet && ast.data.luccet.meta) || {};
  if (meta.title) return String(meta.title);
  const h = ((ast && ast.children) || []).find((n) => n.type === 'heading');
  return h ? plain(h) : '';
}

// headMeta(head) -> the head's <meta name="…" content="…"> pairs, the names
// in lower case, the first of a name winning, entities decoded.
function headMeta(head) {
  const out = Object.create(null);
  for (const tag of String(head || '').match(/<meta\b[^>]*>/gi) || []) {
    const attr = (name) => {
      const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
      return m ? [m[1], m[2], m[3]].find((x) => x !== undefined) : undefined;
    };
    const n = attr('name');
    const c = attr('content');
    if (n !== undefined && c !== undefined && !(n.toLowerCase() in out)) out[n.toLowerCase()] = entities(c);
  }
  return out;
}

// describe(head, ast) -> {title, description, meta, headings, links}: what a
// catalogue of notes holds for one (`luccet index`, docs/tools.html#index).
// `title` is title()'s; `description` the head's <meta name="description">,
// else `:::meta`'s, else ''; `meta` the `:::meta` keys with the head's
// <meta> names over them (the head wins, as the engine resolves a conflict),
// a plain object; `headings` every heading, [{depth, id, text}], in order;
// `links` the URLs the note's links name, as written, each once, in order,
// a link to a fragment of the note itself left out.
function describe(head, ast) {
  const block = (ast && ast.data && ast.data.luccet && ast.data.luccet.meta) || {};
  const meta = Object.assign({}, block, headMeta(head));
  const headings = [];
  const links = [];
  const seen = new Set();
  const lists = [(ast && ast.children) || []]; // the child lists being read, with the index of each
  const at = [0];
  while (lists.length) {
    const k = lists.length - 1;
    const list = lists[k];
    const i = at[k]++;
    if (i >= list.length) {
      lists.pop(), at.pop();
      continue;
    }
    const c = list[i];
    if (c.type === 'heading') headings.push({ depth: c.depth, id: (c.attributes && c.attributes.id) || '', text: plain(c) });
    else if (c.type === 'link' && typeof c.url === 'string' && c.url && !c.url.startsWith('#') && !seen.has(c.url)) (seen.add(c.url), links.push(c.url));
    if (c.children) lists.push(c.children), at.push(0);
  }
  return { title: title(head, ast), description: String(meta.description || '').trim(), meta, headings, links };
}

const lineOf = (n) => (n.position && n.position.start ? n.position.start.line : undefined);
const endLineOf = (n) => (n.position && n.position.end ? n.position.end.line : undefined);

// records(ast, {url, title}) -> entries [{url, id, line, endLine, kind,
// label, title, text}]: one per heading's section and one per named block
// with an id; a block's text is its own, not its section's, and a block
// without an id gives its text to the entry it is in. `kind` is 'page'
// (the text before the first heading), 'heading', or the block's name;
// `label` is the heading's text or the block's label ("Exercise 3"), and
// `title` a block's bracket title. Lines are note lines, 1-based. An entry
// with nothing to search is left out.
function records(ast, { url = '', title: pageTitle = '' } = {}) {
  const out = [];
  const entry = (id, line, endLine, kind, label, blockTitle) => {
    const r = { url, id, line, endLine, kind, label, title: blockTitle, text: [] };
    out.push(r);
    return r;
  };
  let current = entry('', 1, endLineOf(ast), 'page', pageTitle, '');
  // Explicit frames, so a deep tree cannot overflow the call stack: each
  // holds a child list, the index in it, and the entry to come back to when
  // the list ends (a named block's content is its own entry's).
  const frames = [{ list: (ast && ast.children) || [], i: 0, back: null }];
  while (frames.length) {
    const f = frames[frames.length - 1];
    if (f.i >= f.list.length) {
      frames.pop();
      if (f.back) current = f.back;
      continue;
    }
    const c = f.list[f.i++];
    if (c.type === 'heading') {
      current = entry((c.attributes && c.attributes.id) || '', lineOf(c), undefined, 'heading', plain(c), '');
      continue;
    }
    if (c.type === 'containerDirective' && c.attributes && c.attributes.id) {
      const luccet = (c.data && c.data.luccet) || {};
      const titleNode = (c.children || []).find((k) => k.type === 'paragraph' && k.data && k.data.directiveLabel);
      const r = entry(c.attributes.id, lineOf(c), endLineOf(c), c.name, luccet.text || c.name, titleNode ? plain(titleNode) : '');
      frames.push({ list: (c.children || []).filter((k) => k !== titleNode), i: 0, back: current });
      current = r;
      continue;
    }
    if (c.type === 'paragraph' && c.data && c.data.directiveLabel) continue;
    if (c.type === 'footnoteDefinition' || c.type === 'html') continue;
    if (c.children && !['paragraph', 'heading', 'tableCell'].includes(c.type)) {
      frames.push({ list: c.children, i: 0, back: null });
      continue;
    }
    const s = plain(c).trim();
    if (s) current.text.push(s);
  }
  // A section ends just before the next heading with a known line.
  let sectionEnd = endLineOf(ast);
  for (let i = out.length - 1; i >= 0; i--) {
    const r = out[i];
    if (r.kind === 'heading') {
      if (r.endLine === undefined) r.endLine = sectionEnd;
      if (r.line !== undefined) sectionEnd = r.line - 1;
    }
    r.text = r.text.join('\n');
    if (r.endLine === undefined) delete r.endLine;
    if (r.line === undefined) delete r.line;
  }
  return out.filter((r) => r.text || r.title || r.kind !== 'page');
}

// ---------------------------------------------------------------- words

// fold(s) -> the form text is indexed and searched in: compatibility forms
// composed (NFKC: ﬁ is fi, full-width letters are ASCII), lower case, and
// the diacritics of Latin, Greek and Cyrillic letters removed, whichever
// Unicode form they were written in (café is cafe, İstanbul is istanbul, ё
// is е). The marks of other scripts (Devanagari, Thai, Arabic, the kana
// voicing marks) are letters' own and are kept.
const MARKS = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g;
const fold = (s) => String(s).normalize('NFKC').toLowerCase().normalize('NFD').replace(MARKS, '').normalize('NFC');

// A word: letters, digits and the marks on them (a vowel sign, an accent
// written as a combining character); a run of Han, Kana or Hangul, which
// write no spaces between words, is searched as its pairs of characters
// (bigrams), at index and query time alike, so no segmenter is needed and
// an index written under node serves every browser; a run of one character
// is that character. Other words stand whole, two characters or more.
const WORD = /[\p{L}\p{N}\p{M}]+/gu;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u30fc]/u;
// pieces(run, base) -> [{t, a, b}]: the tokens of one word match, with
// their [a, b) in UTF-16 units from `base`.
function pieces(run, base = 0) {
  const out = [];
  let plain = null; // {a, s}
  let cjk = []; // [{c, a, b}]
  const flushPlain = () => {
    if (plain && plain.s.length > 1) out.push({ t: plain.s, a: plain.a, b: plain.a + plain.s.length });
    plain = null;
  };
  const flushCjk = () => {
    if (cjk.length === 1) out.push({ t: cjk[0].c, a: cjk[0].a, b: cjk[0].b });
    else for (let i = 0; i + 1 < cjk.length; i++) out.push({ t: cjk[i].c + cjk[i + 1].c, a: cjk[i].a, b: cjk[i + 1].b });
    cjk = [];
  };
  let at = base;
  for (const ch of run) {
    const next = at + ch.length;
    if (CJK.test(ch)) (flushPlain(), cjk.push({ c: ch, a: at, b: next }));
    else {
      flushCjk();
      if (!plain) plain = { a: at, s: '' };
      plain.s += ch;
    }
    at = next;
  }
  flushPlain();
  flushCjk();
  return out;
}
const words = (s) => (fold(s).match(WORD) || []).flatMap((w) => pieces(w).map((p) => p.t));

// A light stem, the same for a word and its forms: plurals, -ed and -ing
// lose their ending, and a final e goes, so "prove", "proves", "proved"
// and "triangle", "triangles" meet ("prov", "triangl"). A query is stemmed
// the same way and then stands for every indexed stem it begins.
function stem(w) {
  if (w.length > 5 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /(?:[sxz]|[cs]h)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && /[^su]s$/.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}
const tokens = (s) => words(s).map(stem);

// ---------------------------------------------------------------- the index

// index(entries) -> {entries, terms, lengths, avg}: plain data, so an index
// can be written out and read back. `terms` maps a stem to [[entry index,
// weight], …]; a word in an entry's label or title weighs 3. The maps have
// no prototype: a note's "constructor" or "toString" is a word like any.
function index(entries) {
  const terms = Object.create(null);
  const lengths = [];
  entries.forEach((e, i) => {
    const body = tokens(e.text);
    const head = tokens(`${e.label} ${e.title}`);
    lengths.push(body.length + head.length);
    const count = new Map();
    for (const t of body) count.set(t, (count.get(t) || 0) + 1);
    for (const t of head) count.set(t, (count.get(t) || 0) + 3);
    for (const [t, n] of count) (terms[t] || (terms[t] = [])).push([i, n]);
  });
  const avg = lengths.reduce((a, b) => a + b, 0) / (lengths.length || 1);
  return { entries, terms, lengths, avg };
}

// readIndex(value) accepts a parsed search.json and returns it by reference.
// Validate at the reader boundary so repeated queries use the same postings.
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const positiveInteger = (value) => Number.isSafeInteger(value) && value > 0;
function invalid(field, reason) {
  throw new TypeError(`${field} ${reason}`);
}

function readIndex(data) {
  if (!isRecord(data) || (data.format === undefined && !Array.isArray(data.entries))) {
    throw new TypeError('data is not a search index written by luccet index');
  }
  if (data.format !== FORMAT) throw new RangeError(`unsupported search index format (expected ${FORMAT})`);
  const { notes, entries, terms, lengths, avg } = data;
  if (!Array.isArray(entries)) invalid('entries', 'must be an array');
  if (!isRecord(terms)) invalid('terms', 'must be an object of posting lists');
  if (!Array.isArray(lengths) || lengths.length !== entries.length) invalid('lengths', 'must have one token count per entry');

  const urls = new Set();
  if (notes !== undefined) {
    if (!Array.isArray(notes)) invalid('notes', 'must be an array');
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i];
      if (!isRecord(note) || typeof note.url !== 'string' || typeof note.title !== 'string') invalid(`notes[${i}]`, 'must have a string url and title');
      urls.add(note.url);
    }
  }

  let total = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!isRecord(entry)) invalid(`entries[${i}]`, 'must be an object');
    for (const k of ['url', 'kind', 'text']) {
      if (typeof entry[k] !== 'string') invalid(`entries[${i}].${k}`, 'must be a string');
    }
    for (const k of ['id', 'label', 'title']) {
      if (entry[k] !== undefined && typeof entry[k] !== 'string') invalid(`entries[${i}].${k}`, 'must be a string');
    }
    for (const k of ['line', 'endLine']) {
      if (entry[k] !== undefined && !positiveInteger(entry[k])) invalid(`entries[${i}].${k}`, 'must be a positive line number');
    }
    if (entry.endLine < entry.line) invalid(`entries[${i}].endLine`, 'precedes its starting line');
    if (notes !== undefined && !urls.has(entry.url)) invalid(`entries[${i}].url`, 'must name a note in notes');
    if (!Number.isSafeInteger(lengths[i]) || lengths[i] < 0) invalid(`lengths[${i}]`, 'must be a nonnegative integer');
    total += lengths[i];
  }
  if (!Number.isSafeInteger(total)) invalid('lengths', 'has a total outside the safe integer range');
  if (avg !== total / (entries.length || 1)) invalid('avg', 'must equal the mean of lengths (zero for an empty index)');
  checkPostings(terms, lengths);
  return data;
}

function checkPostings(terms, lengths) {
  const weights = new Array(lengths.length).fill(0);
  const lastTerm = new Array(lengths.length);
  for (const term of Object.keys(terms)) {
    const list = terms[term];
    const field = `terms[${JSON.stringify(term.slice(0, 80))}]`;
    if (!term || !Array.isArray(list) || !list.length) invalid(field, 'must have a stem and a nonempty posting list');
    for (let j = 0; j < list.length; j++) {
      const pair = list[j];
      if (!Array.isArray(pair) || pair.length !== 2) invalid(`${field}[${j}]`, 'must be [entry number, weight]');
      const [i, weight] = pair;
      if (!Number.isSafeInteger(i) || i < 0 || i >= lengths.length) invalid(`${field}[${j}]`, 'names an entry outside entries');
      if (!positiveInteger(weight)) invalid(`${field}[${j}]`, 'must have a positive integer weight');
      if (lastTerm[i] === term) invalid(`${field}[${j}]`, 'repeats an entry for this stem');
      lastTerm[i] = term;
      weights[i] += weight;
    }
  }
  // Each of an entry's tokens contributes one or three to its total weight.
  for (let i = 0; i < lengths.length; i++) {
    const extra = weights[i] - lengths[i];
    if (!Number.isSafeInteger(weights[i]) || extra < 0 || extra > 2 * lengths[i] || extra % 2 !== 0) invalid(`lengths[${i}]`, 'is inconsistent with its posting weights');
  }
}

// query(index, text, {limit}) -> [{entry, score, matched}], best first:
// BM25, each query word standing for every indexed stem it begins, an exact
// stem weighing a little more. `matched` lists the stems the hit matched.
function query(idx, text, { limit = 20 } = {}) {
  const q = [...new Set(tokens(text))];
  if (!q.length) return [];
  const N = idx.entries.length;
  // Own keys only: an index read back from JSON has a prototype again.
  const keys = Object.keys(idx.terms);
  const own = (k) => Object.prototype.hasOwnProperty.call(idx.terms, k);
  const scores = new Map();
  const matched = new Set();
  for (const w of q) {
    const expand = keys.filter((k) => own(k) && k.startsWith(w));
    if (!expand.length) continue;
    const docs = new Set();
    for (const k of expand) for (const [i] of idx.terms[k]) docs.add(i);
    const idf = Math.log(1 + (N - docs.size + 0.5) / (docs.size + 0.5));
    for (const k of expand) {
      matched.add(k);
      const exact = k === w ? 1.25 : 1;
      for (const [i, tf] of idx.terms[k]) {
        const len = idx.lengths[i] / (idx.avg || 1);
        const s = idf * exact * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * len)));
        scores.set(i, (scores.get(i) || 0) + s);
      }
    }
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit === Infinity ? undefined : limit)
    .map(([i, score]) => ({ entry: idx.entries[i], score, matched: [...matched] }));
}

// snippet(text, matched, {width}) -> {text, marks}: a passage of about
// `width` characters around the first word that matched, with `…` where it
// is cut, and the [start, end) ranges in it of every matching word.
function snippet(text, matched, { width = 160 } = {}) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  const list = [...matched];
  // Every word that matches: it begins with a matched stem, or stems to one;
  // in a run of Han, Kana or Hangul each pair of characters, as it was
  // indexed, the pairs that touch marked as one range. The words are
  // scanned once, so the cost is linear in the text (a regex with letters
  // around each stem backtracked from every position of a long token);
  // `first` stops at the first.
  const matches = (w) => list.some((k) => w.startsWith(k) || stem(w) === k);
  const hits = (s, first = false) => {
    const out = [];
    if (!list.length) return out;
    scan: for (const m of s.matchAll(WORD)) {
      for (const p of pieces(m[0], m.index)) {
        if (!matches(fold(p.t))) continue;
        const last = out[out.length - 1];
        if (last && p.a <= last[1]) last[1] = Math.max(last[1], p.b);
        else out.push([p.a, p.b]);
        if (first) break scan;
      }
    }
    return out;
  };
  const first = hits(flat, true)[0];
  let start = first ? Math.max(0, first[0] - Math.floor(width / 3)) : 0;
  let end = Math.min(flat.length, start + width);
  if (end - start < width) start = Math.max(0, end - width);
  // Cut on word boundaries where there is room.
  if (start > 0) {
    const sp = flat.indexOf(' ', start);
    if (sp > 0 && sp < (first ? first[0] : end)) start = sp + 1;
  }
  if (end < flat.length) {
    const sp = flat.lastIndexOf(' ', end);
    if (sp > (first ? first[1] : start)) end = sp;
  }
  const pre = start > 0 ? '…' : '';
  const piece = flat.slice(start, end);
  const marks = hits(piece).map(([a, b]) => [a + pre.length, b + pre.length]);
  return { text: `${pre}${piece}${end < flat.length ? '…' : ''}`, marks };
}

module.exports = { plain, title, describe, records, fold, stem, tokens, index, readIndex, query, snippet, format: FORMAT };
  };
  // ---- src/glossary.js
  defs['glossary'] = function (module, exports, require) {
// The terms a note defines (docs/api.html#glossary), for the glossary
// add-on (github.com/Luccet/wiki) and `luccet index`, which gathers a folder's
// into glossary.json. A term is the defining instance of a word, as HTML
// has it: a `:dfn[…]` inline (any inline whose element is dfn), whose
// definition is the paragraph it stands in; or a block of a listed name
// (`definition` by default) with a title, the title being the term and the
// body the definition. `title=` on a dfn is the term's canonical form, as
// HTML's rule says, so `:dfn[truisms]{title=truism}` defines "truism". A
// dfn inside such a block that names the block's own term is not a second
// term. A block whose dfns name other terms only, as
// `:::definition[Kernel and image]` around `:dfn[kernel]` and `:dfn[image]`,
// has those as its terms: its title is a label, not a term. A dfn in the
// title of such a block is defined by its body. A dfn in a heading is defined by the paragraph after the heading; in
// a table cell, by the cell. An inline element of a listed name,
// `:definition[…]`, bounds the definition of a dfn inside it: its content
// is the definition, so a paragraph can define a term in one sentence and go
// on to say more. The nearest bound wins: that element, else the cell, else
// the paragraph. It is the same list of names as the blocks', so a
// vocabulary that renames its definition block renames this too.
//
//   terms(ast, {blocks}) -> [{term, key, slug, id, line, how, definition}]
//     key: the term folded as search folds words (one form for Café and
//          cafe); slug: an id for the term on a glossary page, from the key;
//     id: the anchor nearest above the term: its own, else its inline
//         definition's, else its block's, else its section's heading's ('' at
//         the top of the note);
//     line: the note line the term is on; how: 'dfn' or the block's name;
//     definition: the definition's nodes, positions removed, for luccet.emit
//     on another page (empty for a term with no paragraph).
//   uses(ast) -> [{term, key, line}]   every `:term[…]`, for luccet index's check
//   key(text), slug(text)              the folding and the id, for add-ons
//   format                             the number of glossary.json's format

const { plain, fold } = require('./search');

// The format of a glossary file: the terms' fields and the definitions'
// trees. 1 since 1.0; the next number comes with a major release. The
// add-on takes a file of its own format whatever version wrote it.
const FORMAT = 1;

const key = (text) => fold(String(text)).replace(/\s+/g, ' ').trim();
const slug = (text) => `glossary-${key(text).replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'term'}`;

// A deep copy without positions (`position`, and the `…Position` spans the
// transforms keep), so a definition travels light and emits the same.
const strip = (nodes) => JSON.parse(JSON.stringify(nodes, (k, v) => (k === 'position' || k === 'texAt' || k === 'htmlAt' || /Position$/.test(k) ? undefined : v)));

const entry = (term, id, node, how, nodes) => ({ term, key: key(term), slug: slug(term), id, line: node.position ? node.position.start.line : 0, how, definition: strip(nodes) });
const isTitle = (k) => k && k.type === 'paragraph' && k.data && k.data.directiveLabel;
const isDfn = (n) => {
  const tag = n.data && n.data.luccet && n.data.luccet.tag;
  return n.type === 'textDirective' && (tag === 'dfn' || (!tag && n.name === 'dfn'));
};
const dfnTerm = (n) => {
  const a = n.attributes || {};
  return (typeof a.title === 'string' && a.title.trim()) || plain(n).trim();
};

// The keys of the dfns in a block, its title's included, short of the
// blocks of a listed name inside it, whose dfns are theirs. A stack, not
// recursion, as terms() walks.
function dfnKeys(kids, blocks) {
  const keys = new Set();
  const stack = [kids];
  while (stack.length) {
    for (const n of stack.pop()) {
      if (!n || typeof n !== 'object') continue;
      if (n.type === 'containerDirective' && blocks.has(n.name)) continue;
      if (isDfn(n)) {
        const term = dfnTerm(n);
        if (term) keys.add(key(term));
      }
      if (Array.isArray(n.children)) stack.push(n.children);
    }
  }
  return keys;
}

function terms(ast, opts) {
  const blocks = new Set(((opts && opts.blocks) || ['definition']).map(String));
  const out = [];
  let current = '';
  // Explicit frames, so a deep tree cannot overflow the call stack: each
  // holds a child list, the index in it, the nodes that define a dfn found
  // in the list (its paragraph, or a block's body for a dfn in the block's
  // title), the listed block the list is in, the body of the listed block
  // the list is the children of, and the anchor to come back to when the
  // list ends.
  const frames = [{ list: (ast && ast.children) || [], i: 0, def: null, block: null, body: null, back: null }];
  while (frames.length) {
    const f = frames[frames.length - 1];
    if (f.i >= f.list.length) {
      frames.pop();
      if (f.back !== null) current = f.back;
      continue;
    }
    const n = f.list[f.i++];
    if (!n || typeof n !== 'object') continue;
    if (n.type === 'heading') {
      current = (n.attributes && n.attributes.id) || '';
      const next = f.list[f.i];
      frames.push({ list: n.children || [], i: 0, def: next && next.type === 'paragraph' ? [next] : null, block: f.block, body: null, back: null });
      continue;
    }
    if (n.type === 'containerDirective') {
      const id = n.attributes && n.attributes.id;
      const kids = n.children || [];
      const title = kids.find(isTitle);
      let block = f.block;
      if (blocks.has(n.name) && title) {
        const term = plain(title).trim();
        // Its dfns, when it has some, say what it defines: the title is one
        // of its terms only when one of them names it.
        const marked = term ? dfnKeys(kids, blocks) : null;
        if (term && (!marked.size || marked.has(key(term)))) {
          block = { key: key(term) };
          out.push(entry(term, id || current, n, n.name, kids.filter((k) => k !== title)));
        }
      }
      const body = blocks.has(n.name) && title ? kids.filter((k) => k !== title) : null;
      frames.push({ list: kids, i: 0, def: null, block, body, back: id ? current : null });
      if (id) current = id;
      continue;
    }
    if (n.type === 'textDirective') {
      if (isDfn(n)) {
        const a = n.attributes || {};
        const term = dfnTerm(n);
        if (term && !(f.block && f.block.key === key(term))) out.push(entry(term, (typeof a.id === 'string' && a.id) || current, n, 'dfn', f.def || []));
      } else if (blocks.has(n.name) && Array.isArray(n.children)) {
        // An inline definition bounds the definition of a dfn inside it: its
        // content, as a paragraph, where the dfn's own paragraph runs on.
        // Its id is the anchor of the terms inside, as a block's is.
        const id = n.attributes && typeof n.attributes.id === 'string' && n.attributes.id;
        frames.push({ list: n.children, i: 0, def: [{ type: 'paragraph', children: n.children }], block: f.block, body: null, back: id ? current : null });
        if (id) current = id;
        continue;
      }
    }
    if (!n.children) continue;
    // A dfn in a listed block's title is defined by the block's body, as one
    // in a heading is by the paragraph after it.
    const def = isTitle(n) && f.body ? f.body : n.type === 'paragraph' ? [n] : n.type === 'tableCell' ? [{ type: 'paragraph', children: n.children }] : n.children.some((k) => k.type === 'paragraph' || k.type === 'listItem') ? null : f.def;
    frames.push({ list: n.children, i: 0, def, block: f.block, body: null, back: null });
  }
  return out;
}

function uses(ast) {
  const out = [];
  const frames = [(ast && ast.children) || []];
  const at = [0];
  while (frames.length) {
    const list = frames[frames.length - 1];
    const i = at[at.length - 1]++;
    if (i >= list.length) {
      frames.pop();
      at.pop();
      continue;
    }
    const n = list[i];
    if (!n || typeof n !== 'object') continue;
    if (n.type === 'textDirective' && n.name === 'term') {
      const a = n.attributes || {};
      const term = (typeof a.title === 'string' && a.title.trim()) || plain(n).trim();
      if (term) out.push({ term, key: key(term), line: n.position ? n.position.start.line : 0 });
    }
    if (n.children) frames.push(n.children), at.push(0);
  }
  return out;
}

module.exports = { terms, uses, key, slug, format: FORMAT };
  };
  // ---- src/schema.js
  defs['schema'] = function (module, exports, require) {
// The schema registry and element resolution. `luccet.block`, `luccet.leaf` and
// `luccet.inline(name, spec)` write the plain-data registry
// `luccet.schema = {block, leaf, inline}`. The transforms read it through the
// helpers below; the emitter never does: it reads what they wrote under
// `data.luccet`.
//
// Spec fields, all optional (docs/schema.html#fields):
//   tag           the element, through the level's allowlist
//   class         classes put before the author's
//   attrs         default attributes, under the author's
//   counter       a counter name; names that share it share one sequence
//   within        'h2': the counter restarts at each section of that level,
//                 and its numbers read "2.3" (withins below)
//   label         'Theorem', {en: 'Lemma', fr: 'Lemme'} picked by language, or
//                 (n, node) => text, which returns the whole label ("Satz 4.1")
//   ref           a reference template over {label} {n} {title} {id}
//   title         the title slot: 'block' (div), 'inline' (span), 'summary',
//                 'figcaption', 'caption' or 'legend'; by default it follows the tag
//   titleDefault  the title when none is written ('Details')
//   body          'blocks' (the default) or 'raw', a verbatim body as `{raw}`
//                 gives (read by the parser); 'inline' is accepted, parsed as blocks
//   end           a trailing mark in real text ('∎'), containers only
//   transform     a built-in filler: 'toc', with `depth` ('2-3' by default)
//   css, dom      for the runtime: queued CSS and the DOM behaviour

const { isReservedName, isCustomName } = require('./scan');

const schema = { block: {}, leaf: {}, inline: {} };

const own = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const FULL_NAME = /^\p{L}[\p{L}\p{M}\p{N}_-]*$/u; // a whole element name

// luccet.block/leaf/inline(name, spec): registers a name (case-sensitive) and
// returns its entry. A reserved name can never apply, so it is refused.
function define(level) {
  return (name, spec) => {
    if (typeof name !== 'string' || !FULL_NAME.test(name)) throw new TypeError(`luccet.${level}: "${name}" is not an element name`);
    if (isReservedName(name) || (level === 'block' && CORE.has(name))) throw new TypeError(`luccet.${level}: "${name}" is reserved`);
    if (spec == null || typeof spec !== 'object') throw new TypeError(`luccet.${level}("${name}", spec): spec must be an object`);
    return (schema[level][name] = Object.assign({}, spec));
  };
}

// ---------------------------------------------------------------- resolution

// The schema level and the allowlist of each named node type.
const LEVEL = { containerDirective: 'block', leafDirective: 'leaf', textDirective: 'inline' };
const words = (s) => new Set(s.split(' '));
const CONTAINER = 'address article aside blockquote details dialog div dl dd dt fieldset figure footer form header hgroup li menu nav ol search section ul';
const ALLOW = {
  block: words(`${CONTAINER} table`), // `table` only through the table merge (transform.js tables)
  leaf: words(`${CONTAINER} figcaption legend p summary audio canvas embed hr iframe img object picture video`),
  inline: words('abbr b bdi bdo button cite code data del dfn em i ins kbd mark q rp rt ruby s samp small span strong sub sup time u var wbr'),
};
// Core containers: each has its own output, so it is never resolved, and a
// schema cannot define one.
const CORE = words('meta use macros script style html');
// HTML's void elements: content given to one follows it.
const VOID = words('area base br col embed hr img input link meta source track wbr');

// The schema entry for a name at a level, or null.
const entry = (s, level, name) => (s && own(s[level], name) && s[level][name] && typeof s[level][name] === 'object' ? s[level][name] : null);

// The element a named node resolves to; the first rule that applies wins:
// its `{tag=x}`, the schema's `tag`, a custom-element name, the name itself,
// then div (span inline). A tag outside the level's allowlist is skipped.
// `node` is a named element, `want` its `{tag=x}` (already taken out of its
// attributes), `s` the schema. Returns {tag, spec, reserved, unknown}.
// `report(code, at, message, hint)` gets tag.not-allowed, and name.reserved
// for a schema `tag` that names a reserved element (at the element's name);
// without it the resolution is silent. A reserved `x` was reported by the
// parser (name.reserved) and only falls through here. `unknown`: the
// fallback for a name with no schema entry, the one case name.unknown is for.
function resolve(node, want, s, report) {
  const level = LEVEL[node.type];
  const name = node.name;
  const fallback = level === 'inline' ? 'span' : 'div';
  if (isReservedName(name)) return { tag: fallback, spec: null, reserved: true, unknown: false };
  const spec = entry(s, level, name);
  const allow = ALLOW[level];
  const t = (node.data && node.data.luccet) || {};
  const refuse = (tag, at, how) =>
    report &&
    report('tag.not-allowed', at, `${how} \`${tag}\`, which ${level === 'inline' ? 'an inline element' : `a ${level === 'block' ? 'container' : 'leaf'}`} cannot be; the next rule decides`, HINT[level]);
  if (want !== undefined && !isReservedName(want)) {
    if (allow.has(want)) return { tag: want, spec, reserved: false, unknown: false };
    refuse(want, t.tagPosition || node, '`tag=` asks for');
  }
  if (spec && typeof spec.tag === 'string') {
    if (isReservedName(spec.tag)) {
      if (report) report('name.reserved', namePosition(node), `the schema gives \`${name}\` the element \`${spec.tag}\`, which is reserved and never produced; the next rule decides`, HINT[level]);
    } else if (allow.has(spec.tag)) return { tag: spec.tag, spec, reserved: false, unknown: false };
    else refuse(spec.tag, namePosition(node), `the schema gives \`${name}\` the element`);
  }
  if (isCustomName(name)) return { tag: name, spec, reserved: false, unknown: false };
  if (allow.has(name)) return { tag: name, spec, reserved: false, unknown: false };
  return { tag: fallback, spec, reserved: false, unknown: !spec };
}
const HINT = {
  block: 'choose a flow element such as section, aside or div',
  leaf: 'choose a flow or media element such as div, figure or video',
  inline: 'choose a phrasing element such as kbd, abbr or span',
};

// Where a named element's name is written: recorded by the parser for
// containers and leaves; an inline element's follows its `:`.
function namePosition(node) {
  const t = (node.data && node.data.luccet) || {};
  if (t.namePosition) return t.namePosition;
  const p = node.position;
  if (!p || node.type !== 'textDirective') return p;
  const at = (q, k) => ({ line: q.line, column: q.column + k, offset: q.offset + k });
  return { start: at(p.start, 1), end: at(p.start, 1 + String(node.name).length) };
}

// The title slot: the schema's `title`, when it can stand in the element
// (a `summary` only in a `details` …), else the tag's own slot, else div.
const SLOT_OF_TAG = { details: 'summary', figure: 'figcaption', table: 'caption', fieldset: 'legend' };
const TITLE = { block: 'div', inline: 'span', summary: 'summary', figcaption: 'figcaption', caption: 'caption', legend: 'legend' };
const PARENT_OF = { summary: 'details', figcaption: 'figure', caption: 'table', legend: 'fieldset' };
function slotFor(title, tag) {
  const s = own(TITLE, title) ? TITLE[title] : null;
  if (s && (!PARENT_OF[s] || PARENT_OF[s] === tag)) return s;
  return SLOT_OF_TAG[tag] || 'div';
}

// ---------------------------------------------------------------- within

// The heading level (1-6) each counter restarts at, from `within: 'hN'` on
// the entries with a counter. It belongs to the counter: entries that share
// one share its restarts, and when they disagree the first entry with a
// `within` decides (block, leaf, then inline, each in definition order).
// Any other value is ignored.
function withins(s) {
  const out = new Map();
  for (const level of ['block', 'leaf', 'inline']) {
    const reg = s && s[level];
    if (!reg || typeof reg !== 'object') continue;
    for (const name of Object.keys(reg)) {
      const e = reg[name];
      if (!e || typeof e !== 'object' || e.counter == null || e.counter === '') continue;
      const m = typeof e.within === 'string' ? /^h([1-6])$/i.exec(e.within.trim()) : null;
      if (m && !out.has(String(e.counter))) out.set(String(e.counter), Number(m[1]));
    }
  }
  return out;
}

// ---------------------------------------------------------------- labels

// The label of an element of `spec` numbered n (undefined when it is not
// counted; "2.3" under `within`), in `lang`: {word, text}. `text` is
// data.luccet.text ("Theorem 2", "Proof", or "2" when counted without a label);
// `word` is what {label} stands for in a ref template. A label function's
// result is both.
function label(spec, n, node, lang) {
  const l = spec ? spec.label : null;
  if (typeof l === 'function') {
    const s = l(n, node);
    const text = s == null ? '' : String(s);
    return { word: text, text };
  }
  const word = typeof l === 'string' ? l : l && typeof l === 'object' ? pick(l, lang) : '';
  return { word, text: n == null ? word : word ? `${word} ${n}` : String(n) };
}

// A language map's entry: the exact tag, then its primary subtag, then any
// entry with that primary subtag, then `en`, then the first entry.
function pick(map, lang) {
  const keys = Object.keys(map).filter((k) => typeof map[k] === 'string');
  if (!keys.length) return '';
  const want = String(lang || '').toLowerCase();
  const primary = want.split('-')[0];
  const lower = keys.map((k) => k.toLowerCase());
  let i = lower.indexOf(want);
  if (i < 0) i = lower.indexOf(primary);
  if (i < 0 && primary) i = lower.findIndex((k) => k.split('-')[0] === primary);
  if (i < 0) i = lower.indexOf('en');
  return map[keys[i < 0 ? 0 : i]];
}

module.exports = {
  schema,
  block: define('block'),
  leaf: define('leaf'),
  inline: define('inline'),
  own,
  LEVEL,
  ALLOW,
  FULL_NAME,
  TITLE,
  CORE,
  VOID,
  entry,
  resolve,
  namePosition,
  slotFor,
  withins,
  label,
  pick,
};
  };
  // ---- src/tex-symbols.js
  defs['tex-symbols'] = function (module, exports, require) {
// TeX's math symbols for src/tex.js: each command's character and its class
// in TeX's spacing (mi: an ordinary symbol written as <mi>; ord: one written
// as <mo> without space; bin, rel, open, close, punct, inner; op and opn: large
// operators with limits above and below, or beside). The command list follows
// what KaTeX and Temml accept, as a list of LaTeX's names and Unicode's
// characters; Temml's table (MIT, github.com/ronkok/Temml) was the checklist.
//
// Each list is "name char" pairs, separated by spaces.

// Ordinary symbols, written as <mi>: letters and letter-like symbols.
const MI =
  "# # & & aleph ℵ forall ∀ hbar ℏ exists ∃ nabla ∇ flat ♭ ell ℓ natural ♮ clubsuit ♣ varclubsuit ♧ " +
  "wp ℘ sharp ♯ diamondsuit ♢ vardiamondsuit ♦ Re ℜ heartsuit ♡ varheartsuit ♥ Im ℑ spadesuit ♠ " +
  "varspadesuit ♤ S § P ¶ dag † ddag ‡ QED ∎ permil ‰ hslash ℏ triangledown ▽ lozenge ◊ circledS Ⓢ " +
  "circledR ® measuredangle ∡ nexists ∄ mho ℧ Finv Ⅎ Game ⅁ backprime ‵ backdprime ‶ backtrprime ‷ " +
  "blacktriangle ▲ blacktriangledown ▼ blacksquare ■ blacklozenge ⧫ bigstar ★ sphericalangle ∢ " +
  "complement ∁ diagup ╱ diagdown ╲ square □ Box □ Diamond ◊ yen ¥ checkmark ✓ ballotx ✗ beth ℶ " +
  "daleth ℸ gimel ℷ digamma ϝ varkappa ϰ triangle △ $ $ cent ¢ % % _ _ angle ∠ infty ∞ prime ′ " +
  "dprime ″ trprime ‴ qprime ⁗ Alpha Α Beta Β Gamma Γ Delta Δ Epsilon Ε Zeta Ζ Eta Η Theta Θ Iota Ι " +
  "Kappa Κ Lambda Λ Mu Μ Nu Ν Xi Ξ Omicron Ο Pi Π Rho Ρ Sigma Σ Tau Τ Upsilon Υ Phi Φ Chi Χ Psi Ψ " +
  "Omega Ω neg ¬ lnot ¬ top ⊤ bot ⊥ emptyset ∅ varnothing ⌀ alpha α beta β gamma γ delta δ " +
  "epsilon ϵ zeta ζ eta η theta θ iota ι kappa κ lambda λ mu μ nu ν xi ξ omicron ο pi π rho ρ " +
  "sigma σ tau τ upsilon υ phi ϕ chi χ psi ψ omega ω varepsilon ε vartheta ϑ varpi ϖ varrho ϱ " +
  "varsigma ς varphi φ Bot ⫫ eth ð AA Å AE Æ DH Ð TH Þ ss ß aa å ae æ dh ð th þ DJ Đ dj đ L Ł l ł " +
  "NG Ŋ ng ŋ OE Œ oe œ partial ∂ varvdots ⋮ imath ı jmath ȷ o ø O Ø degree ° pounds £ maltese ✠ " +
  "euro € copyright © diameter ⌀ varGamma 𝛤 varDelta 𝛥 varTheta 𝛩 varLambda 𝛬 varXi 𝛯 varPi 𝛱 " +
  "varSigma 𝛴 varUpsilon 𝛶 varPhi 𝛷 varPsi 𝛹 varOmega 𝛺 vdots ⋮ surd √";

// Ordinary symbols written as <mo> with no space either side: bars and slashes, which \left can stretch.
const ORD =
  "backslash \\ vert | | ‖ Vert ‖";

// Binary operators.
const BIN =
  "mp ∓ ominus ⊖ uplus ⊎ sqcap ⊓ ast ∗ sqcup ⊔ bigcirc ◯ bullet ∙ ddagger ‡ wr ≀ amalg ⨿ And & " +
  "sslash ⫽ unlhd ⊴ unrhd ⊵ lessdot ⋖ gtrdot ⋗ lhd ⊲ rhd ⊳ dotplus ∔ smallsetminus ∖ Cap ⋒ Cup ⋓ " +
  "doublebarwedge ⩞ boxminus ⊟ boxplus ⊞ boxslash ⧄ divideontimes ⋇ ltimes ⋉ rtimes ⋊ " +
  "leftthreetimes ⋋ rightthreetimes ⋌ curlywedge ⋏ curlyvee ⋎ circleddash ⊝ circledast ⊛ intercal ⊺ " +
  "doublecap ⋒ doublecup ⋓ boxtimes ⊠ bowtie ⋈ Join ⋈ leftouterjoin ⟕ rightouterjoin ⟖ " +
  "fullouterjoin ⟗ dotminus ∸ wedgedot ⟑ veedot ⟇ doublebarvee ⩢ veedoublebar ⩣ wedgebar ⩟ " +
  "wedgedoublebar ⩠ Vee ⩔ Wedge ⩓ barcap ⩃ barcup ⩂ capbarcup ⩈ capdot ⩀ capovercup ⩇ cupovercap ⩆ " +
  "closedvarcap ⩍ closedvarcup ⩌ minusdot ⨪ minusfdots ⨫ minusrdots ⨬ Xor ⊻ Nand ⊼ Nor ⊽ barvee ⊽ " +
  "interleave ⫴ shuffle ⧢ threedotcolon ⫶ typecolon ⦂ invlazys ∾ twocaps ⩋ twocups ⩊ Sqcap ⩎ " +
  "Sqcup ⩏ veeonvee ⩖ wedgeonwedge ⩕ blackhourglass ⧗ boxast ⧆ boxbox ⧈ boxcircle ⧇ circledequal ⊜ " +
  "circledparallel ⦷ circledvert ⦶ circlehbar ⦵ concavediamond ⟡ concavediamondtickleft ⟢ " +
  "concavediamondtickright ⟣ diamond ⋄ hourglass ⧖ lozengeminus ⟠ obar ⌽ obslash ⦸ odiv ⨸ " +
  "ogreaterthan ⧁ olessthan ⧀ operp ⦹ Otimes ⨷ otimeshat ⨶ star ⋆ triangleminus ⨺ triangleplus ⨹ " +
  "triangletimes ⨻ whitesquaretickleft ⟤ whitesquaretickright ⟥ smashtimes ⨳ cdot ⋅ circ ∘ div ÷ " +
  "pm ± times × cap ∩ cup ∪ setminus ∖ land ∧ lor ∨ wedge ∧ vee ∨ barwedge ⊼ veebar ⊻ odot ⊙ " +
  "oplus ⊕ otimes ⊗ oslash ⊘ circledcirc ⊚ boxdot ⊡ bigtriangleup △ bigtriangledown ▽ dagger † " +
  "triangleleft ◃ triangleright ▹";

// Relations, arrows among them.
const REL =
  "equiv ≡ prec ≺ succ ≻ sim ∼ perp ⟂ preceq ⪯ succeq ⪰ simeq ≃ backcong ≌ mid ∣ ll ≪ gg ≫ asymp ≍ " +
  "parallel ∥ smile ⌣ sqsubseteq ⊑ sqsupseteq ⊒ doteq ≐ frown ⌢ ni ∋ notni ∌ propto ∝ vdash ⊢ " +
  "dashv ⊣ owns ∋ arceq ≘ wedgeq ≙ veeeq ≚ stareq ≛ eqdef ≝ measeq ≞ questeq ≟ ne ≠ neq ≠ eqeq ⩵ " +
  "eqeqeq ⩶ dblcolon ∷ coloneqq ≔ eqqcolon ≕ eqcolon ∹ Coloneqq ⩴ longleftarrow ⟵ Leftarrow ⇐ " +
  "Longleftarrow ⟸ longrightarrow ⟶ Rightarrow ⇒ Longrightarrow ⟹ leftrightarrow ↔ " +
  "longleftrightarrow ⟷ Leftrightarrow ⇔ Longleftrightarrow ⟺ mapsfrom ↤ mapsto ↦ longmapsto ⟼ " +
  "nearrow ↗ hookleftarrow ↩ hookrightarrow ↪ searrow ↘ leftharpoonup ↼ rightharpoonup ⇀ swarrow ↙ " +
  "leftharpoondown ↽ rightharpoondown ⇁ nwarrow ↖ rightleftharpoons ⇌ nless ≮ lneq ⪇ lneqq ≨ " +
  "lvertneqq ≨︀ lnsim ⋦ lnapprox ⪉ nprec ⊀ npreceq ⋠ precnsim ⋨ precnapprox ⪹ nsim ≁ nmid ∤ " +
  "nshortmid ∤ nvdash ⊬ nvDash ⊭ ntriangleleft ⋪ ntrianglelefteq ⋬ nsubset ⊄ nsupset ⊅ subsetneq ⊊ " +
  "varsubsetneq ⊊︀ subsetneqq ⫋ varsubsetneqq ⫋︀ ngtr ≯ gneq ⪈ gneqq ≩ gvertneqq ≩︀ gnsim ⋧ " +
  "gnapprox ⪊ nsucc ⊁ nsucceq ⋡ succnsim ⋩ succnapprox ⪺ ncong ≆ nparallel ∦ nshortparallel ∦ " +
  "nVDash ⊯ ntriangleright ⋫ ntrianglerighteq ⋭ supsetneq ⊋ varsupsetneq ⊋ supsetneqq ⫌ " +
  "varsupsetneqq ⫌︀ nVdash ⊮ precneqq ⪵ succneqq ⪶ nleftarrow ↚ nrightarrow ↛ nLeftarrow ⇍ " +
  "nRightarrow ⇏ nleftrightarrow ↮ nLeftrightarrow ⇎ vartriangle △ leqq ≦ leqslant ⩽ eqslantless ⪕ " +
  "lesssim ≲ lessapprox ⪅ approxeq ≊ lll ⋘ lessgtr ≶ lesseqgtr ⋚ lesseqqgtr ⪋ doteqdot ≑ " +
  "risingdotseq ≓ fallingdotseq ≒ backsim ∽ backsimeq ⋍ subseteqq ⫅ Subset ⋐ sqsubset ⊏ " +
  "preccurlyeq ≼ curlyeqprec ⋞ precsim ≾ precapprox ⪷ vartriangleleft ⊲ trianglelefteq ⊴ vDash ⊨ " +
  "VDash ⊫ Vvdash ⊪ smallsmile ⌣ smallfrown ⌢ bumpeq ≏ Bumpeq ≎ geqq ≧ geqslant ⩾ eqslantgtr ⪖ " +
  "gtrsim ≳ gtrapprox ⪆ ggg ⋙ gtrless ≷ gtreqless ⋛ gtreqqless ⪌ eqcirc ≖ circeq ≗ triangleq ≜ " +
  "thicksim ∼ thickapprox ≈ supseteqq ⫆ Supset ⋑ sqsupset ⊐ succcurlyeq ≽ curlyeqsucc ⋟ succsim ≿ " +
  "succapprox ⪸ vartriangleright ⊳ trianglerighteq ⊵ Vdash ⊩ shortmid ∣ shortparallel ∥ between ≬ " +
  "pitchfork ⋔ varpropto ∝ blacktriangleleft ◀ therefore ∴ backepsilon ∍ blacktriangleright ▶ " +
  "because ∵ llless ⋘ gggtr ⋙ eqsim ≂ Doteq ≑ strictif ⥽ strictfi ⥼ dashrightarrow ⇢ " +
  "dashleftarrow ⇠ leftleftarrows ⇇ leftrightarrows ⇆ Lleftarrow ⇚ twoheadleftarrow ↞ " +
  "leftarrowtail ↢ looparrowleft ↫ leftrightharpoons ⇋ curvearrowleft ↶ circlearrowleft ↺ Lsh ↰ " +
  "upuparrows ⇈ upharpoonleft ↿ downharpoonleft ⇃ origof ⊶ imageof ⊷ multimap ⊸ " +
  "leftrightsquigarrow ↭ rightrightarrows ⇉ rightleftarrows ⇄ twoheadrightarrow ↠ rightarrowtail ↣ " +
  "looparrowright ↬ curvearrowright ↷ circlearrowright ↻ Rsh ↱ downdownarrows ⇊ upharpoonright ↾ " +
  "downharpoonright ⇂ rightsquigarrow ⇝ leadsto ⇝ Rrightarrow ⇛ restriction ↾ equal = approx ≈ " +
  "cong ≅ ge ≥ geq ≥ gets ← gt > in ∈ notin ∉ subset ⊂ supset ⊃ subseteq ⊆ supseteq ⊇ nsubseteq ⊈ " +
  "nsubseteqq ⊈ nsupseteq ⊉ nsupseteqq ⊉ models ⊨ leftarrow ← le ≤ leq ≤ lt < rightarrow → to → " +
  "ngeq ≱ ngeqq ≱ ngeqslant ≱ nleq ≰ nleqq ≰ nleqslant ≰ Perp ⫫ uparrow ↑ Uparrow ⇑ downarrow ↓ " +
  "Downarrow ⇓ updownarrow ↕ Updownarrow ⇕";

// Opening delimiters.
const OPEN =
  "lmoustache ⎰ lgroup ⟮ ulcorner ⌜ llcorner ⌞ llbracket ⟦ langle ⟨ lAngle ⟪ llangle ⦉ lvert | " +
  "lVert ‖ lBrace ⦃ { { lbrace { lbrack [ lparen ( llparenthesis ⦇ lfloor ⌊ lceil ⌈";

// Closing delimiters.
const CLOSE =
  "rmoustache ⎱ rgroup ⟯ urcorner ⌝ lrcorner ⌟ rrbracket ⟧ rangle ⟩ rAngle ⟫ rrangle ⦊ rvert | " +
  "rVert ‖ rBrace ⦄ } } rbrace } rbrack ] rparen ) rrparenthesis ⦈ rfloor ⌋ rceil ⌉";

// Punctuation.
const PUNCT =
  "colon :";

// Dots (TeX's inner class).
const INNER =
  "mathellipsis … dotso … dotsc … ldots … iddots ⋰ cdots ⋯ ddots ⋱ dots … hdots …";

// Large operators that take their limits above and below in display style.
const OP =
  "coprod ∐ bigvee ⋁ bigwedge ⋀ biguplus ⨄ bigcupplus ⨄ bigcupdot ⨃ bigdoublevee ⨇ bigdoublewedge ⨈ " +
  "bigcap ⋂ bigcup ⋃ intop ∫ prod ∏ sum ∑ bigotimes ⨂ bigoplus ⨁ bigodot ⨀ bigtimes ⨉ bigsqcap ⨅ " +
  "bigsqcup ⨆";

// Large operators that keep their limits beside them (the integrals).
const OPN =
  "int ∫ iint ∬ iiint ∭ oint ∮ oiint ∯ oiiint ∰ intclockwise ∱ varointclockwise ∲ iiiint ⨌ intbar ⨍ " +
  "intBar ⨎ fint ⨏ rppolint ⨒ scpolint ⨓ pointint ⨕ sqint ⨖ intlarhk ⨗ intx ⨘ intcap ⨙ intcup ⨚ " +
  "smallint ∫";

// Text-mode symbols, in \text{…}.
const TEXT =
  "# # & & S § P ¶ dag † textdagger † ddag ‡ textdaggerdbl ‡ permil ‰ circledR ® textregistered ® " +
  "yen ¥ checkmark ✓ ballotx ✗ textbullet • $ $ textdollar $ cent ¢ % % _ _ textunderscore _ " +
  "textvisiblespace ␣ Alpha Α Beta Β Gamma Γ Delta Δ Epsilon Ε Zeta Ζ Eta Η Theta Θ Iota Ι Kappa Κ " +
  "Lambda Λ Mu Μ Nu Ν Xi Ξ Omicron Ο Pi Π Rho Ρ Sigma Σ Tau Τ Upsilon Υ Phi Φ Chi Χ Psi Ψ Omega Ω " +
  "AA Å AE Æ DH Ð TH Þ ss ß aa å ae æ dh ð th þ DJ Đ dj đ L Ł l ł NG Ŋ ng ŋ OE Œ oe œ { { " +
  "textbraceleft { } } textbraceright } lbrack [ rbrack ] textless < textgreater > textbar | " +
  "textbardbl ‖ textasciitilde ~ textbackslash \\ textasciicircum ^ textellipsis … ldots … " +
  "varvdots ⋮ i ı j ȷ o ø O Ø textendash – textemdash — textquoteleft ‘ textquoteright ’ " +
  "textquotedblleft “ textquotedblright ” degree ° textdegree ° pounds £ textsterling £ maltese ✠ " +
  "euro € texteuro € textcopyright © diameter ⌀ varGamma 𝛤 varDelta 𝛥 varTheta 𝛩 varLambda 𝛬 " +
  "varXi 𝛯 varPi 𝛱 varSigma 𝛴 varUpsilon 𝛶 varPhi 𝛷 varPsi 𝛹 varOmega 𝛺";

// name -> [class, char]; char -> class, for a symbol typed as itself.
const symbols = new Map();
const classes = new Map();
for (const [k, list] of Object.entries({ mi: MI, ord: ORD, bin: BIN, rel: REL, open: OPEN, close: CLOSE, punct: PUNCT, inner: INNER, op: OP, opn: OPN })) {
  const parts = list.split(' ');
  for (let i = 0; i + 1 < parts.length; i += 2) {
    symbols.set(parts[i], [k, parts[i + 1]]);
    if (!classes.has(parts[i + 1])) classes.set(parts[i + 1], k);
  }
}
const text = new Map();
const parts = TEXT.split(' ');
for (let i = 0; i + 1 < parts.length; i += 2) text.set(parts[i], parts[i + 1]);

module.exports = { symbols, classes, text };
  };
  // ---- src/tex.js
  defs['tex'] = function (module, exports, require) {
// TeX math to MathML (docs/math.html): the engine's own math. A formula is
// tokenized, its macros expanded, parsed into MathML elements and written as
// a string; the browser lays the MathML out, in the reader's math font. The
// same code runs under node, so luccet build, luccet check and the page agree.
//
//   render(tex, {display, macros}) -> {mathml, defined} | {error}
//     macros: a table from table(); a \gdef in the formula writes into it, for
//     the formulas after (defined: true then), and its macros draw on the
//     table's reserve. Without one, the formula has a table of its own, with
//     no reserve. error: {code, at, end, message, hint}, at and end being
//     offsets into tex.
//   table(defs) -> a macro table; defs: {'\\RR': '\\mathbb{R}', …}, the page's
//     own macros (table.problems lists the ones that do not parse)
//   define(table, tex) -> error | null   a :::macros body: every definition global
//   copy(table) -> table                  a copy, for a safe root
//
// Spacing follows TeX's classes (ord, op, bin, rel, open, close, punct,
// inner). A relation's, a binary operator's and punctuation's spaces come
// from the browser's operator dictionary, which holds TeX's; what the
// dictionary cannot know is written out: a binary operator that TeX reads as
// ordinary (`-x`, `(-1)`), two relations in a row (`:=`), the thin space
// around a function name (`\sin x`) and around fractions and \left…\right.
// A formula that does not parse is an error, and the caller shows its TeX.

const { symbols, classes, text: TEXT_SYMBOLS } = require('./tex-symbols');

const MAX_EXPANSIONS = 10000; // macro expansions in one formula
// Tokens macro expansion may produce, so that the work and the MathML stay
// in proportion to what was written: a formula's own ten for each character
// of its TeX; past those, it draws on its page's reserve, which all the
// page's formulas share. (A macro that used itself, with a long body, grew a
// six-character formula to 200,000 tokens in 126 ms, and a page of such
// formulas took seconds.)
const TOKENS_PER_CHAR = 10;
const PAGE_TOKENS = 5000;
const MAX_DEPTH = 100; // groups nested in one formula

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------------------------------------------------------------- errors

function fail(code, tok, message, hint) {
  const at = tok ? tok.at : 0;
  const end = tok ? tok.end : 0;
  throw { tex: true, code, at, end, message, hint };
}

// ---------------------------------------------------------------- tokens

// A token: {t: 'cs' (a command, v its name), 'ch' (a character), 'sp' (spaces)
// or 'arg' (#n in a macro body), v, at, end}. Spaces after a command word
// are skipped, as TeX does; % starts a comment to the end of the line.
const isLetter = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isSpace = (c) => c === 32 || c === 9 || c === 10 || c === 13;

function lex(src) {
  const out = [];
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 92) {
      let j = i + 1;
      if (j >= n) fail('tex.misplaced', { at: i, end: n }, 'a `\\` ends the formula', 'write `\\backslash` for a backslash');
      if (isLetter(src.charCodeAt(j))) {
        while (j < n && isLetter(src.charCodeAt(j))) j++;
        out.push({ t: 'cs', v: src.slice(i + 1, j), at: i, end: j });
        while (j < n && isSpace(src.charCodeAt(j))) j++;
      } else {
        const cp = src.codePointAt(j);
        const w = cp > 0xffff ? 2 : 1;
        out.push({ t: 'cs', v: isSpace(cp) ? ' ' : src.slice(j, j + w), at: i, end: j + w });
        j += w;
      }
      i = j;
    } else if (c === 37) {
      while (i < n && src.charCodeAt(i) !== 10) i++;
    } else if (isSpace(c)) {
      const at = i;
      while (i < n && isSpace(src.charCodeAt(i))) i++;
      out.push({ t: 'sp', v: ' ', at, end: i });
    } else {
      const cp = src.codePointAt(i);
      let w = cp > 0xffff ? 2 : 1;
      while (i + w < n && src.charCodeAt(i + w) >= 0xfe00 && src.charCodeAt(i + w) <= 0xfe0f) w++; // a variation selector belongs to its character
      out.push({ t: 'ch', v: src.slice(i, i + w), at: i, end: i + w });
      i += w;
    }
  }
  return out;
}

const EOF = { t: 'eof', v: '', at: 0, end: 0 };
const isCh = (t, v) => t.t === 'ch' && t.v === v;
const isCs = (t, v) => t.t === 'cs' && t.v === v;

// ---------------------------------------------------------------- macros

// A macro: {n: its parameters, opt: the optional first argument's default
// (tokens) or null, body: tokens, #k as {t: 'arg', v: k}}. Built in ones are
// written in TeX and lexed on first use.
const BUILTIN = {
  iff: '\\;\\Longleftrightarrow\\;',
  implies: '\\;\\Longrightarrow\\;',
  impliedby: '\\;\\Longleftarrow\\;',
  le: '\\leq',
  ge: '\\geq',
  ne: '\\neq',
  lt: '<',
  gt: '>',
  bmod: '\\mathbin{\\operatorname{mod}}',
  pmod: { n: 1, body: '\\quad(\\operatorname{mod}\\,\\,#1)' },
  mod: { n: 1, body: '\\quad\\operatorname{mod}\\,\\,#1' },
  pod: { n: 1, body: '\\quad(#1)' },
  mathstrut: '\\vphantom{(}',
  dotsb: '\\cdots',
  dotsm: '\\cdots',
  dotsi: '\\!\\cdots',
  dotsc: '\\ldots',
  dotso: '\\ldots',
  thinspace: '\\,',
  medspace: '\\:',
  thickspace: '\\;',
  negthinspace: '\\!',
  enspace: '\\kern.5em',
  space: '\\ ',
  nobreakspace: '~',
  argmin: '\\operatorname*{arg\\,min}',
  argmax: '\\operatorname*{arg\\,max}',
  liminf: '\\operatorname*{lim\\,inf}',
  limsup: '\\operatorname*{lim\\,sup}',
  injlim: '\\operatorname*{inj\\,lim}',
  projlim: '\\operatorname*{proj\\,lim}',
  varliminf: '\\underline{\\operatorname*{lim}}',
  varlimsup: '\\overline{\\operatorname*{lim}}',
  varinjlim: '\\underrightarrow{\\operatorname*{lim}}',
  varprojlim: '\\underleftarrow{\\operatorname*{lim}}',
  plim: '\\operatorname*{plim}',
  newline: '\\\\',
  cr: '\\\\',
  bm: '\\boldsymbol',
  pmb: '\\boldsymbol',
  bold: '\\mathbf',
  Bbb: '\\mathbb',
  mathbfit: '\\boldsymbol',
  underbar: { n: 1, body: '\\underline{#1}' },
  centerdot: '\\cdot',
  emph: '\\textit',
  textnormal: '\\textrm',
  textup: '\\textrm',
  textmd: '\\textrm',
  hbox: '\\text',
  mbox: '\\text',
  ratio: ':',
  coloneq: '\\mathrel{:\\mathrel{-}}',
  vcentcolon: '\\mathrel{:}',
  ordinarycolon: ':',
  notni: '\\not\\ni',
  relax: '',
  nobreak: '',
  allowbreak: '',
  displaylimits: '',
};

function macroOf(def) {
  if (typeof def === 'string') return { n: 0, opt: null, body: params(lex(def)) };
  return { n: def.n, opt: null, body: params(lex(def.body)) };
}
const builtins = new Map();
function builtin(name) {
  if (!has(BUILTIN, name)) return null;
  let m = builtins.get(name);
  if (!m) builtins.set(name, (m = macroOf(BUILTIN[name])));
  return m;
}

// #k in a body becomes {t: 'arg', v: k}; ## is a #.
function params(toks, n = 9, at) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!isCh(t, '#')) {
      out.push(t);
      continue;
    }
    const d = toks[i + 1];
    if (d && isCh(d, '#')) {
      out.push(d), i++;
    } else if (d && d.t === 'ch' && d.v >= '1' && d.v <= '9') {
      const k = +d.v;
      if (k > n) fail('tex.macro', at || t, `#${k} is not a parameter of this macro, which has ${n}`, `use #1 to #${n}, or give the macro more parameters`);
      out.push({ t: 'arg', v: k, at: t.at, end: d.end }), i++;
    } else fail('tex.macro', t, 'a `#` in a macro body is not followed by a parameter number', 'write `#1` for the first argument, or `\\#` for the character');
  }
  return out;
}

// A macro table: {defs: Map(name -> macro), version, reserve}. version counts
// the global definitions, for the caller's caches; reserve, the tokens its
// formulas' macros may still produce past their own (PAGE_TOKENS).
function table(defs, reserve = PAGE_TOKENS) {
  const t = { defs: new Map(), version: 0, problems: [], reserve };
  if (defs && typeof defs === 'object') {
    for (const key of Object.keys(defs)) {
      const name = key.replace(/^\\/, '');
      const body = defs[key];
      if (!/^(?:[A-Za-z]+|[^A-Za-z])$/.test(name) || typeof body !== 'string') {
        t.problems.push(key);
        continue;
      }
      try {
        const toks = lex(body);
        let n = 0;
        for (let i = 0; i + 1 < toks.length; i++) if (isCh(toks[i], '#') && toks[i + 1].t === 'ch' && /[1-9]/.test(toks[i + 1].v)) n = Math.max(n, +toks[i + 1].v);
        t.defs.set(name, { n, opt: null, body: params(toks, n), user: true });
      } catch (e) {
        if (!e || !e.tex) throw e;
        t.problems.push(key);
      }
    }
  }
  return t;
}

const copy = (t) => ({ defs: new Map(t.defs), version: t.version, problems: [], reserve: t.reserve });

// ---------------------------------------------------------------- characters

// Unicode's mathematical alphanumerics: [capital A, small a, digit 0, capital
// Alpha] for each font, and the letters Unicode keeps elsewhere.
const FONTS = {
  bf: [0x1d400, 0x1d41a, 0x1d7ce, 0x1d6a8],
  it: [0x1d434, 0x1d44e, 0, 0x1d6e2],
  bfit: [0x1d468, 0x1d482, 0x1d7ce, 0x1d71c],
  cal: [0x1d49c, 0x1d4b6, 0, 0],
  frak: [0x1d504, 0x1d51e, 0, 0],
  bb: [0x1d538, 0x1d552, 0x1d7d8, 0],
  sf: [0x1d5a0, 0x1d5ba, 0x1d7e2, 0],
  tt: [0x1d670, 0x1d68a, 0x1d7f6, 0],
};
const HOLES = {
  it: { h: 'ℎ' },
  cal: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' },
  frak: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' },
  bb: { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' },
};
// The Greek letters' order in Unicode's mathematical Greek: Α–Ρ, ϴ, Σ–Ω, ∇,
// α–ω, ∂, ϵ, ϑ, ϰ, ϕ, ϱ, ϖ.
const GREEK = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡϴΣΤΥΦΧΨΩ∇αβγδεζηθικλμνξοπρςστυφχψω∂ϵϑϰϕϱϖ';

// A character in a font: [char, upright] (upright: mathvariant="normal").
function inFont(ch, font) {
  if (!font || font === 'normal') return [ch, false];
  if (font === 'rm') return [ch, true];
  const f = FONTS[font];
  if (!f) return [ch, false];
  const hole = HOLES[font] && HOLES[font][ch];
  if (hole) return [hole, false];
  const c = ch.charCodeAt(0);
  if (c >= 65 && c <= 90) return [String.fromCodePoint(f[0] + c - 65), false];
  if (c >= 97 && c <= 122) return [String.fromCodePoint(f[1] + c - 97), false];
  if (c >= 48 && c <= 57 && f[2]) return [String.fromCodePoint(f[2] + c - 48), false];
  const g = GREEK.indexOf(ch);
  if (g >= 0 && f[3]) return [String.fromCodePoint(f[3] + g), false];
  return [ch, false];
}

const isUpperGreek = (ch) => ch >= 'Α' && ch <= 'Ω';
const LETTER_RE = /\p{L}/u;
const DIGIT_RE = /\p{Nd}/u;

// ---------------------------------------------------------------- nodes

// A MathML element: {t: tag, a: attributes or null, c: children or a text,
// k: TeX class, fn: a function name (its spacing is written out), m: a
// letter that merges with its neighbours (under \mathrm and the like)}.
const el = (t, c, a, k) => ({ t, c, a: a || null, k: k || 'ord' });
const row = (kids) => (kids.length === 1 ? kids[0] : el('mrow', kids));
// A space of w (em). A negative one is a negative margin, the one way both
// Chromium and Firefox take it, in steps of TeX's mu (1/18 em): luccet.css
// has the classes t-n1 … t-n18.
function space(w) {
  if (!w.startsWith('-')) return el('mspace', [], { width: w });
  let mu = Math.round(-parseFloat(w) * 18);
  const out = [];
  for (const step of [18, 9, 5, 4, 3, 1]) for (; mu >= step; mu -= step) out.push(el('mspace', [], { class: `t-n${step}` }));
  return out.length === 1 ? out[0] : el('mrow', out);
}
const mtext = (s, cls) => el('mtext', s, cls ? { class: cls } : null);

function mo(ch, k, extra) {
  const a = extra ? Object.assign({}, extra) : {};
  if (k === 'open' || k === 'close' || k === 'ord') a.stretchy = 'false';
  if (k === 'ord' || k === 'inner') (a.lspace = '0em'), (a.rspace = '0em');
  return el('mo', ch, Object.keys(a).length ? a : null, k);
}

// The <mo> an element is an embellished form of, if any.
function core(n) {
  for (let x = n; x; ) {
    if (x.t === 'mo') return x;
    if (/^(?:msub|msup|msubsup|munder|mover|munderover|mfrac)$/.test(x.t) || ((x.t === 'mrow' || x.t === 'mstyle' || x.t === 'mpadded' || x.t === 'mphantom') && x.c.length === 1)) x = x.c[0];
    else return null;
  }
  return null;
}
const setSpace = (n, l, r) => {
  const m = core(n);
  if (!m) return;
  m.a = m.a || {};
  if (l != null) m.a.lspace = l;
  if (r != null) m.a.rspace = r;
};

// ---------------------------------------------------------------- the parser

const STYLE_ATTRS = [
  { displaystyle: 'true', scriptlevel: '0' },
  { displaystyle: 'false', scriptlevel: '0' },
  { displaystyle: 'false', scriptlevel: '1' },
  { displaystyle: 'false', scriptlevel: '2' },
];
const scriptStyle = (s) => (s < 2 ? 2 : 3);
const fracStyle = (s) => Math.min(s + 1, 3);

// Space commands, in em.
const SPACES = { ',': '0.1667em', ':': '0.2222em', '>': '0.2222em', ';': '0.2778em', '!': '-0.1667em', quad: '1em', qquad: '2em', enskip: '0.5em', negmedspace: '-0.2222em', negthickspace: '-0.2778em' };
// TeX's units in em, a 10 pt em (as KaTeX).
const UNITS = { em: 1, ex: 0.431, pt: 0.1, mm: 0.2845, cm: 2.845, in: 7.227, bp: 0.10037, pc: 1.2, dd: 0.107, cc: 1.284, mu: 1 / 18, px: 0.075 };

const DELIMS = new Map(
  Object.entries({ '(': '(', ')': ')', '[': '[', ']': ']', '|': '|', '/': '/', '<': '⟨', '>': '⟩', '.': '' }),
);
const BIG = { big: '1.2em', Big: '1.8em', bigg: '2.4em', Bigg: '3em' };

// Accents: [char, stretchy, under].
const ACCENTS = {
  hat: ['\u0302', false],
  check: ['ˇ', false],
  tilde: ['~', false],
  acute: ['´', false],
  grave: ['`', false],
  dot: ['˙', false],
  ddot: ['¨', false],
  dddot: ['\u20db', false],
  ddddot: ['\u20dc', false],
  breve: ['˘', false],
  bar: ['¯', false],
  vec: ['\u20d7', false],
  mathring: ['˚', false],
  widehat: ['\u0302', true],
  widetilde: ['˜', true],
  widecheck: ['\u030c', true],
  overrightarrow: ['→', true],
  overleftarrow: ['←', true],
  overleftrightarrow: ['↔', true],
  underrightarrow: ['→', true, true],
  underleftarrow: ['←', true, true],
  underleftrightarrow: ['↔', true, true],
  overbrace: ['⏞', true],
  underbrace: ['⏟', true, true],
  overbracket: ['⎴', true],
  underbracket: ['⎵', true, true],
  overparen: ['⏜', true],
  underparen: ['⏝', true, true],
};
// Text accents, as combining characters.
const TEXT_ACCENTS = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030c', H: '\u030b', c: '\u0327', r: '\u030a', k: '\u0328' };

// Extensible arrows: their char.
const XARROWS = { xrightarrow: '→', xleftarrow: '←', xRightarrow: '⇒', xLeftarrow: '⇐', xleftrightarrow: '↔', xLeftrightarrow: '⇔', xmapsto: '↦', xhookrightarrow: '↪', xhookleftarrow: '↩', xlongequal: '=', xtwoheadrightarrow: '↠', xtwoheadleftarrow: '↞' };

const FONT_CMDS = { mathrm: 'rm', mathit: 'it', mathbf: 'bf', mathsf: 'sf', mathtt: 'tt', mathbb: 'bb', mathcal: 'cal', mathscr: 'cal', mathfrak: 'frak', mathnormal: 'normal', boldsymbol: 'bfit' };
const FONT_SWITCHES = { rm: 'rm', it: 'it', bf: 'bf', sf: 'sf', tt: 'tt', cal: 'cal', frak: 'frak' };
const TEXT_CMDS = { text: '', textrm: '', textbf: 't-bold', textit: 't-italic', textsl: 't-italic', texttt: 't-mono', textsf: 't-sans' };
const STYLES = { displaystyle: 0, textstyle: 1, scriptstyle: 2, scriptscriptstyle: 3 };
const CLASS_CMDS = { mathord: 'ord', mathop: 'op', mathbin: 'bin', mathrel: 'rel', mathopen: 'open', mathclose: 'close', mathpunct: 'punct', mathinner: 'inner' };
const PAD = { bin: '0.2222em', rel: '0.2778em', punct: null };

// Function names: [text, takes limits].
const FUNCS = {};
for (const n of 'arccos arcsin arctan arctg arcctg arg ch cos cosec cosh cot cotg coth csc ctg cth deg dim exp hom ker lg ln log sec sh sin sinh tan tanh tg th'.split(' ')) FUNCS[n] = [n, false];
for (const n of 'det gcd inf lim max min Pr sup'.split(' ')) FUNCS[n] = [n, true];

// Environments: {cols: alignment of every column or a repeating pair,
// fence: [open, close], display: cells in display style, cls: the table's
// class, gap}.
const ENVS = {
  matrix: {},
  pmatrix: { fence: ['(', ')'] },
  bmatrix: { fence: ['[', ']'] },
  Bmatrix: { fence: ['{', '}'] },
  vmatrix: { fence: ['|', '|'] },
  Vmatrix: { fence: ['‖', '‖'] },
  smallmatrix: { small: true },
  cases: { fence: ['{', ''], cls: 't-cases' },
  dcases: { fence: ['{', ''], cls: 't-cases', display: true },
  rcases: { fence: ['', '}'], cls: 't-cases' },
  aligned: { cls: 't-align', display: true, align: true },
  split: { cls: 't-align', display: true, align: true },
  alignedat: { cls: 't-align', display: true, align: true, arg: true },
  gathered: { cls: 't-gather', display: true },
  array: { spec: true },
  'align*': { cls: 't-align', display: true, align: true, block: true },
  'alignat*': { cls: 't-align', display: true, align: true, arg: true, block: true },
  'gather*': { cls: 't-gather', display: true, block: true },
  'equation*': { group: true, block: true },
};

// Commands Luccet knows of and does not do: the hint for each.
const UNSUPPORTED = {};
for (const n of ['label', 'ref', 'eqref', 'tag', 'notag', 'nonumber']) UNSUPPORTED[n] = 'number and refer to equations the Luccet way: an id after the closing `$$`, as `$$ {#eq-name}`, and `@eq-name` in the text';
for (const n of ['href', 'url', 'includegraphics', 'htmlClass', 'htmlId', 'htmlStyle', 'htmlData', 'class', 'id', 'style', 'data']) UNSUPPORTED[n] = 'a formula does not write links, images or HTML attributes: put the link or the image beside the formula';
for (const n of ['ce', 'pu']) UNSUPPORTED[n] = 'chemistry (mhchem) is not part of Luccet\'s math';
for (const n of ['verb', 'char', 'edef', 'xdef', 'newenvironment', 'renewenvironment', 'mathchoice', 'sideset', 'prescript', 'raisebox', 'raise', 'lower', 'rule', 'vcenter', 'cancelto', 'sout', 'textcircled', 'fcolorbox', 'definecolor', 'expandafter', 'noexpand', 'mathllap', 'mathrlap', 'mathclap', 'llap', 'rlap', 'clap', 'sfrac', 'reflectbox', 'TextOrMath', 'bordermatrix', 'begingroup', 'endgroup', 'bgroup', 'egroup']) UNSUPPORTED[n] = 'Luccet\'s math does not support it in this version';

const NUMBERED_ENVS = { align: 'align*', gather: 'gather*', equation: 'equation*', alignat: 'alignat*', multline: 'gather*', 'multline*': 'gather*', CD: '' };

// The infix fractions, {a \over b}: [open, close, the rule's linethickness,
// null for the default]. \above's rule is the length after it.
const INFIX = { over: ['', '', null], atop: ['', '', '0'], above: ['', '', null], choose: ['(', ')', '0'], brace: ['{', '}', '0'], brack: ['[', ']', '0'] };

// CSS colour names, for \color.
const COLOURS = new Set(
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(
    ' ',
  ),
);

class Parser {
  constructor(src, macros, display, global) {
    this.toks = lex(src);
    this.i = 0;
    this.q = []; // tokens pushed back or produced by expansion, last first
    this.table = macros;
    this.scopes = [new Map()];
    this.global = global; // a :::macros body: every definition global
    this.globalNext = false; // \global before a \def
    this.display = display;
    this.style = display ? 0 : 1;
    this.font = null;
    this.depth = 0;
    this.expansions = 0;
    this.produced = 0; // tokens its macros produced
    this.own = TOKENS_PER_CHAR * src.length; // the part of them that is the formula's own
    this.drawn = 0; // and the part drawn on the table's reserve
    this.defined = false;
  }

  // ---------------------------------------------------------------- tokens

  raw() {
    if (this.q.length) return this.q.pop();
    return this.i < this.toks.length ? this.toks[this.i++] : EOF;
  }
  unget(t) {
    if (t !== EOF) this.q.push(t);
  }
  peekRaw() {
    if (this.q.length) return this.q[this.q.length - 1];
    return this.i < this.toks.length ? this.toks[this.i] : EOF;
  }
  rawNoSpace() {
    let t;
    do t = this.raw();
    while (t.t === 'sp');
    return t;
  }

  lookup(name, prim) {
    if (!prim) {
      for (let s = this.scopes.length - 1; s >= 0; s--) {
        const m = this.scopes[s].get(name);
        if (m) return m;
      }
      const m = this.table.defs.get(name);
      if (m) return m;
    }
    return builtin(name);
  }

  // The next token with macros expanded, spaces kept.
  next() {
    for (;;) {
      const t = this.raw();
      if (t.t !== 'cs') return t;
      const m = this.lookup(t.v, t.prim);
      if (!m) return t;
      if (m.alias) return { t: 'cs', v: m.alias, at: t.at, end: t.end, prim: true };
      this.expand(m, t);
    }
  }
  nextNoSpace() {
    let t;
    do t = this.next();
    while (t.t === 'sp');
    return t;
  }

  expand(m, call) {
    if (++this.expansions > MAX_EXPANSIONS) fail('tex.limit', call, `macros were expanded more than ${MAX_EXPANSIONS} times in this formula`, 'a macro that uses itself never ends: check its definition');
    const args = [];
    let k = 0;
    if (m.opt) {
      let t = this.raw();
      while (t.t === 'sp') t = this.raw();
      if (isCh(t, '[')) args.push(this.bracketed(t));
      else this.unget(t), args.push(m.opt);
      k = 1;
    }
    for (; k < m.n; k++) args.push(this.argTokens(call, `\\${call.v} takes ${m.n} argument${m.n === 1 ? '' : 's'}`));
    // Counted before it is built: a body the budget refuses costs nothing.
    let size = 0;
    for (const b of m.body) size += b.t === 'arg' ? args[b.v - 1].length : 1;
    this.produced += size;
    const over = Math.min(size, this.produced - this.own);
    if (over > 0) {
      if (over > this.table.reserve) fail('tex.limit', call, `the macros in this formula grow it past ${(this.own + this.drawn + this.table.reserve).toLocaleString('en')} tokens, all the page has left for it`, 'a macro that uses itself grows without end: check its definition');
      this.table.reserve -= over;
      this.drawn += over;
    }
    const out = [];
    for (const b of m.body) {
      if (b.t === 'arg') for (const a of args[b.v - 1]) out.push(a);
      else out.push({ t: b.t, v: b.v, at: call.at, end: call.end, prim: b.prim });
    }
    for (let i = out.length - 1; i >= 0; i--) this.q.push(out[i]);
  }

  // An undelimited argument, unexpanded: a {group} without its braces, or one token.
  argTokens(call, what) {
    let t = this.raw();
    while (t.t === 'sp') t = this.raw();
    if (t === EOF || isCh(t, '}')) fail('tex.argument', call, `${what}, and the formula ends before it`, 'give it in braces, as `{…}`');
    if (!isCh(t, '{')) return [t];
    return this.balanced(t);
  }
  // The tokens up to the } matching the { already read.
  balanced(open) {
    const out = [];
    let depth = 1;
    for (;;) {
      const t = this.raw();
      if (t === EOF) fail('tex.unbalanced', open, 'this `{` is never closed', 'add the `}` that closes it');
      if (isCh(t, '{')) depth++;
      else if (isCh(t, '}') && --depth === 0) return out;
      out.push(t);
    }
  }
  // The tokens up to the ] matching the [ already read, at brace depth 0.
  bracketed(open) {
    const out = [];
    let depth = 0;
    for (;;) {
      const t = this.raw();
      if (t === EOF) fail('tex.unbalanced', open, 'this `[` is never closed', 'add the `]` that closes it');
      if (isCh(t, '{')) depth++;
      else if (isCh(t, '}')) depth--;
      else if (isCh(t, ']') && depth === 0) return out;
      out.push(t);
    }
  }

  // Parses tokens as their own sub-formula, in the current state.
  sub(toks, fn) {
    const saved = [this.toks, this.i, this.q];
    this.toks = toks;
    this.i = 0;
    this.q = [];
    try {
      const r = fn();
      const t = this.nextNoSpace();
      if (t !== EOF) fail(isCh(t, '}') ? 'tex.unbalanced' : 'tex.misplaced', t, isCh(t, '}') ? 'this `}` closes nothing' : `\`${shown(t)}\` cannot stand here`, isCh(t, '}') ? 'remove it, or add the `{` it closes' : 'check the brackets around it');
      return r;
    } finally {
      [this.toks, this.i, this.q] = saved;
    }
  }

  // ---------------------------------------------------------------- rows

  // Atoms up to a stop token (left for the caller); returns their elements.
  // stop(t) says whether t ends the row.
  row(stop) {
    const kids = [];
    for (;;) {
      const t = this.next();
      if (t.t === 'sp') continue;
      if (t === EOF || stop(t)) {
        this.unget(t);
        break;
      }
      // Commands that act on the rest of the row.
      if (t.t === 'cs') {
        if (has(STYLES, t.v)) {
          const s = this.style;
          this.style = STYLES[t.v];
          const rest = finish(this.row(stop), this.style);
          this.style = s;
          kids.push(el('mstyle', rest, STYLE_ATTRS[STYLES[t.v]]));
          break;
        }
        if (has(FONT_SWITCHES, t.v)) {
          const f = this.font;
          this.font = FONT_SWITCHES[t.v];
          for (const k of this.row(stop)) kids.push(k);
          this.font = f;
          break;
        }
        if (t.v === 'color') {
          const c = this.colour(t);
          const rest = finish(this.row(stop), this.style);
          kids.push(el('mrow', rest, { mathcolor: c }));
          break;
        }
        if (has(INFIX, t.v)) {
          const [open, close, line] = INFIX[t.v];
          const thick = t.v === 'above' ? this.rule(t, this.kernLength(t)) : line;
          const s = this.style;
          this.style = fracStyle(s);
          const num = finish(kids.splice(0), s); // taken out of the row, which then holds the fraction
          const den = this.row(stop);
          this.style = s;
          const frac = el('mfrac', [row(num), row(finish(den, fracStyle(s)))], thick === null ? null : { linethickness: thick }, 'inner');
          kids.push(open || close ? fenced(open, close, [frac]) : frac);
          continue;
        }
      }
      if (isCh(t, '^') || isCh(t, '_') || isCh(t, "'")) {
        this.unget(t);
        kids.push(this.scripts(el('mrow', [])));
        continue;
      }
      const base = this.atom(t);
      if (base) kids.push(this.scripts(base));
    }
    return kids;
  }

  // The scripts after a base: ^, _, primes, \limits and \nolimits.
  scripts(base) {
    let sup = null;
    let sub = null;
    let limits = null;
    let primes = null;
    for (;;) {
      const t = this.nextNoSpace();
      if (t.t === 'cs' && (t.v === 'limits' || t.v === 'nolimits')) {
        if (base.k !== 'op') fail('tex.misplaced', t, `\\${t.v} follows something that is not an operator`, 'it goes right after an operator such as `\\sum` or `\\int`');
        limits = t.v === 'limits';
        continue;
      }
      if (isCh(t, "'")) {
        let n = 1;
        for (let p = this.peekRaw(); isCh(p, "'"); p = this.peekRaw()) this.raw(), n++;
        if (sup) fail('tex.script', t, 'a prime after a superscript', 'put the prime first: `f\'^2`');
        primes = mo(n === 1 ? '′' : n === 2 ? '″' : n === 3 ? '‴' : '′'.repeat(n), 'ord');
        delete primes.a.stretchy;
        continue;
      }
      if (isCh(t, '^') || isCh(t, '_')) {
        const up = t.v === '^';
        if (up ? sup : sub) fail('tex.script', t, `a second ${up ? 'superscript' : 'subscript'}`, up ? 'write `x^{ab}` for one superscript, or `{x^a}^b` for a superscript on a superscript' : 'write `x_{ab}` for one subscript, or `{x_a}_b`');
        const s = this.style;
        this.style = scriptStyle(s);
        const arg = this.arg(t, up ? 'a superscript' : 'a subscript');
        this.style = s;
        if (up) sup = arg;
        else sub = arg;
        continue;
      }
      this.unget(t);
      break;
    }
    // A prime follows its base at full size: the font's prime is already
    // raised, and as a superscript Chromium shrinks and raises it again.
    if (primes) base = el('mrow', [base, primes], null, base.k);
    if (!sup && !sub) return base;
    const k = base.k;
    // Above and below, or beside: a large operator with limits, a function
    // name that takes them (\lim), a brace (\underbrace), \limits.
    const over = limits === true || (limits === null && base.limits);
    if (over) {
      let b = base;
      if (base.fn && base.t === 'mi') b = el('mo', base.c, { movablelimits: 'true', lspace: '0em', rspace: '0em' }, 'op');
      else if (base.t === 'mo' && limits === true) b.a = Object.assign({}, b.a, { movablelimits: 'false' });
      const n = sub && sup ? el('munderover', [b, sub, sup]) : sub ? el('munder', [b, sub]) : el('mover', [b, sup]);
      n.k = k;
      n.fn = base.fn;
      return n;
    }
    const n = sub && sup ? el('msubsup', [base, sub, sup]) : sub ? el('msub', [base, sub]) : el('msup', [base, sup]);
    n.k = k;
    n.fn = base.fn;
    return n;
  }

  // A mandatory argument parsed as math: a {group} or one atom.
  arg(at, what) {
    const t = this.nextNoSpace();
    if (t === EOF || isCh(t, '}') || isCh(t, '&') || isCs(t, '\\') || isCs(t, 'end') || isCs(t, 'right')) fail('tex.argument', at, `${what} is missing`, 'give it in braces, as `{…}`');
    if (isCh(t, '{')) return this.group(t);
    if (isCh(t, '^') || isCh(t, '_')) fail('tex.script', t, `${what} cannot start with \`${t.v}\``, 'put it in braces');
    if (t.t === 'ch' && t.v >= '0' && t.v <= '9') return el('mn', this.font && this.font !== 'normal' && this.font !== 'rm' ? inFont(t.v, this.font)[0] : t.v);
    // An argument without braces nests as a group does (\sqrt\sqrt x), and a
    // macro that is its own argument (\def\R{\mathbb\R}) would nest forever.
    if (++this.depth > MAX_DEPTH) fail('tex.limit', t, `arguments nest more than ${MAX_DEPTH} deep in this formula`, 'a macro that uses itself never ends: check its definition');
    const a = this.atom(t);
    this.depth--;
    return a || el('mrow', []);
  }
  // A {group} as a row, its { already read: TeX's ordinary atom.
  group(open) {
    if (++this.depth > MAX_DEPTH) fail('tex.limit', open, `groups nest more than ${MAX_DEPTH} deep in this formula`, 'simplify the formula');
    this.scopes.push(new Map());
    const f = this.font;
    const s = this.style;
    const kids = this.row((t) => isCh(t, '}'));
    const end = this.next();
    this.font = f;
    this.style = s;
    this.scopes.pop();
    this.depth--;
    if (!isCh(end, '}')) fail('tex.unbalanced', open, 'this `{` is never closed', 'add the `}` that closes it');
    const out = finish(kids, this.style);
    if (out.length === 1 && (out[0].t === 'mi' || out[0].t === 'mn' || out[0].t === 'mtext')) {
      out[0].m = null; // \mathrm{a}\mathrm{b}: two names, not one
      return out[0];
    }
    return el('mrow', out);
  }
  // An argument read as raw text (a name, a colour, a length).
  textArg(at, what) {
    const toks = this.argTokens(at, what);
    let s = '';
    for (const t of toks) s += t.t === 'cs' ? `\\${t.v}` : t.v;
    return s.trim();
  }
  optText() {
    const t = this.peekNoSpaceRaw();
    if (!isCh(t, '[')) return null;
    this.rawNoSpace();
    return this.bracketed(t).map((x) => (x.t === 'cs' ? `\\${x.v}` : x.v)).join('').trim();
  }
  peekNoSpaceRaw() {
    let t = this.raw();
    while (t.t === 'sp') t = this.raw();
    this.unget(t);
    return t;
  }
  star() {
    const t = this.peekRaw();
    if (isCh(t, '*')) return this.raw(), true;
    return false;
  }

  // ---------------------------------------------------------------- atoms

  // One atom from token t: an element, or null for a command that writes
  // nothing (a definition).
  atom(t) {
    if (t.t === 'ch') return this.char(t);
    if (t.t !== 'cs') fail('tex.misplaced', t, `\`${shown(t)}\` cannot stand here`, '');
    const name = t.v;
    const sym = symbols.get(name);
    if (sym && !has(COMMANDS, name)) return this.symbol(sym[0], sym[1], t);
    if (has(COMMANDS, name)) return COMMANDS[name].call(this, t);
    if (has(FUNCS, name)) return this.fname(FUNCS[name][0], FUNCS[name][1]);
    if (has(ACCENTS, name)) return this.accent(t, ACCENTS[name]);
    if (has(XARROWS, name)) return this.xarrow(t, XARROWS[name]);
    if (has(FONT_CMDS, name)) return this.inFont(t, FONT_CMDS[name]);
    if (has(TEXT_CMDS, name)) return this.text(t, TEXT_CMDS[name]);
    if (has(SPACES, name)) return space(SPACES[name]);
    if (has(CLASS_CMDS, name)) return this.classed(t, CLASS_CMDS[name]);
    if (has(BIG, name.replace(/[lrm]$/, '')) && /^[bB]ig/.test(name)) return this.big(t);
    if (has(UNSUPPORTED, name)) fail('tex.unsupported', t, `\\${name} is not supported`, UNSUPPORTED[name]);
    if (TEXT_SYMBOLS.has(name)) fail('tex.misplaced', t, `\\${name} is for text`, `write it inside \\text{…}`);
    const near = nearest(name, this);
    fail('tex.unknown', t, `\\${name} is not a command Luccet knows`, near ? `did you mean \`\\${near}\`? Or define it in a :::macros block` : 'define it in a :::macros block, or check its spelling');
  }

  char(t) {
    const c = t.v;
    if (isLetter(c.charCodeAt(0)) && c.length === 1) return this.letter(c);
    if (c >= '0' && c <= '9') return this.number(c);
    switch (c) {
      case '{':
        return this.group(t);
      case '}':
        fail('tex.unbalanced', t, 'this `}` closes nothing', 'remove it, or add the `{` it closes');
        break;
      case '&':
        fail('tex.misplaced', t, '`&` outside an environment', this.display ? 'to align lines, put them in `\\begin{aligned}` … `\\end{aligned}`; for an ampersand write `\\&`' : 'for an ampersand write `\\&`');
        break;
      case '#':
        fail('tex.misplaced', t, '`#` outside a macro definition', 'for the character write `\\#`');
        break;
      case '$':
        fail('tex.misplaced', t, '`$` inside a formula', 'for a dollar sign write `\\$`');
        break;
      case '~':
        return mtext('\u00a0');
      case '-':
        return mo('−', 'bin');
      case '*':
        return mo('∗', 'bin');
      case '+':
        return mo('+', 'bin');
      case '=':
      case '<':
      case '>':
        return mo(c, 'rel');
      case ',':
      case ';':
        return mo(c, 'punct');
      case '(':
      case '[':
        return mo(c, 'open');
      case ')':
      case ']':
        return mo(c, 'close');
      case '!':
      case '?':
        return mo(c, 'close', { lspace: '0em', rspace: '0em' });
      case ':':
        return mo(':', 'rel', { lspace: '0.2778em', rspace: '0.2778em' });
      case '|':
      case '/':
      case '.':
        return mo(c, 'ord');
      case '@':
      case '"':
        return el('mi', c);
      case '`':
        return el('mi', '‘');
      default: {
        const k = classes.get(c);
        if (k) return this.symbol(k, c, t);
        if (LETTER_RE.test(c)) return this.letter(c);
        if (DIGIT_RE.test(c)) return el('mn', c);
        return mo(c, 'ord');
      }
    }
    return null;
  }

  letter(c) {
    const [ch, upright] = inFont(c, this.font);
    const n = el('mi', ch, upright ? { mathvariant: 'normal' } : null);
    if (this.font && this.font !== 'normal') n.m = this.font;
    return n;
  }

  // Digits, with a . between digits: one <mn>.
  number(c) {
    let s = c;
    for (;;) {
      const p = this.peekRaw();
      if (p.t === 'ch' && p.v >= '0' && p.v <= '9') s += this.raw().v;
      else if (isCh(p, '.') && this.i < this.toks.length && !this.q.length && this.toks[this.i + 1] && this.toks[this.i + 1].t === 'ch' && /[0-9]/.test(this.toks[this.i + 1].v)) s += this.raw().v;
      else break;
    }
    if (this.font && this.font !== 'normal' && this.font !== 'rm') s = [...s].map((d) => inFont(d, this.font)[0]).join('');
    return el('mn', s);
  }

  symbol(k, ch, t) {
    if (k === 'mi') {
      if (this.font && this.font !== 'normal' && this.font !== 'rm') {
        const [c] = inFont(ch, this.font);
        if (c !== ch) return el('mi', c);
      }
      // MathML italicises a single letter, Greek and ∇ included; TeX sets
      // capital Greek and \nabla upright.
      if (this.font === 'rm' || isUpperGreek(ch) || ch === '∇') return el('mi', ch, { mathvariant: 'normal' });
      return el('mi', ch);
    }
    if (k === 'op' || k === 'opn') {
      const n = mo(ch, 'op');
      n.limits = k === 'op';
      return n;
    }
    return mo(ch, k);
  }

  // \sin, \lim, \operatorname: an upright name whose spacing is written out.
  fname(name, limits) {
    const n = el('mi', name, null, 'op');
    n.fn = true;
    n.limits = limits;
    return n;
  }

  accent(t, [ch, stretchy, under]) {
    const base = this.arg(t, `\\${t.v}'s argument`);
    const m = el('mo', ch, { stretchy: stretchy ? 'true' : 'false' });
    const n = under ? el('munder', [base, m], { accentunder: 'true' }) : el('mover', [base, m], { accent: 'true' });
    if (t.v === 'overbrace' || t.v === 'underbrace' || t.v === 'overbracket' || t.v === 'underbracket' || t.v === 'overparen' || t.v === 'underparen') {
      n.k = 'op';
      n.limits = true;
    }
    return n;
  }

  xarrow(t, ch) {
    const below = this.optArg();
    const above = this.arg(t, `\\${t.v}'s label`);
    const m = el('mo', ch, { stretchy: 'true', minsize: '1.8em', lspace: '0.2778em', rspace: '0.2778em' }, 'rel');
    const pad = (x) => el('mrow', [space('0.3em'), x, space('0.3em')]);
    const n = below ? el('munderover', [m, pad(below), pad(above)]) : el('mover', [m, pad(above)]);
    n.k = 'rel';
    return n;
  }

  optArg() {
    const t = this.peekNoSpaceRaw();
    if (!isCh(t, '[')) return null;
    this.rawNoSpace();
    const toks = this.bracketed(t);
    return row(finish(this.sub(toks, () => this.row(() => false)), this.style));
  }

  inFont(t, font) {
    const f = this.font;
    this.font = font;
    const a = this.arg(t, `\\${t.v}'s argument`);
    this.font = f;
    return a;
  }

  classed(t, k) {
    const a = this.arg(t, `\\${t.v}'s argument`);
    const one = a.t === 'mo' || a.t === 'mi' || a.t === 'mn' ? a : null;
    if (k === 'op') {
      const n = one && one.t !== 'mn' ? el(one.t === 'mo' ? 'mo' : 'mi', one.c, one.t === 'mo' ? { lspace: '0em', rspace: '0em' } : one.a, 'op') : el('mrow', [a], null, 'op');
      n.fn = true;
      n.limits = n.t === 'mo';
      return n;
    }
    if (k === 'ord' || k === 'inner') {
      const n = one && one.t !== 'mo' ? one : el('mrow', [a]);
      n.k = k;
      return n;
    }
    if (one) {
      const pad = PAD[k] || '0em';
      return el('mo', one.c, { lspace: k === 'punct' || k === 'open' ? '0em' : k === 'close' ? '0em' : pad, rspace: k === 'punct' ? '0.1667em' : k === 'open' || k === 'close' ? '0em' : pad, stretchy: 'false' }, k);
    }
    const n = el('mrow', [a], null, k);
    n.pad = PAD[k] || null;
    return n;
  }

  big(t) {
    const size = BIG[t.v.replace(/[lrm]$/, '')];
    const side = /[lrm]$/.test(t.v) && t.v !== 'big' && t.v !== 'Big' ? t.v.slice(-1) : '';
    const d = this.delim(t);
    const k = side === 'l' ? 'open' : side === 'r' ? 'close' : side === 'm' ? 'rel' : 'ord';
    if (!d) return space('0em');
    const a = { minsize: size, maxsize: size, stretchy: 'true', symmetric: 'true' };
    if (k === 'ord') (a.lspace = '0em'), (a.rspace = '0em');
    if (k === 'open' || k === 'close') a.fence = 'true';
    return el('mo', d, a, k);
  }

  // A delimiter after \left, \right, \middle or \big: its char ('' for .).
  delim(at) {
    const t = this.nextNoSpace();
    if (t.t === 'ch' && DELIMS.has(t.v)) return DELIMS.get(t.v);
    if (t.t === 'cs') {
      if (t.v === '{' || t.v === 'lbrace') return '{';
      if (t.v === '}' || t.v === 'rbrace') return '}';
      const s = symbols.get(t.v);
      if (s && (s[0] === 'open' || s[0] === 'close' || s[0] === 'ord' || (s[0] === 'rel' && /[↑↓↕⇑⇓⇕]/.test(s[1])) || t.v === 'backslash')) return s[1];
    }
    fail('tex.argument', t === EOF ? at : t, `\\${at.v} needs a delimiter${t === EOF ? '' : `, and \`${shown(t)}\` is not one`}`, 'a delimiter is a bracket, a bar or `.` for none: `(`, `[`, `\\{`, `|`, `\\langle` …');
  }

  colour(at) {
    let model = this.optText();
    let c = this.textArg(at, `\\${at.v} needs a colour`);
    if (model) {
      if (model !== 'HTML' || !/^[0-9a-fA-F]{6}$/.test(c)) fail('tex.argument', at, `the colour [${model}]{${c}} is not one Luccet reads`, 'give a CSS colour name or a hex colour: `red`, `#c0392b`, `[HTML]{C0392B}`');
      c = `#${c}`;
    }
    if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c) || COLOURS.has(c.toLowerCase())) return c.toLowerCase();
    if (/^[0-9a-fA-F]{6}$/.test(c)) return `#${c.toLowerCase()}`;
    fail('tex.argument', at, `\`${c}\` is not a colour Luccet reads`, 'give a CSS colour name or a hex colour: `red`, `#c0392b`, `[HTML]{C0392B}`');
  }

  length(at) {
    const s = this.textArg(at, `\\${at.v} needs a length`);
    const m = /^(-?(?:\d+\.?\d*|\.\d+))\s*([a-z]{2})$/.exec(s);
    if (!m || !UNITS[m[2]]) fail('tex.argument', at, `\`${s}\` is not a length`, 'write a number and a unit: `1em`, `3pt`, `2mu`');
    return `${+(+m[1] * UNITS[m[2]]).toFixed(4)}em`;
  }

  // ---------------------------------------------------------------- text

  // \text{…}: text, with $…$ inside as math; cls is the text's class.
  text(at, cls) {
    let t = this.nextNoSpace();
    if (t === EOF || isCh(t, '}')) fail('tex.argument', at, `\\${at.v}'s text is missing`, 'give it in braces, as `\\text{…}`');
    const parts = [];
    let s = '';
    const flush = () => {
      if (s) parts.push(mtext(edge(s), cls || null)), (s = '');
    };
    const one = !isCh(t, '{');
    if (!one) t = this.next();
    let depth = 0;
    for (;;) {
      if (t === EOF) fail('tex.unbalanced', at, `\\${at.v}'s text is never closed`, 'add the `}` that closes it');
      if (!one && isCh(t, '}')) {
        if (depth === 0) break;
        depth--;
      } else if (!one && isCh(t, '{')) depth++;
      else if (t.t === 'sp') s += ' ';
      else if (isCh(t, '$')) {
        flush();
        const f = this.font;
        this.font = null;
        const kids = this.row((x) => isCh(x, '$'));
        this.font = f;
        const end = this.next();
        if (!isCh(end, '$')) fail('tex.unbalanced', t, 'this `$` in the text is never closed', 'add the `$` that ends the formula');
        parts.push(row(finish(kids, this.style)));
      } else if (t.t === 'ch') {
        if (t.v === '~') s += '\u00a0';
        else if (t.v === '-' && isCh(this.peekRaw(), '-')) {
          this.raw();
          if (isCh(this.peekRaw(), '-')) this.raw(), (s += '—');
          else s += '–';
        } else if (t.v === '`') s += isCh(this.peekRaw(), '`') ? (this.raw(), '“') : '‘';
        else if (t.v === "'") s += isCh(this.peekRaw(), "'") ? (this.raw(), '”') : '’';
        else if (t.v === '^' || t.v === '_' || t.v === '&' || t.v === '#') fail('tex.misplaced', t, `\`${t.v}\` in text`, `for the character write \`\\${t.v}\``);
        else s += t.v;
      } else if (t.t === 'cs') {
        const v = t.v;
        if (has(TEXT_ACCENTS, v)) {
          const a = this.textArg(t, `\\${v} needs a letter`);
          s += (a.replace(/^\\([ij])$/, (_, x) => (x === 'i' ? 'ı' : 'ȷ')) + TEXT_ACCENTS[v]).normalize('NFC');
        } else if (TEXT_SYMBOLS.has(v)) s += TEXT_SYMBOLS.get(v);
        else if (v === ' ' || v === 'space') s += ' ';
        else if (v === ',' || v === 'thinspace') s += '\u2009';
        else if (v === 'quad') s += '\u2003';
        else if (v === 'qquad') s += '\u2003\u2003';
        else if (v === 'enspace') s += '\u2002';
        else if (has(TEXT_CMDS, v)) {
          flush();
          parts.push(this.text(t, TEXT_CMDS[v] || cls));
        } else if (v === 'relax' || v === 'nobreak' || v === 'allowbreak') {
          // nothing
        } else if (v === '\\') fail('tex.misplaced', t, '`\\\\` in text', 'a formula\'s text is one line');
        else fail('tex.unknown', t, `\\${v} is not a text command Luccet knows`, 'outside \\text{…} it may be a math command; in text, write the character itself');
      }
      if (one) break;
      t = this.next();
    }
    flush();
    if (!parts.length) return mtext('');
    return parts.length === 1 ? parts[0] : el('mrow', parts);
  }

  // ---------------------------------------------------------------- definitions

  defineMacro(name, m, global, tok) {
    m.user = true;
    if (global || this.global) {
      this.table.defs.set(name, m);
      this.table.version++;
      this.defined = true;
    } else this.scopes[this.scopes.length - 1].set(name, m);
    return null;
  }

  isDefined(name) {
    return !!this.lookup(name) || symbols.has(name) || [COMMANDS, FUNCS, ACCENTS, XARROWS, FONT_CMDS, FONT_SWITCHES, TEXT_CMDS, SPACES, STYLES, CLASS_CMDS].some((o) => has(o, name));
  }

  // The command a definition names: \foo or {\foo}.
  defName(at) {
    let t = this.rawNoSpace();
    if (isCh(t, '{')) {
      const inner = this.balanced(t).filter((x) => x.t !== 'sp');
      if (inner.length !== 1 || inner[0].t !== 'cs') fail('tex.macro', t, `\\${at.v} names its macro as \`\\name\``, `write \`\\${at.v}{\\name}{…}\``);
      t = inner[0];
    }
    if (t.t !== 'cs') fail('tex.macro', t === EOF ? at : t, `\\${at.v} needs the name of the macro to define`, `write \`\\${at.v}{\\name}{…}\``);
    return t;
  }
}

// The commands with their own parsing.
const COMMANDS = {
  dfrac(t) {
    return styled(0, COMMANDS.frac.call(this, t, 1));
  },
  tfrac(t) {
    return styled(1, COMMANDS.frac.call(this, t, 2));
  },
  dbinom(t) {
    return styled(0, COMMANDS.binom.call(this, t, 1));
  },
  tbinom(t) {
    return styled(1, COMMANDS.binom.call(this, t, 2));
  },
  colon() {
    return el('mo', ':', { lspace: '0em', rspace: '0.1667em' }, 'punct');
  },
  frac(t, inner) {
    const s = this.style;
    this.style = inner || fracStyle(s);
    const num = this.arg(t, 'the numerator of \\frac');
    const den = this.arg(t, 'the denominator of \\frac');
    this.style = s;
    return el('mfrac', [num, den], null, 'inner');
  },
  cfrac(t) {
    const num = this.arg(t, 'the numerator of \\cfrac');
    const den = this.arg(t, 'the denominator of \\cfrac');
    return el('mstyle', [el('mfrac', [el('mstyle', [num], STYLE_ATTRS[0]), el('mstyle', [den], STYLE_ATTRS[0])])], STYLE_ATTRS[0], 'inner');
  },
  binom(t, inner) {
    const s = this.style;
    this.style = inner || fracStyle(s);
    const top = this.arg(t, 'the top of \\binom');
    const bottom = this.arg(t, 'the bottom of \\binom');
    this.style = s;
    return fenced('(', ')', [el('mfrac', [top, bottom], { linethickness: '0' })]);
  },
  // amsmath's general fraction, \genfrac{open}{close}{thickness}{style}{a}{b},
  // of which \frac, \dfrac, \binom and the rest are cases: an empty
  // delimiter (or .) is none, an empty thickness the default rule, an empty
  // style the current one, else 0 to 3, display to scriptscript.
  genfrac(t) {
    const delim = (what) => {
      const toks = this.argTokens(t, `\\genfrac needs its ${what} delimiter`);
      return toks.every((x) => x.t === 'sp') ? '' : this.sub(toks, () => this.delim(t));
    };
    const open = delim('opening');
    const close = delim('closing');
    const thick = this.textArg(t, '\\genfrac needs the thickness of its rule');
    const style = this.textArg(t, '\\genfrac needs its style');
    if (style && !/^[0-3]$/.test(style)) fail('tex.argument', t, `\`${style}\` is not a style`, 'a style is 0 display, 1 text, 2 script or 3 scriptscript; `{}` keeps the current one');
    const line = thick ? this.rule(t, this.unitLength(t, thick)) : null;
    const s = this.style;
    this.style = fracStyle(style ? +style : s);
    const num = this.arg(t, 'the numerator of \\genfrac');
    const den = this.arg(t, 'the denominator of \\genfrac');
    this.style = s;
    const frac = el('mfrac', [num, den], line === null ? null : { linethickness: line }, 'inner');
    const out = open || close ? fenced(open, close, [frac]) : frac;
    return style ? styled(+style, out) : out;
  },
  sqrt(t) {
    const index = this.optArg();
    const body = this.arg(t, 'the argument of \\sqrt');
    return index ? el('mroot', [body, index]) : el('msqrt', body.t === 'mrow' ? body.c : [body]);
  },
  left(t) {
    const open = this.delim(t);
    if (++this.depth > MAX_DEPTH) fail('tex.limit', t, `groups nest more than ${MAX_DEPTH} deep in this formula`, 'simplify the formula');
    this.scopes.push(new Map());
    const kids = [];
    if (open) kids.push(el('mo', open, { fence: 'true', form: 'prefix', stretchy: 'true', symmetric: 'true' }, 'open'));
    for (;;) {
      const part = finish(this.row((x) => isCs(x, 'right') || isCs(x, 'middle')), this.style);
      for (const p of part) kids.push(p);
      const end = this.next();
      if (end === EOF) fail('tex.unbalanced', t, '`\\left` without its `\\right`', 'close it with `\\right)`, or `\\right.` for no delimiter');
      const d = this.delim(end);
      if (end.v === 'middle') {
        kids.push(el('mo', d, { fence: 'true', form: 'infix', stretchy: 'true', symmetric: 'true', lspace: '0.05em', rspace: '0.05em' }, 'rel'));
        continue;
      }
      if (d) kids.push(el('mo', d, { fence: 'true', form: 'postfix', stretchy: 'true', symmetric: 'true' }, 'close'));
      break;
    }
    this.scopes.pop();
    this.depth--;
    return el('mrow', kids, null, 'inner');
  },
  right(t) {
    fail('tex.unbalanced', t, '`\\right` without a `\\left`', 'open it with `\\left(`, or `\\left.` for no delimiter');
  },
  middle(t) {
    fail('tex.misplaced', t, '`\\middle` outside `\\left` … `\\right`', 'put it between a `\\left` and its `\\right`');
  },
  not(t) {
    const n = this.nextNoSpace();
    let ch = null;
    let k = 'rel';
    if (n.t === 'ch' && /^[=<>]$/.test(n.v)) ch = n.v;
    else if (n.t === 'cs' && symbols.has(n.v)) [k, ch] = symbols.get(n.v);
    else if (n.t === 'ch' && classes.has(n.v)) (ch = n.v), (k = classes.get(n.v));
    if (!ch) {
      this.unget(n);
      return el('mpadded', [mo('⧸', 'ord')], { width: '0em' });
    }
    const c = (ch + '\u0338').normalize('NFC');
    return k === 'mi' ? el('mi', c) : mo(c, k);
  },
  operatorname(t) {
    const limits = this.star();
    const f = this.font;
    this.font = 'rm';
    const a = this.arg(t, '\\operatorname\'s name');
    this.font = f;
    const n = a.t === 'mi' ? el('mi', a.c, a.c.length > 1 ? null : { mathvariant: 'normal' }, 'op') : el('mrow', a.t === 'mrow' ? a.c : [a], null, 'op');
    n.fn = true;
    n.limits = limits;
    return n;
  },
  operatornamewithlimits(t) {
    this.unget({ t: 'ch', v: '*', at: t.at, end: t.end });
    return COMMANDS.operatorname.call(this, t);
  },
  overset(t) {
    const top = this.arg(t, 'the top of \\overset');
    const base = this.arg(t, 'the base of \\overset');
    const n = el('mover', [base, top]);
    n.k = base.k;
    return n;
  },
  underset(t) {
    const bottom = this.arg(t, 'the bottom of \\underset');
    const base = this.arg(t, 'the base of \\underset');
    const n = el('munder', [base, bottom]);
    n.k = base.k;
    return n;
  },
  stackrel(t) {
    const top = this.arg(t, 'the top of \\stackrel');
    const base = this.arg(t, 'the base of \\stackrel');
    return el('mover', [base, top], null, 'rel');
  },
  overline(t) {
    return el('mrow', [this.arg(t, 'the argument of \\overline')], { class: 't-overline' });
  },
  underline(t) {
    return el('mrow', [this.arg(t, 'the argument of \\underline')], { class: 't-underline' });
  },
  boxed(t) {
    const a = this.arg(t, 'the argument of \\boxed');
    return el('mrow', [a], { class: 't-boxed' });
  },
  fbox(t) {
    const a = this.text(t, '');
    return el('mrow', [a], { class: 't-boxed' });
  },
  cancel(t) {
    return el('mrow', [this.arg(t, 'the argument of \\cancel')], { class: 't-cancel' });
  },
  bcancel(t) {
    return el('mrow', [this.arg(t, 'the argument of \\bcancel')], { class: 't-bcancel' });
  },
  xcancel(t) {
    return el('mrow', [this.arg(t, 'the argument of \\xcancel')], { class: 't-xcancel' });
  },
  phantom(t) {
    return el('mphantom', [this.arg(t, 'the argument of \\phantom')]);
  },
  hphantom(t) {
    return el('mpadded', [el('mphantom', [this.arg(t, 'the argument of \\hphantom')])], { height: '0', depth: '0' });
  },
  vphantom(t) {
    return el('mpadded', [el('mphantom', [this.arg(t, 'the argument of \\vphantom')])], { width: '0' });
  },
  smash(t) {
    this.optText();
    return el('mpadded', [this.arg(t, 'the argument of \\smash')], { height: '0', depth: '0' });
  },
  textcolor(t) {
    const c = this.colour(t);
    const a = this.arg(t, 'the argument of \\textcolor');
    return el('mrow', [a], { mathcolor: c });
  },
  colorbox(t) {
    const c = this.colour(t);
    return el('mrow', [this.text(t, '')], { mathbackground: c, class: 't-colorbox' });
  },
  hspace(t) {
    this.star();
    return space(this.length(t));
  },
  kern(t) {
    return space(this.kernLength(t));
  },
  mkern(t) {
    return space(this.kernLength(t));
  },
  mskip(t) {
    return space(this.kernLength(t));
  },
  hskip(t) {
    return space(this.kernLength(t));
  },
  ' '() {
    return mtext('\u00a0');
  },
  dots(t) {
    // amsmath's \dots: \cdots before an operator or a relation, else \ldots.
    const p = this.nextNoSpace();
    this.unget(p);
    let k = null;
    if (p.t === 'ch') k = /[+\-*=<>]/.test(p.v) ? 'bin' : null;
    else if (p.t === 'cs' && symbols.has(p.v)) k = symbols.get(p.v)[0];
    return mo(k === 'bin' || k === 'rel' ? '⋯' : '…', 'inner');
  },
  substack(t) {
    const open = this.nextNoSpace();
    if (!isCh(open, '{')) fail('tex.argument', t, '\\substack takes its lines in braces', 'write `\\substack{i<n \\\\ j<m}`');
    const rows = this.cells(open, (x) => isCh(x, '}'), {});
    const end = this.next();
    if (!isCh(end, '}')) fail('tex.unbalanced', open, 'this `{` is never closed', 'add the `}` that closes it');
    return this.mtable(rows, { cls: 't-substack' });
  },
  begin(t) {
    const name = this.textArg(t, '\\begin needs an environment name');
    if (has(NUMBERED_ENVS, name)) fail('tex.unsupported', t, `the environment ${name} is not supported`, NUMBERED_ENVS[name] ? `use \`${NUMBERED_ENVS[name]}\`, or \`aligned\` or \`gathered\`; Luccet numbers the equation, with an id after the closing \`$$\`` : 'commutative diagrams are not part of Luccet\'s math');
    const env = has(ENVS, name) ? ENVS[name] : null;
    if (!env) fail('tex.unknown', t, `\\begin{${name}} is not an environment Luccet knows`, 'the environments are matrix, pmatrix, bmatrix, Bmatrix, vmatrix, Vmatrix, smallmatrix, cases, dcases, rcases, aligned, alignedat, split, gathered, array, and in display math align*, gather* and equation*');
    if (env.block && !this.display) fail('tex.misplaced', t, `\\begin{${name}} is for display math`, `put it in a \`$$\` block, or use ${name.startsWith('gather') ? '`gathered`' : '`aligned`'} here`);
    let spec = null;
    if (env.spec) spec = this.colSpec(t);
    if (env.arg) this.textArg(t, `\\begin{${name}} needs its number of columns`);
    if (++this.depth > MAX_DEPTH) fail('tex.limit', t, `groups nest more than ${MAX_DEPTH} deep in this formula`, 'simplify the formula');
    this.scopes.push(new Map());
    const s = this.style;
    this.style = env.display ? 0 : env.small ? 2 : 1;
    let rows;
    let body;
    if (env.group) body = finish(this.row((x) => isCs(x, 'end')), this.style);
    else rows = this.cells(t, (x) => isCs(x, 'end'), env);
    this.style = s;
    const end = this.next();
    if (!isCs(end, 'end')) fail('tex.unbalanced', t, `\\begin{${name}} is never closed`, `add \`\\end{${name}}\``);
    const closing = this.textArg(end, '\\end needs an environment name');
    if (closing !== name) fail('tex.unbalanced', end, `\\begin{${name}} ends with \\end{${closing}}`, `close it with \`\\end{${name}}\``);
    this.scopes.pop();
    this.depth--;
    if (env.group) return row(body);
    const tbl = this.mtable(rows, env, spec);
    if (!env.fence) return tbl;
    return fenced(env.fence[0], env.fence[1], [tbl]);
  },
  end(t) {
    fail('tex.unbalanced', t, '`\\end` without its `\\begin`', 'remove it, or add the `\\begin{…}` it closes');
  },
  hline(t) {
    fail('tex.misplaced', t, '`\\hline` is not at the start of a row', 'it goes at the start of a row of an `array`');
  },
  hdashline(t) {
    fail('tex.misplaced', t, '`\\hdashline` is not at the start of a row', 'it goes at the start of a row of an `array`');
  },
  cline(t) {
    fail('tex.misplaced', t, '`\\cline` is not at the start of a row', 'it goes at the start of a row of an `array`, as `\\cline{2-3}`');
  },
  multicolumn(t) {
    fail('tex.misplaced', t, '`\\multicolumn` is not first in a cell', 'it starts a cell of an `array` or a matrix: `\\multicolumn{2}{c}{…} & …`');
  },
  '\\'(t) {
    fail('tex.misplaced', t, '`\\\\` outside an environment', this.display ? 'to break the formula into lines, put them in `\\begin{gathered}` … `\\end{gathered}` (or `aligned`)' : 'an inline formula is one line; break it in display math');
  },
  limits(t) {
    fail('tex.misplaced', t, `\\${t.v} follows something that is not an operator`, 'it goes right after an operator such as `\\sum` or `\\int`');
  },
  // Definitions.
  global(t) {
    const n = this.rawNoSpace();
    if (!(n.t === 'cs' && (n.v === 'def' || n.v === 'let' || n.v === 'gdef'))) fail('tex.macro', t, '\\global goes before \\def or \\let', 'write `\\global\\def\\name{…}`, or `\\gdef`');
    return COMMANDS[n.v].call(this, n, true);
  },
  def(t, global) {
    const name = this.rawNoSpace();
    if (name.t !== 'cs') fail('tex.macro', name === EOF ? t : name, `\\${t.v} needs the name of the macro to define`, `write \`\\${t.v}\\name{…}\``);
    let n = 0;
    for (;;) {
      const p = this.raw();
      if (isCh(p, '{')) {
        const body = params(this.balanced(p), n, name);
        return this.defineMacro(name.v, { n, opt: null, body }, global || t.v === 'gdef', t);
      }
      if (isCh(p, '#')) {
        const d = this.raw();
        if (d.t === 'ch' && +d.v === n + 1) {
          n++;
          continue;
        }
      }
      if (p === EOF) fail('tex.macro', t, `\\${t.v}\\${name.v} has no body`, `write \`\\${t.v}\\${name.v}{…}\``);
      fail('tex.unsupported', p, `\\${t.v}\\${name.v}'s parameters are not #1, #2 … in order`, 'Luccet reads plain parameters, #1#2…, and no delimited ones');
    }
  },
  gdef(t) {
    return COMMANDS.def.call(this, t, true);
  },
  newcommand(t) {
    const star = this.star();
    void star;
    const name = this.defName(t);
    const defined = this.isDefined(name.v);
    if (t.v === 'newcommand' && defined) fail('tex.macro', name, `\\${name.v} is already defined`, `use \\renewcommand to redefine it`);
    if (t.v === 'renewcommand' && !defined) fail('tex.macro', name, `\\${name.v} is not defined, so there is nothing to renew`, 'use \\newcommand');
    let n = 0;
    let opt = null;
    const count = this.optText();
    if (count !== null) {
      if (!/^[0-9]$/.test(count)) fail('tex.macro', name, `the number of parameters, [${count}], is not a digit`, 'write `[2]` for two parameters');
      n = +count;
      const p = this.peekNoSpaceRaw();
      if (isCh(p, '[')) opt = this.bracketed(this.rawNoSpace());
    }
    const open = this.rawNoSpace();
    if (!isCh(open, '{')) fail('tex.macro', open === EOF ? t : open, `\\${t.v}{\\${name.v}} needs its body in braces`, `write \`\\${t.v}{\\${name.v}}{…}\``);
    const body = params(this.balanced(open), n, name);
    if (t.v === 'providecommand' && defined) return null;
    return this.defineMacro(name.v, { n, opt, body }, false, t);
  },
  renewcommand(t) {
    return COMMANDS.newcommand.call(this, t);
  },
  providecommand(t) {
    return COMMANDS.newcommand.call(this, t);
  },
  DeclareMathOperator(t) {
    const limits = this.star();
    const name = this.defName(t);
    const open = this.rawNoSpace();
    if (!isCh(open, '{')) fail('tex.macro', t, '\\DeclareMathOperator needs the operator\'s text in braces', `write \`\\DeclareMathOperator{\\${name.v}}{${name.v}}\``);
    const text = this.balanced(open);
    const body = [{ t: 'cs', v: 'operatorname', at: t.at, end: t.end, prim: true }];
    if (limits) body.push({ t: 'ch', v: '*', at: t.at, end: t.end });
    body.push({ t: 'ch', v: '{', at: t.at, end: t.end }, ...text, { t: 'ch', v: '}', at: t.at, end: t.end });
    return this.defineMacro(name.v, { n: 0, opt: null, body }, false, t);
  },
  let(t, global) {
    const name = this.rawNoSpace();
    if (name.t !== 'cs') fail('tex.macro', name === EOF ? t : name, '\\let needs the name of the macro to define', 'write `\\let\\new\\old`');
    let target = this.rawNoSpace();
    if (isCh(target, '=')) target = this.raw();
    if (target.t === 'sp') target = this.raw();
    if (target === EOF) fail('tex.macro', t, `\\let\\${name.v} needs what it stands for`, `write \`\\let\\${name.v}\\old\``);
    let m;
    if (target.t === 'cs') {
      const user = this.lookup(target.v, target.prim);
      m = user ? Object.assign({}, user) : { n: 0, opt: null, alias: target.v };
    } else m = { n: 0, opt: null, body: [target] };
    return this.defineMacro(name.v, m, global, t);
  },
};
// An infix fraction read as an atom, as an argument (x^\over) is: a row
// takes it before then.
for (const n of Object.keys(INFIX))
  COMMANDS[n] = function (t) {
    fail('tex.misplaced', t, `\\${t.v} cannot stand here`, `\\${t.v} goes between the two parts of a group: \`{a \\${t.v}${t.v === 'above' ? ' 1pt' : ''} b}\``);
  };
COMMANDS.nolimits = COMMANDS.limits;
for (const o of [COMMANDS, ENVS, FUNCS, ACCENTS, TEXT_ACCENTS, XARROWS, FONT_CMDS, FONT_SWITCHES, TEXT_CMDS, STYLES, CLASS_CMDS, SPACES, BIG, UNSUPPORTED, NUMBERED_ENVS, INFIX, BUILTIN, PAD]) Object.setPrototypeOf(o, null);

// kid in an <mstyle> of style s, keeping its class.
function styled(s, kid) {
  const n = el('mstyle', [kid], STYLE_ATTRS[s], kid.k);
  return n;
}

Object.assign(Parser.prototype, {
  kernLength(at) {
    const toks = [];
    for (let p = this.peekRaw(); p.t === 'ch' && /[-.0-9a-z]/.test(p.v); p = this.peekRaw()) toks.push(this.raw());
    if (!toks.length) {
      const s = this.textArg(at, `\\${at.v} needs a length`);
      return this.unitLength(at, s);
    }
    return this.unitLength(at, toks.map((x) => x.v).join(''));
  },
  unitLength(at, s) {
    const m = /^(-?(?:\d+\.?\d*|\.\d+))\s*([a-z]{2})$/.exec(s.trim());
    if (!m || !UNITS[m[2]]) fail('tex.argument', at, `\`${s}\` is not a length`, 'write a number and a unit: `1em`, `3pt`, `2mu`');
    return `${+(+m[1] * UNITS[m[2]]).toFixed(4)}em`;
  },
  // A fraction's rule, from a length in em: its linethickness, 0 for none.
  rule(at, len) {
    if (len.startsWith('-')) fail('tex.argument', at, `\\${at.v}'s rule is thinner than nothing`, 'give a thickness of 0 or more: `0pt` for no rule, `1pt`');
    return len === '0em' ? '0' : len;
  },

  // An array's column spec: [{align, line}] with line: a | before the column;
  // spec.end: a | after the last.
  colSpec(at) {
    const s = this.textArg(at, '\\begin{array} needs its columns, as `{lcr}`');
    const cols = [];
    let line = false;
    for (const c of s.replace(/\s+/g, '')) {
      if (c === '|') line = true;
      else if (c === 'l' || c === 'c' || c === 'r') cols.push({ align: c, line }), (line = false);
      else fail('tex.argument', at, `the column spec {${s}} has \`${c}\`, which Luccet does not read`, 'the columns are l, c and r, with | between them for a line');
    }
    cols.end = line;
    return cols;
  },

  // The rows of an environment, up to stop: [{cells: [[elements]], line,
  // clines, multi, space}]. A row's start may draw lines above it: \hline
  // (line: 'solid'), \hdashline ('dashed') and \cline{i-j}, over columns i
  // to j (clines: [[first, last]], from 0). A cell may start with
  // \multicolumn (multi[k]: what spanCell() reads).
  cells(at, stop, env) {
    const rows = [];
    const fresh = () => ({ cells: [], line: null, clines: null, multi: null, space: null });
    let cur = fresh();
    const cellStop = (x) => isCh(x, '&') || isCs(x, '\\') || isCs(x, 'cr') || isCs(x, 'newline') || stop(x);
    for (;;) {
      // Lines at the start of a row.
      if (!cur.cells.length) {
        for (;;) {
          const p = this.nextNoSpace();
          if (isCs(p, 'hline')) cur.line = 'solid';
          else if (isCs(p, 'hdashline')) cur.line = cur.line || 'dashed';
          else if (isCs(p, 'cline')) (cur.clines || (cur.clines = [])).push(this.clineRange(p));
          else {
            this.unget(p);
            break;
          }
        }
      }
      this.scopes.push(new Map());
      const f = this.font;
      let kids = [];
      const first = this.nextNoSpace();
      if (isCs(first, 'multicolumn')) {
        if (env.align) fail('tex.misplaced', first, '`\\multicolumn` in an aligned environment', 'its cells pair at `&`; for a cell across columns, use an `array`');
        const [m, content] = this.spanCell(first);
        (cur.multi || (cur.multi = []))[cur.cells.length] = m;
        kids.push(content);
      } else this.unget(first);
      for (const k of this.row(cellStop)) kids.push(k);
      this.font = f;
      this.scopes.pop();
      // An aligned environment's right-hand cells start after a relation's
      // left side: an empty atom keeps the relation's space before it.
      if (env.align && cur.cells.length % 2 === 1 && kids.length) kids = [el('mrow', []), ...kids];
      cur.cells.push(finish(kids, this.style));
      const t = this.next();
      if (isCh(t, '&')) continue;
      if (isCs(t, '\\') || isCs(t, 'cr') || isCs(t, 'newline')) {
        const sp = this.optText();
        if (sp) cur.space = this.unitLength(t, sp);
        rows.push(cur);
        cur = fresh();
        continue;
      }
      this.unget(t);
      break;
    }
    // A last row with nothing in it (after a final \\) is no row; its
    // lines are under the table.
    if (cur.cells.length === 1 && !cur.cells[0].length && rows.length) {
      const last = rows[rows.length - 1];
      if (cur.line) last.under = cur.line;
      if (cur.clines) last.clinesUnder = cur.clines;
    } else rows.push(cur);
    return rows;
  },

  // \cline's columns, {i-j} counted from 1: [i - 1, j - 1].
  clineRange(at) {
    const s = this.textArg(at, '\\cline needs its columns, as `{2-3}`');
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(s);
    if (!m || +m[1] < 1 || +m[2] < +m[1]) fail('tex.argument', at, `\`${s}\` is not a range of columns`, 'give the first and the last column, counted from 1: `\\cline{2-3}`');
    return [+m[1] - 1, +m[2] - 1];
  },

  // \multicolumn{n}{spec}{content}, first in a cell: [{span, align, before,
  // after}, content]. Its spec is one column, l, c or r, with a | before or
  // after it for a line on that side (|| is one, as in colSpec). A span past
  // 1000 is 1000, as the browsers take it.
  spanCell(t) {
    const n = this.textArg(t, '\\multicolumn needs the number of columns it spans');
    if (!/^\d+$/.test(n) || +n < 1) fail('tex.argument', t, `\`${n}\` is not a number of columns`, 'count the columns the cell spans: `\\multicolumn{2}{c}{…}`');
    const s = this.textArg(t, '\\multicolumn needs its column, as `{c}`');
    const m = /^(\|*)([lcr])(\|*)$/.exec(s.replace(/\s+/g, ''));
    if (!m) fail('tex.argument', t, `the column spec {${s}} is not one column`, 'give one column, l, c or r, with a | before or after it for a line: `{c|}`');
    const content = this.arg(t, 'the content of \\multicolumn');
    return [{ span: Math.min(+n, 1000), align: m[2], before: !!m[1], after: !!m[3] }, content];
  },

  mtable(rows, env, spec) {
    const trs = [];
    // Whether lines over the column ranges reach columns a to b.
    const over = (ranges, a, b) => !!ranges && ranges.some(([x, y]) => x <= b && y >= a);
    rows.forEach((r) => {
      // col: the column a cell starts at, after the ones a \multicolumn
      // spans. As in LaTeX, a line between two columns is the left one's:
      // a \multicolumn draws its own instead of its columns', the line
      // before it too when it is first in its row.
      let col = 0;
      let multiBefore = false;
      const tds = r.cells.map((c, j) => {
        const m = r.multi && r.multi[j];
        const span = m ? m.span : 1;
        const own = spec && spec[col];
        const cls = [];
        // A \multicolumn's alignment is its own, so it is said even when
        // it is centred, the default: cases' columns are left-aligned.
        const align = m ? m.align : own && own.align;
        if (align === 'l') cls.push('t-left');
        if (align === 'c' && m) cls.push('t-center');
        if (align === 'r') cls.push('t-right');
        if ((m && m.before) || (own && own.line && !multiBefore && !(m && col === 0))) cls.push('t-vline');
        if (m ? m.after : spec && col === spec.length - 1 && spec.end) cls.push('t-vline-end');
        if (over(r.clines, col, col + span - 1)) cls.push('t-cline');
        if (over(r.clinesUnder, col, col + span - 1)) cls.push('t-cline-end');
        const kids = c.slice();
        if (j === 0 && r.space) kids.push(el('mspace', [], { depth: r.space }));
        const a = {};
        if (span > 1) a.columnspan = String(span);
        if (cls.length) a.class = cls.join(' ');
        col += span;
        multiBefore = !!m;
        return el('mtd', kids, Object.keys(a).length ? a : null);
      });
      const cls = [];
      if (r.line) cls.push(r.line === 'dashed' ? 't-hdashline' : 't-hline');
      if (r.under) cls.push(r.under === 'dashed' ? 't-hdashline-end' : 't-hline-end');
      trs.push(el('mtr', tds, cls.length ? { class: cls.join(' ') } : null));
    });
    const a = {};
    if (env.cls) a.class = env.cls;
    if (env.display) a.displaystyle = 'true';
    const tbl = el('mtable', trs, Object.keys(a).length ? a : null, 'inner');
    return env.small ? el('mstyle', [tbl], { scriptlevel: '1' }, 'inner') : tbl;
  },
});

// A row's spacing: TeX's that the operator dictionary does not give.
const THIN = '0.1667em';
function finish(kids, style) {
  if (!kids.length) return kids;
  const script = style >= 2;
  // Merged letters under \mathrm and the like: one <mi>.
  const merged = [];
  for (const n of kids) {
    const p = merged[merged.length - 1];
    if (n.m && p && p.m === n.m && n.t === 'mi' && p.t === 'mi') {
      p.c += n.c;
      p.a = null; // a name of several letters is upright already
    } else merged.push(n.m ? Object.assign({}, n) : n);
  }
  kids = merged;
  // A binary operator with no left operand, or before a relation, a closing
  // bracket or punctuation, is ordinary (TeX's rules 5 and 6).
  for (let i = 0; i < kids.length; i++) {
    const n = kids[i];
    if (n.k !== 'bin') continue;
    const p = i ? kids[i - 1].k : null;
    const x = i + 1 < kids.length ? kids[i + 1].k : null;
    if (!p || p === 'bin' || p === 'op' || p === 'rel' || p === 'open' || p === 'punct' || x === null || x === 'rel' || x === 'close' || x === 'punct') {
      n.k = 'ord';
      if (n.pad) n.pad = null;
      else setSpace(n, '0em', '0em');
    }
  }
  const out = [];
  for (let i = 0; i < kids.length; i++) {
    const n = kids[i];
    const p = i ? kids[i - 1] : null;
    const x = i + 1 < kids.length ? kids[i + 1] : null;
    // Two relations in a row: no space between them (:=). In a script, no
    // space around a relation, an operator or punctuation (TeX's table).
    if (script && (n.k === 'rel' || n.k === 'bin' || n.k === 'punct')) {
      if (n.pad) n.pad = null;
      else setSpace(n, '0em', '0em');
    } else if (n.k === 'rel' && x && x.k === 'rel') setSpace(n, null, '0em'), setSpace(x, '0em', null);
    // Thin spaces: a function name and what follows; fractions and \left…\right
    // and their neighbours (not in scripts).
    if (p && thin(p, n, script)) out.push(space(THIN));
    if (n.pad) out.push(space(n.pad), n, space(n.pad));
    else out.push(n);
  }
  // No space before the first atom of a row or after the last, as in TeX.
  const first = out[0];
  const last = out[out.length - 1];
  if (first.k === 'rel' || first.k === 'punct' || first.k === 'op') setSpace(first, '0em', null);
  if (last.k === 'rel' || last.k === 'punct' || last.k === 'op') setSpace(last, null, '0em');
  return out;
}
// Does TeX put a thin space between atoms a and b that MathML will not?
function thin(a, b, script) {
  const ak = a.k;
  const bk = b.k;
  const selfA = a.t === 'mo' || (core(a) && !a.fn); // spaced by the dictionary
  const selfB = b.t === 'mo' || (core(b) && !b.fn);
  if (a.fn && (bk === 'ord' || bk === 'inner' || (bk === 'op' && !selfB))) return true;
  if (b.fn && (ak === 'ord' || ak === 'close' || ak === 'inner' || (ak === 'op' && !selfA))) return true;
  if (script) return false;
  if (ak === 'inner') return bk === 'ord' || bk === 'inner' || bk === 'open' || bk === 'punct';
  if (bk === 'inner') return ak === 'ord' || ak === 'close';
  return false;
}

// A bracketed row: \left…\right's stretchy fences around kids.
function fenced(open, close, kids) {
  const out = [];
  if (open) out.push(el('mo', open, { fence: 'true', form: 'prefix', stretchy: 'true', symmetric: 'true' }, 'open'));
  for (const k of kids) out.push(k);
  if (close) out.push(el('mo', close, { fence: 'true', form: 'postfix', stretchy: 'true', symmetric: 'true' }, 'close'));
  return el('mrow', out, null, 'inner');
}

// Text at the edge of an <mtext> is a no-break space: the browser drops a
// plain one there.
const edge = (s) => s.replace(/^ /, '\u00a0').replace(/ $/, '\u00a0');

const shown = (t) => (t.t === 'cs' ? `\\${t.v}` : t.v);

// Words people write for a symbol's command.
const WORDS = { infinity: 'infty', union: 'cup', intersection: 'cap', intersect: 'cap', integral: 'int', degree: 'circ', degrees: 'circ', and: 'land', or: 'lor', grad: 'nabla', root: 'sqrt', fraction: 'frac', arrow: 'to' };
Object.setPrototypeOf(WORDS, null);

// The known command nearest a name, for tex.unknown's hint.
function nearest(name, p) {
  if (has(WORDS, name)) return WORDS[name];
  let best = null;
  let bestD = name.length > 4 ? 3 : 2;
  const check = (c) => {
    if (Math.abs(c.length - name.length) >= bestD) return;
    const d = distance(name, c, bestD);
    if (d < bestD) (bestD = d), (best = c);
  };
  for (const c of symbols.keys()) check(c);
  for (const c of Object.keys(COMMANDS)) check(c);
  for (const c of Object.keys(FUNCS)) check(c);
  for (const c of Object.keys(ACCENTS)) check(c);
  for (const c of Object.keys(FONT_CMDS)) check(c);
  for (const c of Object.keys(TEXT_CMDS)) check(c);
  for (const c of Object.keys(BUILTIN)) check(c);
  for (const c of p.table.defs.keys()) check(c);
  return best;
}
// The edit distance with transpositions (\alpah is one step from \alpha),
// giving up at max.
function distance(a, b, max) {
  let before = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (before && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], before[j - 2] + 1);
      if (cur[j] < low) low = cur[j];
    }
    if (low >= max) return max;
    before = prev;
    prev = cur;
  }
  return prev[b.length];
}

// ---------------------------------------------------------------- writing

const ESC = /[&<>"]/g;
const escChar = (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;');
const esc = (s) => s.replace(ESC, escChar);

function write(n) {
  let s = `<${n.t}`;
  if (n.a) for (const k of Object.keys(n.a)) s += ` ${k}="${esc(String(n.a[k]))}"`;
  s += '>';
  if (typeof n.c === 'string') s += esc(n.c);
  else for (const c of n.c) s += write(c);
  return `${s}</${n.t}>`;
}

// ---------------------------------------------------------------- the API

// The results for a table with no macros, by display and TeX: notes repeat
// formulas, and an editor renders the whole note again on every change. One
// that drew on the table's reserve is not kept: it depends on the formulas
// before it. Results are shared, so callers must not change them.
const memo = new Map();
const MEMO_MAX = 5000;

function render(tex, opts) {
  const display = !!(opts && opts.display);
  const macros = (opts && opts.macros) || table(null, 0);
  const plain = macros.defs.size === 0;
  const key = (display ? 'D' : 'T') + tex;
  if (plain) {
    const hit = memo.get(key);
    if (hit) return hit;
  }
  let p = null;
  let r;
  try {
    p = new Parser(tex, macros, display, false);
    const kids = top(p);
    r = { mathml: `<math${display ? ' display="block"' : ''}>${kids.map(write).join('')}</math>`, defined: p.defined };
  } catch (e) {
    if (!e || !e.tex) throw e;
    r = { error: { code: e.code, at: e.at, end: e.end, message: e.message, hint: e.hint }, defined: !!(p && p.defined) };
  }
  if (plain && !r.defined && !(p && p.drawn)) {
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(key, r);
  }
  return r;
}

// A whole formula: in display math, lines broken with \\ are gathered.
function top(p) {
  const lineBreak = (x) => p.display && (isCs(x, '\\') || isCs(x, 'newline') || isCs(x, 'cr'));
  const lines = [finish(p.row(lineBreak), p.style)];
  for (;;) {
    const t = p.next();
    if (t === EOF) break;
    if (lineBreak(t)) {
      const sp = p.optText();
      void sp;
      lines.push(finish(p.row(lineBreak), p.style));
      continue;
    }
    break;
  }
  if (lines.length === 1) return lines[0];
  if (!lines[lines.length - 1].length) lines.pop();
  return [el('mtable', lines.map((l) => el('mtr', [el('mtd', l)])), { class: 't-gather', displaystyle: 'true' })];
}

// A :::macros body: its definitions are global; anything else is ignored.
function define(macros, tex) {
  try {
    top(new Parser(tex, macros, false, true));
    return null;
  } catch (e) {
    if (!e || !e.tex) throw e;
    return { code: e.code, at: e.at, end: e.end, message: e.message, hint: e.hint };
  }
}

module.exports = { render, table, define, copy };
  };
  // ---- src/transform.js
  defs['transform'] = function (module, exports, require) {
// The transforms: the semantics of a note, computed in place on its parse
// AST. They are pure (no DOM) and identical under node and in browsers.
// Nothing recurses, so a deep tree cannot overflow the stack: `figures` and
// `tables` walk the blocks, and one walk (index) collects what the others
// read, so the pipeline stays linear in the note. Their diagnostics go to
// root.data.luccet.diagnostics.
//
//   run(ast, opts) -> ast         opts: {schema, head, lang}
//   register(name, fn, {before | after}) -> unregister
//     fn(ast, ctx), ctx = {schema, opts, lang, report(code, at, message, hint, severity)},
//     `at` being a node or a position
//   names() -> the order
//
// The contract with src/emit.js, which reads nothing else from the schema or
// the source (in full: docs/api.html#transformed-ast). Under data.luccet:
//   named elements  tag; slot (the title element); text (the label); end; cols
//   toc leaves      toc: [{depth, id, children}]
//   fences          lines, start, hl (displayed line numbers), hlText;
//                   slot and text when titled (a listing)
//   display math    text, the equation number "(1)"
//   math            mathml, the formula as MathML; texError when it has none
//                   (math: 'tex' writes the TeX for every formula)
//   refs            resolved; a resolved ref's children are its text
//   footnote refs   resolved, number, id, target
//   footnote defs   id, backref; dropped when a duplicate
//   root            footnotes: definition identifiers in output order
// `attributes` ends as exactly what the element gets besides luccet's own
// classes and data-t. The tree changes too: an image paragraph may become a
// `figure` container, and a schema's titleDefault a label paragraph.
// Written for other readers (the runtime, the command line, the language
// server): root ids, meta and transformed; counter and number; raw, depth
// and implicit; a fragment link's resolved.

const { SEVERITY, sortDiagnostics } = require('./diag');
const { isReservedName, put } = require('./scan'); // put: `__proto__` is an ordinary attribute name
const S = require('./schema');
const tex = require('./tex');

const IDENT_FULL = /^[\p{L}_][\p{L}\p{M}\p{N}_-]*$/u; // a whole id that @ can reach
const ORIGIN = { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } };
const EMPTY = Object.freeze({});
const SEV = Object.assign(Object.create(null), SEVERITY); // a lookup that needs no own-property check
// Nodes that hold blocks: the only places a block-level node can be.
const BLOCKS = new Set(['root', 'containerDirective', 'cell', 'blockquote', 'list', 'listItem', 'footnoteDefinition']);

const luccet = (n) => {
  const d = n.data || (n.data = {});
  return d.luccet || (d.luccet = {});
};
const peek = (n) => (n.data && n.data.luccet) || EMPTY;
// Gives a node the fields of `o`: as its data.luccet when it has none, which
// builds it in one go, else copied in.
const set = (n, o) => {
  if (!n.data) n.data = { luccet: o };
  else if (!n.data.luccet) n.data.luccet = o;
  else Object.assign(n.data.luccet, o);
};
const isNamed = (n) => n.type === 'containerDirective' || n.type === 'leafDirective' || n.type === 'textDirective';
const isCore = (n) => n.type === 'containerDirective' && S.CORE.has(n.name); // meta, macros, script …: own output
const dropped = (n) => n.type === 'footnoteDefinition' && peek(n).dropped === true;
const titled = (n) => Array.isArray(peek(n).title) && peek(n).title.length > 0; // a titled fence, a listing; `[]` is no title
const isLabel = (n) => !!n && n.type === 'paragraph' && !!n.data && n.data.directiveLabel === true;
const specOf = (n, ctx) => (isNamed(n) && !isCore(n) && !isReservedName(n.name) ? S.entry(ctx.schema, S.LEVEL[n.type], n.name) : null);
// The k characters at the start of position p, on its line.
const prefix = (p, k) => ({ start: p.start, end: { line: p.start.line, column: p.start.column + k, offset: p.start.offset + k } });
// A footnote definition's `[^label]:`.
const marker = (d) => prefix(d.position || ORIGIN, String(d.label).length + 4);

// A node's children; a titled fence's title is inline content like any other.
const kidsOf = (n) => n.children || (n.type === 'code' ? peek(n).title : undefined);

// Pre-order, in document order, without recursion. enter(node, parent)
// returns false to skip the children; leave(node) runs after them.
function walk(root, enter, leave) {
  if (enter(root, null) === false) return;
  const ns = [root];
  const is = [0];
  while (ns.length) {
    const k = ns.length - 1;
    const n = ns[k];
    const kids = kidsOf(n);
    const i = is[k]++;
    if (!kids || i >= kids.length) {
      ns.pop();
      is.pop();
      if (leave) leave(n);
      continue;
    }
    const c = kids[i];
    if (c && typeof c === 'object' && enter(c, n) !== false) ns.push(c), is.push(0);
  }
}

// What the model transforms read, collected by one walk into one list per
// reader, each in document order (pre-order, so an element comes before what
// it holds): `attrs` (attributes, named elements, fences), `ids` (attributes,
// headings, footnote nodes), `nums` (named elements, fences, display math,
// headings), `refs` (references, fragment links), `fns` (footnote nodes),
// `heads` (headings, leaves), `math` (formulas, inline and display),
// `macros` (:::macros blocks) and `html` (raw HTML). `inDef` maps a node inside a footnote
// definition to it, as a dropped definition's content counts for nothing.
// Rebuilt after a custom transform, which may have changed the tree.
function index(ast, ctx) {
  if (ctx.idx) return ctx.idx;
  const x = { attrs: [], ids: [], nums: [], refs: [], fns: [], heads: [], math: [], macros: [], html: [], inDef: new Map() };
  const ks = [];
  const is = [];
  const ds = [];
  let kids = ast.children || [];
  let i = 0;
  let def = null;
  for (;;) {
    if (i >= kids.length) {
      if (!ks.length) break;
      (kids = ks.pop()), (i = is.pop()), (def = ds.pop());
      continue;
    }
    const n = kids[i++];
    if (!n || typeof n !== 'object') continue;
    const type = n.type;
    if (type === 'text') continue; // the most common node: no attributes, no children
    const named = type === 'containerDirective' || type === 'leafDirective' || type === 'textDirective';
    const has = n.attributes !== undefined;
    const fn = type === 'footnoteDefinition' || type === 'footnoteReference';
    let k = 0;
    if (has || named || type === 'code') k = x.attrs.push(n);
    if (has || type === 'heading') k = x.ids.push(n); // footnote ids come from `fns`, merged by offset
    if (named || type === 'code' || type === 'math' || type === 'heading') k = x.nums.push(n);
    if (type === 'ref' || (type === 'link' && typeof n.url === 'string' && n.url[0] === '#')) k = x.refs.push(n);
    if (fn) k = x.fns.push(n);
    if (type === 'heading' || type === 'leafDirective') k = x.heads.push(n);
    if (type === 'html') k = x.html.push(n);
    if (type === 'inlineMath' || (type === 'math' && !peek(n).unclosed)) x.math.push(n);
    else if (named && n.name === 'macros' && typeof n.value === 'string') x.macros.push(n);
    if (k && def) x.inDef.set(n, def);
    const c = n.children || (type === 'code' ? peek(n).title : undefined);
    if (c && c.length) {
      ks.push(kids), is.push(i), ds.push(def);
      (kids = c), (i = 0);
      if (type === 'footnoteDefinition') def = n;
    }
  }
  return (ctx.idx = x);
}
// A dropped definition, or a node inside one.
const dead = (n, inDef) => dropped(n) || (inDef.size > 0 && inDef.has(n) && dropped(inDef.get(n)));
const empty = (o) => {
  for (const _ in o) return false;
  return true;
};

// ---------------------------------------------------------------- context

// What the preserved head sets: its <title> and <html lang>.
function headInfo(h) {
  const s = String(h || '');
  const out = {};
  const t = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(s);
  if (t) out.title = t[1].trim();
  const html = /<html\b[^>]*>/i.exec(s);
  const m = html && /\slang\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(html[0]);
  if (m) out.lang = [m[1], m[2], m[3]].find((x) => x !== undefined);
  return out;
}

function context(ast, opts) {
  const list = ast.data.luccet.diagnostics;
  const head = headInfo(opts.head);
  const meta = ast.data.luccet.meta;
  return {
    schema: opts.schema || S.schema,
    opts,
    head,
    // The label language: the caller's, then `:::meta`, then <html lang>;
    // recorded on the tree for the emitter's own words (its ARIA labels).
    lang: (ast.data.luccet.lang = String(opts.lang || (meta && meta.lang) || head.lang || '')),
    reg: null, // the id registry, once the ids transform has run
    report(code, at, message, hint, severity) {
      const position = !at ? ORIGIN : at.position || (at.start && at.start.line !== undefined ? at : ORIGIN);
      const sev = SEV[code] || severity || 'warning';
      const d = hint ? { code, severity: sev, message, position, hint } : { code, severity: sev, message, position }; // one shape each, no growth
      list.push(d);
      return d;
    },
  };
}

// ---------------------------------------------------------------- figures

// The element a named node resolves to, silently: what `figures` and
// `tables` need before `attributes` resolves it with its diagnostics.
const tagOf = (n, ctx) => S.resolve(n, n.attributes ? n.attributes.tag : undefined, ctx.schema, null).tag;

// An implicit figure: a paragraph whose only content is one image, with an id
// on the image or on its attribute line, and with no ancestor whose tag is
// `figure`, becomes the node `:::figure[bracket text]{#id}` would be.
function figures(ast, ctx) {
  let inside = 0;
  const marks = [];
  walk(
    ast,
    (n) => {
      if (!BLOCKS.has(n.type)) return false;
      const fig = n.type === 'containerDirective' && tagOf(n, ctx) === 'figure';
      marks.push(fig);
      if (fig) inside++;
      const kids = n.children;
      if (!inside && kids) for (let i = 0; i < kids.length; i++) if (implicit(kids[i])) kids[i] = toFigure(kids[i]);
    },
    () => {
      if (marks.pop()) inside--;
    },
  );
}

function implicit(p) {
  if (p.type !== 'paragraph' || isLabel(p) || peek(p).junk) return false;
  const k = p.children;
  if (!k || k.length !== 1 || k[0].type !== 'image') return false;
  return (!!k[0].attributes && k[0].attributes.id !== undefined) || (!!p.attributes && p.attributes.id !== undefined);
}

// The figure takes the image's #id (which wins, as an opener's id wins over
// its attribute line's) and the paragraph's attributes; the image keeps the
// rest, and its alt is `alt=` or empty, so the caption is read once.
function toFigure(p) {
  const img = p.children[0];
  const ia = img.attributes || {};
  const pa = p.attributes || {};
  const it = peek(img);
  const pt = peek(p);
  const byImage = ia.id !== undefined;
  const attrs = {};
  const id = byImage ? ia.id : pa.id;
  if (id !== undefined) attrs.id = id;
  if (pa.class) attrs.class = pa.class;
  for (const k in pa) if (k !== 'id' && k !== 'class') put(attrs, k, pa[k]);
  const t = { implicit: true, namePosition: img.position };
  const idPosition = byImage ? it.idPosition : pt.idPosition;
  if (idPosition) t.idPosition = idPosition;
  if (pt.tagPosition) t.tagPosition = pt.tagPosition;
  for (const k of ['refPosition', 'rawPosition', 'colsPosition']) if (pt[k]) t[k] = pt[k]; // the attribute line's keys go with it
  const caption = it.caption || [];
  delete ia.id;
  if (img.attributes && !Object.keys(ia).length) delete img.attributes;
  img.alt = '';
  if (img.data && img.data.luccet) {
    delete img.data.luccet.idPosition;
    delete img.data.luccet.caption;
    if (!Object.keys(img.data.luccet).length) delete img.data;
  }
  delete p.attributes;
  delete p.data;
  const figure = { type: 'containerDirective', name: 'figure' };
  if (Object.keys(attrs).length) figure.attributes = attrs;
  figure.children = [{ type: 'paragraph', data: { directiveLabel: true }, children: caption, position: img.position }, p];
  figure.position = p.position;
  figure.data = { luccet: t };
  p.position = img.position;
  return figure;
}

// ---------------------------------------------------------------- tables

// The table merge: a container whose element is `table` merges with
// its body when the body is exactly one pipe table. Otherwise it gets
// table.body here, and `attributes` makes it a `div` that keeps its label and
// counter.
function tables(ast, ctx) {
  walk(ast, (n) => {
    if (!BLOCKS.has(n.type)) return false;
    if (n.type !== 'containerDirective' || tagOf(n, ctx) !== 'table') return;
    const t = soleTable(n);
    if (t) merge(n, t, ctx);
    else
      ctx.report(
        'table.body',
        S.namePosition(n),
        `\`:::${n.name}\` becomes a <table> only when its body is exactly one pipe table; this one is a div`,
        'put one `| … |` table in the block, or use another name',
      );
  });
}

function soleTable(n) {
  let one = null;
  for (const c of n.children || []) {
    if (isLabel(c)) continue;
    if (one || c.type !== 'table') return null;
    one = c;
  }
  return one;
}

// The attributes combine and the container's win: its id beats the table's,
// and classes accumulate with the container's last. The table's own `tag=`,
// `raw` and `ref=` are not the container's, so they apply to nothing
// (tag.not-allowed, attr.malformed); its `cols=` sets the container's grid.
function merge(n, tbl, ctx) {
  const T = tbl.attributes;
  if (!T) return;
  if ('tag' in T) tagElsewhere(tbl, ctx);
  if ('raw' in T) misplaced(tbl, 'raw', ctx);
  if ('ref' in T) misplaced(tbl, 'ref', ctx);
  const C = n.attributes || {};
  const tt = peek(tbl);
  const m = {};
  const id = C.id !== undefined ? C.id : T.id;
  if (id !== undefined) m.id = id;
  const cls = [T.class, C.class].filter(Boolean).join(' ');
  if (cls) m.class = cls;
  for (const k in T) if (k !== 'id' && k !== 'class' && k !== 'tag' && k !== 'raw' && k !== 'ref') put(m, k, T[k]);
  for (const k in C) if (k !== 'id' && k !== 'class') put(m, k, C[k]);
  n.attributes = m;
  if (C.id === undefined && T.id !== undefined && tt.idPosition) luccet(n).idPosition = tt.idPosition;
  delete tbl.attributes;
  if (tt !== EMPTY) delete tt.idPosition, delete tt.tagPosition, delete tt.refPosition, delete tt.rawPosition, delete tt.colsPosition;
}

// ---------------------------------------------------------------- attributes

// Takes the reserved keys (tag, raw, cols, ref, and a fence's lines, start,
// hl) out of `attributes` into data.luccet, reporting those that do not apply;
// resolves each named element (tag, schema defaults, title slot, void
// content); and turns `cols` into a grid.
function attributes(ast, ctx) {
  const code = S.entry(ctx.schema, 'block', 'code');
  for (const n of index(ast, ctx).attrs) {
    const a = n.attributes;
    let want, cols;
    if (a) {
      if ('tag' in a) {
        want = a.tag;
        delete a.tag;
        if (!isNamed(n)) tagElsewhere(n, ctx);
        else if ((isCore(n) || isReservedName(n.name)) && !isReservedName(String(want))) misplaced(n, 'tag', ctx); // a reserved value: name.reserved at parse
      }
      if ('raw' in a) {
        luccet(n).raw = true;
        delete a.raw;
        if (n.type !== 'containerDirective' || peek(n).implicit) misplaced(n, 'raw', ctx); // an implicit figure's body was parsed already
      }
      if ('cols' in a) {
        cols = a.cols;
        delete a.cols;
        if (!isNamed(n) || isCore(n)) misplaced(n, 'cols', ctx);
      }
      if ('ref' in a) {
        if (n.type === 'ref') luccet(n).ref = a.ref; // checked at parse (attr.malformed)
        else misplaced(n, 'ref', ctx);
        delete a.ref;
      }
      if (n.type === 'code') fenceKeys(n, a);
    }
    if (isNamed(n) && !isCore(n)) element(n, want, ctx);
    else if (n.type === 'code' && titled(n)) luccet(n).slot = S.slotFor(code && code.title, 'figure');
    const g = n.type === 'containerDirective' || cols !== undefined ? grid(cols, n) : null;
    if (g) luccet(n).cols = g;
    if (a && n.attributes === a && empty(a)) delete n.attributes;
  }
}

// `{tag=…}` on what is not a named element (a span, link, image, heading, a
// paragraph through its attribute line …) chooses nothing: tag.not-allowed
// at the key, and the key is dropped.
function tagElsewhere(n, ctx) {
  ctx.report(
    'tag.not-allowed',
    peek(n).tagPosition || n,
    '`tag=` applies only to `:::name`, `::name` and `:name[…]`; it is dropped here',
    'remove it; to choose the element, name it: `:kbd[…]`, `::video[…]`, `:::aside`',
  );
}

// A reserved key where it does not apply:
// attr.malformed at the key, naming where it applies; the key is dropped.
// `tag=` off named elements is tag.not-allowed instead (tagElsewhere).
// `lines`, `hl` and `start` are reserved on fences only, and ordinary
// attributes elsewhere, so they are never misplaced.
const KEY_USE = {
  ref: ['`ref=` applies only to a reference (`@id{ref=…}`)', 'remove it; on a reference it chooses the text: `@id{ref=title}`'],
  raw: ['`raw` applies only to a container (`:::name{raw}`), whose body it keeps verbatim', 'remove it, or write the block as `:::name{raw}` … `:::`'],
  cols: ['`cols=` applies only to a container, leaf or inline element (`:::name{cols=2}`), whose grid it sets', 'remove it, or put the content in a container: `:::row{cols=2}` … `:::`'],
  tag: ['`tag=` applies only to `:::name`, `::name` and `:name[…]`', 'remove it'],
};
function misplaced(n, key, ctx) {
  let [use, hint] = KEY_USE[key];
  if (isCore(n)) use += `, not to \`:::${n.name}\`, which has its own output`;
  else if (key === 'tag') (use += ` with a name that is not reserved, and \`${n.name}\` is`), (hint = 'choose a name that is not reserved, and keep `tag=`');
  ctx.report('attr.malformed', peek(n)[`${key}Position`] || n, `${use}; it is dropped here`, hint);
}

// A fence's `lines`, `start=N` and `hl=4,6-7`; hl names displayed line
// numbers, so they count from `start`.
function fenceKeys(n, a) {
  const t = luccet(n);
  if ('lines' in a) (t.lines = true), delete a.lines;
  if ('start' in a) {
    const v = String(a.start).trim();
    delete a.start;
    if (/^-?\d{1,9}$/.test(v)) t.start = Number(v);
  }
  if ('hl' in a) {
    t.hlText = String(a.hl);
    delete a.hl;
    t.hl = hlLines(t.hlText, t.start === undefined ? 1 : t.start, String(n.value || '').split('\n').length);
  }
}

// The displayed line numbers `hl` names, ascending and within the fence:
// one pass over the value and one over the lines, whatever the ranges.
function hlLines(v, first, count) {
  const mark = new Int32Array(count + 1);
  for (const part of v.split(',')) {
    const m = /^\s*(\d{1,9})\s*(?:-\s*(\d{1,9})\s*)?$/.exec(part);
    if (!m) continue;
    let a = Number(m[1]);
    let b = m[2] === undefined ? a : Number(m[2]);
    if (a > b) [a, b] = [b, a];
    a = Math.max(a, first) - first;
    b = Math.min(b, first + count - 1) - first;
    if (a <= b) mark[a]++, mark[b + 1]--;
  }
  const out = [];
  for (let i = 0, on = 0; i < count; i++) if ((on += mark[i]) > 0) out.push(first + i);
  return out;
}

// A `cols` value as a grid template: an integer N, or one entry per column,
// a bare number W being minmax(0,Wfr); zero or a negative number is ignored
// (the parser reports it on a container). A body of cells without `cols` has
// one column per cell.
function grid(raw, n) {
  const v = raw === undefined ? '' : String(raw).trim();
  if (v && !(/^-?\d+(?:\.\d+)?$/.test(v) && Number(v) <= 0)) {
    if (/^\d+$/.test(v)) return `repeat(${Number(v)},minmax(0,1fr))`;
    return v
      .split(/\s+/)
      .map((w) => (/^\d+(?:\.\d+)?$/.test(w) ? `minmax(0,${w}fr)` : w))
      .join(' ');
  }
  let cells = 0;
  if (n.type === 'containerDirective') for (const c of n.children || []) if (c.type === 'cell') cells++;
  return cells ? `repeat(${cells},minmax(0,1fr))` : null;
}

// A named element: its tag, schema defaults, end mark and title slot.
function element(n, want, ctx) {
  const t = luccet(n);
  const r = S.resolve(n, want, ctx.schema, ctx.report);
  t.tag = r.tag === 'table' && n.type === 'containerDirective' && !soleTable(n) ? 'div' : r.tag; // table.body (tables)
  if (r.unknown && ctx.schema.strict) // only a name with no schema entry
    ctx.report('name.unknown', S.namePosition(n), `\`${n.name}\` has no schema entry and names no element, so it is a ${t.tag}`, 'check the spelling, or declare the name with luccet.block, luccet.leaf or luccet.inline');
  const spec = r.spec;
  if (spec) defaults(n, spec);
  if (n.type === 'containerDirective') {
    if (spec && spec.end != null && spec.end !== '') t.end = String(spec.end);
    titleSlot(n, t, spec);
  } else if (S.VOID.has(t.tag) && n.children && n.children.length)
    ctx.report('leaf.void-content', n, `<${t.tag}> holds no content; what the brackets hold follows it`, 'remove the brackets, or choose an element that holds content');
  if (spec && spec.transform === 'toc' && n.attributes && 'depth' in n.attributes) (t.depth = n.attributes.depth), delete n.attributes.depth;
}

// The schema's `class` before the author's classes, and its `attrs` under the
// author's. Never an id: every instance would share it.
function defaults(n, spec) {
  const def = spec.attrs && typeof spec.attrs === 'object' ? spec.attrs : null;
  const cls = [spec.class, def && def.class].filter((c) => typeof c === 'string' && c);
  if (!cls.length && !def) return;
  const a = n.attributes || {};
  const out = {};
  if (a.id !== undefined) out.id = a.id;
  const c = cls.concat(a.class ? [a.class] : []).join(' ');
  if (c) out.class = c;
  if (def)
    for (const k in def) {
      const v = def[k];
      if (k === 'id' || k === 'class' || S.own(a, k) || v == null || v === false || /^(?:tag|raw|cols|ref|data-t)$/.test(k)) continue;
      put(out, k, v === true ? '' : String(v));
    }
  for (const k in a) if (k !== 'id' && k !== 'class') put(out, k, a[k]);
  n.attributes = out;
}

// The title slot, set when a title or a label is emitted. With no written
// title the schema's `titleDefault` is the title.
function titleSlot(n, t, spec) {
  const kids = n.children || (n.children = []);
  const label = isLabel(kids[0]) ? kids[0] : null;
  let has = !!label && label.children.length > 0;
  if (!has && spec && spec.titleDefault != null && spec.titleDefault !== '') {
    const text = [{ type: 'text', value: String(spec.titleDefault) }];
    if (label) label.children = text;
    else kids.unshift({ type: 'paragraph', data: { directiveLabel: true }, children: text, position: n.position && { start: n.position.start, end: n.position.start } });
    has = true;
  }
  const labelled = !!spec && ((spec.label != null && spec.label !== '') || (spec.counter != null && spec.counter !== ''));
  if (has || labelled) t.slot = S.slotFor(spec && spec.title, t.tag);
}

// ---------------------------------------------------------------- footnotes

// Definitions match by folded label and the first wins; numbers follow the
// first references; ids use the definition's label as written.
function footnotes(ast, ctx) {
  const defs = new Map(); // identifier -> {node, uses, number, backref, target}
  const kept = [];
  const { fns } = index(ast, ctx);
  // A definition holds no references: the parser leaves them text (footnote.nested).
  for (const n of fns) {
    if (n.type !== 'footnoteDefinition') continue;
    const first = defs.get(n.identifier);
    if (first) {
      luccet(n).dropped = true;
      ctx.report('footnote.duplicate', marker(n), `[^${n.label}] is already defined on line ${first.node.position.start.line}; this definition is dropped`, 'merge the two definitions, or give one another label');
    } else defs.set(n.identifier, { node: n, uses: 0, number: 0, backref: '', target: '' }), kept.push(n);
  }
  const order = [];
  let count = 0;
  for (const r of fns) {
    if (r.type !== 'footnoteReference') continue;
    const d = defs.get(r.identifier);
    if (!d) {
      set(r, { resolved: false });
      ctx.report('footnote.undefined', r, `[^${r.label}] has no definition, so it stays text`, `add a definition: \`[^${r.label}]: …\``);
      continue;
    }
    if (!d.uses) {
      const label = d.node.label;
      Object.assign(luccet(d.node), { number: (d.number = ++count), backref: (d.backref = `fnref-${label}`), id: (d.target = `fn-${label}`) });
      order.push(d.node.identifier);
    }
    const k = ++d.uses;
    set(r, { resolved: true, number: d.number, id: k > 1 ? `${d.backref}-${k}` : d.backref, target: d.target });
  }
  for (const d of kept) {
    const dt = luccet(d);
    if (dt.number !== undefined) continue;
    dt.id = `fn-${d.label}`;
    order.push(d.identifier);
    ctx.report('footnote.unused', marker(d), `[^${d.label}] is never referenced; it is listed after the referenced footnotes`, `reference it with [^${d.label}], or remove it`);
  }
  ast.data.luccet.footnotes = order;
}

// ---------------------------------------------------------------- ids

const DUP = 'give each element its own id';

// The ids luccet gives elements of its own, in the page around the note: the
// base stylesheet, the colour-scheme meta, the holder of the source and a
// built page's diagnostics (src/runtime.js, cli/build.js). Exported for the
// runtime, the command line and the tests.
const LUCCET_IDS = Object.freeze(['luccet-style', 'luccet-color-scheme', 'luccet-source', 'luccet-diagnostics']);
const LUCCET = Object.freeze({ type: '#luccet' }); // their holder in the registry

// One registry for every id. Luccet's own ids first, then the fixed ids, in
// document order: the ids authors wrote and the generated fn-/fnref- ids.
// Then heading slugs, which yield silently with -2, -3 … A heading whose own
// id was dropped gets a slug.
function ids(ast, ctx) {
  const reg = (ctx.reg = new Registry());
  const heads = [];
  const told = new Set(); // first holders already reported
  const add = (id, node, at) => {
    const prev = reg.node(id);
    if (!prev) return reg.add(id, node, false), true;
    if (prev === LUCCET) {
      ctx.report('id.duplicate', at, `the id "${id}" belongs to luccet itself, which gives it to an element of its own in the page; this element drops it`, 'choose another id');
      return false;
    }
    const first = idAt(prev, id);
    if (!told.has(id)) told.add(id), ctx.report('id.duplicate', first, `the id "${id}" is used again on line ${at.start.line}; this element keeps it`, DUP);
    ctx.report('id.duplicate', at, `the id "${id}" is already used on line ${first.start.line}; this element drops it`, DUP);
    return false;
  };
  const { ids: list, fns, inDef, html } = index(ast, ctx);
  // Raw HTML's ids first: the page has them whatever the note says, so an
  // element of the note's own that repeats one drops it, and a heading's slug
  // steps around it. Two raw ones are said once; the browser finds the first.
  for (const n of html) {
    if (dead(n, inDef)) continue;
    for (const { id, o, len } of rawIds(n.value || '')) {
      const prev = reg.node(id);
      if (!prev) reg.add(id, n, false);
      else if (prev !== n) ctx.report('id.duplicate', rawAt(n, o, len), `the id "${id}" in this raw HTML is already used on line ${idAt(prev, id).start.line}; the browser finds the first`, DUP);
    }
  }
  // A generated footnote id (fns) is registered where its node starts, before
  // an author id on the same node.
  const generated = (n) => {
    const t = peek(n);
    if (t.id !== undefined && !dead(n, inDef) && !add(t.id, n, n.type === 'footnoteReference' ? n.position : marker(n))) delete t.id;
  };
  let j = 0;
  for (const n of list) {
    const at = n.position ? n.position.start.offset : 0;
    while (j < fns.length && (fns[j].position ? fns[j].position.start.offset : 0) <= at) generated(fns[j++]);
    if (dead(n, inDef)) continue;
    const a = n.attributes;
    if (a && a.id !== undefined && n.type === 'containerDirective' && (n.name === 'meta' || n.name === 'use')) {
      delete a.id; // `:::meta` and `:::use` emit nothing, so their ids name nothing (attr.malformed at parse)
      if (empty(a)) delete n.attributes;
    } else if (a && a.id !== undefined) authorId(n, a, peek(n), ctx, add);
    if (n.type === 'heading') heads.push(n);
  }
  while (j < fns.length) generated(fns[j++]);
  const next = new Map(); // a slug -> the first suffix that may be free
  for (const h of heads) {
    if (h.attributes && h.attributes.id !== undefined) continue;
    const base = slug(plain(h.children, false));
    let id = base;
    if (reg.node(id)) {
      let k = next.get(base) || 2;
      while (reg.node(`${base}-${k}`)) k++;
      id = `${base}-${k}`;
      next.set(base, k + 1);
    }
    reg.add(id, h, true);
    const a = { id }; // the slug first, as `id` is always emitted first
    for (const k in h.attributes) if (k !== 'id') put(a, k, h.attributes[k]);
    h.attributes = a;
  }
  reg.publish(ast.data.luccet);
}

// The ids raw HTML gives its elements: `id=` in its start tags, read with
// no DOM; comments, and the text of elements whose content is not markup
// (script, style, textarea, title, xmp), left out. They are blanked, not
// removed, so each {id, o, len} gives where its `id=…` is in the value.
const blank = (m) => m.replace(/[^\n]/g, ' ');
function rawIds(html) {
  if (!/\bid\s*=/i.test(html)) return [];
  const s = html.replace(/<!--[\s\S]*?(?:-->|$)/g, blank).replace(/(<(script|style|textarea|title|xmp)\b[^>]*>)([\s\S]*?(?:<\/\2\s*>|$))/gi, (m, open, _, body) => open + blank(body));
  const out = [];
  for (const m of s.matchAll(/<[A-Za-z][^\s/>]*(\s[^>]*)?>/g)) {
    const a = m[1] && /(^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(m[1]);
    if (a) {
      const id = a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : a[4];
      const o = m.index + m[0].length - 1 - m[1].length + a.index + a[1].length;
      if (id && !/[\t\n\f\r ]/.test(id)) out.push({ id, o, len: a[0].length - a[1].length });
    }
  }
  return out;
}

// Where offset o of a raw HTML node's value is in the source: the start of
// its line (htmlAt, the parser's, kept when the value has an id) plus the
// column. One-line HTML needs only the node's start; without either, the node.
function rawAt(n, o, len) {
  const p = n.position;
  if (!p) return ORIGIN;
  const v = n.value;
  let line = 0;
  let nl = -1;
  for (let k = v.indexOf('\n'); k !== -1 && k < o; k = v.indexOf('\n', k + 1)) line++, (nl = k);
  const at = peek(n).htmlAt;
  const base = at ? at[line] : line === 0 ? p.start : null;
  if (!base) return p;
  const c = o - nl - 1;
  const point = (d) => ({ line: base.line, column: base.column + d, offset: base.offset + d });
  return { start: point(c), end: point(c + len) };
}

// The registry: a Map from each id to its element, so an id costs no object
// of its own. Its JSON form, root.data.luccet.ids = {id: {kind, explicit, line,
// column}}, is built when first read: an enumerable accessor that replaces
// itself with the plain object. Building it up front would put every id (20k
// fnref ids for a footnote cited 20k times) through the string table, for an
// emitter that never reads it.
class Registry {
  constructor() {
    this.nodes = new Map();
    this.slugs = new Set();
    for (const id of LUCCET_IDS) this.nodes.set(id, LUCCET); // taken before the note's own
  }
  node(id) {
    const n = this.nodes.get(id);
    return n === undefined ? null : n;
  }
  add(id, node, slug) {
    this.nodes.set(id, node);
    if (slug) this.slugs.add(id);
  }
  json() {
    const out = Object.create(null);
    for (const [id, n] of this.nodes) {
      if (n === LUCCET) continue; // the note's ids only
      const generated = this.slugs.has(id) || ((n.type === 'footnoteDefinition' || n.type === 'footnoteReference') && peek(n).id === id);
      const p = (this.slugs.has(id) ? n.position || ORIGIN : idAt(n, id)).start;
      out[id] = { kind: isNamed(n) ? n.name : n.type, explicit: !generated, line: p.line, column: p.column };
    }
    return out;
  }
  publish(rt) {
    const plain = (value) => Object.defineProperty(rt, 'ids', { value, writable: true, enumerable: true, configurable: true });
    Object.defineProperty(rt, 'ids', { get: () => (plain(this.json()), rt.ids), set: plain, enumerable: true, configurable: true });
  }
}
// The element an id names in the note; luccet's own ids name none of its elements.
const target = (ctx, id) => {
  const n = ctx.reg ? ctx.reg.node(id) : null;
  return n === LUCCET ? null : n;
};

// Where a node's id is written, for diagnostics: the `#` or `id=` item, a
// footnote definition's `[^label]:`, a footnote reference; else the node.
function idAt(n, id) {
  if (n.type === 'html') {
    const r = rawIds(n.value || '').find((x) => x.id === id);
    return r ? rawAt(n, r.o, r.len) : n.position || ORIGIN;
  }
  const t = peek(n);
  if (t.id === id && n.type === 'footnoteDefinition') return marker(n);
  if (t.id === id && n.type === 'footnoteReference') return n.position || ORIGIN;
  return t.idPosition || n.position || ORIGIN;
}

// An id an author wrote: invalid HTML ids are dropped, valid ones that @
// cannot reach are kept with a warning, and a later duplicate is dropped.
function authorId(n, a, t, ctx, add) {
  const id = String(a.id);
  const at = t.idPosition || n.position || ORIGIN;
  if (!id || /[\t\n\f\r ]/.test(id)) {
    ctx.report('id.invalid', at, `"${id}" is not a valid HTML id: it is empty or holds whitespace, so it is dropped`, 'write an id without spaces: {#my-id}');
  } else {
    if (!IDENT_FULL.test(id))
      ctx.report('ref.unreferenceable', at, `the id "${id}" is kept, but @ cannot reach it: a referenceable id starts with a letter or _ and holds no ":" or "."`, 'write it like {#plan-2024}');
    if (add(id, n, at)) return;
  }
  delete a.id;
  if (empty(a)) delete n.attributes;
}

// A heading slug: NFKC, lower case, from the first letter or `_`, runs
// outside [\p{L}\p{M}\p{N}_-] as `-`, trimmed of `-`; `section` when nothing
// is left.
function slug(text) {
  const s = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^[^\p{L}_]+/u, '')
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-');
  let a = 0;
  let b = s.length;
  while (a < b && s[a] === '-') a++;
  while (b > a && s[b - 1] === '-') b--;
  return s.slice(a, b) || 'section';
}

// The plain text of inline content: text with entities decoded, code
// and math as written; tags, images and footnote references dropped. A
// reference is its id; with `useText`, its text, or `@id` when unresolved.
function plain(nodes, useText) {
  let s = '';
  const lists = [nodes];
  const at = [0];
  while (lists.length) {
    const k = lists.length - 1;
    const list = lists[k];
    const i = at[k]++;
    if (!list || i >= list.length) {
      lists.pop(), at.pop();
      continue;
    }
    const n = list[i];
    if (n.type === 'text' || n.type === 'inlineCode' || n.type === 'inlineMath') s += n.value;
    else if (n.type === 'break') s += ' ';
    else if (n.type === 'ref' && !(useText && n.children)) s += useText ? `@${n.id}` : n.id;
    else if (n.children && n.type !== 'footnoteReference') lists.push(n.children), at.push(0);
  }
  return s;
}

// ---------------------------------------------------------------- numbering

// In document order, an element numbered at its opener before what it holds.
// Counters come from the schema and are shared by name; equations are on
// `equation`, and only with an id. A counter `within` level N restarts at
// each heading of levels 2 to N, and keeps the section's number in
// data.luccet.section: "2.1" shows "2.1.3". Section numbers run from h2 down;
// h1, the note's title or a part, stays outside them (it neither resets nor
// restarts them, as \part in a LaTeX article), and a counter within h1
// counts h1s and restarts at them. Before its first section a counter's
// section is 0.
function numbering(ast, ctx) {
  const counters = new Map();
  const within = S.withins(ctx.schema);
  const heads = [0, 0, 0, 0, 0, 0, 0]; // the count at each heading level, 1-6
  const code = S.entry(ctx.schema, 'block', 'code');
  const next = (t, c) => {
    const k = (counters.get(c) || 0) + 1;
    counters.set(c, k);
    (t.counter = c), (t.number = k);
    const d = within.get(c);
    if (d) t.section = d === 1 ? String(heads[1]) : heads.slice(2, d + 1).join('.');
    return shown(t);
  };
  const { nums, inDef } = index(ast, ctx);
  for (const n of nums) {
    if (dead(n, inDef)) continue;
    if (n.type === 'heading') {
      const d = n.depth;
      if (!(d >= 1 && d <= 6)) continue;
      heads[d]++;
      if (d > 1) heads.fill(0, d + 1);
      for (const [c, at] of within) if (d === 1 ? at === 1 : d <= at) counters.delete(c);
      continue;
    }
    if (n.type === 'math') {
      if (n.attributes && n.attributes.id !== undefined && !peek(n).unclosed) {
        const t = luccet(n);
        t.text = `(${next(t, 'equation')})`;
      }
      continue;
    }
    const spec = n.type === 'code' ? (titled(n) ? code : null) : specOf(n, ctx);
    if (!spec) continue;
    const t = luccet(n);
    let k;
    if (spec.counter != null && spec.counter !== '') k = next(t, String(spec.counter));
    const { text } = labelOf(spec, k, n, ctx);
    if (text) t.text = text;
  }
}
// The number as shown: data.luccet.number, after its section under `within`.
const shown = (t) => (t.section !== undefined && t.number != null ? `${t.section}.${t.number}` : t.number);

// ---------------------------------------------------------------- refs

const DANGLING = 'no id in this note has this name, so the reference stays text';

// `@id` gets its target's text; a fragment link is checked.
function refs(ast, ctx) {
  const { refs: list, inDef } = index(ast, ctx);
  for (const n of list) {
    if (dead(n, inDef)) continue;
    if (n.type === 'ref') reference(n, ctx);
    else if (n.type === 'link' && typeof n.url === 'string' && n.url.length > 1 && n.url[0] === '#') fragment(n, ctx);
  }
}

// A resolved reference gets its text as children; an unresolved one gets
// none, and is written as its literal `@id`.
function reference(n, ctx) {
  const e = target(ctx, n.id);
  if (e && e.type !== 'html') {
    set(n, { resolved: true }); // data first, so the JSON keeps its key order
    n.children = refText(e, peek(n).ref, n.id, ctx);
    return;
  }
  set(n, { resolved: false });
  // An id in raw HTML has no label or number for @ to show: a link reaches it.
  if (e) ctx.report('ref.dangling', n, `the id "${n.id}" is in raw HTML, which has no label or number for @ to show, so the reference stays text`, `link to it with text of your own: [see this](#${n.id})`);
  else ctx.report('ref.dangling', n, DANGLING, `if it is not a reference, write \\@${n.id}`);
}

// A fragment link: a missing target gives ref.dangling at the `[`; the link
// stays a link.
function fragment(n, ctx) {
  let id = n.url.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch (e) {
    // not percent-encoded UTF-8: compared as written
  }
  const ok = !!target(ctx, id);
  luccet(n).resolved = ok;
  if (!ok) ctx.report('ref.dangling', prefix(n.position || ORIGIN, 1), `the link points to #${id}, which names no id in this note`, 'check the id, or give the target that id');
}

// What a target offers a reference: its number as shown and its label text,
// the word a template's {label} stands for, its title (a heading's is its
// content).
function info(T, ctx) {
  const t = peek(T);
  const I = { number: shown(t), text: t.text, word: '', title: null, spec: null, equation: T.type === 'math', heading: T.type === 'heading' };
  if (I.heading) I.title = T.children;
  else if (T.type === 'code') {
    if (titled(T)) (I.spec = S.entry(ctx.schema, 'block', 'code')), (I.title = t.title);
  } else if ((I.spec = specOf(T, ctx)) || T.type === 'containerDirective') {
    const k = T.type === 'containerDirective' && T.children && T.children[0];
    if (isLabel(k) && k.children.length) I.title = k.children;
  }
  if (I.spec) I.word = labelOf(I.spec, I.number, T, ctx).word;
  if (I.title && !I.title.length) I.title = null;
  return I;
}

// A schema's label, through S.label. A label function is an add-on's code:
// one that throws is addon.failed, as a throwing transform is, and the
// element keeps no label.
function labelOf(spec, n, node, ctx) {
  try {
    return S.label(spec, n, node, ctx.lang);
  } catch (e) {
    const seen = ctx.labelFailed || (ctx.labelFailed = new Set()); // once per element: a reference asks again
    if (!seen.has(node)) {
      seen.add(node);
      const what = node.type === 'code' ? 'a listing' : `"${node.name}"`;
      ctx.report('addon.failed', node, `the label function of ${what} threw: ${(e && e.message) || e}; the element has no label`, "fix the schema entry's label function", 'error');
    }
    return { word: '', text: '' };
  }
}

// A reference's text. `ref=` chooses a part, and a part the target lacks
// gives the default text; the default is the schema's template when the
// target has every part it names, else by kind: label and number, `(n)`, the
// heading's content, the title, the label, the id.
function refText(T, sel, id, ctx) {
  const I = info(T, ctx);
  const counted = I.number != null;
  const label = !I.equation && I.text ? I.text : '';
  if (sel === 'label' && label) return [{ type: 'text', value: label }];
  if (sel === 'number' && counted) return [{ type: 'text', value: String(I.number) }];
  if (sel === 'title' && I.title) return copy(I.title, ctx);
  if (sel === 'full' && label && I.title) {
    const out = [{ type: 'text', value: `${label} (` }];
    for (const c of copy(I.title, ctx)) add(out, c);
    return add(out, { type: 'text', value: ')' }), out;
  }
  const r = I.spec && typeof I.spec.ref === 'string' ? template(I.spec.ref, I, id, ctx) : null;
  if (r) return r;
  if (counted) return [{ type: 'text', value: I.text || String(I.number) }];
  if (I.title) return copy(I.title, ctx);
  return [{ type: 'text', value: I.text || id }];
}

// A template over {label} {n} {title} {id}; null when the target lacks a part.
function template(str, I, id, ctx) {
  const out = [];
  const re = /\{(label|n|title|id)\}/g;
  let last = 0;
  for (let m; (m = re.exec(str)); last = re.lastIndex) {
    add(out, { type: 'text', value: str.slice(last, m.index) });
    if (m[1] === 'label') {
      if (!I.word) return null;
      add(out, { type: 'text', value: I.word });
    } else if (m[1] === 'n') {
      if (I.number == null) return null;
      add(out, { type: 'text', value: String(I.number) });
    } else if (m[1] === 'title') {
      if (!I.title) return null;
      for (const c of copy(I.title, ctx)) add(out, c);
    } else add(out, { type: 'text', value: id });
  }
  add(out, { type: 'text', value: str.slice(last) });
  return out;
}

// Appends a node, merging plain text into plain text.
function add(out, n) {
  const last = out[out.length - 1];
  if (n.type === 'text' && !n.data) {
    if (!n.value) return out;
    if (last && last.type === 'text' && !last.data) return (last.value += n.value), out;
  }
  out.push(n);
  return out;
}

// At most this much text is copied for one reference or toc entry. A
// reference copies its target's title, so a long title referenced many
// times would amplify a small note into output no browser can hold; past
// the budget the copy ends with an ellipsis (docs/elements.html#refs).
const COPY_MAX = 200;
const cut = (s) => (s.length > COPY_MAX ? `${s.slice(0, COPY_MAX)}…` : s);

// A copy of inline content to put inside a link (a reference's text, a toc
// entry): positions and ids dropped, links unwrapped, footnote references
// left out. A reference inside becomes its target's plain text, never a link
// in a link, so copies never nest; ref text and toc entries flatten alike.
function copy(nodes, ctx) {
  const one = nodes.length === 1 && nodes[0].type === 'text' && !nodes[0].data ? nodes[0] : null;
  if (one) return [{ type: 'text', value: cut(one.value) }]; // the usual title
  const root = [];
  const src = [nodes];
  const at = [0];
  const dst = [root];
  let left = COPY_MAX; // the text still allowed
  let ended = false; // the ellipsis written
  // Text into the copy, within the budget; `s` is a string field of a node.
  const take = (s) => {
    if (left <= 0) return ended ? '' : ((ended = true), '…');
    if (s.length <= left) return (left -= s.length), s;
    ended = true;
    const t = `${s.slice(0, left)}…`;
    left = 0;
    return t;
  };
  while (src.length) {
    const k = src.length - 1;
    const list = src[k];
    const i = at[k]++;
    if (!list || i >= list.length) {
      src.pop(), at.pop(), dst.pop();
      continue;
    }
    const n = list[i];
    const out = dst[k];
    if (n.type === 'footnoteReference') continue;
    if (n.type === 'link') {
      src.push(n.children || []), at.push(0), dst.push(out);
      continue;
    }
    if (n.type === 'ref') add(out, { type: 'text', value: take(shortText(n, ctx)) });
    else if (n.type === 'text' && !(n.data && n.data.luccet && n.data.luccet.entity)) add(out, { type: 'text', value: take(n.value) });
    else if (n.type === 'inlineMath' && typeof n.value === 'string' && n.value.length > left) {
      // A partial formula is text. Its cached MathML describes the full TeX.
      add(out, { type: 'text', value: take(n.value) });
    } else {
      const c = clone(n);
      if (typeof c.value === 'string') c.value = take(c.value); // code, math
      if (typeof c.alt === 'string') c.alt = take(c.alt); // an image
      out.push(c);
      if (n.children) (c.children = []), src.push(n.children), at.push(0), dst.push(c.children);
    }
  }
  return root;
}

function clone(n) {
  const c = {};
  for (const k in n) if (k !== 'position' && k !== 'children' && k !== 'attributes' && k !== 'data') c[k] = n[k];
  if (n.attributes) {
    const a = {};
    for (const k in n.attributes) if (k !== 'id') put(a, k, n.attributes[k]);
    if (Object.keys(a).length) c.attributes = a;
  }
  if (n.data) {
    c.data = Object.assign({}, n.data);
    if (n.data.luccet) {
      const t = (c.data.luccet = Object.assign({}, n.data.luccet));
      delete t.idPosition, delete t.tagPosition, delete t.namePosition, delete t.caption;
      delete t.refPosition, delete t.rawPosition, delete t.colsPosition;
    }
  }
  return c;
}

// A reference inside copied content: its target's default text, as plain text.
function shortText(n, ctx) {
  const e = target(ctx, n.id);
  if (!e) return `@${n.id}`;
  const I = info(e, ctx);
  if (I.number != null) return I.text || String(I.number);
  return (I.title && cut(plain(I.title, false))) || I.text || n.id;
}

// ---------------------------------------------------------------- toc

// A leaf whose schema `transform` is 'toc' lists the headings in its depth
// range in document order: data.luccet.toc = [{depth, id, children}], the
// children a copy of the heading's inline content, flattened as ref text is
// (copy: a reference is its target's plain text). Its range is `{depth=…}`
// on the leaf, else the schema's `depth`, else '2-3'; a single N is the range
// from the lower bound to N.
function toc(ast, ctx) {
  const tocs = [];
  const heads = [];
  const { heads: list, inDef } = index(ast, ctx);
  for (const n of list) {
    if (n.type === 'heading') {
      if (!dead(n, inDef)) heads.push(n);
    } else if (n.type === 'leafDirective' && !dead(n, inDef)) {
      const spec = specOf(n, ctx);
      if (spec && spec.transform === 'toc') tocs.push([n, spec]);
    }
  }
  for (const [n, spec] of tocs) {
    const [lo, hi] = depthRange(peek(n).depth, depthRange(spec.depth, [2, 3]));
    const entries = [];
    for (const h of heads)
      if (h.depth >= lo && h.depth <= hi && h.attributes && h.attributes.id !== undefined) entries.push({ depth: h.depth, id: h.attributes.id, children: copy(h.children, ctx) });
    luccet(n).toc = entries;
  }
}

function depthRange(v, fallback) {
  const m = v == null ? null : /^\s*([1-6])\s*(?:-\s*([1-6])\s*)?$/.exec(String(v));
  if (!m) return fallback;
  const a = Number(m[1]);
  if (m[2] === undefined) return [Math.min(fallback[0], a), a];
  const b = Number(m[2]);
  return a <= b ? [a, b] : [b, a];
}

// ---------------------------------------------------------------- meta

// The title fallback: with no title in the head or in `:::meta`, the plain
// text of the first level-1 heading is meta.title.
function meta(ast, ctx) {
  const rt = ast.data.luccet;
  if ((rt.meta && rt.meta.title !== undefined) || ctx.head.title !== undefined) return;
  const { heads, inDef } = index(ast, ctx);
  const h1 = heads.find((n) => n.type === 'heading' && n.depth === 1 && !dead(n, inDef));
  const title = h1 ? plain(h1.children, true).trim() : '';
  if (title) (rt.meta || (rt.meta = Object.create(null))).title = title;
}

// ---------------------------------------------------------------- math

// TeX to MathML (src/tex.js, docs/math.html): every formula, in document
// order, with the note's macros: the page's (opts.macros), then every
// :::macros block, wherever it stands. A \gdef in a formula reaches the
// formulas after it. A formula that does not translate keeps its TeX, and
// its diagnostic points at the command at fault.
function math(ast, ctx) {
  if (ctx.opts.math === 'tex') return;
  const { math: formulas, macros: blocks } = index(ast, ctx);
  if (!formulas.length && !blocks.length) return;
  const table = tex.table(ctx.opts.macros);
  for (const name of table.problems) ctx.report('tex.macro', null, `the page's macro ${name} is not a TeX command name with a TeX body`, 'give window.LUCCET.macros as {"\\name": "body"}');
  for (const b of blocks) {
    const e = tex.define(table, b.value);
    if (e) ctx.report(e.code, blockPosition(b, e), `in this :::macros block, ${e.message}`, e.hint);
  }
  for (const n of formulas) {
    const r = tex.render(n.value || '', { display: n.type === 'math', macros: table });
    if (r.mathml) set(n, { mathml: r.mathml });
    else {
      set(n, { texError: true });
      ctx.report(r.error.code, texPosition(n, r.error), r.error.message, r.error.hint);
    }
  }
}

// Where an error at offsets [at, end) of a formula's TeX is in the note:
// texAt holds where each of its lines starts (the parser's).
function texPosition(n, e) {
  const v = n.value || '';
  const lines = peek(n).texAt;
  const before = v.slice(0, e.at);
  let k = 0;
  for (let i = before.indexOf('\n'); i >= 0; i = before.indexOf('\n', i + 1)) k++;
  const base = Array.isArray(lines) ? lines[k] : null;
  if (!base) return n.position || null;
  const col = e.at - (before.lastIndexOf('\n') + 1);
  const eol = v.indexOf('\n', e.at);
  const len = Math.max(1, Math.min(e.end, eol < 0 ? v.length : eol) - e.at);
  const start = { line: base.line, column: base.column + col, offset: base.offset + col };
  return { start, end: { line: base.line, column: start.column + len, offset: start.offset + len } };
}
// The same in a :::macros block, whose body starts on the line after its
// opener, at the opener's column.
function blockPosition(b, e) {
  if (!b.position) return null;
  const v = b.value;
  const before = v.slice(0, e.at);
  let k = 0;
  for (let i = before.indexOf('\n'); i >= 0; i = before.indexOf('\n', i + 1)) k++;
  const col = e.at - (before.lastIndexOf('\n') + 1);
  const line = b.position.start.line + 1 + k;
  const column = b.position.start.column + col;
  return { start: { line, column, offset: 0 }, end: { line, column: column + Math.max(1, e.end - e.at), offset: 0 } };
}

// ---------------------------------------------------------------- the pipeline

// The order: math first, so a formula keeps its MathML wherever a later
// transform moves or copies it; figures and the table merge before
// `attributes`, which resolves the nodes they make; footnote ids before the
// other ids.
// math after figures and tables, which change the tree: it reads the index
// that attributes then reads too, so the note is walked once.
const BUILTIN = { figures, tables, math, attributes, footnotes, ids, numbering, refs, toc, meta };
const order = Object.keys(BUILTIN);
const custom = new Map();
const KEEPS = new Set(['math', 'attributes', 'footnotes', 'ids', 'numbering', 'refs', 'toc', 'meta']); // leave the index valid

function run(ast, opts) {
  const d = ast.data || (ast.data = {});
  const rt = d.luccet || (d.luccet = {});
  if (!Array.isArray(rt.diagnostics)) rt.diagnostics = [];
  if (rt.transformed) return ast; // once per tree: a second run would take slugs for authors' ids
  rt.transformed = true;
  const ctx = context(ast, opts || {});
  for (const name of order.slice()) {
    if (S.own(BUILTIN, name)) BUILTIN[name](ast, ctx);
    else if (custom.has(name)) guarded(name, custom.get(name), ast, ctx);
    if (!KEEPS.has(name)) ctx.idx = null; // it may have changed the tree
  }
  if (!ordered(rt.diagnostics)) sortDiagnostics(rt.diagnostics);
  return ast;
}

// A registered transform that throws is skipped, and the rest run: one
// add-on's bug must not cost the reader the note. It is addon.failed at
// line 0, the luccet.js line, as the runtime reports add-on problems, since no
// note line is at fault.
function guarded(name, fn, ast, ctx) {
  try {
    fn(ast, ctx);
  } catch (e) {
    let why;
    try {
      why = String(e && typeof e === 'object' && e.message !== undefined ? e.message : e);
    } catch (e2) {
      why = 'a value that cannot be shown';
    }
    const at = () => ({ line: 0, column: 0, offset: 0 });
    ctx.report('addon.failed', { start: at(), end: at() }, `the transform "${name}" threw: ${why}; the note renders without it`, `fix the function given to luccet.transform("${name}", …)`, 'error');
  }
}

// Whether diagnostics are already in sortDiagnostics' order, as each
// transform reports in document order: one cheap pass instead of a sort.
function ordered(list) {
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1].position;
    const b = list[i].position;
    const d = a.start.offset - b.start.offset || a.end.offset - b.end.offset;
    if (d > 0 || (d === 0 && list[i - 1].code > list[i].code)) return false;
  }
  return true;
}

// luccet.transform(name, fn, {before | after}): adds a transform, at the end by
// default; registering a name again moves and replaces it. Returns a function
// that removes it.
function register(name, fn, where) {
  if (typeof name !== 'string' || !name) throw new TypeError('luccet.transform(name, fn): name must be a non-empty string');
  if (typeof fn !== 'function') throw new TypeError(`luccet.transform("${name}", fn): fn must be a function`);
  if (S.own(BUILTIN, name)) throw new Error(`luccet.transform: "${name}" is a built-in transform`);
  const w = where || {};
  const anchor = w.before !== undefined ? w.before : w.after;
  if (anchor !== undefined && (anchor === name || !order.includes(anchor))) throw new Error(`luccet.transform("${name}"): there is no transform "${anchor}"`);
  if (custom.has(name)) order.splice(order.indexOf(name), 1), custom.delete(name);
  let i = order.length;
  if (anchor !== undefined) i = order.indexOf(anchor) + (w.before !== undefined ? 0 : 1);
  order.splice(i, 0, name);
  custom.set(name, fn);
  return () => {
    if (custom.get(name) !== fn) return;
    custom.delete(name);
    order.splice(order.indexOf(name), 1);
  };
}

module.exports = { run, register, names: () => order.slice(), LUCCET_IDS };
  };
  // ---- src/emit.js
  defs['emit'] = function (module, exports, require) {
// The one HTML emitter. It reads the transformed AST and nothing else, so
// every host emits the same string from the same tree; the data.luccet fields
// it reads from the transforms are listed at the top of src/transform.js.
//
//   emit(ast, {positions = true, safe = false, cssom = false, layout}) -> HTML string
//     positions: `data-pos="line:col"` on math, directive, cell and code
//                elements, from which the runtime positions its diagnostics;
//     safe:      html nodes escaped, risky attributes and URLs dropped;
//     cssom:     for the browser runtime only: luccet's own presentational
//                styles, a column's alignment and a grid's --t-cols, are
//                written as data-t-align and data-t-cols instead of `style`,
//                for the runtime to apply through the CSSOM, which a strict
//                CSP allows (presentation() in src/runtime.js). An author's
//                own `style` stays an attribute;
//     layout:    the static builder's collector: engine layout is emitted as
//                deterministic classes for its external stylesheet.
//
// The walk is iterative, so a deep tree cannot overflow the call stack: a
// work stack holds strings, nodes and cursors over child lists. A node's
// opening tag is written when it is reached, and its closing tag and a cursor
// over its children are pushed. An atom (text, code and math spans, images,
// footnote references, raw HTML) is written in place, and an element whose
// children are all atoms is written as one string. Output is gathered in
// flat chunks of about 16 KB (see write()).

const { decode } = require('./entities');
const { isReservedName } = require('./scan');
const { pick, ALLOW, FULL_NAME, TITLE } = require('./schema');
const tex = require('./tex');

const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const SLOT = { details: 'summary', figure: 'figcaption', table: 'caption', fieldset: 'legend' }; // each tag's own title slot
const RESERVED_KEYS = new Set(['tag', 'raw', 'cols', 'ref']); // consumed by the transforms, never emitted
const FENCE_KEYS = new Set(['lines', 'hl', 'start']);
const VERBATIM_ERROR = new Set(['script', 'style', 'html']); // core containers shown as source in `pre.t-error`
// Under `safe`: attributes that hold a URL, and the schemes kept.
const URL_KEYS = new Set('href src action poster cite data background longdesc manifest ping icon codebase usemap xlink:href srcset archive profile lowsrc dynsrc classid'.split(' '));
const SAFE_SCHEME = /^(?:https?|mailto)$/i;
// Under `safe`, a named element that resolves to one of these is neutralised
// to a plain container (div, or span inline), keeping its id, class, data-t
// and content: these load or run external content, navigate, or (a hyphen)
// are a custom element the host may have defined. Raw HTML with these tags is
// escaped already; this catches `::iframe` and `{tag=form}`.
const UNSAFE_TAG = new Set('iframe object embed frame frameset base form meta link portal fencedframe applet'.split(' '));
const unsafeTag = (tag) => UNSAFE_TAG.has(tag) || tag.indexOf('-') >= 0;
// Under `safe`, a tree is checked where the emitter would otherwise trust
// what the transforms wrote, so a tree from elsewhere (glossary.json, an
// add-on's) holds to what a source can make: an element is one its level's
// allowlist names (src/schema.js ALLOW; a custom element is not), and a
// title slot one a schema can give. A source's tree passes unchanged.
const elementTag = (tag, level, fallback) => (!tag ? fallback : safe && (unsafeTag(tag) || !ALLOW[level].has(tag)) ? fallback : tag);
const SLOTS = new Set(Object.values(TITLE));
const titleSlot = (slot) => (safe && !SLOTS.has(slot) ? 'div' : slot);
// MathML on a tree is used under `safe` only in the shape src/tex.js writes:
// these elements and attributes, quoted values, escaped text, balanced, one
// <math>. Anything else is translated again from the formula's TeX.
const MATH_TAG = new Set('math mi mn mo ms mtext mspace mrow mfrac msqrt mroot mstyle merror mpadded mphantom msub msup msubsup munder mover munderover mmultiscripts mprescripts none mtable mtr mtd'.split(' '));
const MATH_ATTR = new Set('accent accentunder class columnalign columnspacing columnspan depth dir display displaystyle fence form height largeop linethickness lspace mathbackground mathcolor mathsize mathvariant maxsize minsize movablelimits rowalign rowspacing rspace scriptlevel separator stretchy symmetric voffset width'.split(' '));
const MATH_TOKEN = /<(\/?)([a-z]+)((?: [a-z]+="[^"<>]*")*)>|[^<]+/y;
function mathShape(s) {
  const open = [];
  let k = 0;
  while (k < s.length) {
    MATH_TOKEN.lastIndex = k;
    const m = MATH_TOKEN.exec(s);
    if (!m) return false;
    k = MATH_TOKEN.lastIndex;
    if (m[2] === undefined) {
      if (!open.length) return false; // text inside <math> only
      continue;
    }
    // <math> is the outermost element, and only it
    if (!MATH_TAG.has(m[2]) || (m[2] === 'math') !== (open.length === (m[1] ? 1 : 0))) return false;
    if (m[1]) {
      if (m[3] || open.pop() !== m[2]) return false;
      if (!open.length) return k === s.length;
    } else {
      for (const a of m[3].matchAll(/ ([a-z]+)=/g)) if (!MATH_ATTR.has(a[1])) return false;
      open.push(m[2]);
    }
  }
  return false;
}
// Under `safe`, an attribute an author wrote or a schema set is kept only
// when it is one HTML gives an element for its content: the global ones
// that describe it, and those of media, links, quotes, tables, lists,
// details, meters and tracks (a URL among them checked as any). Any other is
// dropped: handlers, what runs or submits (srcdoc, formaction, form),
// navigates elsewhere (target, ping), steers focus or keys (autofocus,
// tabindex, accesskey), drives or reaches into the host page (popover and
// the command and interest invokers, usemap, for, name, slot, an aria-*
// that names an id), styles, and whatever HTML adds next. `data-*` is kept
// but for Luccet's own `data-t-*`, which the runtime applies.
const SAFE_ATTR = new Set(
  ('id class title lang dir hidden role translate ' +
    'href rel hreflang src srcset sizes alt width height loading decoding poster controls loop muted preload playsinline media type ' +
    'cite datetime colspan rowspan scope abbr span start reversed value open min max low high optimum label kind srclang default').split(' '),
);
const ARIA_REF = new Set('aria-owns aria-controls aria-describedby aria-labelledby aria-activedescendant aria-details aria-errormessage aria-flowto'.split(' '));
const safeAttr = (k, v) =>
  SAFE_ATTR.has(k) ? !URL_KEYS.has(k) || safeSet(k, v) : k.startsWith('aria-') ? !ARIA_REF.has(k) : k.startsWith('data-') && k !== 'data-t' && !k.startsWith('data-t-');
const FLAT = /^/; // a regexp's subject is flattened first: see write()
const ATTR_NAME = /^[^\s"'<>\/=]+$/; // a key from a schema's `attrs` is not checked by the parser
const FOOTNOTES = { type: '#footnotes' }; // the work item that starts the footnote section
const TOC_IN = { type: '#toc-in' }; // around a toc's entries: their links and ids are left out
const TOC_OUT = { type: '#toc-out' };

// ---------------------------------------------------------------- escaping

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escChar = (c) => ESC[c];
// Text: `<`, `>`, `&` and `"` escaped.
const TEXT = /[&<>"]/;
const TEXT_ALL = /[&<>"]/g;
const VALUE = /[&<"]/;
const VALUE_ALL = /[&<"]/g;
const esc = (s) => (TEXT.test(s) ? s.replace(TEXT_ALL, escChar) : s);
// A decoded value in an attribute (a URL, a title): every `&` escaped.
const escValue = (s) => (VALUE.test(s) ? s.replace(VALUE_ALL, escChar) : s);
// An author's attribute value: `"`, `<` and `&` escaped, a
// well-formed entity kept as written.
const ATTR = /&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{0,47});|[&<"]/g;
const escAttr = (s) => (VALUE.test(s) ? s.replace(ATTR, (m, body) => (body !== undefined && decode(body) !== null ? m : escChar(m[0]) + m.slice(1))) : s);
// An entity's spelling, as the parser keeps it: anything else (a tree from
// elsewhere) is written as its decoded text.
const ENTITY = /^&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{0,47});$/;

// Whether a URL may be emitted under `safe`: http(s), mailto or relative.
// The browser decodes entities and drops tabs, newlines and leading
// controls before it reads the scheme, so the check does too.
const decodeEntities = (v) => v.replace(/&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{0,47});/g, (m, b) => decode(b) || m);
function safeUrl(v, entities) {
  let s = entities ? decodeEntities(v) : v;
  s = s.replace(/[\t\n\r]/g, '').replace(/^[\x00-\x20]+/, '');
  const m = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(s);
  return !m || SAFE_SCHEME.test(m[1]);
}

// ---------------------------------------------------------------- state

// One emit at a time, as one parse at a time: the state lives here.
let out = null; // the output: flat chunks …
let buf = ''; // … and the one being built
let work = null; // the stack of pending nodes and strings
let positions = true;
let safe = false;
let cssom = false;
let layout = null;
let mathml = true; // opts.math !== 'tex': formulas as MathML
let say = null; // the emitter's own words, in the note's label language (WORDS)
let prefix = ''; // opts.idPrefix: before every id and fragment link, so an untrusted root cannot clash with the page's ids
let section = false; // true once the footnote section is being written
let inToc = 0; // inside a toc entry: no nested links, no ids
let fnDefs = null; // identifier -> footnoteDefinition
let names = null; // see named(): containers' …
let inlineNames = null; // … and leaves' and inline elements'
let classes = null; // ` class="…"` for luccet's own tokens, by token list
let fnPara = null; // the paragraph that ends with the back link …
let fnBack = '';
let taskPara = null; // … and the one that starts with a task checkbox
let taskBox = '';

// The output budget: opts.maxOutput, else 64 M characters. Past it the
// walk stops and the note gets an output.limit diagnostic, where a note
// built to amplify (something huge repeated) used to end in a RangeError.
const MAX_OUTPUT = 64 * 1024 * 1024;
const OVER = { type: '#over' }; // thrown by write past the budget
let total = 0; // characters written so far
let limit = MAX_OUTPUT;
const ORIGIN = { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } };

// Appends to the current chunk. A full chunk is flattened (a regexp test
// flattens its subject) and set aside, so the output under construction is a
// few flat strings, not a graph of small ones that every young-generation
// collection would copy.
const write = (s) => {
  const room = limit - total;
  if (s.length > room) {
    buf += s.slice(0, room); // exactly the budget, then the cut
    total = limit;
    throw OVER;
  }
  total += s.length;
  if ((buf += s).length > 16384) FLAT.test(buf), out.push(buf), (buf = '');
};
const luccet = (node) => (node.data && node.data.luccet) || {};
// A list of nodes still to write, from index i. Children go on the stack as
// one cursor, not one item each: next() writes them in place and stops only
// at a child that pushed work of its own.
function Cursor(list, i) {
  this.list = list;
  this.i = i;
}
const kids = (list) => {
  if (list && list.length) work.push(new Cursor(list, 0));
};
// The children as one string when every one is an atom, else null; for
// short lists (titles, toc entries) that are kept as strings.
function flat(list) {
  if (!list) return '';
  let s = '';
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const h = c && typeof c === 'object' ? atom(c) : '';
    if (h === null) return null;
    s += h;
  }
  return s;
}

// The HTML of a node written whole, with no children to walk, or null.
function atom(n) {
  const a = n.attributes;
  switch (n.type) {
    case 'text': {
      const e = n.data && n.data.luccet && n.data.luccet.entity;
      return e && typeof e === 'string' && ENTITY.test(e) ? e : esc(n.value || ''); // an entity as written
    }
    case 'break':
      return '<br>\n';
    case 'inlineCode':
      return `<code${attrs(a)}>${esc(n.value || '')}</code>`;
    case 'inlineMath': {
      const f = formula(n, false);
      return `<span${attrs(a, f.cls, '', pos(n) + f.attrs)}>${f.body}</span>`;
    }
    case 'image':
      return image(n, a);
    case 'footnoteReference':
      return footnoteReference(n, a);
    case 'html':
      return html(n);
    case 'ref': {
      // Unresolved, or in a toc: its literal text, when that is plain text;
      // with attributes, in a span that carries them, so its id names it.
      if (luccet(n).resolved && !inToc) return null;
      const text = !n.children || !n.children.length ? esc(`@${n.id}`) : n.children.length === 1 && n.children[0].type === 'text' ? atom(n.children[0]) : null;
      return text !== null && a && !inToc ? `<span${attrs(a)}>${text}</span>` : text;
    }
    default:
      return null;
  }
}
// Writes open, then the children: atoms in place, and from the first child
// that is not one, a cursor, with close pushed after it. Most elements hold
// only atoms (text, code, math), so most are written here whole.
function wrapped(open, list, close) {
  let s = open; // gathered here, written every 16 KB
  const n = list ? list.length : 0;
  for (let i = 0; i < n; i++) {
    const c = list[i];
    const h = c && typeof c === 'object' ? atom(c) : '';
    if (h === null) {
      write(s);
      work.push(close, new Cursor(list, i));
      return;
    }
    if ((s += h).length > 16384) write(s), (s = '');
  }
  write(s + close);
}
const pos = (node) => (positions && node.position ? ` data-pos="${+node.position.start.line}:${+node.position.start.column}"` : ''); // numbers, whatever the tree holds

// ` id="…" class="…"`, luccet's own attributes (`extra`, already escaped),
// then the author's in order. `pre` and `post` are luccet's
// class tokens before and after the author's; `skip` is a key emitted by the
// caller instead.
function attrs(a, pre, post, extra, skip, fence) {
  if (!a) {
    // Luccet's own tokens only: names are NAME characters, nothing to escape.
    const cls = post ? (pre ? `${pre} ${post}` : post) : pre;
    if (!cls) return extra || '';
    let c = classes.get(cls);
    if (c === undefined) classes.set(cls, (c = ` class="${cls}"`));
    return extra ? c + extra : c;
  }
  let s = '';
  if (a.id != null && a.id !== '' && !inToc) s += ` id="${escAttr(prefix + String(a.id))}"`;
  let cls = pre || '';
  if (a.class) cls = cls ? `${cls} ${a.class}` : String(a.class);
  if (post) cls = cls ? `${cls} ${post}` : post;
  if (cls) s += ` class="${escAttr(cls)}"`;
  if (extra) s += extra;
  for (const k in a) {
    if (k === 'id' || k === 'class' || k === skip || RESERVED_KEYS.has(k) || (fence && FENCE_KEYS.has(k)) || !ATTR_NAME.test(k)) continue;
    const v = a[k] == null ? '' : String(a[k]);
    // HTML reads attribute names without case, so does the check (a schema's `attrs` may spell one as it likes).
    const lower = k.toLowerCase();
    if (safe && !safeAttr(lower, v)) continue;
    s += v === '' ? ` ${k}` : ` ${k}="${escAttr(v)}"`;
  }
  return s;
}
// A srcset is decoded before it is split: the browser reads `&#44;` as the
// comma between two candidates, so the check must see the same candidates.
const safeSet = (k, v) => (k === 'srcset' ? decodeEntities(v).split(',').every((c) => safeUrl(c.trim().split(/\s+/)[0] || '', false)) : safeUrl(v, true));

// The few words the emitter writes itself, for assistive technology: the
// footnote section's name, a back link's, a task checkbox's state. Picked by
// the note's label language as a schema label map is (src/schema.js pick),
// English when the language has none; opts.strings (window.LUCCET.strings in
// the browser) overrides a key with a string of its own.
const WORDS = {
  footnotes: { en: 'Footnotes', de: 'Fußnoten', fr: 'Notes de bas de page', es: 'Notas al pie', pt: 'Notas de rodapé', it: 'Note a piè di pagina', nl: 'Voetnoten' },
  back: { en: 'Back to the text', de: 'Zurück zum Text', fr: 'Retour au texte', es: 'Volver al texto', pt: 'Voltar ao texto', it: 'Torna al testo', nl: 'Terug naar de tekst' },
  done: { en: 'Done', de: 'Erledigt', fr: 'Fait', es: 'Hecho', pt: 'Feito', it: 'Fatto', nl: 'Gedaan' },
  todo: { en: 'Not done', de: 'Offen', fr: 'À faire', es: 'Pendiente', pt: 'Pendente', it: 'Da fare', nl: 'Te doen' },
};
const words = (lang, given) => Object.fromEntries(Object.keys(WORDS).map((k) => [k, escAttr(given && typeof given[k] === 'string' ? given[k] : pick(WORDS[k], lang))]));

// ---------------------------------------------------------------- the walk

function emit(ast, opts) {
  out = [];
  buf = '';
  work = [FOOTNOTES, ast];
  positions = !opts || opts.positions !== false;
  safe = !!(opts && opts.safe);
  cssom = !!(opts && opts.cssom);
  layout = opts && opts.layout && typeof opts.layout.add === 'function' ? opts.layout : null;
  mathml = !(opts && opts.math === 'tex');
  say = words((opts && opts.lang) || (ast && ast.data && ast.data.luccet && ast.data.luccet.lang) || '', opts && opts.strings && typeof opts.strings === 'object' ? opts.strings : null);
  prefix = opts && typeof opts.idPrefix === 'string' ? opts.idPrefix : '';
  section = false;
  inToc = 0;
  fnDefs = new Map();
  names = new Map();
  inlineNames = new Map();
  classes = new Map();
  fnPara = taskPara = null;
  total = 0;
  const max = opts && opts.maxOutput;
  limit = typeof max === 'number' && Number.isFinite(max) && max > 0 ? Math.floor(max) : MAX_OUTPUT;
  try {
    try {
      while (work.length) {
        const it = work.pop();
        if (typeof it === 'string') write(it);
        else if (it instanceof Cursor) next(it);
        else if (it === FOOTNOTES) footnotes(ast);
        else if (it === TOC_IN) inToc++;
        else if (it === TOC_OUT) inToc--;
        else if (it && typeof it === 'object') node(it);
      }
    } catch (e) {
      if (e !== OVER) throw e;
      overflow(ast);
    }
    // The flat chunks as one string. Concatenated, not joined: whoever uses
    // the HTML (the mount's `<main>` wrapper and innerHTML, a file write)
    // flattens it once anyway, so a join would copy everything twice.
    let html = '';
    for (let i = 0; i < out.length; i++) html += out[i];
    return html + buf;
  } finally {
    out = work = fnDefs = names = inlineNames = classes = fnPara = taskPara = null; // keep nothing of this note alive
    buf = '';
  }
}

// Past the budget: the HTML written so far is returned as it is, and the
// tree carries the diagnostic (ast.data.luccet.diagnostics, where the
// transforms put theirs, which the runtime and luccet build read after emit).
function overflow(ast) {
  const t = (ast.data || (ast.data = {})).luccet || (ast.data.luccet = {});
  (t.diagnostics || (t.diagnostics = [])).push({
    code: 'output.limit',
    severity: 'error',
    message: `the note's HTML is longer than ${limit.toLocaleString('en')} characters, so it is cut short there`,
    hint: 'something very large is repeated: shorten it, or raise maxOutput',
    position: ORIGIN,
  });
}

// Writes a cursor's nodes until one pushes work; the cursor, when it has
// more, waits under that work.
function next(c) {
  const list = c.list;
  let s = ''; // atoms, gathered and written every 16 KB
  while (c.i < list.length) {
    const n = list[c.i++];
    if (!n || typeof n !== 'object') continue;
    const h = atom(n);
    if (h !== null) {
      if ((s += h).length > 16384) write(s), (s = '');
      continue;
    }
    if (s) write(s), (s = '');
    const more = c.i < list.length;
    if (more) work.push(c);
    const top = work.length;
    node(n);
    if (work.length !== top) return;
    if (more) work.pop();
  }
  if (s) write(s);
}

function node(n) {
  const a = n.attributes;
  switch (n.type) {
    case 'root':
      return kids(n.children);
    case 'paragraph':
      return paragraph(n, a);
    case 'heading': {
      const d = n.depth >= 1 && n.depth <= 6 ? n.depth : 6;
      return wrapped(`<h${d}${attrs(a)}>`, n.children, `</h${d}>\n`);
    }
    case 'thematicBreak':
      return void write(`<hr${attrs(a)}>\n`);
    case 'blockquote':
      write(`<blockquote${attrs(a)}>\n`);
      work.push('</blockquote>\n');
      return kids(n.children);
    case 'list': {
      const tag = n.ordered ? 'ol' : 'ul';
      const start = n.ordered && typeof n.start === 'number' && isFinite(n.start) && n.start !== 1 ? ` start="${n.start}"` : '';
      write(`<${tag}${attrs(a, '', '', start)}>\n`);
      work.push(`</${tag}>\n`);
      return kids(n.children);
    }
    case 'listItem':
      return listItem(n, a);
    case '#row':
      return row(n);
    case '#toc':
      return tocNext(n);
    case 'code':
      return code(n, a);
    case 'math':
      return math(n, a);
    case 'table':
      write(`<table${attrs(a)}>\n`);
      return table(n, null, null);
    case 'containerDirective':
      return container(n, a);
    case 'leafDirective':
      return leaf(n, a);
    case 'textDirective':
      return inlineElement(n, a);
    case 'cell':
      write(`<div${attrs(a, 't-cell', '', pos(n))}>\n`);
      work.push('</div>\n');
      return kids(n.children);
    case 'attributes': // an attribute line that binds to nothing, shown as text
      return void write(`<p>${esc(n.value || '')}</p>\n`);
    case 'footnoteDefinition':
      return footnoteDefinition(n);
    case 'emphasis':
      return wrap(n, 'em', a);
    case 'strong':
      return wrap(n, 'strong', a);
    case 'delete':
      return wrap(n, 'del', a);
    case 'mark':
      return wrap(n, 'mark', a);
    case 'span': // a bare `[…]{…}` span: no data-t
      return wrap(n, 'span', a, attrs(a, '', '', pos(n)));
    case 'link':
      return link(n, a);
    case 'ref':
      return ref(n, a);
    default: {
      const h = atom(n);
      if (h !== null) return void write(h);
      // An unknown node (an add-on's): its children, or its value as text.
      if (n.children) return kids(n.children);
      if (typeof n.value === 'string') write(esc(n.value));
    }
  }
}

function wrap(n, tag, a, at) {
  wrapped(`<${tag}${at === undefined ? attrs(a) : at}>`, n.children, `</${tag}>`);
}

// ---------------------------------------------------------------- blocks

function paragraph(n, a) {
  const open = `<p${attrs(a, luccet(n).junk ? 't-error' : '')}>`; // junk after a container's opener, shown as text
  wrapped(n === taskPara ? open + taskBox : open, n.children, n === fnPara ? `${fnBack}</p>\n` : '</p>\n');
}

// Tight items hold their paragraphs' inline content directly; a task
// item starts with a disabled checkbox, inside the first paragraph when loose.
function listItem(n, a) {
  const task = n.checked === true || n.checked === false;
  const box = task ? `<input type="checkbox"${n.checked ? ' checked' : ''} disabled aria-label="${n.checked ? say.done : say.todo}">` : '';
  const list = n.children || [];
  const first = list[0];
  const bare = !n.spread && first && first.type === 'paragraph' && !first.attributes;
  let open = `<li${attrs(a, task ? 't-task' : '')}>`;
  if (task && bare) open += box + ' ';
  else if (task && first && first.type === 'paragraph') (taskPara = first), (taskBox = box + ' ');
  else if (task) open += box;
  if (bare && list.length === 1) return wrapped(open, first.children, '</li>\n'); // the common item
  write(open);
  work.push('</li>\n');
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i];
    if (!n.spread && c.type === 'paragraph' && !c.attributes) kids(c.children);
    else work.push(c);
  }
}

// An untitled fence is `pre[data-t=code]` with the author's attributes;
// a titled one is a listing, `figure.t-block.code` with them, its `pre`
// keeping the line-number data.
function code(n, a) {
  const t = luccet(n);
  const lang = n.lang ? `<code class="language-${escValue(n.lang)}">` : '<code>';
  const hl = t.hl == null ? null : Array.isArray(t.hl) ? t.hl : [];
  const start = typeof t.start === 'number' && isFinite(t.start) ? t.start : null;
  const wrapLines = !!t.lines || hl !== null || start !== null;
  let data = t.lines ? ' data-lines' : '';
  if (start !== null) data += ` data-start="${start}"`;
  // The counter's start: --t-start in an inline style, through the CSSOM at
  // runtime, or on a collected layout class in a static build.
  const startStyle = start !== null && !cssom && !layout ? `--t-start:${start}` : null;
  const layoutStart = layout && start !== null ? layout.add('start', String(start)) : '';
  if (t.hl != null) data += ` data-hl="${escValue(String(t.hlText != null ? t.hlText : Array.isArray(t.hl) ? t.hl.join(',') : t.hl))}"`;
  const meta = n.meta != null ? ` data-meta="${escValue(n.meta)}"` : ''; // the rest of the info string, verbatim
  let body = n.value || '';
  if (wrapLines) {
    const marked = new Set(hl || []);
    const lines = body.split('\n');
    const first = start === null ? 1 : start;
    for (let i = 0; i < lines.length; i++) lines[i] = `<span class="t-line${marked.has(first + i) ? ' t-hl' : ''}">${esc(lines[i])}</span>`;
    body = lines.join('\n');
  } else body = esc(body);
  const pre = `${lang}${body}</code></pre>`;
  const titled = Array.isArray(t.title) && (t.title.length > 0 || !!t.text);
  if (!titled) {
    const own = a && a.style != null && a.style !== '' && !safe ? String(a.style) : '';
    const style = startStyle ? ` style="${escAttr(own ? `${startStyle};${own}` : startStyle)}"` : '';
    return void write(`<pre${attrs(a, layoutStart, '', ` data-t="code"${data}${style}${meta}${pos(n)}`, startStyle ? 'style' : null, true)}>${pre}\n`);
  }
  write(`<figure${attrs(a, 't-block code', '', ` data-t="code"${meta}${pos(n)}`, null, true)}><pre${data}${layoutStart ? ` class="${layoutStart}"` : ''}${startStyle ? ` style="${startStyle}"` : ''}>${pre}`);
  work.push('</figure>\n');
  title(titleSlot(t.slot || 'figcaption'), t.text, t.title);
}

// Raw HTML byte for byte; an unclosed comment or raw-text block as escaped
// source in `pre.t-error`.
function html(n) {
  const t = luccet(n);
  const v = n.value || '';
  const inline = t.kind === 'inline';
  if (t.unclosed) return `<pre class="t-error"${pos(n)}>${esc(v)}</pre>\n`;
  if (safe) return inline ? esc(v) : `<pre>${esc(v)}</pre>\n`;
  return inline ? v : `${v}\n`;
}

// Display math: `div.t-eq` holding `span.t-math[data-display]` and the
// number; an unclosed one as escaped source in `div.t-eq.t-error`.
function math(n, a) {
  const t = luccet(n);
  if (t.unclosed) return void write(`<div${attrs(a, 't-eq t-error', '', pos(n))}>${esc(t.source != null ? t.source : n.value || '')}</div>\n`);
  const no = t.text ? `<span class="t-eqno">${esc(String(t.text))}</span>` : '';
  const f = formula(n, true);
  write(`<div${attrs(a, 't-eq')}><span class="${f.cls}" data-display${pos(n)}${f.attrs}>${f.body}</span>${no}</div>\n`);
}

// A formula's class, attributes and content: its MathML, from the math
// transform (or translated here, for a tree that has not been through it),
// with its TeX in data-tex; its TeX as text with {math: 'tex'}, and marked
// t-error when it does not translate.
function formula(n, display) {
  const v = n.value || '';
  if (!mathml) return { cls: 't-math', attrs: '', body: esc(v) };
  const t = luccet(n);
  let m = t.mathml;
  if (typeof m === 'string' && safe && !mathShape(m)) m = undefined;
  if (typeof m !== 'string' && !t.texError) m = tex.render(v, { display }).mathml;
  const data = ` data-tex="${escValue(v)}"`;
  return m ? { cls: 't-math', attrs: data, body: m } : { cls: 't-math t-error', attrs: data, body: esc(v) };
}

// A pipe table: `thead` from the first row unless headerless, `tbody` unless
// header-only; missing cells emitted empty; alignment on every cell of its
// column. Writes after the caller's opening `<table…>`.
function table(n, caption, label) {
  const rows = n.children || [];
  const align = n.align || [];
  const head = luccet(n).headerless ? 0 : Math.min(1, rows.length);
  work.push('</table>\n');
  if (rows.length > head) {
    const td = align.map((al) => cellOpen('td', al)); // each column's opening tag
    work.push('</tbody>\n');
    for (let r = rows.length - 1; r >= head; r--) work.push(new Row(rows[r], td, 'td'));
    work.push('<tbody>\n');
  }
  if (head) {
    work.push('</thead>\n');
    work.push(new Row(rows[0], align.map((al) => cellOpen('th', al)), 'th'));
    work.push('<thead>\n');
  }
  if (caption) title('caption', label, caption.children);
}

// A row still to write, from cell i: a work item, so that a cell holding
// more than atoms suspends the row and resumes it. `opens` holds each
// column's opening tag.
function Row(row, opens, tag) {
  this.type = '#row';
  this.row = row;
  this.opens = opens;
  this.tag = tag;
  this.i = 0;
}
const cellOpen = (tag, al) => {
  const cls = layout && al ? ` class="${layout.add('align', String(al))}"` : '';
  const style = !layout && al ? ` ${cssom ? 'data-t-align="' : 'style="text-align:'}${escValue(String(al))}"` : '';
  return `<${tag}${tag === 'th' ? ' scope="col"' : ''}${cls}${style}>`;
};

function row(it) {
  const list = (it.row && it.row.children) || [];
  const opens = it.opens;
  const plain = it.tag === 'th' ? '<th scope="col">' : '<td>'; // an extra cell's
  const close = it.tag === 'th' ? '</th>' : '</td>';
  let s = it.i === 0 ? '<tr>' : ''; // gathered here, written every 16 KB
  while (it.i < list.length) {
    const k = it.i++;
    const cell = list[k];
    s += k < opens.length ? opens[k] : plain;
    const inl = (cell && cell.children) || [];
    for (let j = 0; j < inl.length; j++) {
      const c = inl[j];
      const h = c && typeof c === 'object' ? atom(c) : '';
      if (h === null) {
        write(s);
        work.push(it, close, new Cursor(inl, j));
        return;
      }
      s += h;
    }
    if ((s += close).length > 16384) write(s), (s = '');
  }
  for (let i = list.length; i < opens.length; i++) s += opens[i] + close;
  write(s + '</tr>\n');
}

// A title slot: the label first, then a space and the title. Pushed, so
// it is written next.
function title(slot, label, inlines) {
  const has = inlines && inlines.length > 0;
  if (!label && !has) return;
  const open = `<${slot} class="t-title">${label ? `<span class="t-label">${esc(String(label))}</span>${has ? ' ' : ''}` : ''}`;
  const f = flat(inlines);
  if (f !== null) return void work.push(open + f + `</${slot}>`);
  work.push(`</${slot}>`);
  kids(inlines);
  work.push(open);
}

// ---------------------------------------------------------------- named elements

// Luccet's class tokens and data-t for a named element: its name as a class
// unless reserved, `t-cols` after the author's classes, and the grid as the
// first declaration of `style`, or data-t-cols under `cssom`.
// `tag` is the element's: under `safe` a <button> is type=button, so that
// an untrusted root inside the host's form cannot submit it.
function named(n, a, block, tag) {
  const t = luccet(n);
  const name = String(n.name);
  const cache = block ? names : inlineNames;
  let parts = cache.get(name); // [class tokens, data-t], the same for every element of a name
  if (!parts) cache.set(name, (parts = [block + (isReservedName(name) || !FULL_NAME.test(name) ? '' : (block ? ' ' : '') + name), ` data-t="${escValue(name)}"`])); // a name a tree made up is no class
  const pre = parts[0];
  let post = t.cols != null && t.cols !== '' ? 't-cols' : '';
  let extra = parts[1];
  let skip = null;
  if (t.cols != null && t.cols !== '') {
    const own = a && typeof a.style === 'string' && a.style.startsWith('--t-cols:');
    const cols = String(t.cols);
    if (!own && (!safe || /^[-\w\s.,%()/+*]*$/.test(cols)) && !(safe && /url|expression|\\/i.test(cols))) {
      if (layout) {
        const cls = layout.add('cols', cols);
        if (cls) post += ` ${cls}`;
      }
      else if (cssom) extra += ` data-t-cols="${escAttr(cols)}"`;
      else {
        extra += ` style="${escAttr(`--t-cols:${cols}${a && a.style != null && a.style !== '' && !safe ? `;${a.style}` : ''}`)}"`;
        skip = 'style';
      }
    }
  }
  if (safe && tag === 'button') (extra += ' type="button"'), (skip = 'type');
  return attrs(a, pre, post, extra + pos(n), skip);
}

// A container, its title slot, body and end mark.
function container(n, a) {
  const t = luccet(n);
  const name = n.name;
  if (name === 'meta') return; // nothing: the runtime writes it into the head
  if (name === 'use') return; // nothing: the add-ons it lists are loaded, not shown
  // The author's id, classes and keys are carried, as on any element; the
  // runtime finds macros by `.t-macros`, and `hidden` is luccet's.
  if (name === 'macros') return void write(`<div${attrs(a, 't-macros', '', ` hidden${pos(n)}`, 'hidden')}>${esc(n.value || '')}</div>\n`);
  if (VERBATIM_ERROR.has(name)) return void write(`<pre${attrs(a, 't-error', '', pos(n))}>${esc(n.value || '')}</pre>\n`);
  const tag = elementTag(t.tag, 'block', 'div');
  const list = n.children || [];
  const label = list[0] && list[0].data && list[0].data.directiveLabel ? list[0] : null;
  const b = label ? 1 : 0; // the body is list[b…]
  const one = list.length === b + 1 ? list[b] : null; // a body of one block
  const open = `<${tag}${named(n, a, 't-block')}>`;
  // A merged table: the container is the <table>, its title the caption.
  if (tag === 'table' && one && one.type === 'table') {
    write(`${open}\n`);
    return table(one, label || { children: [] }, t.text);
  }
  write(open);
  work.push(`</${tag}>\n`);
  const slot = t.slot !== undefined ? titleSlot(t.slot) : label && label.children && label.children.length ? SLOT[tag] || 'div' : t.text ? SLOT[tag] || 'div' : null;
  const last = slot === 'figcaption';
  if (slot && last) title(slot, t.text, label && label.children);
  if (t.end != null && t.end !== '') work.push(`<span class="t-end" aria-hidden="true">${esc(String(t.end))}</span>`);
  if (typeof n.value === 'string') work.push(esc(n.value)); // a `{raw}` body: one escaped text
  else if (tag === 'figure' && one && imageOnly(one)) kids(one.children); // a figure's lone image: no `<p>`
  else if (list.length > b) work.push(new Cursor(list, b));
  if (slot && !last) title(slot, t.text, label && label.children);
}

const imageOnly = (p) => p.type === 'paragraph' && !p.attributes && p.children && p.children.length === 1 && p.children[0].type === 'image';

// The label of a leaf or inline element counted or labelled by its schema
// (data.luccet.text), as its first child: `span.t-label`, then a space when
// content follows, as in a container's title. A void
// element has nowhere to put it.
function label(t, more) {
  return t.text ? `<span class="t-label">${esc(String(t.text))}</span>${more ? ' ' : ''}` : '';
}

// A leaf; a void element gets no content, which follows it in a
// paragraph; a toc leaf holds its list.
function leaf(n, a) {
  const t = luccet(n);
  const tag = elementTag(t.tag, 'leaf', 'div');
  if (Array.isArray(t.toc)) return toc(n, a, tag, t.toc, t);
  const open = `<${tag}${named(n, a, '')}>`;
  if (VOID.has(tag)) {
    write(`${open}\n`);
    if (n.children && n.children.length) {
      work.push('</p>\n');
      kids(n.children);
      work.push('<p>');
    }
    return;
  }
  wrapped(open + label(t, n.children && n.children.length > 0), n.children, `</${tag}>\n`);
}

// A toc: its element holding `ol > li > a`, a nested `ol` for each deeper
// level, after the label when the schema gives one; an empty toc emits nothing.
function toc(n, a, tag, entries, t) {
  if (entries.length) tocNext(new Toc(`<${tag}${named(n, a, '')}>${label(t, true)}`, `</${tag}>\n`, entries));
}

// A toc still to write, from entry i: a work item, so that an entry whose
// title is more than atoms suspends it, as a row does.
function Toc(open, close, entries) {
  this.type = '#toc';
  this.open = open;
  this.close = close;
  this.entries = entries;
  this.levels = []; // the depth of each open <ol>
  this.i = 0;
}

function tocNext(t) {
  const { entries, levels } = t;
  let s = t.i === 0 ? t.open : ''; // gathered here, written every 16 KB
  while (t.i < entries.length) {
    const e = entries[t.i++];
    const d = e.depth;
    if (!levels.length || d > levels[levels.length - 1]) (s += '<ol><li><a href="#'), levels.push(d);
    else {
      while (levels.length > 1 && d < levels[levels.length - 1]) (s += '</li></ol>'), levels.pop();
      if (d > levels[levels.length - 1]) (s += '<ol><li><a href="#'), levels.push(d);
      else s += '</li><li><a href="#';
    }
    s += escAttr(prefix + String(e.id));
    s += '">';
    const list = e.children || [];
    for (let j = 0; j < list.length; j++) {
      const c = list[j];
      const h = c && typeof c === 'object' ? atom(c) : '';
      if (h === null) {
        write(s);
        work.push(t, '</a>', TOC_OUT, new Cursor(list, j), TOC_IN);
        return;
      }
      s += h;
    }
    if ((s += '</a>').length > 16384) write(s), (s = '');
  }
  while (levels.length) (s += '</li></ol>'), levels.pop();
  write(s + t.close);
}

// An inline element, its label first; a void one is followed by its content.
function inlineElement(n, a) {
  const t = luccet(n);
  const tag = elementTag(t.tag, 'inline', 'span');
  if (VOID.has(tag)) return void (write(`<${tag}${named(n, a, '', tag)}>`), kids(n.children));
  wrapped(`<${tag}${named(n, a, '', tag)}>${label(t, n.children && n.children.length > 0)}`, n.children, `</${tag}>`);
}

// ---------------------------------------------------------------- inline

function link(n, a) {
  if (inToc) return kids(n.children);
  let url = n.url == null ? '' : String(n.url);
  if (prefix && url[0] === '#') url = `#${prefix}${url.slice(1)}`; // a fragment link stays within the root
  const href = safe && !safeUrl(url, false) ? '' : ` href="${escValue(url)}"`;
  const title = n.title != null && !(a && 'title' in a) ? ` title="${escValue(String(n.title))}"` : '';
  wrapped(`<a${href}${title}${attrs(a, '', '', '', 'href')}>`, n.children, '</a>');
}

function image(n, a) {
  const url = n.url == null ? '' : String(n.url);
  const src = safe && !safeUrl(url, false) ? '' : ` src="${escValue(url)}"`;
  const alt = a && 'alt' in a ? '' : ` alt="${escValue(n.alt == null ? '' : String(n.alt))}"`; // an alt= attribute wins
  const title = n.title != null && !(a && 'title' in a) ? ` title="${escValue(String(n.title))}"` : '';
  return `<img${attrs(a, '', '', `${src}${alt}${title}`, 'src')}>`;
}

// A resolved reference is `a.t-ref` holding its text; an unresolved
// one is its literal text.
function ref(n, a) {
  if (!luccet(n).resolved || inToc) {
    const h = atom(n); // its literal text
    if (h !== null) return void write(h);
    return a && !inToc ? wrapped(`<span${attrs(a)}>`, n.children, '</span>') : kids(n.children);
  }
  wrapped(`<a${attrs(a, 't-ref', '', ` href="#${escAttr(prefix + String(n.id))}"`, 'href')}>`, n.children, '</a>');
}

// A footnote reference: `sup.t-fnref > a`, or the literal text when it did
// not resolve.
function footnoteReference(n, a) {
  const t = luccet(n);
  if (inToc) return '';
  if (t.resolved === false || t.target == null || t.number == null) return esc(`[^${n.label}]`);
  const open = a ? `<sup${attrs(a, 't-fnref')}><a role="doc-noteref"` : '<sup class="t-fnref"><a role="doc-noteref"';
  const id = t.id != null ? ` id="${escAttr(prefix + String(t.id))}"` : '';
  const num = typeof t.number === 'number' ? t.number : esc(String(t.number));
  return `${open}${id} href="#${escAttr(prefix + String(t.target))}">${num}</a></sup>`;
}

// ---------------------------------------------------------------- footnotes

// In the body a definition emits nothing; it is collected, unless dropped.
// In the section it is an `li` whose last paragraph ends with the back link,
// or which gets a paragraph for it.
function footnoteDefinition(n) {
  const t = luccet(n);
  if (!section) {
    if (!t.dropped && !fnDefs.has(n.identifier)) fnDefs.set(n.identifier, n);
    return;
  }
  const list = n.children || [];
  const back = t.backref != null ? `<a class="t-fnback" href="#${escAttr(prefix + String(t.backref))}" aria-label="${say.back}">↩</a>` : '';
  write(`<li${t.id != null ? ` id="${escAttr(prefix + String(t.id))}"` : ''}>`);
  work.push('</li>\n');
  const last = list[list.length - 1];
  if (back && last && last.type === 'paragraph') (fnPara = last), (fnBack = ` ${back}`);
  else if (back) work.push(`<p>${back}</p>`);
  kids(list);
}

// The section after all content, in the transforms' order.
function footnotes(ast) {
  const order = ast && ast.data && ast.data.luccet && ast.data.luccet.footnotes;
  section = true;
  if (!Array.isArray(order)) return;
  const defs = order.map((id) => fnDefs.get(id)).filter(Boolean);
  if (!defs.length) return;
  write(`<section class="t-footnotes" role="doc-endnotes" aria-label="${say.footnotes}"><ol>\n`);
  work.push('</ol></section>\n');
  kids(defs);
}

module.exports = { emit };
  };
  // ---- src/css.js
  defs['css'] = function (module, exports, require) {
// The base stylesheet, injected by the runtime as <style id="luccet-style"> and
// published as luccet.css. It is functional only: a note looks like plain HTML,
// as the browser draws it (light or dark, by the reader's system), and this
// adds what Luccet's own constructs need to work: line numbers and highlighted
// lines, grids, math (a math font, and what Chromium's MathML leaves to CSS),
// an equation's number at its end, the end mark, task lists,
// scrolling where content would overflow, visible errors and the diagnostics
// panel, math and code isolated as LTR in an RTL note, and print without
// clipping. The look (a reading column, type, a palette) is a theme's
// (github.com/Luccet/themes). The --t-* properties are the contract between
// the two: here they default to the system's colours, or to colours of their
// own where the system has none (errors, a highlighted line). Code's colours,
// --t-code-*, are the code add-on's (github.com/Luccet/code).

const css = `:root {
  color-scheme: light dark;
  --t-bg: Canvas; --t-fg: CanvasText; --t-muted: CanvasText; --t-line: GrayText; --t-line-strong: GrayText; --t-soft: ButtonFace;
  --t-link: LinkText; --t-mark: #fff2a8; --t-error: #b3261e; --t-error-bg: #fdecea; --t-warn: #8a5300;
  --t-sans: system-ui, sans-serif; --t-mono: monospace;
  --t-math: "Latin Modern Math", "STIX Two Math", "Cambria Math", "Libertinus Math", "TeX Gyre Termes Math", "DejaVu Math TeX Gyre", "Noto Sans Math", math;
}
@media (prefers-color-scheme: dark) {
  :root {
    --t-mark: #5c4d00; --t-error: #ffb4ab; --t-error-bg: #3b1714; --t-warn: #e3b341;
  }
}
/* The page in the system's colours, as the browser draws it, said outright: a theme sets them, and
   a tool reading the page (a contrast check, an add-on) sees what the reader sees. GrayText is
   too faint for text in some browsers, so muted text is the text colour until a theme says otherwise. */
html { background: var(--t-bg); color: var(--t-fg); }
.luccet { overflow-wrap: break-word; }
/* A link in a highlight takes the highlight's text colour: a link colour on yellow is unreadable in dark. */
.luccet mark a { color: inherit; }

/* Media keep their aspect ratio when max-width shrinks them, and stay in the page. */
.luccet :is(img, video, canvas, picture) { max-inline-size: 100%; height: auto; }
.luccet :is(iframe, embed, object) { max-inline-size: 100%; }

/* Code: long lines scroll; math and code read left to right in a right-to-left note. */
.t-math, .luccet :is(pre, code, kbd, samp) { direction: ltr; unicode-bidi: isolate; }
.luccet pre { text-align: start; overflow-x: auto; }
.luccet pre[data-lines] code { counter-reset: t-line; }
.luccet pre[data-lines][data-start] code { counter-reset: t-line calc(var(--t-start, 1) - 1); } /* --t-start: the emitter's, or the runtime's (CSSOM) */
.luccet pre[data-lines] .t-line::before {
  counter-increment: t-line; content: counter(t-line); display: inline-block; min-inline-size: 2.5ch;
  margin-inline-end: 1.5ch; text-align: end; color: var(--t-muted); user-select: none;
}
.luccet .t-hl { display: inline-block; min-inline-size: 100%; background: var(--t-mark); }

/* Tables scroll when wider than the page. */
.luccet table { display: block; inline-size: max-content; max-inline-size: 100%; overflow-x: auto; }

/* A generated label reads as one; the end mark sits at the end. */
.t-label { font-weight: bold; }
.t-end { display: block; text-align: end; }

/* Grids: --t-cols from cols= or the cell count; one column on narrow screens. */
.t-cols { display: grid; grid-template-columns: var(--t-cols, repeat(auto-fit, minmax(12rem, 1fr))); gap: 1rem 1.5rem; }
.t-cols > * { margin: 0; min-inline-size: 0; }
.t-cols > .t-title { grid-column: 1 / -1; }
.t-cell { min-inline-size: 0; }
@media (max-width: 36rem) { .t-cols { grid-template-columns: minmax(0, 1fr); } }

/* Math (src/tex.js) is MathML, laid out by the browser in a math font, one with OpenType's math
   table, which stretches brackets and roots and sizes big operators: --t-math names the common ones
   before the browser's own, which on Linux is often not one. Chromium's MathML leaves table alignment,
   boxes and strikes to CSS; a negative space is a negative margin, in TeX's mu. */
.luccet math { font-family: var(--t-math); }
.luccet mtd { padding: .5ex .4em; }
.luccet mtable.t-align > mtr > mtd { padding-block: .25em; }
.luccet mtable.t-align > mtr > mtd:nth-child(odd) { text-align: right; text-align: -webkit-right; padding-inline-end: 0; }
.luccet mtable.t-align > mtr > mtd:nth-child(even) { text-align: left; text-align: -webkit-left; padding-inline-start: 0; }
.luccet mtable.t-align > mtr > mtd:nth-child(even):not(:last-child) { padding-inline-end: 2em; }
.luccet mtable.t-cases > mtr > mtd { text-align: left; text-align: -webkit-left; padding-inline: 0 1em; }
.luccet mtable.t-substack > mtr > mtd { padding: 0; }
/* A column's alignment, or a \multicolumn's, over its environment's (cases' left) */
.luccet mtable > mtr > mtd.t-left { text-align: left; text-align: -webkit-left; }
.luccet mtable > mtr > mtd.t-center { text-align: center; text-align: -webkit-center; }
.luccet mtable > mtr > mtd.t-right { text-align: right; text-align: -webkit-right; }
.luccet mtd.t-vline { border-inline-start: .06em solid; }
.luccet mtd.t-vline-end { border-inline-end: .06em solid; }
.luccet mtr.t-hline > mtd { border-block-start: .06em solid; }
.luccet mtr.t-hline-end > mtd { border-block-end: .06em solid; }
.luccet mtr.t-hdashline > mtd { border-block-start: .06em dashed; }
.luccet mtr.t-hdashline-end > mtd { border-block-end: .06em dashed; }
.luccet mtr > mtd.t-cline { border-block-start: .06em solid; }
.luccet mtr > mtd.t-cline-end { border-block-end: .06em solid; }
.luccet mrow.t-boxed { border: .06em solid; padding: .2em .3em; }
.luccet mrow.t-overline { border-block-start: .06em solid; padding-block-start: .1em; }
.luccet mrow.t-underline { border-block-end: .06em solid; padding-block-end: .1em; }
.luccet mrow.t-colorbox { padding-inline: .3em; }
.luccet mrow:is(.t-cancel, .t-bcancel, .t-xcancel) { padding-inline: .1em; background-repeat: no-repeat; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
.luccet mrow.t-cancel { background-image: linear-gradient(to top right, transparent calc(50% - .04em), currentColor calc(50% - .04em) calc(50% + .04em), transparent calc(50% + .04em)); }
.luccet mrow.t-bcancel { background-image: linear-gradient(to bottom right, transparent calc(50% - .04em), currentColor calc(50% - .04em) calc(50% + .04em), transparent calc(50% + .04em)); }
.luccet mrow.t-xcancel { background-image: linear-gradient(to top right, transparent calc(50% - .04em), currentColor calc(50% - .04em) calc(50% + .04em), transparent calc(50% + .04em)), linear-gradient(to bottom right, transparent calc(50% - .04em), currentColor calc(50% - .04em) calc(50% + .04em), transparent calc(50% + .04em)); }
.luccet mtext.t-bold { font-weight: bold; }
.luccet mtext.t-italic { font-style: italic; }
.luccet mtext.t-mono { font-family: var(--t-mono); }
.luccet mtext.t-sans { font-family: var(--t-sans); }
.luccet mspace.t-n1 { margin-inline-start: -.0556em; }
.luccet mspace.t-n3 { margin-inline-start: -.1667em; }
.luccet mspace.t-n4 { margin-inline-start: -.2222em; }
.luccet mspace.t-n5 { margin-inline-start: -.2778em; }
.luccet mspace.t-n9 { margin-inline-start: -.5em; }
.luccet mspace.t-n18 { margin-inline-start: -1em; }

/* Display equations scroll rather than overflow; the number sits at the end. */
.t-eq { display: flex; align-items: center; gap: 1rem; overflow-x: auto; overflow-y: hidden; }
.t-eq > .t-math { flex: 1; text-align: center; min-inline-size: 0; }
.t-eqno { white-space: nowrap; }
.t-math[data-display] { display: block; }
.t-macros[hidden] { display: none !important; }

/* A task list's checkbox stands for its bullet. */
.luccet li.t-task { list-style: none; }
.luccet li.t-task > input, .luccet li.t-task > p:first-child > input { margin-inline: -1.4rem .3rem; vertical-align: middle; }

/* Problems stay visible where they are. */
.luccet .t-error { color: var(--t-error); background: var(--t-error-bg); border-inline-start: 3px solid var(--t-error); padding: .3em .6em; white-space: pre-wrap; font-family: var(--t-mono); }
.luccet .t-eq.t-error { display: block; }

/* The diagnostics panel: fixed at the end corner, outside main, never printed. */
.t-diagnostics {
  position: fixed; inset-block-end: .75rem; inset-inline-end: .75rem; z-index: 2147483647;
  max-inline-size: min(40rem, calc(100vw - 1.5rem)); max-block-size: 60vh; overflow: auto;
  background: var(--t-bg); color: var(--t-fg); border: 1px solid var(--t-line-strong); border-inline-start: 4px solid var(--t-error);
  border-radius: 6px; box-shadow: 0 4px 18px rgb(0 0 0 / .18); font: 13px/1.45 var(--t-sans);
}
.t-diagnostics summary { cursor: pointer; padding: .45rem .75rem; font-weight: 600; }
.t-diagnostics ol { margin: 0; padding-block: 0 .6rem; padding-inline: 2.2rem .75rem; }
.t-diagnostics li { margin-block: .35rem; }
.t-diag-sev { font-weight: 700; text-transform: uppercase; font-size: .78em; letter-spacing: .03em; }
.t-diag-error .t-diag-sev { color: var(--t-error); }
.t-diag-warning .t-diag-sev { color: var(--t-warn); }
.t-diag-info .t-diag-sev, .t-diag-at, .t-diag-hint { color: var(--t-muted); }
.t-diag-code { font-family: var(--t-mono); font-size: .95em; }
.t-diag-hint { display: block; }

/* Forced colours (Windows high-contrast themes): the system's palette throughout, a theme's
   colours notwithstanding (!important), so no theme has to repeat this; a highlight keeps its pair. */
@media (forced-colors: active) {
  :root {
    --t-bg: Canvas !important; --t-fg: CanvasText !important; --t-muted: GrayText !important; --t-line: CanvasText !important;
    --t-line-strong: CanvasText !important; --t-soft: Canvas !important; --t-link: LinkText !important; --t-mark: Highlight !important;
    --t-error: CanvasText !important; --t-error-bg: Canvas !important; --t-warn: CanvasText !important;
  }
  .luccet mark, .luccet .t-hl { color: HighlightText; forced-color-adjust: none; }
  .luccet .t-error, .t-diagnostics { forced-color-adjust: none; border-color: CanvasText; }
  .luccet mrow:is(.t-cancel, .t-bcancel, .t-xcancel) { forced-color-adjust: none; }
}

@media print {
  .t-diagnostics { display: none; }
  .luccet > * { content-visibility: visible !important; } /* the runtime's held blocks (src/runtime.js) */
  /* Dark on light paper, whatever the reader's scheme and the theme (!important, so no theme has to
     repeat this): the system's light colours, and these where the system has none. */
  :root {
    color-scheme: light !important;
    --t-bg: Canvas !important; --t-fg: CanvasText !important; --t-muted: GrayText !important; --t-line: GrayText !important;
    --t-line-strong: GrayText !important; --t-soft: ButtonFace !important; --t-link: LinkText !important; --t-mark: #fff2a8 !important;
    --t-error: #b3261e !important; --t-error-bg: #fdecea !important; --t-warn: #8a5300 !important;
  }
  /* What scrolls on screen is shown whole on paper. */
  .luccet pre { white-space: pre-wrap; }
  .luccet pre, .luccet table, .t-eq { overflow: visible; }
  .luccet table { display: table; inline-size: auto; }
}
`;

module.exports = { css };
  };
  // ---- src/use.js
  defs['use'] = function (module, exports, require) {
// The leading `:::use` block: the add-ons a note loads, one per line, as the
// luccet.js tag's data-use lists them. It is read from the note's text, not its
// tree, because the add-ons must be loaded before the note is parsed (the
// parser consults their schema): the runtime scans the file as it streams in,
// the tools scan it before they analyse. The parser reads the same block for
// the tree (block.js readUse), where `use.late` reports one that is not
// leading.

const { parseAttrs } = require('./scan');

const OPENER = /^[ \t]*:{3,}(meta|use)(?:[ \t\[{].*)?$/;
// A closer: bare `:::`, or `:::/NAME` naming the open block, as the parser
// closes a raw container (block.js); `:::/other` is a line of the block.
const closer = (s, name) => new RegExp(`^[ \\t]*:{3,}(?:\\/${name})?[ \\t]*$`).test(s);

// An attribute line: strong groups only (block.js attrRow). It binds to the
// block below it, so the parser reads a `:::use` under one as leading, and so
// does this scan (the attributes themselves apply to nothing: attr.malformed).
function attrLine(s) {
  const t = s.trim();
  let i = 0;
  let res;
  while (t[i] === '{' && (res = parseAttrs(t, i, t.length)) && res.ok && res.strong) {
    i = res.end;
    while (t[i] === ' ' || t[i] === '\t') i++;
  }
  return i > 0 && i === t.length;
}

// scanUse(text, {eof}) -> {entries, decided}: the entries of every leading
// `:::use` block ({url, line, column, offset}, 1-based line and column),
// `:::meta` blocks, attribute lines and blank lines skipped, stopping at the
// first other line.
// `decided` is false while the text ends inside an open block, or after the
// blocks with nothing else yet, and `eof` is false: more may still come. With
// `eof`, an open block ends at the text's end.
function scanUse(text, { eof = true } = {}) {
  const entries = [];
  let i = 0;
  let line = 0;
  let open = null; // 'meta' | 'use' while inside a block
  while (i <= text.length) {
    const nl = text.indexOf('\n', i);
    const end = nl < 0 ? text.length : nl;
    const complete = nl >= 0 || eof; // a last line without its newline may still be growing
    let s = text.slice(i, end);
    if (s.endsWith('\r')) s = s.slice(0, -1); // a CRLF file: the parser normalises line endings, so does this scan
    line++;
    if (!complete) return { entries, decided: false };
    if (open) {
      if (closer(s, open)) open = null;
      else if (open === 'use') {
        const re = /\S+/g;
        for (let m; (m = re.exec(s)); ) entries.push({ url: m[0], line, column: m.index + 1, offset: i + m.index });
      }
    } else {
      const m = OPENER.exec(s);
      if (m) open = m[1];
      else if (/\S/.test(s) && !attrLine(s)) return { entries, decided: true };
    }
    if (nl < 0) break;
    i = nl + 1;
  }
  return { entries, decided: !!eof };
}

module.exports = { scanUse };
  };
  // ---- src/runtime.js
  defs['runtime'] = function (module, exports, require) {
// The browser runtime. Run from a plain <script src> in a loading document,
// luccet.js captures the rest of the file as the note and renders it in place,
// in this order (docs/api.html#lifecycle):
//
//   config → capture (one document.write) → add-ons and base CSS
//   requested → wait for DOMContentLoaded and every add-on →
//   window.LUCCET.schema → parse → transform → emit → mount → note scripts in
//   order → line numbers, behaviours → 'render' → 'math' → fragment scroll →
//   console group → 'ready'
//
// The engine writes each formula as MathML (src/tex.js). An add-on that
// typesets math itself (KaTeX's) sets config.math = 'tex', gets the TeX, and
// renders it in a 'render' listener, which the runtime awaits before it fires
// 'math'. Code that needs the rendered math listens for 'math'.
//
// A page written by `luccet build` (its luccet.js tag has data-built) starts at
// the behaviours instead: its main.luccet is in the HTML, and its scripts and
// add-ons are real scripts the browser runs.
//
// The API sits on the engine's object:
//   luccet.define(name, fn) -> undo   fn(el) once per [data-t=name] element
//   luccet.undefine(name)
//   luccet.on('render'|'math'|'ready'|'diagnostic', fn) -> undo
//   luccet.render(root = main.luccet, source?) -> Promise of source's diagnostics
//   luccet.ready        a Promise, settled after 'ready'
//   luccet.diagnostics  parse, transform and runtime diagnostics (a live array)
//   luccet.config       window.LUCCET merged with the tag's data-* (data-* wins)
//   luccet.style(css)   a stylesheet, at its add-on's place in the cascade
// Under node nothing touches a DOM: the API is present and inert.

const { css: BASE_CSS } = require('./css');
const { sortDiagnostics } = require('./diag');
const { scanUse } = require('./use');

// The runtime's own diagnostic codes, all errors: each loses or changes what
// the reader sees. (A formula's problems are the engine's tex.* codes.)
const SEVERITY = {
  'addon.failed': 'error',
  'script.document-write': 'error',
  'script.domcontentloaded': 'error',
  'doc.quirks': 'error',
};
// A problem with the luccet.js line or the head, not with a note line: line 0,
// the line before the note's first; the panel shows its file line.
const HEAD = { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } };
// Note scripts that run: JavaScript MIME types, modules, import maps,
// speculation rules. Other types are data blocks and stay inert.
const RUNS = /^(?:(?:text|application)\/(?:x-)?(?:java|ecma)script|text\/(?:jscript|livescript|javascript1\.[0-5])|module|importmap|speculationrules)?$/i;
const EVENTS = ['render', 'math', 'ready', 'diagnostic'];
const BROWSER = typeof window === 'object' && !!window && typeof document === 'object' && !!document && window.document === document;

let T = null; // the API object
const diagnostics = [];
const config = { use: Object.create(null) };
const listeners = { render: [], math: [], ready: [], diagnostic: [] };
const defined = new Map(); // name -> [{fn, done}]
let settle = null;
const ready = new Promise((resolve) => (settle = resolve));

let page = null; // what capture found: {head, lines, source, quirks}
let main = null;
let built = false; // a page written by `luccet build`
let addonList = []; // the data-use entries
let mounted = false;
let logged = false;
const roots = new Set();
let behavioursRan = false;

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const now = () => performance.now();
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const escText = (s) => String(s).replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The runtime's own words, and the add-ons' (luccet.string): each a key with
// an English fallback, overridden by window.LUCCET.strings[key]. A string
// holds `{name}` fields; one with a `|` is `singular|plural`, picked by
// params.n. The emitter's words (Footnotes …) take the same keys.
const STRINGS = { problems: '{n} problem|{n} problems', errors: '{n} error|{n} errors', warnings: '{n} warning|{n} warnings', infos: '{n} info|{n} infos' };
function string(key, params, fallback) {
  const given = config.strings && typeof config.strings === 'object' && typeof config.strings[key] === 'string' ? config.strings[key] : null;
  let s = given !== null ? given : fallback !== undefined ? String(fallback) : STRINGS[key] || key;
  const p = params && typeof params === 'object' ? params : {};
  if (s.includes('|')) s = s.split('|')[p.n === 1 ? 0 : 1];
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));
}
const append = (to, list) => {
  for (const x of list) to.push(x);
};

// ---------------------------------------------------------------- the API

function attach(api) {
  T = api;
  api.diagnostics = diagnostics;
  api.config = config;
  api.ready = ready;
  api.define = define;
  api.undefine = undefine;
  api.on = on;
  api.render = render;
  api.style = style;
  api.string = string;
  // A schema entry's `css` is queued like luccet.style.
  for (const level of ['block', 'leaf', 'inline']) {
    const add = api[level];
    api[level] = (name, spec) => {
      const entry = add(name, spec);
      if (entry && typeof entry.css === 'string' && entry.css) style(entry.css);
      return entry;
    };
  }
  if (!BROWSER) return api;
  // A second luccet.js (from a note script, say) leaves the first in charge.
  const first = window.luccet;
  if (first && first.version) {
    console.warn('luccet: luccet.js is already loaded; this second copy does nothing');
    return api;
  }
  document.addEventListener('copy', onCopy);
  window.addEventListener('beforeprint', onBeforePrint);
  window.addEventListener('afterprint', onAfterPrint);
  start();
  return api;
}

function on(event, fn) {
  if (!EVENTS.includes(event)) throw new TypeError(`luccet.on: "${event}" is not one of ${EVENTS.join(', ')}`);
  if (typeof fn !== 'function') throw new TypeError(`luccet.on("${event}", fn): fn must be a function`);
  listeners[event].push(fn);
  const off = () => {
    const i = listeners[event].indexOf(fn);
    if (i >= 0) listeners[event].splice(i, 1);
  };
  registered(off);
  return off;
}

// `info` is the event's second argument: {safe} for 'render' and 'math'.
function fire(event, arg, info) {
  for (const fn of listeners[event].slice()) {
    try {
      fn(arg, info);
    } catch (e) {
      console.error(`luccet: a "${event}" listener failed`, e);
    }
  }
}

// Like fire, but awaits the listeners' return values. They run concurrently,
// so a synchronous listener (one logging the event, say) is not held up by an
// async one. The lifecycle awaits 'render' this way: an add-on that typesets
// math itself (KaTeX's) does it there, so 'math' fires once that is done.
async function fireAsync(event, arg, info) {
  await Promise.all(
    listeners[event].slice().map(async (fn) => {
      try {
        await fn(arg, info);
      } catch (e) {
        console.error(`luccet: a "${event}" listener failed`, e);
      }
    }),
  );
}

// The roots rendered with `safe`: untrusted content, which no behaviour may
// touch, then or later. Each carries data-t-safe too, so an add-on can tell
// from any element (el.closest('[data-t-safe]')) and a root that holds one
// can skip it.
const safeRoots = new WeakSet();
let anySafe = false; // a safe root was made: elements must be checked
const inSafe = (el) => anySafe && !!el.closest('[data-t-safe]');

// luccet.define(name, fn): additive, in registration order. Defined after the
// behaviours ran, it runs at once on the elements already there, the safe
// roots' left out.
function define(name, fn) {
  if (typeof name !== 'string' || !name) throw new TypeError('luccet.define(name, fn): name must be a non-empty string');
  if (typeof fn !== 'function') throw new TypeError(`luccet.define("${name}", fn): fn must be a function`);
  const rec = { fn, done: new WeakSet() };
  if (!defined.has(name)) defined.set(name, []);
  defined.get(name).push(rec);
  if (behavioursRan) {
    for (const root of roots) {
      if (!root.isConnected || safeRoots.has(root)) continue;
      for (const el of root.querySelectorAll(`[data-t="${CSS.escape(name)}"]`)) if (!inSafe(el)) apply(rec, el, name);
    }
  }
  const off = () => {
    const list = defined.get(name);
    const i = list ? list.indexOf(rec) : -1;
    if (i >= 0) list.splice(i, 1);
  };
  registered(off);
  return off;
}

function undefine(name) {
  defined.delete(name);
}

// luccet.render(root, content, {safe, idPrefix}): with content, root's content
// is replaced by its HTML and its scripts run. Content is a source, or a tree
// (a root node), emitted as it is: the glossary's definitions, transformed in
// their own note, would be numbered again by a second transform. Then
// behaviours run on elements that have not had them and the 'render' and
// 'math' listeners on root, so a call with no content is how an add-on hands
// over what it added or showed later. Resolves to the source's diagnostics
// (none for a tree), which replace luccet.diagnostics when root is the
// page's main.
function render(root, source, opts) {
  if (!BROWSER) return Promise.resolve([]);
  return renderRoot(root, source, !!(opts && opts.safe), opts && typeof opts.idPrefix === 'string' ? opts.idPrefix : '', !(opts && opts.scripts === false));
}

// What a root's note scripts registered (luccet.define, luccet.on, luccet.style),
// as undo functions: rendered again from a source, the root first retires
// them, so a live preview does not stack a registration per edit.
const registrations = new WeakMap(); // root -> [undo]
let scriptRoot = null; // the root whose note scripts are running
function registered(undo) {
  if (!scriptRoot) return;
  let list = registrations.get(scriptRoot);
  if (!list) registrations.set(scriptRoot, (list = []));
  list.push(undo);
}
function retire(root) {
  const list = registrations.get(root);
  if (!list) return;
  for (const undo of list.splice(0)) {
    try {
      undo();
    } catch (e) {
      console.error('luccet: retiring a registration failed', e);
    }
  }
}

async function renderRoot(root, source, safe, idPrefix, scripts) {
  root = root || main || document.querySelector('main.luccet');
  if (!root || root.nodeType !== 1) throw new TypeError('luccet.render(root, content): root must be an element');
  let list = [];
  if (source !== undefined) {
    const tree = source !== null && typeof source === 'object';
    if (tree && source.type !== 'root') throw new TypeError('luccet.render(root, content): content must be a source or a tree, a node of type "root"');
    retire(root);
    const r = tree ? emitTree(source, safe, idPrefix) : compile(String(source), safe, idPrefix);
    list = r.list;
    const tpl = document.createElement('template');
    tpl.innerHTML = r.html;
    root.replaceChildren(tpl.content);
    presentation(root);
    if (root === main) {
      const kept = diagnostics.filter((d) => d.position === HEAD);
      diagnostics.length = 0;
      append(diagnostics, kept);
      append(diagnostics, list);
      rebuildPanel();
    }
    // Under `safe` the note is untrusted: its scripts do not run, and
    // behaviours (schema `dom`, luccet.define — host code acting on untrusted
    // content) are skipped, now and later: the root is remembered and marked.
    // Its raw HTML is escaped and risky attributes dropped by emit; math
    // still typesets, with trust off (the add-ons read the mark). A trusted
    // source rendered into the same root makes it trusted again.
    if (safe) {
      safeRoots.add(root);
      root.setAttribute('data-t-safe', '');
      anySafe = true;
    } else {
      safeRoots.delete(root);
      root.removeAttribute('data-t-safe');
      if (scripts) await runScripts(root, r.ast); // {scripts: false}: the note's scripts stay inert
    }
  }
  await process(root, safe || safeRoots.has(root));
  return list;
}

// luccet.style(css): a stylesheet in the head. One added while an add-on runs
// sits at that add-on's place in data-use, so the cascade follows the
// listing; any other comes after all add-ons.
function style(text) {
  const css = text == null ? '' : String(text);
  if (!BROWSER || !document.head) return;
  const el = document.createElement('style');
  el.textContent = css;
  registered(() => {
    el.remove();
    for (const slot of slots) {
      const i = slot.els.indexOf(el); // out of its slot too, or the next sheet would anchor on a detached element
      if (i >= 0) slot.els.splice(i, 1);
    }
  });
  return insert(nonce(el), currentSlot());
}

// ---------------------------------------------------------------- diagnostics

// `el` is the element concerned, if any. luccet.diagnostics, the panel and
// the console speak of the page's note: a problem in another root given to
// luccet.render, or on a page where the runtime did not start, only fires
// the event.
function report(code, position, message, hint, el) {
  const d = { code, severity: SEVERITY[code], message, position: position || HEAD };
  if (hint) d.hint = hint;
  const own = !!page && (!el || (!!main && main.contains(el)));
  if (own) diagnostics.push(d);
  fire('diagnostic', d);
  if (own && mounted) panelAdd(d);
  if (own && logged) console.warn(`luccet: ${describe(d)}`);
  return d;
}

// "line 12:3 (file line 13)": positions are note lines; the file line is
// what the author edits, the note starting after the luccet.js line.
function where(d) {
  const p = d.position && d.position.start;
  const before = page ? page.lines : 0;
  if (!p || !p.line) return before ? `the luccet.js line (file line ${before})` : 'the luccet.js line';
  return `line ${p.line}:${p.column}${before ? ` (file line ${p.line + before})` : ''}`;
}
const describe = (d) => `${d.severity} ${d.code} at ${where(d)}: ${d.message}${d.hint ? ` (${d.hint})` : ''}`;

// The source each root was rendered from: the page's note for main, then
// each luccet.render(root, source). data-pos holds line and column only; the
// offset is counted in the source of the root the element belongs to.

// The console group, always printed once; later problems get a line each.
function logGroup(times) {
  logged = true;
  console.groupCollapsed(`luccet: ${string('problems', { n: diagnostics.length })}`);
  if (times) console.log(`luccet ${T.version}: ${times}`);
  for (const d of diagnostics) (d.severity === 'info' ? console.info : console.warn)(describe(d));
  console.groupEnd();
}

// The panel, <aside class="t-diagnostics" role="status"> after main, on
// file:, localhost and with data-diagnostics; data-quiet silences it.
let panel = null;
function panelOn() {
  if (config.quiet) return false;
  if (config.diagnostics) return true;
  return location.protocol === 'file:' || /^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
}
function panelAdd(d) {
  if (!panelOn() || !document.body) return;
  if (!panel) {
    const aside = document.createElement('aside');
    aside.className = 't-diagnostics';
    aside.setAttribute('role', 'status');
    const box = document.createElement('details');
    const sum = document.createElement('summary');
    const list = document.createElement('ol');
    box.append(sum, list);
    aside.append(box);
    document.body.append(aside);
    panel = { aside, box, sum, list, n: { error: 0, warning: 0, info: 0 } };
  }
  const span = (cls, text) => {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    return s;
  };
  const li = document.createElement('li');
  li.className = `t-diag t-diag-${d.severity}`;
  li.append(span('t-diag-sev', d.severity), ' ', span('t-diag-code', d.code), ' ', span('t-diag-at', where(d)), ' ', span('t-diag-msg', d.message));
  if (d.hint) li.append(span('t-diag-hint', d.hint));
  panel.list.append(li);
  const n = panel.n;
  n[d.severity] = (n[d.severity] || 0) + 1;
  const parts = [n.error && string('errors', { n: n.error }), n.warning && string('warnings', { n: n.warning }), n.info && string('infos', { n: n.info })].filter(Boolean);
  panel.sum.textContent = `luccet: ${string('problems', { n: n.error + n.warning + n.info })} (${parts.join(', ')})`;
  if (n.error) panel.box.open = true;
}
function rebuildPanel() {
  if (panel) panel.aside.remove();
  panel = null;
  for (const d of diagnostics) panelAdd(d);
}

// ---------------------------------------------------------------- capture

// What the runtime needs of the browser: replaceChildren, CSS.escape and
// `:is()` (Chrome 86, Firefox 78, Safari 14), nonce as a property,
// MutationObserver, and MathML layout, which MathMLElement stands for
// (Chrome 109; Firefox 71, Safari 13.1): formulas are MathML.
function supported() {
  try {
    return (
      typeof Element.prototype.replaceChildren === 'function' &&
      typeof MutationObserver === 'function' &&
      !!window.CSS &&
      typeof CSS.escape === 'function' &&
      typeof CSS.supports === 'function' &&
      !!document.querySelector(':is(html)') && // throws where :is() is unknown; CSS.supports('selector()') came later than :is() itself

      'nonce' in HTMLScriptElement.prototype &&
      typeof MathMLElement === 'function'
    );
  } catch {
    return false;
  }
}

function start() {
  const script = document.currentScript;
  if (script && script.hasAttribute('data-built')) return startBuilt(script);
  if (!script || document.readyState !== 'loading' || script.async || script.defer || script.type === 'module') {
    if (script && (script.hasAttribute('async') || script.hasAttribute('defer'))) console.warn('luccet: load luccet.js with a plain <script src>, without async or defer; the note was not rendered');
    return; // loaded by a page or an app: luccet.render works, nothing starts
  }
  if (document.querySelector('main.luccet')) return void console.warn('luccet: the page already has a main.luccet; luccet.js does nothing');
  // The support floor (docs/publishing.html#browsers): without these the
  // runtime would fail half-way, so the note is shown as its source instead.
  if (!supported()) {
    console.warn('luccet: this browser lacks what luccet.js needs (Chrome 109, Firefox 78, Safari 14 or newer); the note is shown as its source');
    try {
      document.write('<p>This browser is too old for luccet.js (it needs Chrome 109, Firefox 78, Safari 14 or newer); the note follows as its source.</p><plaintext>');
    } catch {}
    return;
  }

  const addons = readConfig(script);
  page = { head: headString(), lines: linesBefore(), source: null, quirks: document.compatMode === 'BackCompat' };
  locateSheets();
  if (page.quirks) {
    const use = script.getAttribute('data-use');
    const tag = `<script src="${script.getAttribute('src')}"${use ? ` data-use="${use}"` : ''}></script>`;
    report('doc.quirks', HEAD, 'the file has no <!doctype html>, so the browser renders it in quirks mode, where the layout and some add-ons misbehave', `make the first line <!doctype html><meta charset="utf-8">${tag}`);
  }

  // One document.write: the colour scheme (no white flash), preloads that
  // start with the HTML download, and the holder. <plaintext> makes the HTML
  // parser read the rest of the file into it as text, so the note arrives
  // untouched by HTML parsing; `hidden`, not a style attribute, for CSP.
  // Firefox warns of "an unbalanced tree" for this; that is harmless. By now
  // Chromium's preload scanner has read ahead in the raw file, so a `src=`
  // in the note's text (a code example) may be fetched: at worst a 404.
  const n = config.nonce ? ` nonce="${escAttr(config.nonce)}"` : '';
  let w = '';
  if (!document.querySelector('meta[name="color-scheme" i]')) w += '<meta name="color-scheme" content="light dark" id="luccet-color-scheme">';
  for (const a of addons) if (!a.css) w += `<link rel="preload" as="script" href="${escAttr(a.url)}"${n}>`;
  try {
    document.write(`${w}<plaintext id="luccet-source" hidden>`);
  } catch (e) {
    console.warn('luccet: the capture write was refused (a Trusted Types policy, perhaps); the note is shown as it is', e);
    return;
  }
  const holder = document.getElementById('luccet-source');
  if (!holder) return; // the write was ignored: not a parser-inserted script
  document.documentElement.setAttribute('aria-busy', 'true'); // until the mount

  // The tag's add-ons (data-use) load now; mount waits for each.
  const waits = [];
  let unwatch = watchAddons(addons); // one that loads but throws while it runs
  loadAddons(addons, waits);
  if (config.css && !BASE_SLOT.els.length)
    waits.push(loaded(insert(sheet(config.css), BASE_SLOT)).then((ok) => ok || report('addon.failed', HEAD, `the stylesheet ${config.css} (data-css) did not load; the note renders without its base stylesheet`, 'check the path in data-css')));
  baseStyle();

  // `:::use`: the add-ons the note's leading block lists are found in the
  // text as it streams into the holder (src/use.js), so they start loading
  // almost as early as the tag's, before the body has finished arriving. The
  // scan decides once the leading blocks end, or at DOMContentLoaded with the
  // whole note. Mount waits for these too.
  const noteText = () => {
    const t = holder.textContent;
    const nl = t.indexOf('\n');
    return nl < 0 ? null : t.slice(nl + 1);
  };
  let useDone = false;
  const useP = new Promise((resolve) => {
    const decide = (eof) => {
      if (useDone) return;
      const text = noteText();
      if (text === null && !eof) return;
      const r = scanUse(text || '', { eof });
      if (!r.decided) return;
      useDone = true;
      observer.disconnect();
      const extra = [];
      for (const e of r.entries) {
        const a = addonEntry(e.url);
        if (a && !addonList.some((x) => x.abs === a.abs) && !extra.some((x) => x.abs === a.abs)) extra.push(a); // once, however often it is listed
      }
      if (!extra.length) return resolve();
      slots.splice(slots.length - 1, 0, ...extra.map((a) => a.slot));
      addonList.push(...extra);
      const prev = unwatch;
      const next = watchAddons(extra);
      unwatch = () => (prev(), next());
      const more = [];
      loadAddons(extra, more);
      resolve(Promise.all(more));
    };
    const observer = new MutationObserver(() => decide(false));
    observer.observe(holder, { childList: true, characterData: true, subtree: true });
    decide(false);
    document.addEventListener('DOMContentLoaded', () => decide(true), { once: true });
  });

  const parsed = new Promise((resolve) =>
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        // The note is everything after the line holding the luccet.js tag.
        const text = holder.textContent;
        const nl = text.indexOf('\n');
        page.source = nl < 0 ? '' : text.slice(nl + 1);
        resolve();
      },
      { once: true },
    ),
  );
  // The mount waits for the note and every add-on, but not forever: once the
  // note has arrived, an add-on still loading after the deadline (12 s, or
  // luccet.config.addonTimeout in ms) is addon.failed and the note mounts
  // without it; a console line after 2 s says what is still awaited.
  const deadline = parsed.then(() => new Promise((resolve) => setTimeout(() => resolve('late'), addonTimeout())));
  setTimeout(() => {
    if (!mounted && pending.size) console.warn(`luccet: still waiting for ${plural(pending.size, 'add-on')} to load: ${[...pending].map((a) => a.url).join(', ')}`);
  }, NAG_MS);
  Promise.race([Promise.all([parsed, useP, ...waits]), deadline]).then((r) => {
    if (r === 'late')
      for (const a of pending) {
        timedOut.add(a);
        report('addon.failed', HEAD, `the add-on ${a.url} did not load in ${Math.round(addonTimeout() / 1000)} s; the note renders without it`, 'check the network, or host the add-on where it loads fast');
      }
    unwatch();
    return mount();
  });
}

// An add-on script that throws while it runs, at its top level or in what
// it parses badly, still fires `load`: the browser reports the error on
// window instead. Until mount (on a built page, until DOMContentLoaded),
// such an error is addon.failed, once per add-on, with its message. The
// add-on is the current script when the error is reported (so an error
// thrown inside luccet.js by the add-on's call counts), else the error's file.
// A cross-origin add-on served without CORS has its error muted: the message
// is then only "Script error.". Returns the function that stops watching.
function watchAddons(addons) {
  const scripts = addons.filter((a) => !a.css);
  if (!scripts.length) return () => {};
  const seen = new Set();
  const bare = (u) => String(u || '').replace(/#.*$/, '');
  const onError = (e) => {
    const cur = document.currentScript;
    const a = scripts.find((x) => (cur ? x.abs === cur.src : bare(x.abs) === bare(e.filename)));
    if (!a || seen.has(a)) return;
    seen.add(a);
    let msg = '';
    try {
      const err = e.error;
      msg = String((err && typeof err === 'object' && err.message) || e.message || err);
    } catch {}
    report('addon.failed', HEAD, `the add-on ${a.url} threw while it ran: ${msg}; the note renders with what it registered before the error`, 'fix the add-on; the browser console shows where it threw');
  };
  window.addEventListener('error', onError);
  return () => window.removeEventListener('error', onError);
}

// window.LUCCET merged with data-* on the tag. data-use's query strings go to
// config.use[name]: "my-addon.js?lang=de" gives use['my-addon'].lang.
function readConfig(script) {
  const given = window.LUCCET && typeof window.LUCCET === 'object' ? window.LUCCET : {};
  const attr = (k) => (script.hasAttribute(k) ? script.getAttribute(k).trim() : null);
  const flag = (k, v) => (attr(k) === null ? !!v : !/^(?:false|0|off|no)$/i.test(attr(k)));
  Object.assign(config, given);
  ownSchema = given.schema;
  config.use = Object.assign(Object.create(null), given.use && typeof given.use === 'object' ? given.use : null);
  if (attr('data-css') !== null) config.css = attr('data-css');
  // The nonce: data-nonce, taken off the tag once read, so a style-src that
  // allows attribute selectors cannot read it back; else the tag's own
  // nonce, which the browser hides from the DOM already.
  if (attr('data-nonce') !== null) {
    config.nonce = attr('data-nonce');
    script.removeAttribute('data-nonce');
  } else if (script.nonce) config.nonce = script.nonce;
  if (attr('data-lang') !== null) config.lang = attr('data-lang');
  if (attr('data-math') !== null) config.math = attr('data-math');
  config.diagnostics = flag('data-diagnostics', config.diagnostics);
  config.quiet = flag('data-quiet', config.quiet);
  const addons = [];
  for (const url of (attr('data-use') || '').split(/\s+/)) {
    const a = addonEntry(url);
    if (a && !addons.some((x) => x.abs === a.abs)) addons.push(a); // listed twice: loaded once
  }
  slots = [BASE_SLOT, ...addons.map((a) => a.slot), STYLE_SLOT];
  return (addonList = addons);
}

// One add-on from a URL, as data-use and `:::use` list them: its query string
// goes to config.use[name] ("my-addon.js?lang=de" gives use['my-addon'].lang).
// Null for a URL that does not parse.
function addonEntry(url) {
  let u;
  try {
    if (url) u = new URL(url, document.baseURI);
  } catch {}
  if (!u) return null;
  let file = u.pathname.slice(u.pathname.lastIndexOf('/') + 1);
  try {
    file = decodeURIComponent(file);
  } catch {}
  const name = file.replace(/(?:\.min)?\.(?:m?js|css)$/i, '');
  const params = Object.create(null);
  u.searchParams.forEach((v, k) => (params[k] = v));
  config.use[name] = Object.assign(Object.create(null), config.use[name], params);
  return { url, abs: u.href, name, css: /\.css$/i.test(u.pathname), slot: { els: [] } };
}

// Loads add-ons: every script at once with async=false, so they are fetched
// in parallel but run in order (an inserted script is async by default); CSS
// as links, each in its slot. A failure is addon.failed; the promises pushed
// to `waits` settle when each has loaded or failed, with no timeout.
const ADDON_MS = 12000; // the deadline, after DOMContentLoaded, for an add-on still loading
const NAG_MS = 2000; // when the console says what is still awaited
const pending = new Set(); // add-ons not yet loaded or failed
const timedOut = new Set(); // reported at the deadline: not again when they fail
const addonTimeout = () => {
  const v = Number(config.addonTimeout);
  return Number.isFinite(v) && v >= 0 ? v : ADDON_MS;
};

function loadAddons(list, waits) {
  const failed = (a) => (ok) => {
    pending.delete(a);
    if (!ok && !timedOut.has(a)) report('addon.failed', HEAD, `the add-on ${a.url} did not load; the note renders without it`, 'check its path in data-use or `:::use`');
  };
  for (const a of list) {
    pending.add(a);
    if (a.css) {
      waits.push(loaded(insert(sheet(a.url), a.slot)).then(failed(a)));
      continue;
    }
    const s = nonce(document.createElement('script'));
    s.src = a.url;
    s.async = false;
    scriptSlot.set(s, a.slot);
    waits.push(loaded(s).then(failed(a)));
    document.head.append(s);
  }
}

// A single-file note declares its vocabulary in window.LUCCET.schema, in
// the registry's shape {block, leaf, inline}, from a head script. It is
// applied once the add-ons have registered theirs, so the note's own entry
// wins for a name both declare; function fields (label, dom) work as in an
// add-on. A bad entry is a console warning. Its `strict` sets the
// registry's (name.unknown), over an add-on's.
let ownSchema = null;
function applyOwnSchema() {
  const s = ownSchema;
  ownSchema = null;
  if (!s || typeof s !== 'object') return;
  if (s.strict !== undefined) T.schema.strict = !!s.strict;
  for (const level of ['block', 'leaf', 'inline']) {
    const entries = s[level];
    if (!entries || typeof entries !== 'object') continue;
    for (const name of Object.keys(entries)) {
      try {
        T[level](name, entries[name]);
      } catch (e) {
        console.warn(`luccet: window.LUCCET.schema.${level}: ${e.message}`);
      }
    }
  }
}

// The preserved head as a string, for `:::meta` conflicts.
function headString() {
  let s = '<html';
  for (const a of document.documentElement.attributes) s += ` ${a.name}="${escAttr(a.value)}"`;
  return `${s}>${document.head ? document.head.innerHTML : ''}`;
}

// The luccet.js line's number in the file: the line breaks in what the parser
// kept of the file so far, the tag being its last node. Exact for the
// canonical first line and for breaks between head elements; the parser
// drops breaks before <html> and <head>, which are then not counted.
function linesBefore() {
  let n = 0;
  const count = (s) => {
    for (let i = s.indexOf('\n'); i >= 0; i = s.indexOf('\n', i + 1)) n++;
  };
  for (const c of document.childNodes) {
    if (c.nodeType === 8) count(c.data);
    else if (c.nodeType === 1) count(c.outerHTML);
  }
  return n + 1;
}

// ---------------------------------------------------------------- the head

// Luccet's sheets go in the head in this order: the base, each add-on
// (its link, or the luccet.style sheets it adds) in data-use order, then other
// luccet.style sheets. The group sits before the head's first author
// stylesheet, so the author's head CSS wins; a head link to luccet.css is the
// base itself (the CSP route).
const BASE_SLOT = { els: [] };
const STYLE_SLOT = { els: [] };
let slots = [BASE_SLOT, STYLE_SLOT];
let anchor = null;
let located = false;
const scriptSlot = new Map(); // add-on script -> its slot

function locateSheets() {
  if (located || !document.head) return;
  located = true;
  const sheets = document.head.querySelectorAll('link[rel~="stylesheet" i], style');
  let named = null;
  try {
    if (config.css) named = new URL(config.css, document.baseURI).href;
  } catch {}
  for (const el of sheets) {
    // A built page inlines the base as <style id="luccet-style"> (cli/build.js).
    const base = el.localName === 'link' ? el.href === named || /(?:^|\/)luccet(?:\.min)?\.css$/.test(el.href.replace(/[?#].*$/, '')) : built && el.id === 'luccet-style';
    if (base) {
      BASE_SLOT.els.push(el);
      return;
    }
  }
  anchor = sheets[0] || null;
}

function insert(el, slot) {
  locateSheets();
  const i = Math.max(0, slots.indexOf(slot));
  let next = null;
  let prev = null;
  for (let j = i + 1; j < slots.length && !next; j++) next = slots[j].els[0] || null;
  for (let j = i; j >= 0 && !next && !prev; j--) prev = slots[j].els[slots[j].els.length - 1] || null;
  if (next) next.before(el);
  else if (prev) prev.after(el);
  else if (anchor && anchor.isConnected) anchor.before(el);
  else document.head.append(el);
  slot.els.push(el);
  return el;
}

// The slot of the add-on running now: the script capture appended, or on a
// built page the static tag with the add-on's URL.
function currentSlot() {
  const s = document.currentScript;
  if (!s) return STYLE_SLOT;
  const a = built && s.src ? addonList.find((x) => !x.css && x.abs === s.src) : null;
  return scriptSlot.get(s) || (a && a.slot) || STYLE_SLOT;
}

const nonce = (el) => {
  if (config.nonce) el.nonce = config.nonce;
  return el;
};
function sheet(href) {
  const l = nonce(document.createElement('link'));
  l.rel = 'stylesheet';
  l.href = href;
  return l;
}
function meta(name, content) {
  const m = document.createElement('meta');
  m.name = name;
  m.content = content;
  return m;
}
const loaded = (el) =>
  new Promise((resolve) => {
    el.addEventListener('load', () => resolve(true), { once: true });
    el.addEventListener('error', () => resolve(false), { once: true });
  });

// The base stylesheet (src/css.js), unless data-css names one or the head
// links luccet.css. Added at capture: the empty page already has its colours.
function baseStyle() {
  if (BASE_SLOT.els.length || !document.head) return;
  if (config.css) return void insert(sheet(config.css), BASE_SLOT);
  const s = nonce(document.createElement('style'));
  s.id = 'luccet-style';
  s.textContent = BASE_CSS;
  insert(s, BASE_SLOT);
}

// `:::meta` into the existing head, before mount. The head wins a conflict,
// so a key the head already sets is left alone.
function writeMeta(m) {
  if (!m || !document.head) return;
  const html = document.documentElement;
  for (const k of Object.keys(m)) {
    const v = String(m[k]);
    if (k === 'title') {
      if (!document.head.querySelector('title')) document.title = v;
    } else if (k === 'lang' || k === 'dir') {
      if (!html.hasAttribute(k)) html.setAttribute(k, v);
    } else {
      const el = document.head.querySelector(`meta[name="${CSS.escape(k)}" i]`);
      if (!el) document.head.append(meta(k, v));
      else if (el.id === 'luccet-color-scheme') el.content = v; // luccet's, not the head's
    }
  }
}

// ---------------------------------------------------------------- mount

// parse → transform → emit, with every diagnostic in document order.
function compile(source, safe, idPrefix) {
  const opts = { head: page ? page.head : '', lang: config.lang || undefined, math: config.math === 'tex' ? 'tex' : undefined, macros: config.macros };
  const { ast, diagnostics: parsed } = T.parse(source, opts);
  T.transform(ast, opts);
  return { ast, html: T.emit(ast, Object.assign({ cssom: true, safe: !!safe, idPrefix: idPrefix || '', strings: config.strings }, opts)), list: sortDiagnostics(parsed.concat(ast.data.luccet.diagnostics)) };
}

// A tree as it is, without positions: they are lines of another note.
function emitTree(ast, safe, idPrefix) {
  const opts = { lang: config.lang || undefined, math: config.math === 'tex' ? 'tex' : undefined };
  return { ast, html: T.emit(ast, Object.assign({ cssom: true, positions: false, safe: !!safe, idPrefix: idPrefix || '', strings: config.strings }, opts)), list: [] };
}

// Luccet's own presentational styles, a column's alignment and a grid's
// --t-cols, arrive as data-t-align and data-t-cols (emit's `cssom` option) and
// are set through the CSSOM: a strict CSP blocks style attributes, Chromium
// already while parsing (so stripping them after a <template> parse is too
// late), but not the CSSOM. The DOM then matches toHTML's. An author's own
// `style=` stays an attribute, under the page's CSP: raw HTML's could never be
// moved, and moving only `{style=…}` would make a declaration work or not
// depending on how it is written.
function presentation(root) {
  for (const el of root.querySelectorAll('[data-t-align]')) {
    el.style.textAlign = el.getAttribute('data-t-align');
    el.removeAttribute('data-t-align');
  }
  for (const el of root.querySelectorAll('[data-t-cols]')) {
    if (!el.style.getPropertyValue('--t-cols')) el.style.setProperty('--t-cols', el.getAttribute('data-t-cols'));
    el.removeAttribute('data-t-cols');
  }
  posters(root);
}

// A <video> parsed in a <template> and moved into the page keeps its poster
// unloaded in Chromium (Firefox loads it). Setting the attribute again, once
// per element, starts the load; where it is loaded already, the cache answers.
// presentation() runs after every insertion and in process(), so this
// covers a mount, luccet.render and a built page.
const posterDone = new WeakSet();
function posters(root) {
  for (const v of root.querySelectorAll('video[poster]')) {
    if (posterDone.has(v)) continue;
    posterDone.add(v);
    v.setAttribute('poster', v.getAttribute('poster'));
  }
}

// ---------------------------------------------------------------- held blocks

// A long note's top-level blocks out of view get content-visibility: auto, so
// the browser lays out and paints what is on screen and the first paint does
// not wait for the whole note. Each block is released, plain again for good,
// before it comes into view (those near the viewport at once, the rest when
// they come within one and a half screens), and all of them before printing
// and before a fragment jump. luccet.config.holdOver (characters, 30 000 by
// default; 0 never holds) is the note size from which a mount holds: from
// about 20 KB a held note paints sooner, in Chromium at normal speed and on a
// CPU four times slower, and from 30 KB by a margin over what the hold costs
// the mount.
const HOLD_OVER = 30000;
const held = new Map(); // block -> [content-visibility, contain-intrinsic-block-size] as they were
let watcher = null;
const holdOver = () => {
  const v = Number(config.holdOver);
  return Number.isFinite(v) && v >= 0 ? v : HOLD_OVER;
};
function hold(root) {
  const blocks = [];
  for (const b of root.children) {
    if (held.has(b) || /^(?:script|style|template)$/.test(b.localName)) continue;
    held.set(b, [b.style.contentVisibility, b.style.containIntrinsicBlockSize]);
    b.style.contentVisibility = 'auto';
    if (!b.style.containIntrinsicBlockSize) b.style.containIntrinsicBlockSize = 'auto 40rem';
    blocks.push(b);
  }
  // The blocks in and near the viewport now, so no frame shows a held block.
  const height = window.innerHeight || 800;
  const margin = height * 1.5;
  let again = true;
  while (again) {
    again = false;
    for (const b of blocks) {
      if (!held.has(b)) continue;
      const r = b.getBoundingClientRect();
      if (r.bottom > -margin && r.top < height + margin) release(b), (again = true);
    }
  }
  if (!held.size) return;
  watcher = watcher || new IntersectionObserver((list) => list.forEach((e) => e.isIntersecting && release(e.target)), { rootMargin: '150% 0px' });
  for (const b of blocks) if (held.has(b)) watcher.observe(b);
}
function release(b) {
  const h = held.get(b);
  if (!h) return;
  held.delete(b);
  b.style.contentVisibility = h[0];
  b.style.containIntrinsicBlockSize = h[1];
  if (watcher) watcher.unobserve(b);
}
const releaseAll = () => {
  for (const b of [...held.keys()]) release(b);
};

let taskStart = 0; // when the task running the mount began (0: not mounting)

async function mount() {
  const t0 = (taskStart = now());
  let times = '';
  try {
    applyOwnSchema();
    let r;
    try {
      r = compile(page.source);
    } catch (e) {
      // An engine bug: the note stays readable.
      console.error('luccet: rendering failed; the note is shown as source', e);
      r = { ast: null, list: [], html: `<pre class="t-error">${escText(page.source)}</pre>` };
    }
    const t1 = now();
    append(diagnostics, r.list);
    sortDiagnostics(diagnostics);
    writeMeta(r.ast && r.ast.data && r.ast.data.luccet && r.ast.data.luccet.meta);
    if (!config.lang) config.lang = document.documentElement.lang || undefined;
    if (!document.querySelector('meta[name="viewport" i]')) document.head.append(meta('viewport', 'width=device-width, initial-scale=1'));
    baseStyle();
    // The one emitter's string, through <template>: never a second renderer.
    const tpl = document.createElement('template');
    tpl.innerHTML = `<main class="luccet">${r.html}</main>`;
    main = tpl.content.firstElementChild;
    document.body.replaceChildren(tpl.content);
    presentation(main);
    if (holdOver() && page.source.length >= holdOver()) hold(main);
    mounted = true;
    rebuildPanel();
    const t2 = now();
    await runScripts(main, r.ast);
    await process(main);
    const t3 = now();
    taskStart = 0;
    reveal();
    times = `${plural(page.source.split('\n').length, 'line')}; parse, transform and emit ${Math.round(t1 - t0)} ms, mount ${Math.round(t2 - t1)} ms, then scripts, behaviours and math ${Math.round(t3 - t2)} ms`;
  } catch (e) {
    console.error('luccet: the runtime failed', e);
  } finally {
    taskStart = 0;
    document.documentElement.removeAttribute('aria-busy');
    logGroup(times);
    fire('ready', main);
    settle();
  }
}

// After 'math': scroll to the URL's fragment, opening the <details> around it.
function reveal() {
  let id = location.hash.slice(1);
  if (!id) return;
  releaseAll(); // the target's place on the page needs every block laid out
  try {
    id = decodeURIComponent(id);
  } catch {}
  const target = document.getElementById(id);
  if (!target) return;
  for (let d = target.parentElement && target.parentElement.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) {
    if (!d.open) d.open = true;
  }
  target.scrollIntoView();
}

// ---------------------------------------------------------------- a built page

// `luccet build` writes main.luccet into the page, the note into
// <script type="text/luccet" id="luccet-source" data-line="N">, its diagnostics
// into <script type="application/json" id="luccet-diagnostics">, and the
// add-ons as static tags after luccet.js (cli/build.js). The browser has run
// the note's scripts by DOMContentLoaded, so there is no capture, mount or
// script re-creation: config now, then at DOMContentLoaded the diagnostics
// and the panel, behaviours, the 'render' listeners (where an add-on that
// typesets math itself works), the fragment and 'ready'. Its formulas are
// the engine's MathML, written by the build.
function startBuilt(script) {
  built = true;
  const addons = readConfig(script);
  page = { head: headString(), lines: 0, source: null, quirks: document.compatMode === 'BackCompat' };
  locateSheets();
  for (const l of document.head.querySelectorAll('link[rel~="stylesheet" i]')) {
    for (const a of addons) if (a.css && a.abs === l.href) a.slot.els.push(l);
  }
  // A static add-on script comes after this one; when it fails to load, its
  // error event reaches window in the capture phase.
  const failed = new Set();
  const onError = (e) => e.target && e.target.localName === 'script' && failed.add(e.target.src);
  window.addEventListener('error', onError, true);
  const unwatch = watchAddons(addons); // one that throws while it runs
  const go = () => {
    window.removeEventListener('error', onError, true);
    unwatch();
    startBuiltPage(addons, failed);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true });
  else go();
}

async function startBuiltPage(addons, failed) {
  const t0 = (taskStart = now());
  let times = '';
  try {
    applyOwnSchema(); // for behaviours and luccet.render: the build applied it already
    main = document.querySelector('main.luccet');
    const src = document.getElementById('luccet-source');
    if (src && src.localName === 'script') {
      page.source = src.textContent.replace(/<\\(\\*)(\/script|!--)/gi, '<$1$2'); // cli/build.js decodeSource
      page.lines = Number(src.getAttribute('data-line')) || 0;
    }
    const data = document.getElementById('luccet-diagnostics');
    try {
      if (data) append(diagnostics, JSON.parse(data.textContent));
    } catch (e) {
      console.warn('luccet: the built page has unreadable diagnostics', e);
    }
    // A script add-on that failed. A CSS add-on's link comes before luccet.js,
    // so its error event is past, and a failed link still has a sheet: the
    // browser's own console reports it.
    for (const a of addons) if (!a.css && failed.has(a.abs)) report('addon.failed', HEAD, `the add-on ${a.url} did not load; the note renders without it`, 'check the path in data-use');
    sortDiagnostics(diagnostics);
    if (!config.lang) config.lang = document.documentElement.lang || undefined;
    if (!main) return void console.warn('luccet: this page has data-built but no main.luccet; luccet.js does nothing');
    mounted = true;
    rebuildPanel();
    await process(main);
    taskStart = 0;
    reveal();
    times = `a built page; behaviours and math ${Math.round(now() - t0)} ms`;
  } catch (e) {
    console.error('luccet: the runtime failed', e);
  } finally {
    taskStart = 0;
    logGroup(times);
    fire('ready', main);
    settle();
  }
}

// ---------------------------------------------------------------- note scripts

// Scripts parsed through <template> never run, so each is re-created, in
// document order: inline ones run on insertion, an external one without
// `async` is awaited before the next. Awaiting keeps the order; async=false
// is set too because without it Firefox could hang on a large script.
// Meanwhile document.write and DOMContentLoaded listeners are reported; no
// DOMContentLoaded is ever dispatched again.
const scriptAt = new WeakMap(); // a re-created script -> where it is written
async function runScripts(root, ast) {
  const all = [...root.querySelectorAll('script')].filter((s) => s instanceof HTMLScriptElement);
  if (!all.length) return;
  const at = scriptPositions(ast);
  const outer = scriptRoot;
  scriptRoot = root; // what they register is the root's, to retire on its next render
  intercept(true);
  try {
    for (let i = 0; i < all.length; i++) {
      const old = all[i];
      const type = (old.getAttribute('type') || '').trim();
      if (!RUNS.test(type) || !old.isConnected) continue;
      const s = document.createElement('script');
      for (const a of old.attributes) if (a.name !== 'nonce') s.setAttribute(a.name, a.value);
      const n = config.nonce || old.nonce;
      if (n) s.nonce = n;
      const external = old.hasAttribute('src');
      const ordered = external && !old.hasAttribute('async');
      if (ordered) s.async = false;
      if (!external) s.text = old.text;
      if (at.length === all.length) scriptAt.set(s, at[i]);
      const done = ordered || type.toLowerCase() === 'module' ? loaded(s) : null;
      old.replaceWith(s);
      if (done) {
        await done;
        if (taskStart) taskStart = now(); // a load event starts a new task
      }
    }
  } finally {
    scriptRoot = outer;
    intercept(false);
  }
}

// Where each <script> tag is written: only raw HTML blocks hold them. A
// `<script` inside a script's own text (a string in its code) is not a tag:
// the scan skips to the end tag.
function scriptPositions(ast) {
  const out = [];
  if (!ast) return out;
  T.visit(ast, 'html', (n) => {
    const v = n.value || '';
    const p = n.position && n.position.start;
    if (!p) return;
    const re = /<!--[\s\S]*?(?:-->|$)|<script\b/gi;
    for (let m = re.exec(v); m; m = re.exec(v)) {
      if (m[0][1] === '!') continue;
      const before = v.slice(0, m.index);
      const nl = before.lastIndexOf('\n');
      const pt = { line: p.line + (before.match(/\n/g) || []).length, column: nl < 0 ? p.column + m.index : m.index - nl, offset: p.offset + m.index };
      out.push({ start: pt, end: pt });
      const close = v.toLowerCase().indexOf('</script', m.index + 7);
      re.lastIndex = close < 0 ? v.length : close + 8;
    }
  });
  return out;
}

// The guard is installed for the outermost runScripts and removed when it
// ends: a note script that calls luccet.render(el, source) with a script in
// the source runs a nested runScripts, whose end must not disarm the guard
// for the scripts still to come (a later document.write would wipe the page).
let intercepting = 0;
function intercept(on) {
  if (!on) {
    if (--intercepting > 0) return;
    intercepting = 0;
    for (const k of ['write', 'writeln', 'addEventListener']) delete document[k];
    delete window.addEventListener;
    return;
  }
  if (intercepting++ > 0) return;
  const at = () => scriptAt.get(document.currentScript) || null;
  document.write = document.writeln = function (...args) {
    const text = args.join('').replace(/\s+/g, ' ').trim();
    report('script.document-write', at(), `a note script called document.write("${text.length > 60 ? `${text.slice(0, 60)}…` : text}"); the page is already parsed, so its output is dropped`, 'build elements with the DOM instead, for example document.currentScript.after(element)', document.currentScript);
  };
  const add = EventTarget.prototype.addEventListener;
  // A DOMContentLoaded listener is reported and not registered: the mount
  // may run inside the event's dispatch (luccet's own listener on document),
  // where one added to window would still run, so "never runs" holds only if
  // it is never added.
  const wrapped = function (type, fn, opts) {
    if (type !== 'DOMContentLoaded') return add.call(this, type, fn, opts);
    report('script.domcontentloaded', at(), 'a note script listens for DOMContentLoaded, which fired before note scripts run, so the listener never runs', "use luccet.on('ready', fn), or run the code directly", document.currentScript);
  };
  document.addEventListener = wrapped;
  window.addEventListener = wrapped;
}

// ---------------------------------------------------------------- behaviours

async function process(root, safe) {
  roots.add(root);
  presentation(root);
  lineNumbers(root);
  if (!safe) behaviours(root);
  // The formulas are MathML already; an add-on that typesets math itself does
  // it in a 'render' listener, which is awaited, so a listener on 'math' sees
  // the formulas done. Both get {safe}.
  const info = { safe: !!safe };
  await fireAsync('render', root, info);
  fire('math', root, info);
}

// schema `dom` and luccet.define, once per element and function, in document
// order, keyed on data-t. A `t-block` element is a container, so its block
// entry comes first; otherwise the leaf, then the inline one. An element
// inside a safe root (one rendered with `safe` inside this root) gets none.
const domRecs = new WeakMap(); // a schema dom function -> {fn, done}
function behaviours(root) {
  behavioursRan = true;
  const schema = T.schema;
  const list = root.querySelectorAll('[data-t]');
  for (let i = root.hasAttribute('data-t') ? -1 : 0; i < list.length; i++) {
    const el = i < 0 ? root : list[i];
    if (inSafe(el)) continue;
    const name = el.getAttribute('data-t');
    const levels = el.classList.contains('t-block') ? ['block', 'leaf', 'inline'] : ['leaf', 'inline', 'block'];
    for (const level of levels) {
      const spec = own(schema[level], name) ? schema[level][name] : null;
      if (!spec || typeof spec.dom !== 'function') continue;
      let rec = domRecs.get(spec.dom);
      if (!rec) domRecs.set(spec.dom, (rec = { fn: spec.dom, done: new WeakSet() }));
      apply(rec, el, name);
      break;
    }
    const recs = defined.get(name);
    if (recs) for (const rec of recs.slice()) apply(rec, el, name);
  }
}

function apply(rec, el, name) {
  if (rec.done.has(el)) return;
  rec.done.add(el);
  try {
    rec.fn.call(el, el);
  } catch (e) {
    console.error(`luccet: the "${name}" behaviour failed`, e);
  }
}

// Line numbers from data-start: the base CSS reads --t-start, which the
// emitter writes as a style attribute on a built page and the runtime sets
// here through the CSSOM, which a CSP allows.
function lineNumbers(root) {
  for (const pre of root.querySelectorAll('pre[data-start]')) {
    const n = parseInt(pre.getAttribute('data-start'), 10);
    if (Number.isFinite(n) && !pre.style.getPropertyValue('--t-start')) pre.style.setProperty('--t-start', String(n));
  }
}

// ---------------------------------------------------------------- page handlers

// Copy: a rendered formula (the engine's MathML, or an add-on's) is copied as
// its TeX, $tex$ or $$tex$$ (from data-tex), in text/plain and text/html. A
// formula left as its TeX copies as its text, which is the TeX, by itself.
function onCopy(e) {
  const sel = document.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || !e.clipboardData) return;
  const tex = (m) => {
    const t = m.getAttribute('data-tex') || '';
    return m.hasAttribute('data-display') ? `$$${t}$$` : `$${t}$`;
  };
  const rendered = (m) => m.hasAttribute('data-tex') && m.firstElementChild;
  const anc = sel.getRangeAt(0).commonAncestorContainer;
  const inside = (anc.nodeType === 1 ? anc : anc.parentElement).closest('.t-math[data-tex]');
  if (inside) {
    if (!rendered(inside)) return;
    e.clipboardData.setData('text/plain', tex(inside));
    e.clipboardData.setData('text/html', escText(tex(inside)));
    return void e.preventDefault();
  }
  const host = document.createElement('div');
  for (let i = 0; i < sel.rangeCount; i++) host.append(sel.getRangeAt(i).cloneContents());
  if (![...host.querySelectorAll('.t-math[data-tex]')].some(rendered)) return;
  for (const m of host.querySelectorAll('.t-math[data-tex]')) if (rendered(m)) m.replaceChildren(tex(m));
  // innerText needs layout: measured off screen inside main, then taken out.
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:40rem';
  (main && main.isConnected ? main : document.body).append(host);
  const text = host.innerText;
  host.remove();
  host.removeAttribute('style');
  host.removeAttribute('aria-hidden');
  e.clipboardData.setData('text/plain', text);
  e.clipboardData.setData('text/html', host.innerHTML);
  e.preventDefault();
}

// Print: every details.t-block opens (and closes again afterwards), so its
// content prints.
let printOpened = [];
function onBeforePrint() {
  releaseAll();
  for (const d of document.querySelectorAll('details.t-block:not([open])')) (d.open = true), printOpened.push(d);
}
function onAfterPrint() {
  for (const d of printOpened) d.open = false;
  printOpened = [];
}

module.exports = { attach };
  };
  // ---- src/index.js
  defs['index'] = function (module, exports, require) {
// The engine's public API (docs/api.html). Everything returned is
// JSON-serialisable.

const { normalise } = require('./scan');
const { createContext, visit } = require('./ast');
const { sortDiagnostics } = require('./diag');
const { parseBlocks } = require('./block');
const { outline } = require('./outline');
const search = require('./search');
const glossary = require('./glossary');
const registry = require('./schema');
const pipeline = require('./transform');
const { emit } = require('./emit');
const { css } = require('./css');
const T = require('./tex');
const { symbols: TEX_SYMBOLS } = require('./tex-symbols');
const runtime = require('./runtime');

const version = '2.2.0';
// The add-on contract's number (docs/addon-api.html): it changes only when
// the contract breaks, which only a major release may do, and not at every
// major. What a minor release adds, an add-on finds by feature detection.
const api = 2;

// The schema a call uses: opts.schema when given (the corpus passes one),
// else the registry that luccet.block/leaf/inline write.
const withSchema = (opts) => (opts && opts.schema ? opts : { ...opts, schema: registry.schema });

// parse(source, {schema, head, maxDepth}) -> {ast, diagnostics}
// `source` is the note (everything after the luccet.js line); `head` is the
// preserved head as a string, for `:::meta` conflicts; `schema` is the
// registry {block, leaf, inline}, with `strict: true` for name.unknown.
function parse(source, opts) {
  const ctx = createContext(normalise(source), withSchema(opts));
  const ast = parseBlocks(ctx);
  return { ast, diagnostics: sortDiagnostics(ctx.diagnostics) };
}

// transform(ast, opts) -> ast: runs the transforms in place and appends
// their diagnostics to ast.data.luccet.diagnostics.
// transform(name, fn, {before | after}) registers a transform.
function transform(ast, opts, order) {
  if (typeof ast === 'string') return pipeline.register(ast, opts, order);
  return pipeline.run(ast, withSchema(opts));
}

// Every diagnostic for a note: the parser's and the transforms', in order.
function check(source, opts) {
  const o = withSchema(opts);
  const { ast, diagnostics } = parse(source, o);
  pipeline.run(ast, o);
  return sortDiagnostics(diagnostics.concat(ast.data.luccet.diagnostics));
}

// toHTML(source, {schema, head, positions, safe}) -> the body HTML, synchronously.
function toHTML(source, opts) {
  const o = withSchema(opts);
  const { ast } = parse(source, o);
  return emit(pipeline.run(ast, o), o);
}

// compile(source, opts) -> {ast, html, diagnostics}: parse, transform and
// emit once, then return every diagnostic, including the emitter's.
function compile(source, opts) {
  const o = withSchema(opts);
  const { ast, diagnostics } = parse(source, o);
  pipeline.run(ast, o);
  const html = emit(ast, o);
  return { ast, html, diagnostics: sortDiagnostics(diagnostics.concat(ast.data.luccet.diagnostics)) };
}

// tex(source, {display, macros}) -> {mathml} | {error: {code, message,
// hint, at, end}}: one formula as the math transform makes it, macros
// being the page's ({'\\RR': '\\mathbb{R}'}). tex.symbols: the symbol
// commands, [name, char, class], for editors and the docs.
function tex(source, opts) {
  const o = opts || {};
  const r = T.render(String(source), { display: !!o.display, macros: T.table(o.macros) });
  return r.mathml ? { mathml: r.mathml } : { error: r.error };
}
tex.symbols = Object.freeze([...TEX_SYMBOLS].map(([name, [k, c]]) => Object.freeze([name, c, k])));

module.exports = {
  version,
  api,
  parse,
  transform,
  emit: (ast, opts) => emit(ast, withSchema(opts)),
  toHTML,
  compile,
  check,
  visit,
  outline,
  search,
  glossary,
  tex,
  schema: registry.schema,
  block: registry.block,
  leaf: registry.leaf,
  inline: registry.inline,
  get transforms() {
    return pipeline.names();
  },
  css,
};

// The runtime's API (define, undefine, on, render, ready, diagnostics,
// config, style) on the same object; in a browser it also starts the
// runtime. Under node it is inert.
runtime.attach(module.exports);
  };
  var luccet = require('index');
  if (typeof module === 'object' && module && module.exports) module.exports = luccet;
  else if (!(global.luccet && global.luccet.version)) global.luccet = luccet;
})(typeof globalThis !== 'undefined' ? globalThis : this);
