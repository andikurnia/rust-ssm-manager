import {
  Fragment,
  isValidElement,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";

import { useI18n } from "../i18n";

/** The wave stops growing after this many steps: a long footnote should land
 *  with the rest of the page, not a second later. */
const MAX_STEP = 30;
const STEP_MS = 12;

/** One character's delay: its own place in this string's wave plus the
 *  block's lane in the page-wide sweep, which `LangProvider` stamps on the
 *  `.flip-text` wrapper after each swap. */
function delayStyle(step: number): CSSProperties {
  return {
    animationDelay: `calc(var(--flip-lane, 0) * var(--flip-lane-step, 0ms) + ${
      Math.min(step, MAX_STEP) * STEP_MS
    }ms)`,
  };
}

/** CJK glyphs may break between characters, Latin words may not. The script
 *  splits them apart for the flip, so the page has to put those break
 *  opportunities back where the glyphs need them. */
const CJK = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/;

/** Kinsoku: a line may not end after an opening bracket, nor start with
 *  closing punctuation. */
const NO_BREAK_AFTER = /[「『（【〔〈《“‘]/;
const NO_BREAK_BEFORE = /[、。」』）】〕〉》”’！？!?]/;

type Counter = { step: number };

function charNode(char: string, key: string, step: number): ReactNode {
  const style = delayStyle(step);
  return (
    <span key={key} className="flip-char" style={style}>
      {char}
    </span>
  );
}

/** One string → character spans, keeping whitespace and word integrity. */
function textNodes(
  text: string,
  keyPrefix: string,
  counter: Counter,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const chars = Array.from(text);
  let index = 0;

  while (index < chars.length) {
    const char = chars[index];

    if (/\s/.test(char)) {
      nodes.push(char);
      counter.step += 1;
      index += 1;
      continue;
    }

    if (CJK.test(char)) {
      nodes.push(charNode(char, `${keyPrefix}-c${index}`, counter.step));
      const next = chars[index + 1];
      const canBreak =
        !NO_BREAK_AFTER.test(char) &&
        next !== undefined &&
        !NO_BREAK_BEFORE.test(next) &&
        CJK.test(next);
      if (canBreak) {
        // A break opportunity is not text: hiding it from assistive tech
        // keeps it from being read as a space between glyphs.
        nodes.push(<wbr key={`${keyPrefix}-b${index}`} aria-hidden="true" />);
      }
      counter.step += 1;
      index += 1;
      continue;
    }

    // A run of non-CJK, non-space glyphs is one word: it must wrap as a unit,
    // so it lives in its own inline-block and only its characters flip.
    const start = index;
    let word = "";
    while (
      index < chars.length &&
      !/\s/.test(chars[index]) &&
      !CJK.test(chars[index])
    ) {
      word += chars[index];
      index += 1;
    }
    nodes.push(
      <span key={`${keyPrefix}-w${start}`} className="flip-word">
        {Array.from(word).map((letter, offset) =>
          charNode(letter, `${start}-${offset}`, counter.step + offset),
        )}
      </span>,
    );
    counter.step += word.length;
  }

  return nodes;
}

function pieces(
  children: ReactNode,
  keyPrefix: string,
  counter: Counter,
): ReactNode {
  if (Array.isArray(children)) {
    return children.map((child, index) => (
      <Fragment key={`${keyPrefix}-${index}`}>
        {pieces(child, `${keyPrefix}-${index}`, counter)}
      </Fragment>
    ));
  }
  if (typeof children === "string") {
    return textNodes(children, keyPrefix, counter);
  }
  if (typeof children === "number") {
    return textNodes(String(children), keyPrefix, counter);
  }
  // Interpolated nodes (the mono spans `withNodes` builds) flip as one unit,
  // so a sentence does not leave its code fragments sitting still.
  if (
    children === null ||
    children === undefined ||
    typeof children === "boolean"
  ) {
    return children;
  }
  const style = delayStyle(counter.step);
  counter.step += 1;
  return (
    <span className="flip-char" style={style}>
      {children}
    </span>
  );
}

/** The string with no split glyphs: used as the wrapper's accessible name,
 *  because the spaces between inline-blocks make a screen reader read
 *  Japanese one character at a time. */
function plainText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return plainText(node.props.children);
  }
  return "";
}

/** A translated string that flips into place, character by character, when
 *  the language changes. It renders plain children until the first swap, and
 *  an element mounted after a swap stays plain: only text that was already on
 *  screen replays the wave. */
export default function FlipText({ children }: { children: ReactNode }) {
  const { swapKey } = useI18n();
  const mountedKey = useRef(swapKey);

  if (swapKey === mountedKey.current) return <>{children}</>;

  return (
    <span className="flip-text" aria-label={plainText(children)}>
      {pieces(children, `k${swapKey}`, { step: 0 })}
    </span>
  );
}
