import { create } from "zustand/index";
import { createJSONStorage, devtools, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import { LOCATIONS, LOCATION_TYPES, options } from "../const.ts";
import { parseSeedList, sanitizeSeed } from "../utils.ts";
import { convertGameCardToDeckCard, convertToDeckCard, generateStartingDeck } from "../deckUtils.ts";
import { Game } from "../balatrots/Game.ts";
import { InstanceParams } from "../balatrots/struct/InstanceParams.ts";
import { Deck, deckMap } from "../balatrots/enum/Deck.ts";
import { Stake, stakeMap } from "../balatrots/enum/Stake.ts";
import { MAX_SHOP_QUEUE_DEPTH } from "../ImmolateWrapper";
import type { DeckCard } from "../deckUtils.ts";
import type { StateStorage } from "zustand/middleware";
import type { BuyMetaData } from "../classes/BuyMetaData.ts";

export type Blinds = 'smallBlind' | 'bigBlind' | 'bossBlind';

/** Which slice of an ante's shop queue is rendered. */
export interface ShopWindow {
    offset: number;
    size: number;
}

/** Applied to any ante the user has not adjusted the window for yet. */
export const DEFAULT_SHOP_WINDOW: ShopWindow = { offset: 0, size: 50 };

export interface InitialState {
    immolateState: {
        seed: string;
        deck: string;
        cardsPerAnte: number;
        antes: number;
        stake: string;
        showmanOwned: boolean;
        gameVersion: string;
        selectedOptions: Array<any>;
    };
    applicationState: {
        viewMode: string
        start: boolean;
        settingsOpen: boolean;
        /** Settings panel collapsed on wide screens, where settingsOpen does not apply. */
        navbarHidden: boolean;
        asideOpen: boolean;
        selectOptionsModalOpen: boolean;
        featuresModalOpen: boolean;
        rerollCalculatorModalOpen: boolean;
        rerollCalculatorMetadata: any | null;
        snapshotModalOpen: boolean;
        drawSimulatorModalOpen: boolean;
        showCardSpoilers: boolean;
        useCardPeek: boolean;
        autoBuyPacks: boolean;
        autoBuyVouchers: boolean;
        miscSource: string;
        asideTab: string;
        selectedAnte: number;
        selectedBlind: Blinds;
        hasSettingsChanged: boolean;
        maxMiscCardSource: number;
        rerollStartIndex: number;
        conversionSourceId: string | null;
        // Shop queue viewing window, kept per ante so moving deep into one ante
        // does not drag every other ante along with it. Antes with no entry fall
        // back to DEFAULT_SHOP_WINDOW.
        shopWindows: Record<number, ShopWindow>;
    };
    seedQueue: {
        seeds: Array<string>;
        /** Position of the last queued seed viewed, -1 before any has been. */
        index: number;
    };
    searchState: {
        searchTerm: string;
        searchResults: Array<any>;
        selectedSearchResult: any | null;
    };
    shoppingState: {
        buys: {
            [key: string]: BuyMetaData
        },
        sells: {
            [key: string]: BuyMetaData
        }
    };
    eventState: {
        events: Array<any>
    },
    lockState: {
        lockedCards: Record<string, any>  // Maps card IDs to locked cards
    },
    deckState: {
        cards: Array<DeckCard>;
        isInitialized: boolean;
        past: Array<Array<DeckCard>>;
        future: Array<Array<DeckCard>>;
    }
}
interface StoreActions {
    setViewMode: (viewMode: string) => void;
    setSeed: (seed: string) => void;
    setSeedQueue: (seeds: Array<string>) => void;
    jumpSeedQueue: (index: number) => void;
    stepSeedQueue: (delta: number) => void;
    clearSeedQueue: () => void;
    setDeck: (deck: string) => void;
    setCardsPerAnte: (cardsPerAnte: number) => void;
    setAntes: (antes: number) => void;
    setStake: (stake: string) => void;
    setGameVersion: (gameVersion: string) => void;
    setSelectedOptions: (selectedOptions: Array<string>) => void;
    setUseCardPeek: (useCardPeek: boolean) => void;
    setStart: (start: boolean) => void;
    setShowCardSpoilers: (showCardSpoilers: boolean) => void;
    openSelectOptionModal: () => void;
    closeSelectOptionModal: () => void;
    openFeaturesModal: () => void;
    closeFeaturesModal: () => void;
    openRerollCalculatorModal: (metadata: any) => void;
    closeRerollCalculatorModal: () => void;
    openSnapshotModal: () => void;
    closeSnapshotModal: () => void;
    openDrawSimulatorModal: () => void;
    closeDrawSimulatorModal: () => void;
    setSelectedAnte: (selectedAnte: number) => void;
    setSelectedBlind: (selectedBlind: Blinds) => void;
    toggleSettings: () => void;
    toggleNavbar: () => void;
    toggleOutput: () => void;
    setMiscSource: (source: string) => void;
    setAsideTab: (tab: string) => void;
    setSearchString: (searchString: string) => void;
    setMiscMaxSource: (maxSource: number) => void;
    setShopWindowOffset: (offset: number) => void;
    setShopWindowSize: (size: number) => void;
    setRerollStartIndex: (index: number) => void;
    setSelectedSearchResult: (result: BuyMetaData) => void;
    navigateToMiscSource: (source: string) => void;
    addBuy: (buy: BuyMetaData) => void;
    removeBuy: (buy: BuyMetaData) => void;
    isOwned: (key: string) => boolean;
    addSell: (sell: BuyMetaData) => void;
    undoSell: (sell: BuyMetaData) => void;
    setBuys: (buys: { [key: string]: BuyMetaData }) => void;
    setSells: (sells: { [key: string]: BuyMetaData }) => void;
    trackEvent: (event: any) => void;
    clearEvents: () => void;
    removeEvent: (index: number) => void;
    lockCard: (cardId: string, card: any) => void;
    unlockCard: (cardId: string) => void;
    clearLockedCards: () => void;
    // Deck actions
    initializeDeck: (deckType?: string, game?: Game) => void;
    addCardToDeck: (card: any, source: DeckCard['source'], sourceDetails?: DeckCard['sourceDetails']) => void;
    removeCardFromDeck: (cardId: string) => void;
    updateCardInDeck: (cardId: string, updates: Partial<DeckCard>) => void;
    duplicateCard: (cardId: string) => void;
    setConversionSource: (cardId: string | null) => void;
    undoDeckChange: () => void;
    redoDeckChange: () => void;
    clearDeck: () => void;
    reset: () => void;
}
export interface CardStore extends InitialState, StoreActions { }
const initialState: InitialState = {
    immolateState: {
        seed: '',
        deck: 'Ghost Deck',
        cardsPerAnte: 50,
        antes: 8,
        stake: 'White Stake',
        showmanOwned: false,
        gameVersion: '10106',
        selectedOptions: options,
    },
    applicationState: {
        viewMode: 'blueprint',
        start: false,
        settingsOpen: true,
        navbarHidden: false,
        asideOpen: false,
        selectOptionsModalOpen: false,
        featuresModalOpen: false,
        rerollCalculatorModalOpen: false,
        rerollCalculatorMetadata: null,
        snapshotModalOpen: false,
        showCardSpoilers: false,
        useCardPeek: true,
        autoBuyPacks: true,
        autoBuyVouchers: true,
        miscSource: 'riffRaff',
        asideTab: 'sources',
        selectedAnte: 1,
        selectedBlind: 'bigBlind',
        hasSettingsChanged: false,
        maxMiscCardSource: 15,
        rerollStartIndex: 0,
        drawSimulatorModalOpen: false,
        conversionSourceId: null,
        shopWindows: {}
    },
    seedQueue: {
        seeds: [],
        index: -1
    },
    searchState: {
        searchTerm: '',
        searchResults: [],
        selectedSearchResult: null
    },
    shoppingState: {
        buys: {},
        sells: {},
    },
    eventState: {
        events: []
    },
    lockState: {
        lockedCards: {}
    },
    deckState: {
        cards: [],
        isInitialized: false,
        past: [],
        future: []
    }

}


// GitHub Pages answers 414 once path + query passes this many characters. Measured
// against the deployed site: 8192 is accepted, 8193 is not. The origin and the hash
// do not count.
const MAX_PATH_AND_QUERY = 8192;

/**
 * The shareable URL. A list that does not fit is cut to a run of whole seeds that
 * includes the current one.
 */
function buildUrl(immolateState: InitialState['immolateState'], seeds: Array<string>) {
    const params = new URLSearchParams(window.location.search);
    const ignoreKeys = ['selectedOptions', 'cardsPerAnte', 'showmanOwned', 'gameVersion']; // Keys to ignore when updating URL
    // Update URL with immolateState values
    Object.entries(immolateState).forEach(([key, value]) => {
        if (!ignoreKeys.includes(key)) { // Don't include selectedOptions in URL
            params.set(key, String(value));
        }
    });
    params.delete('seeds');
    params.delete('seedIndex');

    let pathAndQuery = `${window.location.pathname}?${params.toString()}`;
    let linkedSeeds: Array<string> = [];
    if (seeds.length > 0 && immolateState.seed) {
        const prefix = `${pathAndQuery}&seeds=`;
        let budget = MAX_PATH_AND_QUERY - prefix.length;
        const fitFrom = (start: number) => {
            let end = start;
            let left = budget;
            while (end < seeds.length) {
                left -= seeds[end].length + (end > start ? 1 : 0);
                if (left < 0) break;
                budget = left;
                end++;
            }
            return end;
        };
        const fullBudget = budget;
        let start = 0;
        let end = fitFrom(0);
        const current = seeds.indexOf(immolateState.seed);
        if (current >= end) {
            budget = fullBudget;
            start = current;
            end = fitFrom(current);
            // Near the end of the list, spend what is left on the seeds before.
            while (start > 0 && seeds[start - 1].length + 1 <= budget) {
                start--;
                budget -= seeds[start].length + 1;
            }
        }
        linkedSeeds = seeds.slice(start, end);
        if (linkedSeeds.length > 0) pathAndQuery = prefix + linkedSeeds.join('-');
    }
    return { url: pathAndQuery + window.location.hash, linkedSeeds };
}

let urlUpdateTimeout: ReturnType<typeof setTimeout> | null = null;
let pendingUrlUpdate: string | null = null;

// @ts-ignore
const blueprintStorage: StateStorage = {
    // @ts-ignore
    getItem: (): string => {
        const immolateState = getImmolateStateFromUrl();

        const hasSeed = !!immolateState.seed;
        const results = {
            state: {
                immolateState: {
                    ...initialState.immolateState,
                    ...immolateState
                },
                applicationState: {
                    ...initialState.applicationState,
                    start: hasSeed,
                    settingsOpen: !hasSeed,
                },
                shoppingState: {
                    ...initialState.shoppingState,
                    // buys: getBuysFromHash(),
                },
            }
        }
        return JSON.stringify(results)
    },
    setItem: (_: string, newValue: string): void => {
        const parsedValue = JSON.parse(newValue);
        // Compose the new URL and compare against the current one. Most store
        // actions (buys, search, ante/blind selection, etc.) never touch
        // immolateState, so this is almost always a no-op skip.
        const newUrl = buildUrl(parsedValue.state.immolateState, parsedValue.state.seedQueue.seeds).url;
        const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (newUrl === currentUrl) {
            // Stepping away and back again must not leave the detour queued.
            pendingUrlUpdate = null;
            return;
        }

        // Debounce the actual history write: Safari throttles
        // history.replaceState to ~100 calls per 30s and throws a
        // SecurityError past that limit. Coalesce rapid successive
        // immolateState changes into a single URL update.
        pendingUrlUpdate = newUrl;
        if (urlUpdateTimeout !== null) {
            clearTimeout(urlUpdateTimeout);
        }
        urlUpdateTimeout = setTimeout(() => {
            if (pendingUrlUpdate !== null) {
                window.history.replaceState({}, '', pendingUrlUpdate);
                pendingUrlUpdate = null;
            }
            urlUpdateTimeout = null;
        }, 300);
        // updateBuysInHash(parsedValue.state.shoppingState.buys);
    },
};

function getSeedListFromUrl() {
    const raw = new URLSearchParams(window.location.search).get('seeds') ?? '';
    // Links made before the list was joined with "-" used commas.
    return parseSeedList(raw.replace(/[-,]/g, '\n'));
}

// Helper functions to manage immolateState in URL
function getImmolateStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const antesParam = params.get('antes');
    const parsedAntes = antesParam !== null && antesParam !== '' && !Number.isNaN(Number(antesParam)) ? Number(antesParam) : undefined;
    const seedParam = params.get('seed');
    const parsedSeed = seedParam ? sanitizeSeed(seedParam) : getSeedListFromUrl()[0] ?? initialState.immolateState.seed;
    return {
        seed: parsedSeed,
        deck: params.get('deck') || initialState.immolateState.deck,
        cardsPerAnte: parseInt(params.get('cardsPerAnte') || initialState.immolateState.cardsPerAnte.toString()),
        antes: parsedAntes !== undefined ? parsedAntes : initialState.immolateState.antes,
        stake: params.get('stake') || initialState.immolateState.stake,
        gameVersion: params.get('gameVersion') || initialState.immolateState.gameVersion,
    };
}

const SEED_LIST_KEY = 'blueprint-seed-list';

function loadSeedQueue(): InitialState['seedQueue'] {
    if (typeof window === 'undefined') return initialState.seedQueue;
    try {
        const immolateState = { ...initialState.immolateState, ...getImmolateStateFromUrl() };
        const { seed } = immolateState;
        const linked = getSeedListFromUrl();
        const stored = parseSeedList(localStorage.getItem(SEED_LIST_KEY) ?? '');
        // Reloading a list too long for the URL brings back all of it. Otherwise
        // the link wins, except that a lone seed from the saved list keeps the list.
        const isOwnList = linked.length > 0 && buildUrl(immolateState, stored).linkedSeeds.join('-') === linked.join('-');
        const isSavedSeed = linked.length === 0 && stored.includes(seed);
        const seeds = !seed || isOwnList || isSavedSeed ? stored : linked;
        return { seeds, index: seeds.indexOf(seed) };
    } catch {
        return initialState.seedQueue;
    }
}

function saveSeedList(seeds: Array<string>) {
    try {
        localStorage.setItem(SEED_LIST_KEY, seeds.join('\n'));
    } catch (e) {
        console.warn("Seed list will not survive a reload:", e);
    }
}

export const useCardStore = create<CardStore>()(
    devtools(
        persist(
            immer(
                (set, get) => ({
                    // Initial state
                    ...initialState,
                    seedQueue: loadSeedQueue(),

                    // Actions
                    setViewMode: (viewMode) => set((prev) => {
                        prev.applicationState.viewMode = viewMode;
                    }, undefined, 'Global/SetViewMode'),
                    setSeed: (seed) => set((prev) => {
                        const sanitized = sanitizeSeed(seed);
                        prev.immolateState.seed = sanitized;
                        prev.shoppingState = initialState.shoppingState
                        prev.searchState = initialState.searchState;
                        prev.lockState = initialState.lockState;
                        prev.eventState = initialState.eventState;
                        prev.applicationState.hasSettingsChanged = true;
                        // A new seed means a whole new set of queues, so a window
                        // left deep into the old one would kick off a pointless
                        // on-demand regeneration the moment the ante rendered.
                        prev.applicationState.shopWindows = {};

                        const queueIndex = prev.seedQueue.seeds.indexOf(sanitized);
                        if (queueIndex !== -1) prev.seedQueue.index = queueIndex;

                        const deckType = deckMap[prev.immolateState.deck];
                        const stakeType = stakeMap[prev.immolateState.stake];
                        const params = new InstanceParams(
                            new Deck(deckType),
                            new Stake(stakeType),
                            prev.immolateState.showmanOwned,
                            Number(prev.immolateState.gameVersion)
                        );
                        const game = new Game(prev.immolateState.seed, params);
                        const gameCards = game.initDeck();
                        prev.deckState.cards = gameCards.map((card, i) => convertGameCardToDeckCard(card, i));
                        prev.deckState.isInitialized = true;
                        prev.deckState.past = [];
                        prev.deckState.future = [];
                    }, undefined, 'Global/SetSeed'),
                    setSeedQueue: (seeds) => {
                        saveSeedList(seeds);
                        set((prev) => {
                            prev.seedQueue = { seeds, index: -1 };
                        }, undefined, 'SeedQueue/Set');
                        get().jumpSeedQueue(0);
                    },
                    jumpSeedQueue: (index) => {
                        const { seeds } = get().seedQueue;
                        if (seeds.length === 0) return;
                        const target = seeds[Math.min(Math.max(0, index), seeds.length - 1)];
                        if (target !== get().immolateState.seed) get().setSeed(target);
                        set((prev) => {
                            prev.seedQueue.index = seeds.indexOf(target);
                            prev.applicationState.start = true;
                        }, undefined, 'SeedQueue/Jump');
                    },
                    stepSeedQueue: (delta) => get().jumpSeedQueue(get().seedQueue.index + delta),
                    clearSeedQueue: () => {
                        saveSeedList([]);
                        set((prev) => {
                            prev.seedQueue = initialState.seedQueue;
                        }, undefined, 'SeedQueue/Clear');
                    },
                    setDeck: (deck: string) => set((prev) => {
                        prev.immolateState.deck = deck
                        prev.applicationState.hasSettingsChanged = true;

                        // Create Game instance for deck initialization
                        // Only if we have a seed, otherwise use standard generation
                        if (prev.immolateState.seed) {
                            const deckType = deckMap[deck];
                            const stakeType = stakeMap[prev.immolateState.stake];
                            const params = new InstanceParams(
                                new Deck(deckType),
                                new Stake(stakeType),
                                prev.immolateState.showmanOwned,
                                Number(prev.immolateState.gameVersion)
                            );
                            const game = new Game(prev.immolateState.seed, params);

                            const gameCards = game.initDeck();
                            prev.deckState.cards = gameCards.map((card, i) => convertGameCardToDeckCard(card, i));
                        } else {
                            const starterDeck = generateStartingDeck(deck);
                            prev.deckState.cards = starterDeck;
                        }

                        prev.deckState.isInitialized = true;
                        prev.deckState.past = [];
                        prev.deckState.future = [];
                    }, undefined, 'Global/SetDeck'),
                    setUseCardPeek: (useCardPeek) => set((prev) => {
                        prev.applicationState.useCardPeek = useCardPeek
                    }, undefined, 'Global/SetCardPeek'),
                    setCardsPerAnte: (cardsPerAnte) => set((prev) => {
                        prev.immolateState.cardsPerAnte = cardsPerAnte
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Global/SetCardsPerAnte'),
                    setAntes: (antes) => set((prev) => {
                        prev.immolateState.antes = antes
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Global/SetAntes'),
                    setStake: (stake) => set((prev) => {
                        prev.immolateState.stake = stake
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Global/SetStake'),
                    setGameVersion: (gameVersion) => set((prev) => {
                        prev.immolateState.gameVersion = gameVersion
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Global/SetGameVersion'),
                    setSelectedOptions: (selectedOptions) => set((prev) => {
                        prev.immolateState.selectedOptions = selectedOptions
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Global/SetSelectedOptions'),

                    setStart: (start) => set((prev) => {
                        prev.applicationState.start = start
                        prev.applicationState.settingsOpen = false
                    }, undefined, 'Global/SetStart'),

                    setShowCardSpoilers: (showCardSpoilers) => set((prev) => {
                        prev.applicationState.showCardSpoilers = showCardSpoilers
                    }, undefined, 'Global/SetShowCardSpoilers'),
                    openSelectOptionModal: () => set((prev) => {
                        prev.applicationState.selectOptionsModalOpen = true
                    }, undefined, 'Global/OpenSelectOptionModal'),
                    closeSelectOptionModal: () => set((prev) => {
                        prev.applicationState.selectOptionsModalOpen = false
                    }, undefined, 'Global/CloseSelectOptionModal'),
                    openFeaturesModal: () => set((prev) => {
                        prev.applicationState.featuresModalOpen = true
                    }, undefined, 'Global/OpenFeaturesModal'),
                    closeFeaturesModal: () => set((prev) => {
                        prev.applicationState.featuresModalOpen = false
                    }, undefined, 'Global/CloseFeaturesModal'),
                    openRerollCalculatorModal: (metadata) => set((prev) => {
                        prev.applicationState.rerollCalculatorModalOpen = true
                        prev.applicationState.rerollCalculatorMetadata = metadata
                    }, undefined, 'Global/OpenRerollCalculatorModal'),
                    closeRerollCalculatorModal: () => set((prev) => {
                        prev.applicationState.rerollCalculatorModalOpen = false
                        prev.applicationState.rerollCalculatorMetadata = null
                    }, undefined, 'Global/CloseRerollCalculatorModal'),
                    openSnapshotModal: () => set((prev) => {
                        prev.applicationState.snapshotModalOpen = true
                    }, undefined, 'Global/OpenSnapshotModal'),
                    closeSnapshotModal: () => set((prev) => {
                        prev.applicationState.snapshotModalOpen = false
                    }, undefined, 'Global/CloseSnapshotModal'),
                    openDrawSimulatorModal: () => set((prev) => {
                        prev.applicationState.drawSimulatorModalOpen = true
                    }, undefined, 'Global/OpenDrawSimulatorModal'),
                    closeDrawSimulatorModal: () => set((prev) => {
                        prev.applicationState.drawSimulatorModalOpen = false
                    }, undefined, 'Global/CloseDrawSimulatorModal'),
                    setSelectedAnte: (selectedAnte) => set((prev) => {
                        prev.applicationState.selectedAnte = selectedAnte
                        prev.applicationState.selectedBlind = prev.applicationState.selectedAnte === 1 ? 'bigBlind' : 'smallBlind'
                        prev.searchState.selectedSearchResult = null;
                    }, undefined, 'Global/SetSelectedAnte'),
                    setSelectedBlind: (selectedBlind) => set((prev) => {
                        prev.applicationState.selectedBlind = selectedBlind
                    }, undefined, 'Global/SetSelectedBlind'),
                    toggleNavbar: () => set((prev) => {
                        prev.applicationState.navbarHidden = !prev.applicationState.navbarHidden;
                    }, undefined, 'Global/ToggleNavbar'),
                    toggleSettings: () => set((prev) => {
                        prev.applicationState.settingsOpen = !prev.applicationState.settingsOpen;
                    }, undefined, 'Global/ToggleSettings'),
                    toggleOutput: () => set((prev) => {
                        prev.applicationState.asideOpen = !prev.applicationState.asideOpen;
                    }, undefined, 'Global/ToggleOutput'),
                    setMiscSource: (source) => set((prev) => {
                        prev.applicationState.miscSource = source
                    }, undefined, "Global/SetMiscSource"),
                    setAsideTab: (tab) => set((prev) => {
                        prev.applicationState.asideTab = tab
                    }, undefined, "Global/SetAsideTab"),
                    setSearchString: (searchString) => set((prev) => {
                        prev.searchState.searchTerm = searchString
                    }, undefined, 'Global/Search/SetSearch'),
                    setMiscMaxSource: (maxSource) => set((prev) => {
                        prev.applicationState.maxMiscCardSource = maxSource
                    }, undefined, 'Global/SetMiscMaxSource'),
                    // Window changes are display-only, so they deliberately do not
                    // set hasSettingsChanged - no re-analysis is needed. Both setters
                    // apply to whichever ante is currently selected.
                    setShopWindowOffset: (offset) => set((prev) => {
                        const ante = prev.applicationState.selectedAnte;
                        const current = prev.applicationState.shopWindows[ante] ?? DEFAULT_SHOP_WINDOW;
                        const max = Math.max(0, MAX_SHOP_QUEUE_DEPTH - current.size);
                        prev.applicationState.shopWindows[ante] = {
                            ...current,
                            offset: Math.min(Math.max(0, Math.floor(offset) || 0), max)
                        }
                    }, undefined, 'Global/SetShopWindowOffset'),
                    setShopWindowSize: (size) => set((prev) => {
                        const ante = prev.applicationState.selectedAnte;
                        const current = prev.applicationState.shopWindows[ante] ?? DEFAULT_SHOP_WINDOW;
                        prev.applicationState.shopWindows[ante] = {
                            ...current,
                            size: Math.min(Math.max(1, Math.floor(size) || 1), 1000)
                        }
                    }, undefined, 'Global/SetShopWindowSize'),
                    setRerollStartIndex: (index) => set((prev) => {
                        prev.applicationState.rerollStartIndex = index
                    }, undefined, 'Global/SetRerollStartIndex'),
                    setSelectedSearchResult: (result) => set((prev) => {
                        prev.searchState.selectedSearchResult = result
                        prev.applicationState.selectedAnte = Number(result.ante)
                        prev.applicationState.selectedBlind = result.blind
                        if (result.locationType === LOCATIONS.MISC) {
                            prev.applicationState.asideOpen = true
                            prev.applicationState.settingsOpen = false
                            prev.applicationState.asideTab = 'sources'
                            prev.applicationState.miscSource = result.location
                        }
                    }, undefined, 'Global/Search/SetSelectedSearchResult'),
                    navigateToMiscSource: (source) => set((prev) => {
                        prev.applicationState.asideOpen = true
                        prev.applicationState.settingsOpen = false
                        prev.applicationState.asideTab = 'sources'
                        prev.applicationState.miscSource = source
                    }, undefined, 'Global/NavigateToMiscSource'),
                    addBuy: (buy) => set((prev) => {
                        const key = `${buy.ante}-${buy.location}-${buy.index}${buy.packIndex !== undefined ? `-p${buy.packIndex}` : ''}${buy.locationType === LOCATION_TYPES.PACK ? `-${buy.blind}` : ''}`;
                        prev.shoppingState.buys[key] = buy;
                    }, undefined, 'Global/AddBuy'),
                    removeBuy: (buy) => set((prev) => {
                        const key = `${buy.ante}-${buy.location}-${buy.index}${buy.packIndex !== undefined ? `-p${buy.packIndex}` : ''}${buy.locationType === LOCATION_TYPES.PACK ? `-${buy.blind}` : ''}`;
                        delete prev.shoppingState.buys[key];
                    }, undefined, 'Global/RemoveBuy'),
                    isOwned: (key: string) => {
                        return key in get().shoppingState.buys;
                    },
                    addSell: (sell) => set((prev) => {
                        const key = `${sell.ante}-${sell.blind}-${sell.name}`;
                        prev.shoppingState.sells[key] = sell;
                    }, undefined, 'Global/AddSell'),
                    undoSell: (sell) => set((prev) => {
                        const key = `${sell.ante}-${sell.blind}-${sell.name}`;
                        delete prev.shoppingState.sells[key];
                    }, undefined, 'Global/UndoSell'),
                    setBuys: (buys) => set((prev) => {
                        prev.shoppingState.buys = buys;
                    }, undefined, 'Global/SetBuys'),
                    setSells: (sells) => set((prev) => {
                        prev.shoppingState.sells = sells;
                    }, undefined, 'Global/SetSells'),
                    trackEvent: (event) => set((prev) => {
                        prev.eventState.events.push(event)
                    }, undefined, 'Global/TrackEvent'),
                    clearEvents: () => set((prev) => {
                        prev.eventState.events = []
                    }, undefined, 'Global/ClearEvents'),
                    removeEvent: (index) => set((prev) => {
                        prev.eventState.events.splice(index, 1)
                    }, undefined, 'Global/RemoveEvent'),
                    lockCard: (cardId: string, card: any) => set((prev) => {
                        prev.lockState.lockedCards[cardId] = card;
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Cards/LockCard'),
                    unlockCard: (cardId: string) => set((prev) => {
                        delete prev.lockState.lockedCards[cardId];
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Cards/UnlockCard'),
                    clearLockedCards: () => set((prev) => {
                        prev.lockState.lockedCards = {};
                        prev.applicationState.hasSettingsChanged = true;
                    }, undefined, 'Cards/ClearLockedCards'),

                    initializeDeck: (deckType?: string, game?: Game) => set((prev) => {
                        let starterDeck: Array<DeckCard>;

                        if (game) {
                            const gameCards = game.getShuffledDeck(get().applicationState.selectedAnte);
                            starterDeck = gameCards.map((card: any, i: number) => convertGameCardToDeckCard(card, i));
                        } else {
                            const paramsDeckType = deckType || prev.immolateState.deck;
                            const seed = prev.immolateState.seed;

                            if (seed) {
                                try {
                                    const d = new Deck(deckMap[paramsDeckType] || deckMap['Red Deck']);
                                    const s = new Stake(stakeMap[prev.immolateState.stake || 'White Stake']);
                                    const v = Number(prev.immolateState.gameVersion || '10106');
                                    const p = new InstanceParams(d, s, prev.immolateState.showmanOwned, v);
                                    const tempGame = new Game(seed, p);

                                    // Use the game engine to get the correct starting deck order
                                    const gameCards = tempGame.initDeck();
                                    starterDeck = gameCards.map((card: any, i: number) => convertGameCardToDeckCard(card, i));
                                } catch (e) {
                                    console.error("Failed to generate engine deck:", e);
                                    starterDeck = generateStartingDeck(paramsDeckType);
                                }
                            } else {
                                starterDeck = generateStartingDeck(paramsDeckType);
                            }
                        }

                        if (prev.deckState.isInitialized) {
                            prev.deckState.past.push(prev.deckState.cards);
                            prev.deckState.future = [];
                        }
                        prev.deckState.cards = starterDeck;
                        prev.deckState.isInitialized = true;
                    }, undefined, 'Deck/InitializeDeck'),

                    addCardToDeck: (card: any, source: DeckCard['source'], sourceDetails?: DeckCard['sourceDetails']) => set((prev) => {
                        const newCard = convertToDeckCard(card, source, sourceDetails);
                        if (newCard) {
                            prev.deckState.past.push(prev.deckState.cards);
                            prev.deckState.future = [];
                            prev.deckState.cards.push(newCard);
                        }
                    }, undefined, 'Deck/AddCardToDeck'),

                    removeCardFromDeck: (cardId: string) => set((prev) => {
                        prev.deckState.past.push(prev.deckState.cards);
                        prev.deckState.future = [];
                        prev.deckState.cards = prev.deckState.cards.filter((card: DeckCard) => card.id !== cardId);
                    }, undefined, 'Deck/RemoveCardFromDeck'),

                    updateCardInDeck: (cardId: string, updates: Partial<DeckCard>) => set((prev) => {
                        const cardIndex = prev.deckState.cards.findIndex((card: DeckCard) => card.id === cardId);
                        if (cardIndex !== -1) {
                            prev.deckState.past.push([...prev.deckState.cards]);
                            prev.deckState.future = [];
                            prev.deckState.cards[cardIndex] = {
                                ...prev.deckState.cards[cardIndex],
                                ...updates
                            };
                        }
                    }, undefined, 'Deck/UpdateCardInDeck'),

                    duplicateCard: (cardId: string) => set((prev) => {
                        const card = prev.deckState.cards.find(c => c.id === cardId);
                        if (card) {
                            const newCard = {
                                ...card,
                                id: `clone_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                                source: 'other' as const
                            };
                            prev.deckState.past.push([...prev.deckState.cards]);
                            prev.deckState.future = [];
                            prev.deckState.cards.push(newCard);
                        }
                    }, undefined, 'Deck/DuplicateCard'),

                    setConversionSource: (cardId) => set((prev) => {
                        prev.applicationState.conversionSourceId = cardId;
                    }, undefined, 'Deck/SetConversionSource'),

                    undoDeckChange: () => set((prev) => {
                        if (prev.deckState.past.length > 0) {
                            const previous = prev.deckState.past.pop();
                            if (previous) {
                                prev.deckState.future.push(prev.deckState.cards);
                                prev.deckState.cards = previous;
                            }
                        }
                    }, undefined, 'Deck/Undo'),

                    redoDeckChange: () => set((prev) => {
                        if (prev.deckState.future.length > 0) {
                            const next = prev.deckState.future.pop();
                            if (next) {
                                prev.deckState.past.push(prev.deckState.cards);
                                prev.deckState.cards = next;
                            }
                        }
                    }, undefined, 'Deck/Redo'),

                    clearDeck: () => set((prev) => {
                        prev.deckState.cards = [];
                        prev.deckState.isInitialized = false;
                    }, undefined, 'Deck/ClearDeck'),

                    reset: () => {
                        // The pasted list outlives a reset; its own trash button clears it.
                        const { seeds } = get().seedQueue;
                        set({ ...initialState, seedQueue: { seeds, index: -1 } }, undefined, 'Global/Reset');
                    },
                })
            ),
            {
                storage: createJSONStorage(() => blueprintStorage),
                name: 'blueprint-store-v2',
                version: 2,
                partialize: (state) => ({
                    immolateState: state.immolateState,
                    shoppingState: {
                        buys: state.shoppingState.buys,
                        sells: state.shoppingState.sells
                    },
                    applicationState: state.applicationState,
                    searchState: state.searchState,
                    seedQueue: state.seedQueue,
                    deckState: state.deckState
                }),
            }
        )
    )
)

/** How many seeds of the list the shareable URL has room for. */
export function useLinkedSeedCount(): number {
    return useCardStore(state => buildUrl(state.immolateState, state.seedQueue.seeds).linkedSeeds.length);
}

/** Link to the seed on screen. The address bar lags behind it by the debounce above. */
export function getSeedLink(): string {
    const { immolateState, seedQueue } = useCardStore.getState();
    return window.location.origin + buildUrl(immolateState, seedQueue.seeds).url;
}

/**
 * The shop window for the ante currently on screen. Antes the user has not
 * touched fall back to DEFAULT_SHOP_WINDOW, so switching to a fresh ante starts
 * at the top of its queue while previously adjusted antes keep their position.
 */
export function useShopWindow(): ShopWindow {
    const selectedAnte = useCardStore(state => state.applicationState.selectedAnte);
    const stored = useCardStore(state => state.applicationState.shopWindows[selectedAnte]);
    return stored ?? DEFAULT_SHOP_WINDOW;
}
