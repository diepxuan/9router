// DiepXuan fork-layer override for TokenRouter.
//
// Base `open-sse/providers/registry/tokenrouter.js` is unchanged. master v0.6.3
// already ships the newer catalog (Kimi K3 Free + modelsFetcher + passthrough).
// Fork deltas kept here:
//   1. `hasFree: true` — drives the free badge / free-tier filters in dashboard.
//   2. extra `trk` alias — a non-colliding token for callers that used the
//      fork's historical alias (`tr` on upstream also collides with Trae).
//   3. display colour + icon: fork ships its own purple hub icon at
//      `public/providers/tokenrouter.png` (128×128), so the colour is pinned
//      to the same #8B5CF6 to keep icon and accent in sync.
//
// Wired by repointing the base import in providers/registry/index.js, so the
// provider keeps its upstream position and its id stays unique.

import baseTokenrouter from "../../providers/registry/tokenrouter.js";

function isForkEnabled() {
  return process.env.DIEPXUAN_ENABLED !== "false";
}

const override = {
  ...baseTokenrouter,
  hasFree: true,
  aliases: [...new Set([...(baseTokenrouter.aliases || []), "trk"])],
  display: {
    ...baseTokenrouter.display,
    color: "#8B5CF6",
  },
};

export default isForkEnabled() ? override : baseTokenrouter;
