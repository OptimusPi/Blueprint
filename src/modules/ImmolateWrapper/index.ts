import { EVENT_UNLOCKS, LOCATIONS, options } from "../const.ts";
import { RNGSource, RandomQueueNames } from "../balatrots/enum/QueueName.ts";
import { Deck, deckMap } from "../balatrots/enum/Deck.ts";
import { Stake } from "../balatrots/enum/Stake.ts";
import { Game } from "../balatrots/Game.ts";
import { InstanceParams } from "../balatrots/struct/InstanceParams.ts";
import { JokerData } from "../balatrots/struct/JokerData.ts";
import { Type } from "../balatrots/enum/cards/CardType.ts";
import { Card } from "../balatrots/enum/cards/Card.ts";
import { PlanetItem } from "../balatrots/enum/cards/Planet.ts";
import { Tarot } from "../balatrots/enum/cards/Tarot.ts";
import { SpectralItem } from "../balatrots/enum/packs/Spectral.ts";
import { SpecialsItem } from "../balatrots/enum/cards/Specials.ts";
import { BalatroAnalyzer } from "../balatrots/BalatroAnalyzer.ts";
import { Lock } from "../balatrots/Lock.ts"
import { EditionItem } from "../balatrots/enum/Edition.ts";
import { SealItem } from "../balatrots/enum/Seal.ts";
import {sanitizeSeed} from "../utils.ts";
import {
    Ante,
    Joker_Final,
    Planet_Final,
    SeedResultsContainer,
    Spectral_Final,
    StandardCard_Final,
    Tarot_Final
} from "./CardEngines/Cards.ts";
import type { BoosterPack, Card_Final, Consumables_Final, NextShopItem, PackCard } from "./CardEngines/Cards.ts";

import type { Voucher } from "../balatrots/enum/Voucher.ts";
import type { Edition} from "../balatrots/enum/Edition.ts";
import type { Seal} from "../balatrots/enum/Seal.ts";
import type { DeckCard } from "../deckUtils.ts";
import type { GameState } from "../balatrots/Game.ts";

import type { PlayingCard } from "../balatrots/enum/cards/Card.ts";
import type { StakeType } from "../balatrots/enum/Stake.ts";

export const MAX_SHOP_QUEUE_DEPTH = 50000;

export type SpoilableItems = "The Soul" | "Judgement" | "Wraith";
export interface MiscCardSource {
    name: SpoilableItems | string;
    cardsToGenerate: number;
    cardType: string;
    source: RNGSource | RandomQueueNames;
    hasStickers?: boolean,
    soulable?: boolean,
    cards: Array<PackCard>
    usesAnte?: boolean | undefined | null;
    beforeGeneration?: ((engine: Game) => void) | undefined;
    afterGeneration?: ((engine: Game) => void) | undefined;
    /** Where this source's stream stands after its cards, to read on from. */
    cursor?: MiscStreamCursor;
}

export interface CardEngine {
    seed: string;
    VOUCHERS: any;
    sources: { [key: string]: string };
    commonSources: { [key: string]: string };

    // Initialization methods
    InstParams: (deck: string, stake: string, showman: boolean, version: string) => void;

    initLocks: (ante: number, fresh_profile: boolean, fresh_run: boolean) => void;

    initUnlocks: (ante: number, fresh_profile: boolean) => void;

    // Lock management
    lock: (item: string) => void;

    unlock: (item: string) => void;

    isLocked: (item: string) => boolean;

    lockPurchased: (item: string) => void;

    unlockPurchased: (item: string) => void;

    isPurchased: (item: string) => boolean;

    // Next item generators
    nextBoss: (ante: number) => string;

    nextVoucher: (ante: number) => string;

    nextTag: (ante: number) => string;

    nextShopItem: (ante: number) => NextShopItem;

    nextJoker: (source: string, ante: number, hasStickers?: boolean) => PackCard;

    nextTarot: (source: string, ante: number, hasStickers?: boolean) => PackCard;

    nextPlanet: (source: string, ante: number, hasStickers?: boolean) => PackCard;

    nextSpectral: (source: string, ante: number, hasStickers?: boolean) => PackCard;

    nextPack: (ante: number) => string;

    // Pack generators
    nextCelestialPack: (size: number, ante: number) => Map<number, string>;

    nextArcanaPack: (size: number, ante: number) => Map<number, string>;

    nextSpectralPack: (size: number, ante: number) => Map<number, string>;

    nextBuffoonPack: (size: number, ante: number) => Map<number, PackCard>;

    nextStandardPack: (size: number, ante: number) => Map<number, PackCard>;

    // Pack info
    packInfo: (pack: string) => BoosterPack;

    // Voucher methods
    activateVoucher: (voucher: string) => void;

    isVoucherActive: (voucher: string) => boolean;

    // Specialized methods
    lockLevelTwoVouchers: () => void;

    handleSelectedUnlocks: (unlocks: Array<string>) => void;

    // Cleanup
    delete: () => void;
}

export interface EngineWrapper {
    // Card creation and analysis
    makeCard: (card: NextShopItem) => Joker_Final | StandardCard_Final | Consumables_Final;
}


export class CardEngineWrapper implements EngineWrapper {
    engine: CardEngine | Game;

    constructor(engine: CardEngine | Game) {
        this.engine = engine;
    }

    makeGameCard(card: any): Joker_Final | StandardCard_Final | Consumables_Final {
        const instanceOfJoker = card instanceof JokerData;
        const instanceOfTarot = card instanceof Tarot;
        const instanceOfPlanet = card instanceof PlanetItem;
        const instanceOfSpectral = card instanceof SpectralItem || card instanceof SpecialsItem;
        const instanceofStandard = card instanceof Card;
        switch (true) {
            case instanceOfJoker:
                BalatroAnalyzer.getSticker(card);
                return new Joker_Final({
                    name: card.name,
                    type: 'Joker',
                    edition: card.edition,
                    rarity: card.rarity,
                    isEternal: card.stickers.eternal,
                    isPerishable: card.stickers.perishable,
                    isRental: card.stickers.rental,
                    // Carried from processPackCards so a Soul purchase can advance the stream.
                    spoilerSource: card.spoilerSource,
                } as Card_Final)
            case instanceOfTarot:
                return new Tarot_Final({
                    name: card.name,
                    type: 'Tarot'
                } as Card_Final)
            case instanceOfPlanet:
                return new Planet_Final({
                    name: card.name,
                    type: 'Planet',
                } as Card_Final)
            case instanceOfSpectral:
                return new Spectral_Final({
                    name: card.name,
                    type: 'Spectral',
                } as Card_Final)
            case instanceofStandard: {
                const cardName = typeof card.name === 'string' ? card.name : (card.getName ? card.getName() : '');
                if (typeof cardName !== 'string' || !cardName.includes('_')) {
                    // Fallback for cards that don't match the expected S_A format
                    return new StandardCard_Final({
                        name: card.name || 'Unknown Card',
                        type: 'Standard',
                        seal: card._seal?.name || "No Seal",
                        edition: card._edition?.name || "No Edition",
                        enhancements: card._enhancement || "No Enhancement",
                    } as any)
                }
                return new StandardCard_Final({
                    base: cardName,
                    seal: card._seal?.name || "No Seal",
                    edition: card._edition?.name || "No Edition",
                    enhancements: card._enhancement || "No Enhancement",
                    type: 'Standard',
                } as unknown as Card_Final)
            }
            default:
                throw new Error("Unknown card type");
        }
    }

    makeCard(card: NextShopItem): Joker_Final | StandardCard_Final | Consumables_Final {
        const cardType = card.type;
        if (cardType === 'Joker') {
            return new Joker_Final({
                name: card.item,
                type: cardType,
                edition: card.jokerData?.edition,
                rarity: card.jokerData?.rarity,
                isEternal: card.jokerData?.stickers?.eternal,
                isPerishable: card.jokerData?.stickers?.perishable,
                isRental: card.jokerData?.stickers?.rental
            } as Card_Final)
        } else if (cardType === "Tarot") {
            return new Tarot_Final({
                name: card.item,
                type: cardType
            } as Card_Final)
        } else if (cardType === "Planet") {
            return new Planet_Final({
                name: card.item,
                type: cardType
            } as Card_Final)
        } else if (cardType === "Spectral") {
            return new Spectral_Final({
                name: card.item,
                type: cardType
            } as Card_Final)
        } else {
            return new StandardCard_Final({
                name: card.item,
                type: cardType,
                edition: card.edition,
            } as Card_Final)
        }
    }

    static printAnalysis(seedAnalysis: SeedResultsContainer) {
        let output = "";
        const antes = Object.entries(seedAnalysis.antes);

        for (const [ante, details] of antes) {
            output += `==Ante ${ante}==\n`;
            output += `Boss: ${details.boss}\n`;
            output += `Tags: ${details.tags.join(', ')}\n`
            output += `Voucher: ${details.voucher}\n`
            output += `Shop Queue: \n`
            let count = 0;
            // eslint-disable-next-line @typescript-eslint/prefer-for-of
            for (let i = 0; i < details.queue.length; i++) {
                output += `${++count}) ${details.queue[i].name}\n`
            }
            output += '\n'
            output += "Packs: \n"
            for (const pack of details.packs) {
                // @ts-ignore
                output += `${pack.name} - ${pack.cards.map((card: { name: string; }) => card.name).join(', ')}\n`
            }
            output += '\n'
        }
        return output
    }

    findLevelTwoVoucher(key: string) {
        let allVouchers
        if (!(this.engine instanceof Game)) {
            allVouchers = this.engine?.VOUCHERS;
            for (let i = 0; i < allVouchers.size(); i += 2) {
                if (allVouchers.get(i) === key) {
                    return allVouchers.get(i + 1);
                }
            }
        } else {
            // allVouchers = Game.VOUCHERS;
            for (let i = 0; i < Game.VOUCHERS.length; i += 2) {
                if (Game.VOUCHERS[i].getName() === key) {
                    return Game.VOUCHERS[i + 1].getName()

                }
            }
        }

    }

    handleBuy(key: string, type: string, makeAnalyzer?: any, analyzeOptions?: AnalyzeOptions) {
        if (type === 'Card') {
            this.engine.lockPurchased(key)
            console.log("Card bought: ", key)
            if (key === 'Showman' && makeAnalyzer) {
                makeAnalyzer(true);
            }
        }
        if (type === 'Voucher') {
            this.engine.activateVoucher(key as Voucher)
            const isLevelOneVoucher = !options.includes(key);
            if (isLevelOneVoucher) {
                const levelTwo = this.findLevelTwoVoucher(key);
                if (analyzeOptions?.unlocks?.includes(levelTwo)) {
                    this.engine.unlock(levelTwo);
                } else {
                    this.engine.lock(levelTwo);
                }
            }
        }
    }

    handleSell(key: string, type: string, makeAnalyzer: any) {
        if (type === 'Card') {
            this.engine.unlockPurchased(key)
            if (key === 'Showman') {
                makeAnalyzer(false);
            }
        }
    }
}

export interface AnalyzeSettings {
    seed: string;
    deck: string;
    stake: string;
    gameVersion: string;
    antes: number;
    cardsPerAnte: number;
}

/**
 * Overrides how many cards a single misc source generates, on top of the global
 * `maxMiscCardSource`. Used to dig arbitrarily deep into one queue.
 */
export interface MiscSourceUpdate {
    source: string;
    count: number;
    type?: string;
}

export interface AnalyzeOptions {
    buys: { [key: string]: any };
    sells: { [key: string]: any };
    showCardSpoilers: boolean;
    unlocks: Array<string>;
    events: Array<Event>;
    updates?: Array<MiscSourceUpdate>,
    maxMiscCardSource?: number
    lockedCards?: any
    customDeck?: Array<DeckCard>
}
export const getMiscCardSources: (maxCards: number) => Array<MiscCardSource> = (maxCards: number) => {
    const state: { [key: string]: boolean } = {};
    return ([
        {
            name: "riffRaff",
            cardsToGenerate: maxCards,
            cardType: "Joker",
            source: RNGSource.S_Riff_Raff,
            hasStickers: false,
            soulable: false,
            cards: [],
            beforeGeneration: (engine: Game) => {
                state["riffRaff"] = engine.isPurchased("Riff-raff");
                engine.lockPurchased("Riff-raff");
            },
            afterGeneration: (engine: Game) => {
                if (!state["riffRaff"]) {
                    engine.unlockPurchased("Riff-raff");
                }
            }
        },
        {
            name: "uncommonTag",
            cardsToGenerate: maxCards,
            cardType: "Joker",
            source: RNGSource.S_Uncommon_Tag,
            cards: []
        },
        {
            name: "rareTag",
            cardsToGenerate: maxCards,
            cardType: "Joker",
            source: RNGSource.S_Rare_Tag,
            cards: []
        },
        {
            name: "topUpTag",
            cardsToGenerate: maxCards,
            cardType: "Joker",
            source: RNGSource.S_Top_Up,
            hasStickers: false,
            cards: []
        },
        {
            name: "arcanaPack",
            cardsToGenerate: maxCards,
            cardType: "Tarot",
            source: RNGSource.S_Arcana,
            soulable: true,
            hasStickers: true,
            cards: []
        },
        {
            name: "emperor",
            cardsToGenerate: maxCards,
            cardType: "Tarot",
            source: RNGSource.S_Emperor,
            cards: []
        },
        {
            name: "vagabond",
            cardsToGenerate: maxCards,
            cardType: "Tarot",
            source: RNGSource.S_Vagabond,
            cards: []
        },
        {
            name: "purpleSeal and 8 Ball",
            cardsToGenerate: maxCards,
            cardType: "Tarot",
            source: RNGSource.S_Purple_Seal,
            cards: []
        },
        {
            name: "superposition",
            cardsToGenerate: maxCards,
            cardType: "Tarot",
            source: RNGSource.S_Superposition,
            cards: [],
            hasStickers: false,
        },
        {
            name: "judgement",
            cardsToGenerate: maxCards,
            cardType: "Joker",
            source: RNGSource.S_Judgement,
            cards: [],
            hasStickers: false,
        },
        {
            name: "buffoonPack",
            cardsToGenerate: maxCards,
            cardType: "Joker",
            source: RNGSource.S_Buffoon,
            cards: [],
            hasStickers: true,
        },
        {
            name: "wraith",
            cardsToGenerate: maxCards,
            cardType: "Joker",
            source: RNGSource.S_Wraith,
            hasStickers: false,
            cards: []
        },
        {
            name: "highPriestess",
            cardsToGenerate: maxCards,
            cardType: "Planet",
            source: RNGSource.S_High_Priestess,
            cards: []
        },
        {
            name: "celestialPack",
            cardsToGenerate: maxCards,
            cardType: "Planet",
            source: RNGSource.S_Celestial,
            cards: []
        },
        {
            name: 'spectralPack',
            cardsToGenerate: maxCards,
            cardType: "Spectral",
            source: RNGSource.S_Spectral,
            cards: [],
            soulable: true,
            hasStickers: true,
        },
        {
            name: "seance",
            cardsToGenerate: maxCards,
            cardType: "Spectral",
            source: RNGSource.S_Seance,
            cards: [],
            soulable: false,
            hasStickers: false,
        },
        {
            name: "sixthSense",
            cardsToGenerate: maxCards,
            cardType: "Spectral",
            source: RNGSource.S_Sixth_Sense,
            cards: [],
            soulable: false,
            hasStickers: false,
        },
        {
            name: "certificate",
            cardsToGenerate: maxCards * 3,
            cardType: "Standard",
            source: RandomQueueNames.R_Cert,
            cards: [],
            usesAnte: false,
        },
        {
            name: "standardPack",
            cardsToGenerate: maxCards,
            cardType: "Standard",
            source: RandomQueueNames.R_Standard_Edition,
            cards: [],
            hasStickers: false,
        },
    ])
};

/** Where a stream stands, so it can be read on without replaying it. */
export interface StreamCursor {
    seed: string;
    ante: number;
    /** Index of the next card the stream will produce. */
    next: number;
    state: GameState;
}

/** The parts of a misc source that generation reads. */
export interface MiscSourceDescriptor {
    name: string;
    cardType: string;
    source: RNGSource | RandomQueueNames;
    soulable?: boolean;
    hasStickers?: boolean;
    ante: number;
}

export interface MiscStreamCursor extends StreamCursor {
    source: MiscSourceDescriptor;
}

function describeMiscSource(source: MiscCardSource, ante: number): MiscSourceDescriptor {
    return {
        name: String(source.name),
        cardType: source.cardType,
        source: source.source,
        soulable: source.soulable,
        hasStickers: source.hasStickers,
        ante,
    };
}

function showmanUpdater(engine: Game) {
    return (showman: boolean) => engine.updateShowman(showman);
}

/** Shop cards `from` .. `from + count - 1` of `ante`, applying their buys and locks. */
function generateShopItems(
    engine: Game,
    engineWrapper: CardEngineWrapper,
    ante: number,
    from: number,
    count: number,
    analyzeOptions: AnalyzeOptions
) {
    const cards: Array<any> = [];
    const lockedCards = analyzeOptions.lockedCards || {};
    const updateShowmanOwned = showmanUpdater(engine);
    for (let i = from; i < from + count; i++) {
        const key: `${number}-${LOCATIONS.SHOP}-${number}` = `${ante}-${LOCATIONS.SHOP}-${i}`;
        const lockCardId = `ante_${ante}_shop_${i}`;
        if (lockedCards[lockCardId]) {
            engine.lock(lockedCards[lockCardId].name);
        }
        const shopItem = engine.nextShopItem(ante);
        const spoilerSource = engine.hasSpoilersMap[shopItem.item.name];
        let card;
        if (engine.hasSpoilers && spoilerSource) {
            const joker: JokerData = engine.peekJoker(spoilerSource, ante, true);
            card = engineWrapper.makeGameCard(joker);
        } else if (shopItem.type === Type.JOKER) {
            card = engineWrapper.makeGameCard(shopItem.jokerData);
        } else {
            card = engineWrapper.makeGameCard(shopItem.item);
        }
        cards.push(card);
        if (analyzeOptions && analyzeOptions.buys[key]) {
            // A spoiled Soul/Judgement/Wraith was only peeked for display, which
            // never advanced its joker stream. Buying it means it was actually
            // opened, so pull one real draw to move the stream on - otherwise
            // every later one keeps showing this same joker.
            if (engine.hasSpoilers && spoilerSource) {
                engine.nextJoker(spoilerSource, ante, true);
            }
            engineWrapper.handleBuy(card.name, "Card", updateShowmanOwned, analyzeOptions)
        }
    }
    return cards;
}

/** Cards `from` .. `from + count - 1` of one misc source, applying their buys. */
function generateMiscCards(
    engine: Game,
    engineWrapper: CardEngineWrapper,
    source: MiscSourceDescriptor,
    from: number,
    count: number,
    analyzeOptions: AnalyzeOptions
) {
    const generators: any = {
        // @ts-expect-error reports types dont match.
        "Joker": (...args: any) => engine.nextJoker(...args),
        // @ts-expect-error reports types dont match.
        "Planet": (...args: any) => engine.nextPlanet(...args),
        // @ts-expect-error reports types dont match.
        "Tarot": (...args: any) => engine.nextTarot(...args),
        // @ts-expect-error reports types dont match.
        "Spectral": (...args: any) => engine.nextSpectral(...args),
        // @ts-expect-error reports types dont match.
        "Standard": (src, a) => engine.nextStandardCard(a, src),
    }
    const updateShowmanOwned = showmanUpdater(engine);
    const ante = source.ante;
    const cards: Array<PackCard> = [];
    for (let i = from; i < from + count; i++) {
        const key = `${ante}-${source.name}-${i}`;
        const generator = generators[source.cardType];
        let card = generator(
            source.source,
            ante,
            source.soulable ?? source.hasStickers ?? false
        )
        const spoilerSource = engine.hasSpoilersMap[card.name];
        if (engine.hasSpoilers && spoilerSource) {
            card = engine.peekJoker(spoilerSource, ante, true)
        }
        const generatedCard = engineWrapper.makeGameCard(card);
        if (analyzeOptions && analyzeOptions.buys[key]) {
            engineWrapper.handleBuy(generatedCard.name, "Card", updateShowmanOwned, analyzeOptions)
        }
        cards.push(generatedCard as unknown as PackCard);
    }
    return cards;
}

/**
 * The next `count` cards of an ante's shop queue, read on from `cursor`. The
 * engine is restored to where the cursor was saved, so nothing before it is
 * rolled again and a page costs the same at any depth.
 */
export function continueShopQueue(cursor: StreamCursor, count: number, analyzeOptions: AnalyzeOptions) {
    const engine = Game.fromState(cursor.seed, cursor.state);
    const engineWrapper = new CardEngineWrapper(engine);
    const n = Math.max(0, Math.floor(count) || 0);
    const cards = generateShopItems(engine, engineWrapper, cursor.ante, cursor.next, n, analyzeOptions);
    const next: StreamCursor = { seed: cursor.seed, ante: cursor.ante, next: cursor.next + n, state: engine.saveState() };
    return { cards, cursor: next };
}

/** The next `count` cards of one misc source, read on from `cursor`. */
export function continueMiscSource(cursor: MiscStreamCursor, count: number, analyzeOptions: AnalyzeOptions) {
    const engine = Game.fromState(cursor.seed, cursor.state);
    const engineWrapper = new CardEngineWrapper(engine);
    const n = Math.max(0, Math.floor(count) || 0);
    const cards = generateMiscCards(engine, engineWrapper, cursor.source, cursor.next, n, analyzeOptions);
    const next: MiscStreamCursor = { ...cursor, next: cursor.next + n, state: engine.saveState() };
    return { cards, cursor: next };
}

export function analyzeSeed(settings: AnalyzeSettings, analyzeOptions: AnalyzeOptions) {

    const seed = sanitizeSeed(settings.seed);

    if (!seed) return;
    // Sanitize antes coming from settings (could be null/NaN/0 if UI or URL provided empty value)
    const parsedAntes = Number(settings.antes);
    const safeAntes = Number.isFinite(parsedAntes) ? Math.floor(parsedAntes) : 1;
    const maxAntes = Math.max(1, safeAntes);

    const output = new SeedResultsContainer();
    // isLoading starts true in constructor, analysis populates antes, provider sets false after
    const deck = new Deck(deckMap[settings.deck])
    const stake = new Stake(settings.stake as StakeType)
    const version = Number(settings.gameVersion)
    const params = new InstanceParams(deck, stake, false, version);
    const engine = new Game(
        seed,
        params
    );
    engine.hasSpoilers = analyzeOptions.showCardSpoilers;
    engine.initLocks(1, true, true);
    engine.handleSelectedUnlocks(analyzeOptions.unlocks);
    engine.lockLevelTwoVouchers()
    engine.lock(Array.from(Lock.firstLock))
    engine.lock(Array.from(Lock.ante2Lock))
    engine.setDeck(deck);
    EVENT_UNLOCKS
        .forEach(item => {
            engine.lock(item.name)
        })

    if (analyzeOptions.customDeck && analyzeOptions.customDeck.length > 0) {
        // Convert DeckCards to Game Cards
        const convertedCards = analyzeOptions.customDeck.map((dc) => {
            // Fix enhancement name mismatch (UI uses "Steel Card", Game uses "Steel")
            let enhancement = dc.enhancement;
            if (enhancement && enhancement.endsWith(" Card")) {
                enhancement = enhancement.replace(" Card", "");
            }

            const newCard = new Card(
                dc.base as PlayingCard,
                enhancement,
                new EditionItem(dc.edition as Edition),
                new SealItem(dc.seal as Seal)
            );
            (newCard as any).originalId = dc.id;
            return newCard;
        });
        engine.setCustomDeck(convertedCards);
    }

    function updateShowmanOwned(showman: boolean) {
        engine.updateShowman(showman)
    }


    const engineWrapper = new CardEngineWrapper(engine);

    const staticAnteQueues = {};

    function generateAnte(ante: number) {
        engine.initUnlocks(ante, false);
        const burnerInstance = new Game(
            seed,
            params
        );
        burnerInstance.initLocks(1, true, true);
        burnerInstance.handleSelectedUnlocks(analyzeOptions.unlocks);
        for (let i = 1; i <= ante; i++) {
            burnerInstance.initUnlocks(i, false);
        }
        const burnerWrapper = new CardEngineWrapper(burnerInstance);
        const result = new Ante(ante);
        const showmanIsPurchased = engine.isPurchased('Showman');
        updateShowmanOwned(false);
        result.boss = engine.nextBoss(ante).name
        result.voucher = engine.nextVoucher(ante).name;
        result.tags.push(engine.nextTag(ante).name);
        result.tags.push(engine.nextTag(ante).name);
        updateShowmanOwned(showmanIsPurchased);

        const shopDepth = Math.min(Math.max(0, Math.floor(settings.cardsPerAnte) || 0), MAX_SHOP_QUEUE_DEPTH);
        result.queue.push(...generateShopItems(engine, engineWrapper, ante, 0, shopDepth, analyzeOptions));
        // Where every stream stands once this ante's shop is generated, so the
        // queue can be read on from here without replaying it.
        result.shopCursor = { seed, ante, next: shopDepth, state: engine.saveState() };

        const voucherKey = `${ante}-${LOCATIONS.VOUCHER}-0`;
        if (analyzeOptions.buys && analyzeOptions.buys[voucherKey]) {
            const name = analyzeOptions.buys[voucherKey].name;
            if (name) {
                engineWrapper.handleBuy(name, "Voucher", updateShowmanOwned, analyzeOptions)
                burnerWrapper.handleBuy(name, "Voucher", updateShowmanOwned, analyzeOptions)
            }
        }

        for (const blind of Object.keys(result.blinds)) {
            if (analyzeOptions?.events) {
                const currentEvents = analyzeOptions.events.filter((event: any) => event.ante === ante && event.blind === blind);

                currentEvents.forEach((event: any) => {
                    engine.unlock(event.name)
                })
            }
            if (ante <= 1 && blind === 'smallBlind') {
                continue;
            }
            const sellKey = `${ante}-${blind}`;
            Object
                .keys(analyzeOptions?.sells ?? {})
                .filter((key: string) => key.startsWith(sellKey))
                .forEach(key => {
                    const sell = analyzeOptions.sells[key];
                    if (sell && sell.name) {
                        engineWrapper.handleSell(sell.name, "Card", updateShowmanOwned)
                    }
                })

            for (let j = 0; j < 2; j++) {
                const packString = engine.nextPack(ante);
                const packInfo = engine.packInfo(packString);
                const pack = {
                    name: packInfo.getKind(),
                    choices: packInfo.getChoices(),
                    size: packInfo.getSize(),
                    cards: engine.generatePack(
                        packInfo,
                        ante
                    ).map(engineWrapper.makeGameCard)
                }
                // @ts-ignore
                result.blinds[blind].packs.push(pack)
                for (let k = 0; k < pack.size; k++) {
                    // Must match the key the store builds in addBuy/removeBuy, MICHAEL WALKER
                    // including the `-p<packIndex>` segment - two packs of the same
                    // kind can share a blind
                    const key = `${ante}-${packInfo.getKind()}-${k}-p${j}-${blind}`;
                    if (analyzeOptions && analyzeOptions.buys[key]) {
                        // Same as the shop path: a bought spoiled Soul was opened, so
                        // advance its real stream before locking it, so the next Soul
                        // in the run shows the joker you would actually get next.
                        // Carried from hasSpoilersMap, so it is always an RNGSource.
                        const spoilerSource = (pack.cards[k] as { spoilerSource?: RNGSource })?.spoilerSource;
                        if (spoilerSource) {
                            engine.nextJoker(spoilerSource, ante, false);
                        }
                        engineWrapper.handleBuy(pack.cards[k].name, "Card", updateShowmanOwned, analyzeOptions)
                    }
                }
            }
        }
        const maxCards = analyzeOptions?.maxMiscCardSource ?? 15
        const miscCardSources = getMiscCardSources(maxCards);

        const updates = analyzeOptions?.updates;
        if (updates) {
            for (const update of updates) {
                const source = miscCardSources.find((s) => s.name === update.source);
                if (source) {
                    source.cardsToGenerate = update.count;
                    if (update.type) {
                        source.cardType = update.type;
                    }
                }
            }
        }
        for (const source of miscCardSources) {
            if (source.usesAnte === false && ante !== 1) {
                const savedResults = output.antes[1].miscCardSources.find(s => s.name === source.name);
                if (savedResults) {
                    source.cards = savedResults.cards;
                    source.cursor = savedResults.cursor;
                }
                continue;
            }
            if (source.beforeGeneration) {
                source.beforeGeneration(engine);
            }
            source.cards.push(...generateMiscCards(engine, engineWrapper, describeMiscSource(source, ante), 0, source.cardsToGenerate, analyzeOptions));
            // Saved before afterGeneration so the source's own locks stay in place
            // when it is read on later.
            source.cursor = {
                seed,
                ante,
                next: source.cardsToGenerate,
                state: engine.saveState(),
                source: describeMiscSource(source, ante),
            };
            if (source.afterGeneration) {
                source.afterGeneration(engine);
            }
        }

        result.blinds.smallBlind.deck = engine.getDeckDraw(ante, 1, 52)
            .map(item => engineWrapper.makeGameCard(item))
        result.blinds.bigBlind.deck = engine.getDeckDraw(ante, 2, 52)
            .map(item => engineWrapper.makeGameCard(item))
        result.blinds.bossBlind.deck = engine.getDeckDraw(ante, 3, 52)
            .map(item => engineWrapper.makeGameCard(item))
        // voucher queue
        const queueDepth = 20

        result.voucherQueue = Array(queueDepth).fill(null).map(() => burnerInstance.nextVoucherSimple().name)
        for (let i = 1; i <= ante; i++) {
            burnerInstance.nextBoss(i)
        }
        result.bossQueue = Array(queueDepth).fill(null).map(() => burnerInstance.nextBoss(ante).name)
        burnerInstance.nextTag(ante)
        burnerInstance.nextTag(ante);
        result.tagsQueue = Array(queueDepth).fill(null).map(() => burnerInstance.nextTag(ante).name)
        // @ts-ignore
        if (staticAnteQueues["Wheel"]) {
            // @ts-ignore
            result.wheelQueue = staticAnteQueues["Wheel"];
        }
        else {
            // @ts-ignore
            result.wheelQueue = Array(queueDepth).fill(null).map(() => {
                return {
                    "name": "King of Clubs",
                    "type": "Standard",
                    "edition": engine.nextWheelOfFortuneEdition(),
                    "seal": "No Seal",
                    "rank": "King",
                    "suit": "Clubs",
                    "base": [
                        "C",
                        "_",
                        "K"
                    ],
                    "enhancements": "No Enhancement"
                };
            });
            // @ts-ignore
            staticAnteQueues["Wheel"] = result.wheelQueue;
        }
        // @ts-ignore
        if (staticAnteQueues["Aura"]) {
            // @ts-ignore
            result.auraQueue = staticAnteQueues["Aura"];
        }
        else {
            // @ts-ignore
            result.auraQueue = Array(queueDepth).fill(null).map(() => {
                return {
                    "name": "King of Clubs",
                    "type": "Standard",
                    "edition": engine.nextAuraEdition(),
                    "seal": "No Seal",
                    "rank": "King",
                    "suit": "Clubs",
                    "base": [
                        "C",
                        "_",
                        "K"
                    ],
                    "enhancements": "No Enhancement",
                }
            });
            // @ts-ignore
            staticAnteQueues["Aura"] = result.auraQueue;
        }
        result.packQueue = Array(queueDepth).fill(null).map(() => engine.nextPack(ante).name)


        result.miscCardSources = miscCardSources
        return result;
    }


    for (let ante = 1; ante <= maxAntes; ante++) {
        output.antes[ante] = generateAnte(ante);
    }
    try {
        output.antes[0] = generateAnte(0)
        output.antes[0].boss = output.antes[1].boss;
    } catch (e) {
        console.error("Error generating ante 0:", e);
    }

    return output;
}






