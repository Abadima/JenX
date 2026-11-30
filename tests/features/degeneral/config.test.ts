import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEGENERAL_CONFIG } from "../../../src/features/degeneral/config.js";

describe("Degeneral notice", () => {
    // The server's own wording. If this fails, the text was changed: that must be deliberate.
    it("is exactly the server's disclaimer", () => {
        assert.equal(
            DEGENERAL_CONFIG.notice,
            "By participating in Degeneral, you acknowledge that you are at least 16 years of age and understand that the channel is intended to be a less moderated environment where edgy humor, banter, and provocative jokes may occur. You are expected to communicate your boundaries when something crosses the line for you, whether that means telling someone to stop or telling them to fuck off, depending on the context. However, this does not exempt anyone from complying with Discord's Terms of Service, applicable local laws, or the server's rules. NSFW content remains strictly prohibited.",
        );
    });

    it("fits in an embed description", () => {
        assert.ok(DEGENERAL_CONFIG.notice.length <= 4096);
    });

    it("keeps the agree button hidden for 5 seconds", () => {
        assert.equal(DEGENERAL_CONFIG.readDelayMs, 5_000);
    });
});
