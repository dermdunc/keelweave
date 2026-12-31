/* The page for people. Colour carries meaning: yellow is only for tools that exist, an outline is only for ones that don't exist yet. */
const e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* Each tool is drawn pointing right from its own pin. at: which pin. open: how far it swings. */
const SHAPES = {
  undo: { at: 0, open: -152, d: 'M0-13H168C222-13 246 12 246 58L236 78C228 44 210 17 166 15H0Z' },
  check: { at: 0, open: -104, d: 'M0-15H186Q226-12 238 15H0Z' },
  prove: { at: 1, open: -34, d: 'M0-11H96L250 0 96 11H0Z' },
  panel: { at: 1, open: -78, d: 'M0-9H142A38 38 0 1 1 142 9H0Z' },
  rig: { at: 1, open: 34, d: 'M0-9H170L182-17H222V17H182L170 9H0Z' },
};
const PINS = [[330, 300], [630, 300]];
const blade = (n, works) => { const s = SHAPES[n]; if (!s) return ''; const [x, y] = PINS[s.at]; return `<g transform="translate(${x} ${y})"><g class="blade ${works ? 'works' : 'planned'}" data-blade="${n}" style="--open:${s.open}deg;--shut:${s.at ? 180 : 0}deg"><path d="${s.d}"/></g></g>`; };

export function page({ b, tools, planned, demos }) {
  const slots = [...planned.map((p) => blade(p.name, false)), ...tools.map((t) => blade(t.name, true))].join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(b.name)}: ${e(b.line)}</title>
<meta name="description" content="${e(b.says)}">
<link rel="alternate" type="text/plain" href="llms.txt" title="For agents">
<style>
:root{--night:#0c3f3b;--deep:#072b29;--works:#ffc933;--paper:#f1f3e4;--soft:#bfd0c4;--sign:"DIN Condensed","Barlow Condensed","Avenir Next Condensed","Roboto Condensed","Arial Narrow",sans-serif;--text:"Avenir Next","Atkinson Hyperlegible",Verdana,sans-serif;--code:ui-monospace,Menlo,Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;background:var(--night);color:var(--paper);font:18px/1.55 var(--text)}
main,footer{max-width:1080px;margin:auto;padding:0 24px}
h1,h2,h3{font-family:var(--sign);line-height:.95;margin:0;text-wrap:balance}
h1{font-size:clamp(76px,15vw,176px);text-transform:uppercase}
h2{font-size:clamp(38px,6vw,66px)}
p{max-width:60ch;margin:16px 0}a{color:inherit;text-underline-offset:4px}
:focus-visible{outline:3px solid var(--paper);outline-offset:4px}
.top{display:grid;grid-template-columns:auto 1fr;gap:16px 56px;align-items:end;padding-top:48px}
.top p{font-size:21px;margin:0 0 14px}.top strong{display:block;font:700 34px/1.05 var(--sign);margin-bottom:10px}
svg{display:block;width:100%;height:auto;margin:4px 0 0}
.blade{transform:rotate(var(--open));transition:transform .55s cubic-bezier(.3,1.3,.5,1)}.blade.shut{transform:rotate(var(--shut))}
.works path{fill:var(--works)}.planned path{fill:none;stroke:var(--soft);stroke-width:2.5;stroke-dasharray:7 6}.planned.shut{visibility:hidden;transition:transform .55s,visibility 0s .5s}
.keys{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 88px}.keys span{align-self:center;color:var(--soft);font-size:16px}
button{font:700 23px/1 var(--sign);min-height:44px;padding:10px 18px;border:2px solid var(--paper);background:none;color:var(--paper);cursor:pointer}
button[aria-pressed=true]{background:var(--paper);color:var(--deep)}
button.planned{border-style:dashed;border-color:var(--soft)}button.planned[aria-pressed=true]{background:none;color:var(--paper)}
.why{background:var(--paper);color:var(--deep);padding:52px max(24px,calc(50vw - 516px))}.why p{font-size:21px}
.tool{padding:76px 0 0}.tool>p{font-size:20px}
.said{background:var(--deep);margin:26px 0 0;padding:18px 22px 22px}.bar{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:center;margin-bottom:14px}.bar p{margin:0;font-size:16px}.bar div{display:flex}
.bar button{font-size:19px;padding:8px 14px;border-width:1px}.bar button+button{border-left:0}
pre{margin:0;font:14.5px/1.6 var(--code);white-space:pre-wrap;overflow-wrap:anywhere}pre b{font-weight:400;color:var(--works)}
.cannot{display:grid;grid-template-columns:minmax(150px,220px) 1fr;gap:8px 32px;margin-top:24px}.cannot h3{font-size:26px}.cannot ul{margin:0;padding:0 0 0 18px}
.take{padding:92px 0}.take dl{display:grid;grid-template-columns:minmax(150px,240px) 1fr;gap:18px 32px;margin:30px 0 0}.take dt{font:700 26px/1.1 var(--sign)}.take dd{margin:0;min-width:0}code{font:15px/1.5 var(--code);overflow-wrap:anywhere}
footer{padding-top:26px;padding-bottom:48px;color:var(--soft);font-size:16px}
@media(max-width:720px){.top{grid-template-columns:1fr;padding-top:28px}.cannot,.take dl{grid-template-columns:1fr}.take dd{margin-bottom:12px}.keys{margin-bottom:60px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
</head>
<body>
<main>
<header class="top"><h1>${e(b.name)}</h1><p><strong>${e(b.line)}</strong>${e(b.says)}<br>by ${e(b.owner)}</p></header>
<svg viewBox="60 20 860 440" role="img" aria-label="A pocket tool with ${tools.length} tools you can use, in yellow, and ${planned.length} outlined that are not released yet">${slots}<rect x="286" y="258" width="388" height="84" rx="42" fill="#f1f3e4"/><circle cx="330" cy="300" r="10" fill="#0c3f3b"/><circle cx="630" cy="300" r="10" fill="#0c3f3b"/><text x="480" y="316" text-anchor="middle" fill="#072b29" style="font:700 46px var(--sign);letter-spacing:.05em">${e(b.name.toUpperCase())}</text></svg>
<div class="keys" role="group" aria-label="Fold tools in and out">${tools.map((t) => `<button type="button" data-fold="${t.name}" aria-pressed="true" data-asks="${e(t.asks)}">${t.name}</button>`).join('')}${planned.map((p) => `<button type="button" class="planned" data-fold="${p.name}" aria-pressed="true" data-asks="${e(p.asks)} Not released yet.">${p.name}</button>`).join('')}<span aria-live="polite">Yellow ones exist. Dashes aren't built yet.</span></div>
</main>
<section class="why"><h2>Confidence is how quickly you can be wrong and recover.</h2><p>So build it in a way that can be fixed. None of this is new. It is good engineering, and it often gets put off to ship the next feature. Most tools ask whether your change is right. These ask what happens when it isn't.</p></section>
<main>
${tools.map((t) => `<section class="tool" id="${t.name}"><h2>${e(t.asks)}</h2><p>${e(t.how)}</p><p><strong>${e(t.status[0].toUpperCase() + t.status.slice(1))}.</strong> ${e(t.statusNote)}</p>
<div class="said" data-said><div class="bar"><p>${e(t.demo.says)}</p><div role="group" aria-label="Who is reading"><button type="button" data-show="person" aria-pressed="true">You see</button><button type="button" data-show="agent" aria-pressed="false">Your agent sees</button></div></div><pre data-for="person"><b>$ ${e(demos[t.name].asked)}</b>\n${e(demos[t.name].person)}</pre><pre data-for="agent" hidden><b>$ ${e(demos[t.name].asked)} --json</b>\n${e(demos[t.name].agent)}</pre></div>
<div class="cannot"><h3>What it can't tell you</h3><ul>${t.cannot.map((c) => `<li>${e(c)}</li>`).join('')}</ul></div></section>`).join('\n')}
<section class="take" id="take"><h2>Take one, or take the lot.</h2><p>Each tool is a folder that works alone. It isn't on npm, so these start from a copy of the repository.</p>
<dl><dt>In a terminal</dt><dd><code>node cli.mjs undo HEAD --test "npm test"</code></dd><dt>In Claude Code</dt><dd><code>claude plugin marketplace add ./</code><br><code>claude plugin install ${b.id}-undo@${b.command}</code></dd><dt>In Codex</dt><dd><code>codex plugin marketplace add ./</code><br><code>codex plugin add ${b.id}-undo@${b.command}</code></dd><dt>In another agent</dt><dd>Copy <code>tools/undo/skills/${b.id}-undo</code> into its skills folder.</dd><dt>If you are an agent</dt><dd>Read <a href="llms.txt">llms.txt</a>, or run <code>node cli.mjs list --json</code>.</dd></dl></section>
</main>
<footer>From ${e(b.owner)}. The output above is what the tools really said when this page was built, with the version numbers left out.</footer>
<script>
for (const k of document.querySelectorAll('[data-fold]')) k.onclick = () => { const open = k.getAttribute('aria-pressed') !== 'true'; k.setAttribute('aria-pressed', open); document.querySelector('[data-blade="' + k.dataset.fold + '"]')?.classList.toggle('shut', !open); document.querySelector('.keys span').textContent = k.dataset.asks; };
for (const s of document.querySelectorAll('[data-said]')) for (const k of s.querySelectorAll('[data-show]')) k.onclick = () => { for (const x of s.querySelectorAll('[data-show]')) x.setAttribute('aria-pressed', x === k); for (const p of s.querySelectorAll('[data-for]')) p.hidden = p.dataset.for !== k.dataset.show; };
</script>
</body>
</html>
`;
}
