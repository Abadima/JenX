import { uwuLocks } from "../uwu/locks.js";

export interface OptFeature {
    /** What people see in the menu and in replies. */
    label: string;
    /** Ends whatever the feature already has running for them. */
    onOut?(userId: string): void;
}

/** Everything people can opt out of with `/opt`; add a feature here and it appears in the menu. */
export const OPT_FEATURES: Readonly<Record<string, OptFeature>> = {
    uwu: { label: "UwU", onOut: (userId) => void uwuLocks.stopAll(userId) },
};
