import type { ApplicationCommandDataResolvable, ClientEvents } from "discord.js";
import { createPipeline, type Stage } from "./pipeline.js";
import { fileURLToPath, pathToFileURL } from "node:url";
import { basename, dirname, join } from "node:path";
import { readEntries } from "./loadFiles.js";
import { Logena } from "logena";

import type {
    CommandDefinition,
    CommandEntry,
    CommandInteractions,
    CommandType,
    LoadedCommand,
    LoadedEvent,
} from "./types.js";

/**
 * Discovery of commands (`index.js` exports `command`; `<type>.js` exports `data` and `execute`) from the compiled output.
 * Events export `execute`, or `priority` + `handle` to join the folder's shared listener; `event = false` marks a helper.
 */

const CONTENT_ROOT = fileURLToPath(new URL("../", import.meta.url));

function formatError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

async function importModule<T>(file: string): Promise<T> {
    return import(pathToFileURL(file).href) as Promise<T>;
}

async function loadCommandEntry<T extends CommandType>(
    commandPath: string,
    type: T,
): Promise<CommandEntry<CommandInteractions[T]>> {
    const file = join(commandPath, `${type}.js`);

    try {
        const module = await importModule<{
            data?: ApplicationCommandDataResolvable;
            execute?: (interaction: CommandInteractions[T]) => unknown;
        }>(file);

        if (!module.data) {
            throw new Error(`Command entry point does not export "data": ${file}`);
        }

        if (!module.execute) {
            throw new Error(`Command entry point does not export "execute": ${file}`);
        }

        return { data: module.data, execute: module.execute };
    } catch (error) {
        Logena.error(
            `Failed to load command entry point '${type}' in '${commandPath}': ${formatError(error)}`,
        );

        throw new Error(`Failed to load command entry point '${type}' in '${commandPath}'`, {
            cause: error,
        });
    }
}

export async function loadCommands(): Promise<LoadedCommand[]> {
    const { directories: categoryPaths } = await readEntries(join(CONTENT_ROOT, "commands"));
    const commands: LoadedCommand[] = [];

    for (const categoryPath of categoryPaths) {
        const category = basename(categoryPath);
        const { directories: commandPaths } = await readEntries(categoryPath);

        for (const commandPath of commandPaths) {
            const definitionPath = join(commandPath, "index.js");

            try {
                const module = await importModule<{
                    command?: CommandDefinition;
                }>(definitionPath);

                if (!module.command) {
                    throw new Error(`Command does not export "command": ${definitionPath}`);
                }

                const loaded: LoadedCommand = {
                    definition: { ...module.command, category },
                };

                for (const type of module.command.types) {
                    loaded[type] = await loadCommandEntry(commandPath, type);
                }

                commands.push(loaded);
            } catch (error) {
                Logena.error(`Failed to load command '${category}': ${formatError(error)}`);

                throw new Error(`Failed to load command '${category}'`, {
                    cause: error,
                });
            }
        }
    }

    return commands;
}

/** `index.js` is named after its event folder; other files after themselves. */
function eventNameFromFile(file: string): keyof ClientEvents {
    const name = basename(file, ".js");

    return (name === "index" ? basename(dirname(file)) : name) as keyof ClientEvents;
}

export async function loadEvents(): Promise<LoadedEvent<keyof ClientEvents>[]> {
    return loadEventDirectory(join(CONTENT_ROOT, "events"));
}

export async function loadEventDirectory(
    directory: string,
): Promise<LoadedEvent<keyof ClientEvents>[]> {
    const { directories, files } = await readEntries(directory);
    const events: LoadedEvent<keyof ClientEvents>[] = [];
    const stages: Stage<never[]>[] = [];

    for (const file of files) {
        const loaded = await loadEvent(file);

        if (loaded && "execute" in loaded) events.push(loaded);
        else if (loaded) stages.push(loaded);
    }

    // The stages in one event folder share a single listener.
    if (stages.length > 0) {
        events.push({
            name: basename(directory) as keyof ClientEvents,
            execute: createPipeline(stages, (name, error) =>
                Logena.error(
                    `Error encountered in ${basename(directory)} handler [${name}]: ${formatError(error)}`,
                ),
            ) as LoadedEvent["execute"],
        });
    }

    for (const subdirectory of directories) {
        events.push(...(await loadEventDirectory(subdirectory)));
    }

    return events;
}

async function loadEvent(
    file: string,
): Promise<LoadedEvent<keyof ClientEvents> | Stage<never[]> | null> {
    try {
        const module = await importModule<{
            name?: keyof ClientEvents;
            execute?: LoadedEvent<keyof ClientEvents>["execute"];
            once?: boolean;
            event?: boolean;
            priority?: number;
            handle?: (...args: never[]) => unknown;
        }>(file);

        if (module.event === false) return null;

        if (module.handle) {
            if (typeof module.priority !== "number") {
                throw new Error(`Handler does not export a numeric "priority": ${file}`);
            }

            return {
                name: basename(file, ".js"),
                priority: module.priority,
                handle: module.handle,
            };
        }

        if (!module.execute) {
            throw new Error(`Event does not export "execute": ${file}`);
        }

        const event: LoadedEvent<keyof ClientEvents> = {
            name: module.name ?? eventNameFromFile(file),
            execute: module.execute,
        };

        if (module.once !== undefined) event.once = module.once;

        return event;
    } catch (error) {
        Logena.error(`Failed to load event '${file}': ${formatError(error)}`);

        throw new Error(`Failed to load event '${file}'`, { cause: error });
    }
}
