// Test for the newsroom's publishing (newsroom/publish.ts) and review panel
// (newsroom/panel.ts). Publishing runs real git against throwaway repositories —
// a bare one stands in for GitHub — with the build and deploy steps stubbed.
// The panel is started on a free local port. No network beyond 127.0.0.1.
// Run: node scripts/test-panel.ts
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store, keyOf } from "../newsroom/store.ts";
import { finalPost, publishPending, runCommand, type Runner } from "../newsroom/publish.ts";
import type { FeedPost } from "../src/lib/feed.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + JSON.stringify(detail) : ""}`);
  if (!cond) fails++;
}

for (const [k, v] of Object.entries({ GIT_AUTHOR_NAME: "test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "test", GIT_COMMITTER_EMAIL: "test@example.invalid" })) process.env[k] = v;
const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();

const post = (id: string, title = "A sample post"): FeedPost => ({
  id,
  published: `${id.slice(0, 10)}T09:00:00Z`,
  category: "model",
  en: { title, body: "First paragraph.\n\nSecond paragraph." },
  tr: { title: `${title} (TR)`, body: "İlk paragraf.\n\nİkinci paragraf." },
  refs: [{ url: "https://huggingface.co/openai/gpt-oss-120b", title: "Model card", source: "Hugging Face" }],
  tags: ["moe"],
});
function seed(store: Store, id: string, title?: string) {
  const url = `https://example.com/${id}`;
  store.addCandidate({ url, title: id, content: "", source: "S", sourceId: "s", kind: "blog", published: "2026-10-09T00:00:00Z", hfRepo: null, meta: null, status: "drafted" });
  store.addDraft({ id, candidateKey: keyOf(url), post: post(id, title), problems: [], notes: "none", model: "stand-in", inputTokens: 1000, outputTokens: 500 });
}

// A remote, a checkout of it on main with content/feed, and a runner that does
// git for real and records the build and deploy steps instead of running them.
const root = mkdtempSync(join(tmpdir(), "newsroom-test-"));
const remote = join(root, "remote.git");
const repo = join(root, "repo");
execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
execFileSync("git", ["clone", "-q", remote, repo], { stdio: "pipe" });
mkdirSync(join(repo, "content/feed"), { recursive: true });
writeFileSync(join(repo, "content/feed/README.md"), "posts\n");
sh(repo, "checkout", "-q", "-B", "main");
sh(repo, "add", "-A");
sh(repo, "commit", "-q", "-m", "init");
sh(repo, "push", "-q", "origin", "main");
const steps: string[] = [];
const runner: Runner = async (cmd, args, opts) => {
  if (cmd === "git") return runCommand(cmd, args, opts);
  steps.push(`${cmd} ${args.join(" ")}`);
  return { code: 0, out: "" };
};
const now = new Date("2026-10-11T05:00:00Z");

console.log("--- the post as it goes out ---");
const fp = finalPost({ post: post("2026-10-09-mistral-large-4") } as Parameters<typeof finalPost>[0], now, (id) => id === "2026-10-11-mistral-large-4");
check("it is dated the day it is published, and its id stays unique", fp.id === "2026-10-11-mistral-large-4-2" && fp.published === "2026-10-11T05:00:00Z", fp.id);

console.log("\n--- publishing, mode off ---");
const store = new Store(join(root, "db.sqlite"));
seed(store, "2026-10-09-first-post", "First post");
store.moveDraft("2026-10-09-first-post", "pending", "approved");
let r = await publishPending(store, { mode: "off", repoDir: repo, branch: "main", siteUrl: "https://site.example/", run: runner }, now);
check("off: nothing is written and the approval waits", r.published.length === 0 && store.draft("2026-10-09-first-post")?.status === "approved" && readdirSync(join(repo, "content/feed")).length === 1);

console.log("\n--- publishing, mode local ---");
r = await publishPending(store, { mode: "local", repoDir: repo, branch: "main", siteUrl: "https://site.example/", run: runner }, now);
const local = store.draft("2026-10-09-first-post");
check("local: the post is committed under its publish-day id", local?.status === "committed" && local.publishedId === "2026-10-11-first-post" && existsSync(join(repo, "content/feed/2026-10-11-first-post.json")), JSON.stringify(r));
check("…as valid feed JSON, published at the moment it went out", JSON.parse(readFileSync(join(repo, "content/feed/2026-10-11-first-post.json"), "utf8")).published === "2026-10-11T05:00:00Z");
check("…the site is built to prove it still builds, and nothing is deployed", steps.some((s) => s === "npm run build") && !steps.some((s) => s.startsWith("npx gh-pages")));
check("…and nothing leaves the machine", sh(remote, "log", "--oneline", "main").split("\n").length === 1);
check("the commit says what went out", sh(repo, "log", "-1", "--format=%s") === "Publish news: First post");

console.log("\n--- publishing, mode live ---");
seed(store, "2026-10-10-second-post", "Second post");
store.moveDraft("2026-10-10-second-post", "pending", "approved");
// Someone pushed to main in the meantime: local commits must land on top of it.
const other = join(root, "other");
execFileSync("git", ["clone", "-q", remote, other], { stdio: "pipe" });
writeFileSync(join(other, "README.md"), "changed elsewhere\n");
sh(other, "add", "-A");
sh(other, "commit", "-q", "-m", "elsewhere");
sh(other, "push", "-q", "origin", "main");
steps.length = 0;
r = await publishPending(store, { mode: "live", repoDir: repo, branch: "main", siteUrl: "https://site.example/", run: runner }, now);
check("live: the post committed earlier and the new one both go out", r.published.length === 2 && !r.error, JSON.stringify(r));
check("…both marked published with their address", store.draft("2026-10-10-second-post")?.status === "published" && store.draft("2026-10-09-first-post")?.publishLog === "https://site.example/feed/2026-10-11-first-post.html");
check("…on top of what main gained meanwhile", sh(remote, "log", "--format=%s", "main").split("\n").join(" | ") === "Publish news: Second post | Publish news: First post | elsewhere | init");
check("…and the site is deployed, to the push address", steps.some((s) => s.startsWith("npx gh-pages -d dist") && s.includes(`--repo ${remote}`)), steps.find((s) => s.startsWith("npx")) ?? "");

console.log("\n--- withdrawing ---");
store.moveDraft("2026-10-09-first-post", "published", "withdrawing");
r = await publishPending(store, { mode: "live", repoDir: repo, branch: "main", siteUrl: "https://site.example/", run: runner }, now);
check("a withdrawn post's file is removed and the removal deployed", store.draft("2026-10-09-first-post")?.status === "withdrawn" && !existsSync(join(repo, "content/feed/2026-10-11-first-post.json")) && sh(remote, "log", "-1", "--format=%s", "main").startsWith("Withdraw news: First post"));

console.log("\n--- a failed deploy ---");
seed(store, "2026-10-10-third-post", "Third post");
store.moveDraft("2026-10-10-third-post", "pending", "approved");
const failing: Runner = async (cmd, args, opts) => (cmd === "npx" ? { code: 1, out: "remote rejected" } : runner(cmd, args, opts));
r = await publishPending(store, { mode: "live", repoDir: repo, branch: "main", siteUrl: "https://site.example/", run: failing }, now);
check("main is pushed before the site, so a failed deploy retries from the same commit", sh(remote, "log", "-1", "--format=%s", "main") === "Publish news: Third post");
check("is reported, and the post stays committed for the next attempt", !!r.error && store.draft("2026-10-10-third-post")?.status === "committed" && /deploy failed/.test(store.draft("2026-10-10-third-post")?.publishLog ?? ""), r.error);
// Each of the next cases breaks one pass, then runs clean ones: the queue must
// recover on its own, and touch only the files the broken pass wrote.
const live = { mode: "live" as const, repoDir: repo, branch: "main", siteUrl: "https://site.example/" };
const pass = (run: Runner, at = now) => publishPending(store, { ...live, run }, at);
const breaking = (hit: (cmd: string, args: string[]) => boolean): Runner => async (cmd, args, opts) => (hit(cmd, args) ? { code: 1, out: "broken on purpose" } : runner(cmd, args, opts));
const feedFiles = (slug: string) => readdirSync(join(repo, "content/feed")).filter((f) => f.includes(slug));
const onMain = (slug: string) => sh(remote, "ls-tree", "-r", "--name-only", "main").split("\n").filter((f) => f.includes(slug));
const approve = (slug: string, title: string) => {
  seed(store, `2026-10-10-${slug}`, title);
  store.moveDraft(`2026-10-10-${slug}`, "pending", "approved");
};
r = await pass(runner);
check("the next pass finishes it", !r.error && store.draft("2026-10-10-third-post")?.status === "published", r.error);

console.log("\n--- a withdrawal that breaks after its commit ---");
for (const [slug, what, hit] of [
  ["wd-build", "build", (c: string, a: string[]) => c === "npm" && a[0] === "run"],
  ["wd-push", "push", (c: string, a: string[]) => c === "git" && a[0] === "push"],
  ["wd-deploy", "deploy", (c: string) => c === "npx"],
] as const) {
  const id = `2026-10-10-${slug}`;
  approve(slug, `Withdrawn at ${what}`);
  await pass(runner);
  store.moveDraft(id, "published", "withdrawing");
  r = await pass(breaking(hit));
  check(`${what} fails: it is reported and the draft keeps waiting`, !!r.error && store.draft(id)?.status === "withdrawing", r.error);
  steps.length = 0;
  r = await pass(runner);
  check(`…the next pass builds, pushes and deploys the removal`, !r.error && store.draft(id)?.status === "withdrawn" && onMain(slug).length === 0 && steps.some((s) => s.startsWith("npx gh-pages")), r.error);
}

console.log("\n--- a pass that breaks around its commit ---");
const commitFails = breaking((c, a) => c === "git" && a[0] === "commit");
// Someone else's work in the checkout, untracked so that git pull accepts it.
writeFileSync(join(repo, "content/feed/2026-10-11-someone-elses.json"), "{}\n");
writeFileSync(join(repo, "notes.txt"), "mine\n");
approve("commit-fails", "Commit fails once");
r = await pass(commitFails);
check("commit fails: it is reported and the approval waits", !!r.error && store.draft("2026-10-10-commit-fails")?.status === "approved", r.error);
// A day later, so the post goes out under another date than the broken pass gave it.
r = await pass(runner, new Date("2026-10-12T05:00:00Z"));
check("…the next pass publishes it, once", !r.error && store.draft("2026-10-10-commit-fails")?.status === "published" && onMain("commit-fails").join() === "content/feed/2026-10-12-commit-fails.json" && feedFiles("commit-fails").length === 1, r.error ?? onMain("commit-fails").join());
check("…and leaves other changes in the checkout alone", readFileSync(join(repo, "notes.txt"), "utf8") === "mine\n" && feedFiles("someone-elses").length === 1 && onMain("notes.txt").length + onMain("someone-elses").length === 0);

store.moveDraft("2026-10-10-commit-fails", "published", "withdrawing");
r = await pass(commitFails);
check("a withdrawal's commit fails: it is reported", !!r.error && store.draft("2026-10-10-commit-fails")?.status === "withdrawing", r.error);
r = await pass(runner);
check("…the next pass withdraws it", !r.error && store.draft("2026-10-10-commit-fails")?.status === "withdrawn" && onMain("commit-fails").length === 0, r.error);

approve("dies-after-commit", "Dies after the commit");
const died = "the process died here";
const dies: Runner = async (cmd, args, opts) => {
  if (cmd === "git" && args[0] === "rev-parse") throw new Error(died);
  return runner(cmd, args, opts);
};
r = await pass(dies);
check("the process dies between the commit and the database", r.error === died && store.draft("2026-10-10-dies-after-commit")?.status === "approved" && feedFiles("dies-after-commit").length === 1);
r = await pass(runner);
check("…the next pass publishes that commit, not a second copy", !r.error && r.published.join() === "2026-10-10-dies-after-commit" && onMain("dies-after-commit").join() === "content/feed/2026-10-11-dies-after-commit.json", r.error ?? onMain("dies-after-commit").join());
check("…under the address it was committed with", store.draft("2026-10-10-dies-after-commit")?.publishLog === "https://site.example/feed/2026-10-11-dies-after-commit.html");
store.close();

console.log("\n--- the panel ---");
const dbFile = join(root, "panel.sqlite");
const pstore = new Store(dbFile);
seed(pstore, "2026-10-10-pending-one", "Pending one");
seed(pstore, "2026-10-10-pending-two", "Pending two");
seed(pstore, "2026-10-10-pending-three", "<script>alert(1)</script>");
pstore.close();
process.env.NEWSROOM_DB = dbFile;
process.env.NEWSROOM_GATE = "gate-secret";
process.env.PUBLISH_MODE = "off";
delete process.env.ANTHROPIC_BASE_URL;
const { handle, budgetLine } = await import("../newsroom/panel.ts");
const server: Server = createServer((req, res) => void handle(req, res).catch(() => res.writeHead(500).end()));
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const gate = { "x-newsroom-gate": "gate-secret" };
const get = (path: string, headers: Record<string, string> = gate) => fetch(base + path, { headers, redirect: "manual" });
const post_ = (path: string, form: Record<string, string>, headers: Record<string, string> = gate) =>
  fetch(base + path, { method: "POST", headers: { ...headers, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString(), redirect: "manual" });

/** The version the approve button of a draft's page carries. */
const shown = async (id: string) => (await (await get(`/d/${id}`)).text()).match(/name="version" value="([0-9a-f]+)"/)?.[1] ?? "";

check("without the gate header the panel refuses", (await get("/", {})).status === 403);
check("…the health check answers regardless", (await get("/healthz", {})).status === 200);
const home = await (await get("/")).text();
check("the list shows pending drafts rendered as feed posts", home.includes("Pending one (TR)") && home.includes('class="post"') && home.includes("Bekleyen (3)"));
const token = home.match(/name="_csrf" value="([0-9a-f]+)"/)?.[1] ?? "";
check("forms carry a token", token.length === 48);
let res = await post_("/d/2026-10-10-pending-one/approve", {});
check("a form without the token does nothing", res.status === 303 && decodeURIComponent(res.headers.get("location") ?? "").includes("Form süresi doldu"));
res = await post_("/d/2026-10-10-pending-one/approve", { _csrf: token }, { ...gate, "sec-fetch-site": "cross-site" });
check("a cross-site form is refused", res.status === 403);
res = await post_("/d/2026-10-10-pending-one/save", { _csrf: token, en_title: "Edited title", en_body: "x ".repeat(400), tr_title: "Başlık", tr_body: "Metin.", category: "research", tags: "MoE, kv-cache", refs: "https://huggingface.co/openai/gpt-oss-120b | Hugging Face | Model card" });
const detail = await (await get("/d/2026-10-10-pending-one")).text();
check("an edit is saved and re-checked", detail.includes("Edited title") && detail.includes("en.body is"));
res = await post_("/d/2026-10-10-pending-one/approve", { _csrf: token, version: await shown("2026-10-10-pending-one") });
check("a draft with problems cannot be approved", decodeURIComponent(res.headers.get("location") ?? "").includes("Sorunlar düzeltilmeden onaylanamaz"));
await post_("/d/2026-10-10-pending-one/save", { _csrf: token, en_title: "Edited title", en_body: "Short and fine.", tr_title: "Başlık", tr_body: "Metin.", category: "research", tags: "MoE, kv-cache", refs: "https://huggingface.co/openai/gpt-oss-120b | Hugging Face | Model card" });
res = await post_("/d/2026-10-10-pending-one/approve", { _csrf: token, version: await shown("2026-10-10-pending-one") });
const after = new Store(dbFile);
check("once fixed, it is approved", after.draft("2026-10-10-pending-one")?.status === "approved" && after.draft("2026-10-10-pending-one")?.post.tags.join() === "moe,kv-cache", decodeURIComponent(res.headers.get("location") ?? ""));
const stale = await shown("2026-10-10-pending-two");
after.updateDraftPost("2026-10-10-pending-two", post("2026-10-10-pending-two", "Rewritten meanwhile"), []);
res = await post_("/d/2026-10-10-pending-two/approve", { _csrf: token, version: stale });
check("an old tab cannot approve a text it did not show", after.draft("2026-10-10-pending-two")?.status === "pending" && decodeURIComponent(res.headers.get("location") ?? "").includes("değişti"), decodeURIComponent(res.headers.get("location") ?? ""));
res = await post_("/d/2026-10-10-pending-two/approve", { _csrf: token });
check("…nor can a form that does not say what it showed", after.draft("2026-10-10-pending-two")?.status === "pending");
await post_("/d/2026-10-10-pending-two/reject", { _csrf: token });
check("a rejected draft leaves the queue", after.draft("2026-10-10-pending-two")?.status === "rejected");
await post_("/d/2026-10-10-pending-two/restore", { _csrf: token });
check("…and can be brought back", after.draft("2026-10-10-pending-two")?.status === "pending");
const edit = (refs: string) => ({ _csrf: token, en_title: "Pending two", en_body: "Fine.", tr_title: "Pending two (TR)", tr_body: "Metin.", category: "model", tags: "moe", refs });
await post_("/d/2026-10-10-pending-two/save", edit("huggingface.co/openai/gpt-oss-120b | Hugging Face | Model card"));
const badList = await get("/");
const badDetail = await get("/d/2026-10-10-pending-two");
check("a source without https:// leaves the list and the draft open", badList.status === 200 && badDetail.status === 200, `${badList.status} ${badDetail.status}`);
check("…with the problem shown in the list", (await badList.text()).includes("refs[0].url must be an https address"));
await post_("/d/2026-10-10-pending-two/save", edit("https://huggingface.co/openai/gpt-oss-120b | Hugging Face | Model card"));
check("…and it can be fixed there", after.draft("2026-10-10-pending-two")?.problems.length === 0 && (await get("/")).status === 200);
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
await post_("/d/2026-10-10-pending-two/rewrite", { _csrf: token });
await new Promise((ok) => setTimeout(ok, 50));
check("a rewrite that cannot reach Claude keeps the draft", after.draft("2026-10-10-pending-two")?.status === "pending" && after.candidate(after.draft("2026-10-10-pending-two")!.candidateKey)?.status === "drafted");
check("…and the list says why", (await (await get("/")).text()).includes("ANTHROPIC_API_KEY is not set"));
const page = await (await get("/")).text();
check("text from a draft is escaped, never markup", !page.includes("<script>alert") && page.includes("&lt;script&gt;alert(1)"));
check("without a gateway there is no spend line", !page.includes(">LiteLLM<"));

console.log("\n--- spend ---");
const low = budgetLine({ spend: 0.00254, max: 30, resetAt: "2026-11-01T00:00:00+00:00" });
check("the gateway's spend, budget and reset date", low.includes("0,00 $ / 30,00 $ bütçe") && low.includes("1 Kasım sıfırlanır") && !low.includes("<strong>"), low);
const high = budgetLine({ spend: 25, max: 30, resetAt: null });
check("past 80% it warns", high.includes("%83") && high.includes("<strong>"), high);
check("a key without a budget says so", budgetLine({ spend: 1.5, max: null, resetAt: null }) === "1,50 $ harcandı (bütçe yok)");
after.close();
server.close();

console.log("\n--- when a failed pass is tried again ---");
// A second copy of the panel, live, on a folder that is not a checkout: every pass fails.
const tickDb = join(root, "tick.sqlite");
const tstore = new Store(tickDb);
seed(tstore, "2026-10-10-tick-one", "Tick one");
seed(tstore, "2026-10-10-tick-two", "Tick two");
tstore.moveDraft("2026-10-10-tick-one", "pending", "approved");
mkdirSync(join(root, "not-a-checkout"));
Object.assign(process.env, { NEWSROOM_DB: tickDb, PUBLISH_MODE: "live", REPO_DIR: join(root, "not-a-checkout"), GIT_CEILING_DIRECTORIES: root });
const { publishTick } = (await import(new URL("../newsroom/panel.ts?live", import.meta.url).href)) as typeof import("../newsroom/panel.ts");
/** Whether a tick tried to publish: a pass that fails writes its log anew. */
const tried = async () => {
  tstore.setPublishLog("2026-10-10-tick-one", "-");
  await publishTick();
  return tstore.draft("2026-10-10-tick-one")?.publishLog !== "-";
};
check("an approval is tried at once", await tried());
check("…after a failure, not again on the next tick", !(await tried()));
tstore.moveDraft("2026-10-10-tick-two", "pending", "approved");
check("…a new approval is tried at once all the same", await tried());
check("…and then waits too", !(await tried()));
const realNow = Date.now;
Date.now = () => realNow() + 11 * 60_000;
check("…until ten minutes have passed", await tried());
Date.now = realNow;
tstore.close();

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
