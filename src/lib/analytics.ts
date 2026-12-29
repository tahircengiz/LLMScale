// Thin wrapper around the self-hosted Umami tracker, which the tag in each page's
// <head> loads at the visitor's first input. Events sent before that, such as the
// arrival itself, wait for it; if it never comes (nobody there, blocked, offline)
// they are never sent. Analytics must never break or slow the app.

type UmamiFn = (event: string, data?: Record<string, unknown>) => void;

const waiting: Parameters<UmamiFn>[] = [];
const counter = () => (window as unknown as { umami?: { track?: UmamiFn } }).umami?.track;

function flush() {
  try {
    const send = counter();
    if (send) for (const event of waiting.splice(0)) send(...event);
  } catch {
    /* swallow — never let analytics throw into the app */
  }
}

export function track(event: string, data?: Record<string, unknown>): void {
  try {
    const send = counter();
    if (send) return send(event, data);
    if (waiting.length === 0) window.addEventListener("counter-ready", flush, { once: true });
    if (waiting.length < 20) waiting.push([event, data]);
  } catch {
    /* swallow — never let analytics throw into the app */
  }
}
