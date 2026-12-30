import { useEffect, useRef, useState } from "react";
import { Card } from "../components/ui";
import { advisorPrompt, advisorTools, type CurrentSetup } from "./advisor";
import { getSample, type Sample, type SampleError } from "./claude";
import type { ExploreModel } from "./data";

const EXAMPLES = [
  "A coding assistant for a team of 20, 32k context. Cheapest setup that fits?",
  "Can I run a 70B model on two RTX 4090s?",
  "Best model for a single RTX 5090 with 8 users chatting at 16k context?",
];

function SparkIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
      <path d="M10 1.5c.4 3.9 2.6 6.1 6.5 6.5-3.9.4-6.1 2.6-6.5 6.5-.4-3.9-2.6-6.1-6.5-6.5 3.9-.4 6.1-2.6 6.5-6.5Z" />
      <path d="M15.5 12.5c.2 1.6 1 2.4 2.5 2.5-1.5.2-2.3 1-2.5 2.5-.2-1.5-1-2.3-2.5-2.5 1.5-.1 2.3-.9 2.5-2.5Z" />
    </svg>
  );
}

/** Ask the viewer's own Claude for a setup. Drawn only where claude.use("sample")
 *  answers: off claude.ai, or for a viewer who has not granted it, nothing shows. */
export function AdvisorPanel({ models, current }: { models: readonly ExploreModel[]; current: CurrentSetup | null }) {
  const [sample, setSample] = useState<Sample | null>(null);
  const [hidden, setHidden] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [calls, setCalls] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    let alive = true;
    getSample().then((s) => alive && setSample(() => s));
    return () => {
      alive = false;
      abort.current?.abort();
    };
  }, []);

  if (!sample || hidden) return null;

  async function ask(q: string) {
    const text = q.trim();
    if (!text || !sample || busy) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError("");
    setAnswer("");
    setCalls([]);
    try {
      const r = await sample(advisorPrompt(text, currentRef.current), {
        modelTier: "default",
        signal: ctrl.signal,
        onText: ({ text: whole }) => setAnswer(whole),
        tools: advisorTools(models, () => currentRef.current, (line) => setCalls((c) => [...c, line])),
      });
      setAnswer(r.text);
      if (r.truncated) setError("The answer was cut short. Ask a narrower question for the rest.");
    } catch (e) {
      const err = e as SampleError;
      if (ctrl.signal.aborted) setError("Stopped.");
      else if (err?.code === "not_granted") setHidden(true);
      else if (err?.code === "rate_limited") setError("Claude is busy for you right now. Try again in a minute.");
      else setError(err?.message ? `Claude could not answer: ${err.message}` : "Claude could not answer. Try again.");
      if (err?.text) setAnswer(err.text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
    <section aria-labelledby="advisor-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="advisor-title" className="flex items-center gap-2 text-base font-semibold tracking-tight text-white">
          <span className="text-brand-400">
            <SparkIcon />
          </span>
          Ask Claude for a setup
        </h2>
        <p className="text-xs text-slate-400">Runs on your own Claude; every GiB comes from this page's calculator.</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <label htmlFor="advisor-question" className="sr-only">
          Your workload
        </label>
        <textarea
          id="advisor-question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void ask(question);
            }
          }}
          rows={3}
          placeholder="Describe the workload: users, context, the hardware you have or your budget."
          className="w-full rounded-xl bg-ink-850 p-3 text-base text-white outline-none ring-1 ring-control placeholder:text-slate-500 focus:ring-2 focus:ring-brand-500/70 sm:text-sm"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="min-h-[44px] rounded-xl bg-brand-600 px-4 text-sm font-semibold text-onbrand shadow transition hover:bg-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Thinking…" : "Ask Claude"}
          </button>
          {busy && (
            <button
              type="button"
              onClick={() => abort.current?.abort()}
              className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-slate-300 ring-1 ring-control hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Stop
            </button>
          )}
        </div>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Example questions">
        {EXAMPLES.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => {
              setQuestion(q);
              void ask(q);
            }}
            className="min-h-[36px] rounded-full px-3 text-start text-xs text-slate-300 ring-1 ring-white/10 transition hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>
      {(answer || calls.length > 0 || error) && (
        <div className="mt-4 rounded-xl bg-ink-850/70 p-4 ring-1 ring-white/10" aria-live="polite">
          {calls.length > 0 && (
            <ul className="mb-3 space-y-0.5" aria-label="Calculations Claude ran">
              {calls.map((c, i) => (
                <li key={i} className="truncate font-mono text-[11.5px] text-slate-400">
                  ran {c}
                </li>
              ))}
            </ul>
          )}
          {answer && <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">{answer}</p>}
          {error && <p className="mt-2 text-sm text-warn">{error}</p>}
        </div>
      )}
    </section>
    </Card>
  );
}
