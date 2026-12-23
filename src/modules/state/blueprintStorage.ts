import { parseSeedList } from "../utils.ts";
import { buildShareUrl, parseShareUrl } from "./shareUrl.ts";
import type { PersistStorage } from "zustand/middleware";
import type { InitialState } from "./store.ts";

export type PersistedState = Pick<InitialState, 'immolateState' | 'seedQueue'>;

const SEED_LIST_KEY = 'blueprint-seed-list';
const URL_WRITE_DELAY_MS = 300;

// Private windows can throw on any localStorage access. The link still has to open.
function readSavedList(): Array<string> {
    try {
        return parseSeedList(localStorage.getItem(SEED_LIST_KEY) ?? '');
    } catch {
        return [];
    }
}

function writeSavedList(seeds: Array<string>) {
    try {
        localStorage.setItem(SEED_LIST_KEY, seeds.join('\n'));
    } catch (e) {
        console.warn("Seed list will not survive a reload:", e);
    }
}

/** Keeps the settings and as much of the seed list as fits in the URL, and your own list in localStorage. */
export function createBlueprintStorage(defaults: PersistedState): PersistStorage<PersistedState> {
    let savedSeeds: Array<string> | null = null;
    let urlTimer: ReturnType<typeof setTimeout> | undefined;

    const writeUrl = ({ immolateState, seedQueue }: PersistedState) => {
        // Stepping away and back again must not leave the detour queued.
        clearTimeout(urlTimer);
        const { url } = buildShareUrl(window.location, immolateState, seedQueue.seeds);
        if (url === window.location.pathname + window.location.search + window.location.hash) return;
        // Safari throttles history.replaceState to ~100 calls per 30s and throws a
        // SecurityError past that limit, so rapid changes become a single write.
        urlTimer = setTimeout(() => window.history.replaceState({}, '', url), URL_WRITE_DELAY_MS);
    };

    return {
        getItem: () => {
            if (typeof window === 'undefined') return null;
            const { immolateState, seeds: linked } = parseShareUrl(window.location.search, defaults.immolateState);
            const { seed } = immolateState;
            const saved = readSavedList();
            // Reloading a list too long for the URL brings back all of it. Otherwise
            // the link wins, except that a lone seed from the saved list keeps the list.
            const isOwnList = linked.length > 0
                && buildShareUrl(window.location, immolateState, saved).linkedSeeds.join('-') === linked.join('-');
            const isSavedSeed = linked.length === 0 && saved.includes(seed);
            const useSaved = !seed || isOwnList || isSavedSeed;
            const seeds = useSaved ? saved : linked;
            savedSeeds = useSaved ? seeds : null;
            return {
                state: {
                    immolateState,
                    seedQueue: { seeds, index: seeds.indexOf(seed), source: useSaved ? 'saved' : 'link' },
                },
            };
        },
        setItem: (_, { state }) => {
            if (typeof window === 'undefined') return;
            writeUrl(state);
            const { seeds, source } = state.seedQueue;
            // Only a changed list is written, so an old tab cannot undo a newer one.
            if (source === 'saved' && seeds !== savedSeeds) {
                savedSeeds = seeds;
                writeSavedList(seeds);
            }
        },
        removeItem: () => {
            try {
                localStorage.removeItem(SEED_LIST_KEY);
            } catch {
                // Nothing was saved if storage is unavailable.
            }
        },
    };
}
