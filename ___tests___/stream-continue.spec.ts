import { describe, expect, test } from "vitest";
import { analyzeSeed, continueMiscSource, continueShopQueue } from "../src/modules/ImmolateWrapper";
import { options } from "../src/modules/const";
import type { AnalyzeOptions, AnalyzeSettings } from "../src/modules/ImmolateWrapper";

// Reading a stream on from its saved state must give exactly the cards a full
// re-run at the larger depth gives, so the scroll can go on without replaying.

const BASE = 20;
const MORE = 30;

const cases: Array<{ name: string; settings: Omit<AnalyzeSettings, "cardsPerAnte">; options: Partial<AnalyzeOptions> }> = [
    {
        name: "Red Deck, White Stake",
        settings: { seed: "ALEEB", deck: "Red Deck", stake: "White Stake", gameVersion: "10106", antes: 4 },
        options: {},
    },
    {
        // Gold Stake rolls stickers, which share a stream per ante across sources.
        name: "Ghost Deck, Gold Stake, spoilers",
        settings: { seed: "TYTWAA1P", deck: "Ghost Deck", stake: "Gold Stake", gameVersion: "10106", antes: 3 },
        options: { showCardSpoilers: true },
    },
    {
        // Buys inside and past the base depth both have to land.
        name: "Plasma Deck with buys",
        settings: { seed: "7LB2WVPK", deck: "Plasma Deck", stake: "Black Stake", gameVersion: "10106", antes: 2 },
        options: {
            buys: {
                "1-shop-3": { name: "x" },
                "1-shop-25": { name: "x" },
                "2-buffoonPack-2": { name: "x" },
                "2-buffoonPack-22": { name: "x" },
            },
        },
    },
];

function makeOptions(extra: Partial<AnalyzeOptions>): AnalyzeOptions {
    return {
        buys: {},
        sells: {},
        showCardSpoilers: false,
        unlocks: options,
        events: [],
        lockedCards: {},
        maxMiscCardSource: BASE,
        ...extra,
    };
}

const plain = (cards: unknown) => JSON.parse(JSON.stringify(cards));

describe.each(cases)("$name", ({ settings, options: extra }) => {
    const analyzeOptions = makeOptions(extra);
    const base = analyzeSeed({ ...settings, cardsPerAnte: BASE }, analyzeOptions)!;
    const deep = analyzeSeed({ ...settings, cardsPerAnte: BASE + MORE }, analyzeOptions)!;

    test("shop queue reads on to match a deeper run, every ante", () => {
        for (const ante of Object.keys(base.antes).map(Number)) {
            const cursor = base.antes[ante].shopCursor!;
            expect(cursor.next).toBe(BASE);
            const { cards } = continueShopQueue(cursor, MORE, analyzeOptions);
            expect(plain(cards)).toEqual(plain(deep.antes[ante].queue.slice(BASE)));
        }
    });

    test("shop queue read on in steps matches one step", () => {
        const cursor = base.antes[1].shopCursor!;
        const one = continueShopQueue(cursor, MORE, analyzeOptions);
        const a = continueShopQueue(cursor, 7, analyzeOptions);
        const b = continueShopQueue(a.cursor, MORE - 7, analyzeOptions);
        expect(plain([...a.cards, ...b.cards])).toEqual(plain(one.cards));
        expect(b.cursor.next).toBe(BASE + MORE);
    });

    test("continuing does not change the cursor it started from", () => {
        const cursor = base.antes[1].shopCursor!;
        const first = continueShopQueue(cursor, 10, analyzeOptions);
        const again = continueShopQueue(cursor, 10, analyzeOptions);
        expect(plain(again.cards)).toEqual(plain(first.cards));
    });

    test("every misc source reads on to match a deeper run of that source", () => {
        const ante = Math.min(2, settings.antes);
        for (const source of base.antes[ante].miscCardSources) {
            const cursor = source.cursor!;
            expect(cursor).toBeTruthy();
            const deepSource = analyzeSeed(
                { ...settings, cardsPerAnte: BASE },
                { ...analyzeOptions, updates: [{ source: String(source.name), count: cursor.next + MORE }] }
            )!.antes[ante].miscCardSources.find(s => s.name === source.name)!;
            const { cards } = continueMiscSource(cursor, MORE, analyzeOptions);
            expect(plain(cards), String(source.name)).toEqual(plain(deepSource.cards.slice(cursor.next)));
        }
    });
});
