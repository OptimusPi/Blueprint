import { parseSeedList, sanitizeSeed } from "../utils.ts";
import { deckMap } from "../balatrots/enum/Deck.ts";
import { stakeMap } from "../balatrots/enum/Stake.ts";
import type { InitialState } from "./store.ts";

type ImmolateState = InitialState['immolateState'];

// GitHub Pages answers 414 once path + query passes this many characters. Measured
// against the deployed site: 8192 is accepted, 8193 is not. The origin and the hash
// do not count.
export const MAX_PATH_AND_QUERY = 8192;

export const DEFAULT_GAME_VERSION = '10106';
export const GAME_VERSIONS = [DEFAULT_GAME_VERSION, '10103', '10014'];

/** The settings and seed list a link describes. Anything unknown falls back to the defaults. */
export function parseShareUrl(search: string, defaults: ImmolateState): { immolateState: ImmolateState; seeds: Array<string> } {
    const params = new URLSearchParams(search);
    // Links made before the list was joined with "-" used commas.
    const seeds = parseSeedList((params.get('seeds') ?? '').replace(/[-,]/g, '\n'));
    const seed = params.get('seed');
    const deck = params.get('deck') ?? '';
    const stake = params.get('stake') ?? '';
    const gameVersion = params.get('gameVersion') ?? '';
    const antes = params.get('antes');
    const cardsPerAnte = parseInt(params.get('cardsPerAnte') ?? '', 10);
    return {
        immolateState: {
            ...defaults,
            seed: seed ? sanitizeSeed(seed) : seeds[0] ?? defaults.seed,
            deck: deck in deckMap ? deck : defaults.deck,
            stake: stake in stakeMap ? stake : defaults.stake,
            gameVersion: GAME_VERSIONS.includes(gameVersion) ? gameVersion : defaults.gameVersion,
            antes: antes && !Number.isNaN(Number(antes)) ? Number(antes) : defaults.antes,
            cardsPerAnte: Number.isNaN(cardsPerAnte) ? defaults.cardsPerAnte : cardsPerAnte,
        },
        seeds,
    };
}

/** The run of whole seeds that fits the budget: from the front, or around the current seed. */
function fitSeeds(seeds: Array<string>, current: number, budget: number): Array<string> {
    const fill = (start: number) => {
        let end = start;
        let left = budget;
        while (end < seeds.length) {
            const cost = seeds[end].length + (end > start ? 1 : 0);
            if (cost > left) break;
            left -= cost;
            end++;
        }
        return { end, left };
    };
    let start = 0;
    let { end, left } = fill(0);
    if (current >= end) {
        start = current;
        ({ end, left } = fill(current));
        // Near the end of the list, spend what is left on the seeds before.
        while (start > 0 && seeds[start - 1].length + 1 <= left) {
            start--;
            left -= seeds[start].length + 1;
        }
    }
    return seeds.slice(start, end);
}

/** The shareable link, and the seeds it has room for. */
export function buildShareUrl(
    location: Pick<Location, 'pathname' | 'search' | 'hash'>,
    { seed, deck, antes, stake, gameVersion }: ImmolateState,
    seeds: Array<string>,
): { url: string; linkedSeeds: Array<string> } {
    const params = new URLSearchParams(location.search);
    params.set('seed', seed);
    params.set('deck', deck);
    params.set('antes', String(antes));
    params.set('stake', stake);
    if (gameVersion === DEFAULT_GAME_VERSION) params.delete('gameVersion');
    else params.set('gameVersion', gameVersion);
    params.delete('seeds');
    params.delete('seedIndex');

    const base = `${location.pathname}?${params.toString()}`;
    const prefix = `${base}&seeds=`;
    const linkedSeeds = seed ? fitSeeds(seeds, seeds.indexOf(seed), MAX_PATH_AND_QUERY - prefix.length) : [];
    return {
        url: (linkedSeeds.length > 0 ? prefix + linkedSeeds.join('-') : base) + location.hash,
        linkedSeeds,
    };
}
