export interface Stage<Args extends unknown[]> {
    name: string;
    /** Lower runs first; stages with the same priority run at the same time. */
    priority: number;
    /** Resolves truthy when it dealt with the event, so later priorities skip it. */
    handle(...args: Args): unknown;
}

/**
 * One listener out of many stages: lower priorities run first and equal ones together, later ones are skipped once a priority handled it.
 * A stage that throws is reported without stopping the others.
 */
export function createPipeline<Args extends unknown[]>(
    stages: readonly Stage<Args>[],
    onError: (name: string, error: unknown) => void,
): (...args: Args) => Promise<void> {
    const byPriority = new Map<number, Stage<Args>[]>();

    for (const stage of stages) {
        byPriority.set(stage.priority, [...(byPriority.get(stage.priority) ?? []), stage]);
    }

    const tiers = [...byPriority].sort(([a], [b]) => a - b).map(([, tier]) => tier);

    return async (...args) => {
        for (const tier of tiers) {
            const results = await Promise.all(
                tier.map(async (stage) => {
                    try {
                        return Boolean(await stage.handle(...args));
                    } catch (error) {
                        onError(stage.name, error);

                        return false;
                    }
                }),
            );

            if (results.some(Boolean)) return;
        }
    };
}

/** Makes a message stage skip bots and webhooks, which most of them should. */
export const humansOnly =
    <Message extends { author: { bot: boolean }; webhookId: string | null }>(
        handler: (message: Message) => Promise<boolean>,
    ) =>
    (message: Message): Promise<boolean> =>
        message.author.bot || message.webhookId ? Promise.resolve(false) : handler(message);
