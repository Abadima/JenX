import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The Dockerfile HEALTHCHECK reads this path; change both together. */
export const HEARTBEAT_FILE = join(tmpdir(), "jenx-healthy");

/** The HEALTHCHECK treats the file as stale after 60s, so this tolerates a few misses. */
const HEARTBEAT_INTERVAL_MS = 15_000;

/** Writes the heartbeat only while connected to Discord; resolves whether it did. */
export async function writeHeartbeat(
    client: { isReady(): boolean },
    file = HEARTBEAT_FILE,
): Promise<boolean> {
    if (!client.isReady()) return false;

    await writeFile(file, String(Date.now()));

    return true;
}

/**
 * Keeps the heartbeat fresh while the gateway is connected and the event loop
 * is running. A failed write just lets the file go stale, which reads as
 * unhealthy, so it is not worth handling. Returns a function that stops it.
 */
export function startHeartbeat(client: { isReady(): boolean }): () => void {
    const timer = setInterval(() => {
        void writeHeartbeat(client).catch(() => undefined);
    }, HEARTBEAT_INTERVAL_MS);

    // The heartbeat must never be the reason the process stays alive.
    timer.unref();

    return () => clearInterval(timer);
}
