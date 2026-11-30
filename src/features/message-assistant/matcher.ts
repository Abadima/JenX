import { ANIMEX_LINKS_CONFIG } from "./config.js";
import { createMatcher } from "./engine.js";

/** The AnimeX link assistant's matcher; see `engine.ts` for how scoring works. */
const animex = createMatcher(ANIMEX_LINKS_CONFIG);

export type { MatchResult } from "./engine.js";
export { normalize } from "./engine.js";

export const matchAnimeXLinks = animex.match;
export const repairOptions = animex.repairOptions;
