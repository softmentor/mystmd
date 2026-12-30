import type { Plugin } from 'unified';
import type { GenericNode, GenericParent } from 'myst-common';
import { toText } from 'myst-common';
import { selectAll } from 'unist-util-select';
import type { Abbreviation, Text } from 'myst-spec';
import { u } from 'unist-builder';

type Options = {
  /** An object of abbreviations { "TLA": "Three Letter Acronym" } */
  abbreviations?: Record<string, string | null>;
  /**
   * Expand the abbreviation the first time it is encountered,
   *
   * i.e. `TLA` --> `Three Letter Acronym (TLA)`
   */
  firstTimeLong?: boolean;
};

/** An abbreviation and its title. A term without a title is text that is never abbreviated. */
type Term = [abbr: string, title: string | null];

// We will not replace abbreviation text inside of these nodes
const doNotModifyParents = new Set(['link', 'crossReference', 'cite', 'code', 'abbreviation']);

/**
 * The terms in the order they are matched: longest first, so that `TOTP` is
 * found before the `OTP` inside it, then in locale order.
 */
function orderTerms(abbreviations: Record<string, string | null>): Term[] {
  return Object.entries(abbreviations)
    .filter(([abbr]) => abbr.length > 1) // We can't match on single characters!
    .sort((a, b) => b[0].length - a[0].length || a[0].localeCompare(b[0]));
}

function escapeRegExp(value: string): string {
  return value.replace(/[|\\{}()[\]^$+*?.-]/g, '\\$&');
}

/**
 * Split a string around the terms it contains.
 *
 * The terms are placed one after the other, in the order given, each over the
 * text that no earlier term has claimed, matching left to right. `place` turns
 * a matched term into the node that stands for it.
 */
function splitOnTerms<T extends GenericNode>(
  value: string,
  terms: Term[],
  place: (term: Term) => T,
): (Text | T)[] {
  // A string is text that is still free; a node has been placed.
  let pieces: (string | T)[] = [value];
  terms.forEach((term) => {
    const [abbr] = term;
    if (!value.includes(abbr)) return;
    pieces = pieces.flatMap((piece) => {
      if (typeof piece !== 'string') return [piece];
      const split: (string | T)[] = [];
      let start = 0;
      let position = piece.indexOf(abbr);
      while (position !== -1) {
        if (position > start) split.push(piece.slice(start, position));
        split.push(place(term));
        start = position + abbr.length;
        position = piece.indexOf(abbr, start);
      }
      if (start < piece.length) split.push(piece.slice(start));
      return split;
    });
  });
  return pieces.map((piece) => (typeof piece === 'string' ? (u('text', piece) as Text) : piece));
}

/**
 * Wrap the abbreviations found in the text of the tree, in a single walk.
 *
 * One pattern of all the terms tells whether a text node holds any of them, so
 * text without abbreviations costs the same however many terms there are.
 */
function replaceText(mdast: GenericParent, opts: Options) {
  if (!opts?.abbreviations || Object.keys(opts.abbreviations).length === 0) return;
  const terms = orderTerms(opts.abbreviations);
  if (terms.length === 0) return;
  const anyTerm = new RegExp(terms.map(([abbr]) => escapeRegExp(abbr)).join('|'));

  // A term without a title is split into a text node of its own wherever it
  // appears: this keeps shorter terms from matching inside it. That holds in
  // nodes we otherwise leave alone, and in the abbreviations placed here.
  const untitled = terms.filter(([, title]) => !title);
  const asText = ([abbr]: Term) => u('text', abbr) as Text;
  const asNode = (term: Term): Text | Abbreviation => {
    const [abbr, title] = term;
    if (!title) return asText(term);
    const children = untitled.some(([other]) => abbr.includes(other))
      ? splitOnTerms(abbr, untitled, asText)
      : [asText(term)];
    return u('abbreviation', { title }, children) as Abbreviation;
  };

  const walk = (parent: GenericParent, leaveAlone: boolean) => {
    let children: GenericNode[] | undefined; // Set once a child has been replaced
    parent.children.forEach((child, index) => {
      if (child.type === 'text' && typeof child.value === 'string') {
        const pieces = anyTerm.test(child.value)
          ? leaveAlone
            ? splitOnTerms(child.value, untitled, asText)
            : splitOnTerms(child.value, terms, asNode)
          : undefined;
        if (pieces && (pieces.length !== 1 || pieces[0].type !== 'text')) {
          children ??= parent.children.slice(0, index);
          children.push(...(pieces as GenericNode[]));
          return;
        }
      } else if (Array.isArray(child.children)) {
        walk(child as GenericParent, leaveAlone || doNotModifyParents.has(child.type));
      }
      children?.push(child);
    });
    if (children) parent.children = children;
  };

  if (Array.isArray(mdast.children)) walk(mdast, doNotModifyParents.has(mdast.type));
}

export function abbreviationTransform(mdast: GenericParent, opts?: Options) {
  if (!opts?.abbreviations || Object.keys(opts.abbreviations).length === 0) return;

  // Inline abbreviations have lower priority to passed-in abbreviations
  // So, we replace conflicting titles with those that have been passed-in
  const abbreviations = selectAll('abbreviation', mdast) as Abbreviation[];
  abbreviations.forEach((node) => {
    if (node.title) return;
    const abbr = toText(node);
    const title = opts.abbreviations?.[abbr];
    if (title) node.title = title;
  });

  // Replace instances of abbreviated constructs with their titles
  replaceText(mdast, opts);

  if (opts.firstTimeLong) {
    const new_abbreviations = selectAll('abbreviation', mdast) as Abbreviation[];
    const explained = new Set();
    new_abbreviations.forEach((node) => {
      if (explained.has(node.title)) return;
      explained.add(node.title);
      const short = node.children[0] as unknown as Text;
      short.value = `${node.title} (${short.value})`;
    });
  }
}

export const abbreviationPlugin: Plugin<[Options], GenericParent, GenericParent> =
  (opts) => (tree) => {
    abbreviationTransform(tree, opts);
  };
