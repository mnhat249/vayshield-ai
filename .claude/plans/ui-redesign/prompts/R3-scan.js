// Lists e2e selectors whose text matches nothing in web-portal/src (excluding tests) or in the spec's own mocks.
// Run from web-portal/: node ../.claude/plans/ui-redesign/prompts/R3-scan.js
const fs = require("fs"), path = require("path");
const specText = fs.readFileSync("e2e/vayshield-e2e.spec.ts", "utf8");
const spec = specText.split(/\r?\n/);
function walk(d, a = []) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p, a);
    else if (/\.(tsx?)$/.test(f) && !/test/.test(p)) a.push(p);
  }
  return a;
}
const corpus = walk("src").map((f) => fs.readFileSync(f, "utf8")).join("\n");
const re = /(?:getByText|getByRole\([^,]+,\s*\{\s*name:|getByLabel|getByPlaceholder|toContainText|toHaveText)\(?\s*(\/((?:\.|[^\/])+)\/([a-z]*)|"([^"]+)"|'([^']+)')/g;
spec.forEach((l, i) => {
  let m;
  while ((m = re.exec(l))) {
    let ok;
    if (m[2]) {
      try { const r = new RegExp(m[2], m[3]); ok = r.test(corpus) || r.test(specText.replace(l, "")); } catch { ok = true; }
    } else {
      const s = m[4] || m[5];
      ok = corpus.includes(s) || specText.replace(l, "").includes(s);
    }
    if (!ok) console.log(i + 1 + ": " + m[1]);
  }
});
