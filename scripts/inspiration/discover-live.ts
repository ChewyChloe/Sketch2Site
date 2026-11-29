// Free live check of stages 1 and 2 (no AI): which cases the galleries list for some words, and
// each case's original site. Run: NODE_USE_ENV_PROXY=1 npx tsx scripts/inspiration/discover-live.ts 咖啡店
import { discoverCases } from "../../server/caseDiscovery";
void (async () => {
  const out = await discoverCases(process.argv[2] ?? "咖啡店", ["muuuuu", "awwwards"]);
  console.log(JSON.stringify({ at: new Date().toISOString(), words: process.argv[2], sources: out.sources, cases: out.cases.slice(0, 8) }, null, 1));
})();
