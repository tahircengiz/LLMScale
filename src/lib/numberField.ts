// What a number field does with text (components/ui.tsx, NumberInput). Applying the
// limits on every keystroke rewrote the text under the cursor: 16384 typed into the
// context field came out 2566384, because the "1" had already become 256.

function parse(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** The value of text still being typed, or null while it is not one the field takes. */
export function typedValue(text: string, min = -Infinity, max = Infinity): number | null {
  const n = parse(text);
  return n !== null && n >= min && n <= max ? n : null;
}

/** The value once typing is over (blur, Enter): held to the limits; null if nothing was typed. */
export function settledValue(text: string, min = -Infinity, max = Infinity): number | null {
  const n = parse(text);
  return n === null ? null : Math.max(min, Math.min(max, n));
}
