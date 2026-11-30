import { ActivityType, Client, GatewayIntentBits } from "discord.js";
import { startHeartbeat } from "./features/health/heartbeat.js";
import { pendingPrompts } from "./kernel/prompts.js";
import { Lifecycle } from "./kernel/lifecycle.js";
import { register } from "./kernel/register.js";
import { leanCache } from "./kernel/cache.js";
import { Logena } from "logena";

// dotenv is a devDependency; production gets its env from the host.
if (process.env.NODE_ENV !== "production") {
    await import("dotenv/config");
}

Logena.set({
    appName: "JenX",
    colors: {
        appName: "red",
    },
    useTimestamps: true,
});

const token = process.env.DISCORD_TOKEN;

if (!token) {
    throw new Error("DISCORD_TOKEN is not set");
}

const client: Client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
    ],
    // No message, user or member history is kept; see kernel/cache.ts.
    makeCache: leanCache(() => client.user?.id),
    presence: {
        activities: [{ name: "Watching Frieren on AnimeX", type: ActivityType.Watching }],
        status: "online",
    },
});

// Only writes while the gateway is ready, so it is safe to start before login.
const stopHeartbeat = startHeartbeat(client);

// Stop, Ctrl+C and crashes all end here: finish running handlers, then leave
// the gateway cleanly so the bot goes offline at once instead of timing out.
const lifecycle = new Lifecycle({
    close: async () => {
        await pendingPrompts.clear();
        stopHeartbeat();
        await client.destroy();
        Logena.info("Disconnected from Discord");
    },
});

lifecycle.listen();

client.once("clientReady", () => {
    void register(client, lifecycle).catch((error: unknown) => {
        Logena.error(
            `Registration failed: ${error instanceof Error ? error.message : String(error)}`,
        );

        void lifecycle.stop(1);
    });
});

try {
    await client.login(token);
} catch (error: unknown) {
    Logena.error(`Login failed: ${error instanceof Error ? error.message : String(error)}`);

    await lifecycle.stop(1);
}
