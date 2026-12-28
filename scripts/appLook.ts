// The app's look for the static pages — the news feed and the guides — so they
// wear the calculator's clothes: the same three themes (dark, light and the glass
// material), the same header with its theme switch and language menu, and the same
// nav, built from the same src/lib/nav.ts. Moving between the tools, the guides and the news does not feel
// like leaving the site.
//
// The values mirror src/index.css and src/components/ui.tsx; scripts/test-invariants.ts
// checks the theme tokens and the bootstrap against them. Pages read the tokens
// through --bg, --card, --line and friends.

import { DICTS } from "../src/locales/index.ts";
import { feedLangFor, LANG_META, type Lang } from "../src/lib/langs.ts";
import { fixUrl } from "../src/lib/langPath.ts";
import { FEED_HUB } from "../src/lib/feed.ts";
import { CONCEPTS_HUB, GPUS_HUB, METHODOLOGY_FILE, MODELS_HUB } from "../src/lib/staticPages.ts";
import { menuOf, NAV_HOME, navMenus, navPages, type NavItem } from "../src/lib/nav.ts";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The bootstrap every app entry runs before paint (index.html): a stored theme,
 *  else dark when the OS asks for it, else glass. */
export const APP_THEME_BOOT = `try{var m=localStorage.getItem("theme");if(m!=="dark"&&m!=="light"&&m!=="glass")m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"glass";if(m!=="dark")document.documentElement.classList.add(m)}catch(e){}`;

/** The app entries' other bootstrap line: a visitor who closed the AI notice
 *  (src/components/AiNote.tsx) gets the class that hides it before first paint. */
export const AINOTE_BOOT = `try{if(localStorage.getItem("ainote")==="off")document.documentElement.classList.add("ainote-off")}catch(e){}`;

export const APP_CSS = `
:root{color-scheme:dark;--ink-950:#0e1013;--ink-900:#16181d;--ink-850:#1d2026;--ink-800:#262a31;--ink-700:#353a44;--c-white:#fff;--fg:#e4e7ec;--slate-300:#c1c6cf;--slate-400:#a1a7b2;--slate-500:#8a919d;--brand-400:#7eaaff;--brand-500:#4d8bff;--brand-600:#1f63e6;--accent-400:#29c48a;--accent-500:#3dc28c;--bad-c:#f26b6b;--onbrand:#fff;--bg:var(--ink-950);--card:var(--ink-900);--inset:var(--ink-850);--line:color-mix(in oklab,var(--c-white) 10%,transparent);--text:var(--fg);--muted:var(--slate-300);--faint:var(--slate-400);--brand:var(--brand-400);--button:var(--brand-600);--good:var(--accent-400);--bad:var(--bad-c)}
.light{color-scheme:light;--ink-950:#eef1f5;--ink-900:#fff;--ink-850:#f5f7fa;--ink-800:#eaedf2;--ink-700:#d9dee6;--c-white:#121620;--fg:#121620;--slate-300:#343a46;--slate-400:#4a515e;--slate-500:#5c6471;--brand-400:#0a47b0;--brand-500:#0f62fe;--brand-600:#0f5be0;--accent-400:#0b6e4a;--accent-500:#0a8f62;--bad-c:#be212d}
.glass{color-scheme:light;--ink-950:#e2e8f2;--ink-900:#fff;--ink-850:#f2f5fa;--ink-800:#e7ecf4;--ink-700:#ccd5e3;--c-white:#0d1422;--fg:#0d1422;--slate-300:#29324a;--slate-400:#333d58;--slate-500:#39445f;--brand-400:#0946b8;--brand-500:#0f62fe;--brand-600:#0f5be0;--accent-400:#03553a;--accent-500:#046443;--bad-c:#ad011e}
*{box-sizing:border-box}
html,body{min-height:100%}
body{margin:0;background:radial-gradient(1100px 620px at 18% -14%,rgba(77,139,255,.08),transparent 62%),var(--ink-950);color:var(--fg);font:400 1rem/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
.glass body{background:radial-gradient(46% 42% at 8% 2%,rgba(47,107,255,.55) 0%,transparent 60%),radial-gradient(40% 40% at 96% 6%,rgba(111,179,255,.52) 0%,transparent 62%),radial-gradient(44% 44% at 84% 96%,rgba(19,176,170,.42) 0%,transparent 60%),radial-gradient(38% 38% at 6% 92%,rgba(142,166,212,.5) 0%,transparent 60%),radial-gradient(34% 30% at 50% 46%,rgba(169,212,255,.35) 0%,transparent 66%),var(--ink-950);background-attachment:fixed}
a{color:var(--brand);text-underline-offset:2px}
a:focus-visible,button:focus-visible{outline:2px solid var(--brand);outline-offset:2px;border-radius:6px}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
th,td{text-align:start;vertical-align:top}
thead th{font-size:.7rem;text-transform:uppercase;letter-spacing:.06em;color:var(--faint);font-weight:600}
th[scope=row]{font-weight:600}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.card{background:color-mix(in oklab,var(--ink-900) 70%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid var(--line);box-shadow:0 20px 25px -5px rgb(0 0 0/.3),0 8px 10px -6px rgb(0 0 0/.3)}
.hdr{position:relative;z-index:40;border-bottom:1px solid var(--line);padding:.5rem 1rem}
.hin{max-width:72rem;margin:0 auto}
.hrow{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem}
.brand{display:flex;align-items:center;gap:.5rem;text-decoration:none}
.brand img{width:28px;height:28px}
.brand b{font-size:1.125rem;line-height:1.75rem;font-weight:700;letter-spacing:-.025em;color:var(--c-white)}
.badge{display:inline-flex;align-items:center;border-radius:999px;padding:.125rem .5rem;font-size:11px;line-height:1rem;font-weight:500;color:var(--accent-400);background:color-mix(in oklab,var(--accent-500) 15%,transparent);box-shadow:inset 0 0 0 1px color-mix(in oklab,var(--accent-500) 30%,transparent)}
.ctrls{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.seg{display:flex;flex-shrink:0;gap:.25rem;border-radius:.75rem;background:var(--ink-850);padding:.25rem;box-shadow:inset 0 0 0 1px var(--line)}
.seg a,.seg button{display:block;border:0;background:none;font:inherit;font-size:.75rem;line-height:1rem;font-weight:500;padding:.25rem .625rem;border-radius:.5rem;color:var(--slate-300);text-decoration:none;white-space:nowrap;cursor:pointer;transition:background-color .15s,color .15s}
.seg a:hover,.seg button:hover,.tab:hover{background:color-mix(in oklab,var(--c-white) 5%,transparent)}
.seg [aria-pressed=true],.seg [aria-current=page],.tab[aria-current=page],.tab.on{background:var(--brand-600);color:var(--onbrand);box-shadow:0 1px 3px 0 rgb(0 0 0/.1),0 1px 2px -1px rgb(0 0 0/.1)}
.pnav{margin-top:.5rem;display:flex;justify-content:center}
.navpill{width:100%;border-radius:.75rem;background:var(--ink-850);padding:.25rem;box-shadow:inset 0 0 0 1px var(--line)}
.tab{display:block;border:0;background:none;font:inherit;border-radius:.5rem;padding:.25rem .625rem;font-size:.875rem;line-height:1.25rem;font-weight:500;white-space:nowrap;color:var(--slate-300);text-decoration:none;cursor:pointer;transition:background-color .15s,color .15s}
.mbar{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
.mbar button,.trig{display:flex;align-items:center;gap:.375rem}
.mbar svg,.trig svg{width:14px;height:14px;flex-shrink:0;transition:transform .2s}
.mbar [aria-expanded=true] svg,.trig[aria-expanded=true] svg{transform:rotate(180deg)}
#site-nav{display:none;flex-direction:column;gap:.5rem;margin-top:.25rem}
#site-nav.open{display:flex}
.grp{display:flex;flex-direction:column;gap:.25rem;border-top:1px solid var(--line);padding-top:.5rem}
.grp:first-child{border-top:0;padding-top:0}
.grp .row{display:flex;flex-wrap:wrap;gap:.25rem}
.cap{margin:0;padding:0 .625rem .25rem;font-size:11px;line-height:1rem;font-weight:500;text-transform:uppercase;letter-spacing:.05em;color:var(--slate-500)}
.menus{display:none;position:relative;align-items:center;gap:.25rem}
.menus .sep{height:1rem;width:1px;margin:0 .25rem;background:color-mix(in oklab,var(--c-white) 15%,transparent)}
.trig .gn{opacity:.75}.trig .dot{opacity:.5}
.panel{display:none;position:absolute;top:100%;left:50%;transform:translateX(-50%);z-index:50;width:34rem;max-width:calc(100vw - 2rem);padding-top:.5rem}
.panel.open{display:block}
.pin{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.375rem;border-radius:.75rem;background:var(--ink-850);padding:.375rem;box-shadow:inset 0 0 0 1px var(--line),0 25px 50px -12px rgb(0 0 0/.25)}
.panel .sec+.sec{margin-top:.375rem;border-top:1px solid var(--line);padding-top:.375rem}
.panel a{display:block;border-radius:.5rem;padding:.375rem .75rem;text-decoration:none;transition:background-color .15s}
.panel a.lit{background:color-mix(in oklab,var(--brand-600) 20%,transparent);box-shadow:inset 0 0 0 1px color-mix(in oklab,var(--brand-500) 50%,transparent)}
.panel a.lit b{color:var(--brand-400)}
.panel a[aria-current=page]{background:var(--brand-600);box-shadow:0 1px 3px 0 rgb(0 0 0/.1)}
.panel a[aria-current=page] b{color:var(--onbrand)}
.panel a[aria-current=page] span{color:color-mix(in oklab,var(--onbrand) 80%,transparent)}
.panel b{display:block;font-size:.875rem;line-height:1.25rem;font-weight:500;color:var(--c-white)}
.panel a span{display:block;margin-top:.125rem;font-size:.75rem;line-height:1.1rem;color:var(--slate-400)}
.peek{border-radius:.5rem;background:color-mix(in oklab,var(--ink-900) 60%,transparent);padding:.75rem;box-shadow:inset 0 0 0 1px color-mix(in oklab,var(--c-white) 5%,transparent)}
.peek .cap{padding:0}
.peek strong{display:block;margin-top:.375rem;font-size:.875rem;line-height:1.25rem;font-weight:600;letter-spacing:-.015em;color:var(--c-white)}
.peek p.t{margin:.25rem 0 0;font-size:.75rem;line-height:1.6;color:var(--slate-300)}
@media (min-width:640px){.hdr{padding-inline:1.5rem}.navpill{width:auto;max-width:100%}.mbar,#site-nav,#site-nav.open{display:none}.menus{display:flex}}
.lmenu{position:relative;flex-shrink:0}
.seg .ltrig{display:flex;align-items:center;gap:.375rem}
.ltrig svg{width:14px;height:14px;flex-shrink:0}
.ltrig svg.chev{width:12px;height:12px;transition:transform .2s}
.ltrig[aria-expanded=true] svg.chev{transform:rotate(180deg)}
.lpanel{display:none;position:absolute;top:100%;inset-inline-end:0;z-index:50;min-width:10rem;padding-top:.5rem}
.lpanel.open{display:block}
.lpanel ul{list-style:none;margin:0;border-radius:.75rem;background:var(--ink-850);padding:.375rem;box-shadow:inset 0 0 0 1px var(--line),0 25px 50px -12px rgb(0 0 0/.25)}
.lpanel a{display:flex;align-items:center;justify-content:space-between;gap:.75rem;border-radius:.5rem;padding:.375rem .75rem;font-size:.875rem;line-height:1.25rem;font-weight:500;color:var(--c-white);text-decoration:none;white-space:nowrap;transition:background-color .15s}
.lpanel a:hover{background:color-mix(in oklab,var(--c-white) 5%,transparent)}
.lpanel a[aria-current=page]{background:var(--brand-600);color:var(--onbrand);box-shadow:0 1px 3px 0 rgb(0 0 0/.1),0 1px 2px -1px rgb(0 0 0/.1)}
.lpanel a svg{width:14px;height:14px;flex-shrink:0}
@media (max-width:360px){.seg a,.seg button{padding-inline:.375rem}.ctrls{gap:.375rem}}
@media (scripting:none){#site-nav,#site-nav.open{display:flex}.mbar button,.menus{display:none}.lmenu>.seg{display:none}.lpanel{display:block;position:static;min-width:0;padding:0}.lpanel ul{display:flex;gap:.25rem;padding:.25rem;box-shadow:inset 0 0 0 1px var(--line)}.lpanel a{font-size:.75rem;line-height:1rem;padding:.25rem .625rem}.lpanel a svg{display:none}}
.glass .card{background:rgba(255,255,255,.52);-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%);border:1px solid rgba(255,255,255,.65);box-shadow:inset 0 1px 0 0 rgba(255,255,255,.85),inset 0 -1px 0 0 rgba(255,255,255,.25),0 12px 32px -14px rgba(20,28,66,.42)}
.glass .hdr{background:rgba(255,255,255,.46);-webkit-backdrop-filter:blur(18px) saturate(170%);backdrop-filter:blur(18px) saturate(170%);border-bottom-color:rgba(255,255,255,.55)}
.glass .navpill{background:rgba(255,255,255,.5);-webkit-backdrop-filter:blur(14px) saturate(160%);backdrop-filter:blur(14px) saturate(160%);box-shadow:inset 0 1px 0 0 rgba(255,255,255,.8)}
.glass .pin,.glass .lpanel ul{background:rgba(255,255,255,.9);-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%);box-shadow:inset 0 1px 0 0 rgba(255,255,255,.85),0 18px 40px -16px rgba(20,28,66,.45)}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.glass .card,.glass .hdr,.glass .navpill{background:rgba(255,255,255,.92)}}
@media (prefers-reduced-transparency:reduce){.glass .card,.glass .hdr,.glass .navpill{background:rgba(255,255,255,.86);-webkit-backdrop-filter:blur(10px) saturate(130%);backdrop-filter:blur(10px) saturate(130%)}}
.theme-switching,.theme-switching *,.theme-switching *::before,.theme-switching *::after{transition:none!important}
.fmain{max-width:72rem;margin:0 auto;padding:1.5rem 1rem 2rem}
.ffoot{max-width:72rem;margin:0 auto;padding:1.5rem 1rem 5rem;border-top:1px solid var(--line);display:flex;flex-direction:column;align-items:center;gap:.5rem;text-align:center;font-size:.875rem;color:var(--slate-400)}
.ffoot .links,.ffoot nav{display:flex;flex-wrap:wrap;justify-content:center;gap:.25rem 1rem}
.ffoot .links a{color:var(--slate-400);text-decoration:none}
.ffoot .links a:hover{color:var(--brand)}
.ffoot nav a{font-size:.75rem;font-weight:500;color:var(--brand);text-decoration:none}
.ffoot nav a:hover{text-decoration:underline}
.ffoot p{margin:0;font-size:.75rem;color:var(--slate-500)}
.ffoot p a{color:inherit}
.ffoot p a:hover{color:var(--brand)}
@media (min-width:640px){.fmain{padding-inline:1.5rem}}
.ainote{border-bottom:1px solid var(--line);background:var(--ink-850);padding:.375rem 1rem;font-size:.75rem;line-height:1rem;color:var(--slate-400)}
.ainote .hin{display:flex;align-items:flex-start;gap:.5rem}
.ainote svg{display:block;width:16px;height:16px;flex-shrink:0;color:var(--slate-500)}
.ainote p{margin:0;flex:1;min-width:0}
.ainote a{font-weight:500;white-space:nowrap;text-decoration:none}
.ainote a:hover{text-decoration:underline}
.ainote button{flex-shrink:0;margin-block:-.25rem;margin-inline-end:-.375rem;border:0;background:none;padding:.25rem;border-radius:.375rem;color:var(--slate-400);cursor:pointer;transition:background-color .15s,color .15s}
.ainote button:hover{background:color-mix(in oklab,var(--c-white) 5%,transparent);color:var(--c-white)}
.ainote button svg{width:14px;height:14px;color:inherit}
.ainote-off .ainote{display:none}
@media (min-width:640px){.ainote{padding-inline:1.5rem}}
@media (scripting:none){.ainote button{display:none}}
.glass .ainote{background:rgba(255,255,255,.62);-webkit-backdrop-filter:blur(18px) saturate(170%);backdrop-filter:blur(18px) saturate(170%);border-bottom-color:rgba(255,255,255,.55)}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.glass .ainote{background:rgba(255,255,255,.92)}}
@media (prefers-reduced-transparency:reduce){.glass .ainote{background:rgba(255,255,255,.86);-webkit-backdrop-filter:blur(10px) saturate(130%);backdrop-filter:blur(10px) saturate(130%)}}
.langsuggest{position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .75rem;width:max-content;max-width:calc(100vw - 2rem);background:var(--ink-900);border:1px solid var(--line);border-radius:1rem;padding-block:.5rem;padding-inline:1rem .55rem;box-shadow:0 10px 30px rgb(0 0 0/.2);font-size:.875rem;color:var(--slate-300)}
.langsuggest a{background:var(--brand-600);color:#fff;border-radius:.5rem;padding:.2rem .7rem;text-decoration:none;font-weight:500}
.langsuggest button{background:none;border:0;color:var(--slate-400);cursor:pointer;padding:.2rem .5rem;border-radius:.5rem;font-size:1rem}
`.trim();

/** The header's theme switch, the phone menu, the language menu and the language
 *  links, as the app wires them: a theme or language picked here is the same
 *  stored choice the app reads. */
export const APP_SCRIPT = `(function(){var r=document.documentElement,bs=document.querySelectorAll("[data-theme-set]");
function cur(){return r.classList.contains("glass")?"glass":r.classList.contains("light")?"light":"dark"}
function mark(){var c=cur();bs.forEach(function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-theme-set")===c))})}
function show(t){r.classList.add("theme-switching");r.classList.toggle("light",t==="light");r.classList.toggle("glass",t==="glass");void getComputedStyle(r).transitionProperty;r.classList.remove("theme-switching");mark()}
bs.forEach(function(b){b.addEventListener("click",function(){var t=b.getAttribute("data-theme-set");show(t);try{localStorage.setItem("theme",t)}catch(e){}})});mark();
try{var mq=matchMedia("(prefers-color-scheme: dark)");mq.addEventListener("change",function(e){var s=null;try{s=localStorage.getItem("theme")}catch(x){}if(s!=="dark"&&s!=="light"&&s!=="glass")show(e.matches?"dark":"glass")})}catch(e){}
var mb=document.querySelector("[aria-controls=site-nav]"),l=document.getElementById("site-nav");if(mb&&l)mb.addEventListener("click",function(){mb.setAttribute("aria-expanded",String(l.classList.toggle("open")))});
var ts=document.querySelectorAll(".trig"),tm=0;function shut(x){ts.forEach(function(t){if(t===x)return;t.setAttribute("aria-expanded","false");var p=document.getElementById(t.getAttribute("aria-controls"));if(p)p.classList.remove("open")})}
function show(t){clearTimeout(tm);shut(t);if(!t)return;t.setAttribute("aria-expanded","true");var p=document.getElementById(t.getAttribute("aria-controls"));if(p)p.classList.add("open")}
function isOpen(){return!!document.querySelector(".trig[aria-expanded=true]")}
ts.forEach(function(t){var pb="mouse";t.addEventListener("pointerdown",function(e){pb=e.pointerType});t.addEventListener("click",function(e){var o=t.getAttribute("aria-expanded")==="true";show(o&&(e.detail===0||pb!=="mouse")?null:t)});t.addEventListener("keydown",function(e){if(e.key!=="ArrowDown")return;e.preventDefault();show(t);var a=document.querySelector("#"+t.getAttribute("aria-controls")+" a");if(a)a.focus()})});
document.querySelectorAll(".menu").forEach(function(m){var t=m.querySelector(".trig");m.addEventListener("pointerenter",function(e){if(e.pointerType!=="mouse")return;clearTimeout(tm);if(isOpen())show(t);else tm=setTimeout(function(){show(t)},90)});m.addEventListener("pointerleave",function(e){if(e.pointerType!=="mouse")return;clearTimeout(tm);tm=setTimeout(function(){show(null)},220)});m.addEventListener("focusout",function(e){if(!m.contains(e.relatedTarget))shut(null)});
var pk=m.querySelector(".peek");m.querySelectorAll(".panel a").forEach(function(a){function lit(){m.querySelectorAll(".panel a.lit").forEach(function(x){x.classList.remove("lit")});a.classList.add("lit");if(pk&&a.dataset.more){pk.querySelector("strong").textContent=a.querySelector("b").textContent;pk.querySelector("p.t").textContent=a.dataset.more}}a.addEventListener("pointerenter",lit);a.addEventListener("focus",lit)})});
document.addEventListener("pointerdown",function(e){if(!(e.target.closest&&e.target.closest(".menu")))shut(null)});
document.addEventListener("keydown",function(e){if(e.key!=="Escape")return;var t=document.querySelector(".trig[aria-expanded=true]");if(t){shut(null);t.focus()}else if(mb&&l&&l.classList.contains("open")){l.classList.remove("open");mb.setAttribute("aria-expanded","false");mb.focus()}});
var an=document.querySelector(".ainote button");if(an)an.addEventListener("click",function(){try{localStorage.setItem("ainote","off")}catch(e){}r.classList.add("ainote-off");var b=document.querySelector(".brand");if(b)b.focus()});
document.querySelectorAll("[data-lang]").forEach(function(a){a.addEventListener("click",function(){try{localStorage.setItem("lang",a.getAttribute("data-lang"))}catch(e){}})});
var lb=document.querySelector(".ltrig"),lp=document.getElementById("lang-menu"),lm=lb&&lb.closest(".lmenu");if(lb&&lp&&lm){var lset=function(o){lb.setAttribute("aria-expanded",String(o));lp.classList.toggle("open",o)};lb.addEventListener("click",function(){lset(lb.getAttribute("aria-expanded")!=="true")});lb.addEventListener("keydown",function(e){if(e.key!=="ArrowDown")return;e.preventDefault();lset(true);var a=lp.querySelector("a");if(a)a.focus()});lm.addEventListener("focusout",function(e){if(!lm.contains(e.relatedTarget))lset(false)});lm.addEventListener("keydown",function(e){if(e.key==="Escape"&&lb.getAttribute("aria-expanded")==="true"){e.stopPropagation();lset(false);lb.focus()}});document.addEventListener("pointerdown",function(e){if(!lm.contains(e.target))lset(false)});addEventListener("pageshow",function(e){if(e.persisted)lset(false)})}})();`;

// ── notice, header and footer ─────────────────────────────────────────────────
// The same marks as src/components/AiNote.tsx.
const INFO = `<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v3.5M8 5.1v.01"/></svg>`;
const CLOSE = `<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
const CHEVRON = `<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>`;
// The same marks as src/components/LangMenu.tsx.
const GLOBE = `<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6.25"/><path d="M1.75 8h12.5M8 1.75c1.7 1.75 2.55 3.83 2.55 6.25S9.7 12.5 8 14.25M8 1.75C6.3 3.5 5.45 5.58 5.45 8S6.3 12.5 8 14.25"/></svg>`;
const CHECK = `<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>`;

export interface FrameCtx {
  lang: Lang;
  /** The languages this page is in, which the language menu and footer list. */
  langs: readonly Lang[];
  file: string;
  href: (lang: Lang, file?: string) => string;
  /** The site's base path, for the favicon. */
  base: string;
  /** Whether the build has news posts: the nav links to the feed only then. */
  feed: boolean;
}

/** The app's AI notice (src/components/AiNote.tsx) above the header: the data,
 *  the calculations and the translations were made with AI and may be wrong, with
 *  the link for a correction. In the HTML for everyone; a visitor who closed it
 *  has the class that hides it (AINOTE_BOOT), and the close button is wired in
 *  APP_SCRIPT. */
export function appNote({ lang, file, href }: FrameCtx): string {
  const d = DICTS[lang];
  return `<aside class="ainote" aria-label="${esc(d["ainote.label"])}"><div class="hin">${INFO}<p>${esc(d["ainote.text"])}${d["sentence.sep"]}<a href="${esc(fixUrl(lang, href(lang, file)))}" rel="noreferrer">${esc(d["footer.suggestFix"])}</a></p><button type="button" aria-label="${esc(d["ainote.close"])}">${CLOSE}</button></div></aside>`;
}

/** The app's header. `current` is the nav page this one is (the news), or null for
 *  a page the nav does not list (a guide), whose own name then labels the phone menu. */
export function appHeader({ lang, langs, file, href, base, feed }: FrameCtx, current: string | null, label: string): string {
  const d = DICTS[lang];
  const menus = navMenus(feed);
  const here = current ? menuOf(menus, current) : undefined;
  const hereItem = navPages(menus).find((i) => i.page !== undefined && i.page === current);
  // The page itself is marked current: an app surface or the feed by its id, a
  // guide hub by its file.
  const on = (i: NavItem) => (i.page !== undefined && i.page === current) || (i.file !== "" && (file === i.file || file === `${i.file}index.html`));
  const cur = (i: NavItem) => (on(i) ? ' aria-current="page"' : "");
  const itemLang = (i: NavItem) => (i.feedOnly ? feedLangFor(lang) : lang);
  const itemHref = (i: NavItem) => href(itemLang(i), i.file);
  const itemHreflang = (i: NavItem) => (itemLang(i) !== lang ? ` hreflang="${LANG_META[itemLang(i)].hreflang}"` : "");
  const tab = (i: NavItem) => `<a class="tab" href="${itemHref(i)}"${itemHreflang(i)}${cur(i)}>${esc(d[i.label])}</a>`;
  const desktop = `<div class="menus">${tab(NAV_HOME)}<span class="sep" aria-hidden="true"></span>${menus
    .map((m) => {
      const label = m === here && hereItem
        ? `<span class="gn">${esc(d[m.label])}</span><span class="dot" aria-hidden="true">·</span><span>${esc(d[hereItem.label])}</span>`
        : esc(d[m.label]);
      const items = m.sections.flatMap((sec) => sec.items);
      const first = items.find(on) ?? items[0];
      const sections = m.sections
        .map((sec) => `<div class="sec">${sec.title ? `<p class="cap">${esc(d[sec.title])}</p>` : ""}${sec.items
          .map((i) => `<a href="${itemHref(i)}"${itemHreflang(i)}${cur(i)}${i.more ? ` data-more="${esc(d[i.more])}"` : ""}><b>${esc(d[i.label])}</b>${i.desc ? `<span>${esc(d[i.desc])}</span>` : ""}</a>`)
          .join("")}</div>`)
        .join("");
      const peek = first?.more ? `<div class="peek"><p class="cap">${esc(d["nav.peek"])}</p><strong>${esc(d[first.label])}</strong><p class="t">${esc(d[first.more])}</p></div>` : "";
      return `<div class="menu"><button type="button" class="tab trig${m === here ? " on" : ""}" aria-expanded="false" aria-controls="nm-${m.id}">${label}${CHEVRON}</button><div class="panel" id="nm-${m.id}"><div class="pin"><div>${sections}</div>${peek}</div></div></div>`;
    })
    .join("")}</div>`;
  const phone = `<div id="site-nav"><div class="grp"><div class="row">${tab(NAV_HOME)}</div></div>${menus
    .map((m) => `<div class="grp"><p class="cap">${esc(d[m.label])}</p><div class="row">${m.sections.flatMap((sec) => sec.items).map(tab).join("")}</div></div>`)
    .join("")}</div>`;
  const themes = (["dark", "light", "glass"] as const).map((v) => `<button type="button" data-theme-set="${v}" aria-pressed="false">${esc(d[`theme.${v}`])}</button>`).join("");
  // The language menu lists this page in each of its languages, every entry a
  // plain link; without scripts the list shows in place of the button.
  const mine = LANG_META[lang];
  const langItems = langs
    .map((l) => {
      const m = LANG_META[l];
      return `<li><a href="${href(l, file)}" hreflang="${m.hreflang}" lang="${m.hreflang}" dir="${m.dir}" data-lang="${l}"${l === lang ? ` aria-current="page"><span>${esc(m.name)}</span>${CHECK}` : `><span>${esc(m.name)}</span>`}</a></li>`;
    })
    .join("");
  const langMenu = `<div class="lmenu"><div class="seg"><button type="button" class="ltrig" aria-expanded="false" aria-controls="lang-menu" aria-label="${esc(`${d["lang.label"]}${d["colon.sep"]}${mine.name}`)}">${GLOBE}<span>${esc(mine.name)}</span>${CHEVRON.replace("<svg ", '<svg class="chev" ')}</button></div><div class="lpanel" id="lang-menu"><ul>${langItems}</ul></div></div>`;
  return `<header class="hdr"><div class="hin">
<div class="hrow"><a class="brand" href="${href(lang)}"><img src="${base}favicon.svg" alt="" width="28" height="28"><b>LLMScale</b><span class="badge">${esc(d["header.badge"])}</span></a>
<div class="ctrls"><div class="seg" role="group" aria-label="${esc(d["theme.label"])}">${themes}</div>${langMenu}</div></div>
<nav class="pnav" aria-label="LLMScale"><div class="navpill">
<div class="mbar"><span class="tab on">${esc(label)}</span><button type="button" class="tab" aria-controls="site-nav" aria-expanded="false">${esc(d["nav.menu"])}${CHEVRON}</button></div>
${desktop}
${phone}
</div></nav>
</div></header>`;
}

export function appFooter({ lang, langs, file, href, feed }: FrameCtx): string {
  const d = DICTS[lang];
  // This page in its other languages, as plain links: the versions link to each
  // other in the HTML itself, not only through hreflang.
  const others = langs
    .filter((l) => l !== lang)
    .map((l) => `<a href="${href(l, file)}" hreflang="${LANG_META[l].hreflang}" lang="${LANG_META[l].hreflang}" data-lang="${l}">${esc(LANG_META[l].name)}</a>`)
    .join("");
  const feedTo = feedLangFor(lang);
  const feedLink = feed
    ? `<a href="${href(feedTo, FEED_HUB)}"${feedTo !== lang ? ` hreflang="${LANG_META[feedTo].hreflang}"` : ""}>${esc(d["footer.feed"])}</a>`
    : "";
  const methodLink = `<a href="${href(feedTo, METHODOLOGY_FILE)}"${feedTo !== lang ? ` hreflang="${LANG_META[feedTo].hreflang}"` : ""}>${esc(d["footer.methodology"])}</a>`;
  return `<footer class="ffoot">
<div class="links"><a href="https://github.com/tahircengiz/LLMScale" rel="noreferrer">github.com/tahircengiz/LLMScale</a><a href="https://tr.linkedin.com/in/tahircengiz" rel="noreferrer">linkedin.com/tahircengiz</a>${others}</div>
<nav aria-label="${esc(d["footer.guides"])}"><a href="${href(lang, MODELS_HUB)}">${esc(d["footer.models"])}</a><a href="${href(lang, GPUS_HUB)}">${esc(d["footer.gpus"])}</a><a href="${href(lang, CONCEPTS_HUB)}">${esc(d["footer.concepts"])}</a>${feedLink}${methodLink}</nav>
<p>${esc(d["footer.privacy"])}</p>
</footer>`;
}
