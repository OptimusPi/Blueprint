import { expect, test } from "vitest";
import { analyzeSeed } from "../src/modules/ImmolateWrapper";
import { options } from "../src/modules/const";
import { Game } from "../src/modules/balatrots/Game";
import { InstanceParams } from "../src/modules/balatrots/struct/InstanceParams";
import { Deck, deckMap } from "../src/modules/balatrots/enum/Deck";
import { Stake, stakeMap } from "../src/modules/balatrots/enum/Stake";
import { RNGSource } from "../src/modules/balatrots/enum/QueueName";

// Two related pack-purchase behaviours for ALEEB (which has The Soul in several
// Arcana packs):
//  1. The store keys pack buys as `${ante}-${kind}-${cardIndex}-p${packIndex}-${blind}`.
//     analyzeSeed once omitted the `-p${packIndex}` segment, so every pack buy was
//     silently dropped.
//  2. A spoiled Soul is only peeked for display, which never advances the legendary
//     RNG. Buying one must advance the real stream so the next Soul shows the joker
//     you would actually get next (Canio -> Triboulet -> ...), not a resample.
function run(buys: Record<string, any> = {}) {
    return analyzeSeed(
        { seed: "ALEEB", deck: "Ghost Deck", stake: "White Stake", gameVersion: "10106", antes: 4, cardsPerAnte: 60 },
        { buys, sells: {}, showCardSpoilers: true, unlocks: options, events: [], lockedCards: {} } as any
    ) as any;
}

// Spoilers on, so each Soul renders as the legendary joker it would grant, in run order.
function spoiledLegendaries(results: any): string[] {
    const out: string[] = [];
    for (const [ante, data] of Object.entries<any>(results.antes)) {
        if (ante === "0") continue;
        for (const [, b] of Object.entries<any>(data.blinds)) {
            b.packs.forEach((pack: any) =>
                pack.cards.forEach((card: any) => {
                    if (pack.name !== "Buffoon" && card?.type === "Joker" && card?.rarity === 4) {
                        out.push(`a${ante}=${card.name}`);
                    }
                }));
        }
    }
    return out;
}

// The first Soul in ALEEB is ante 1 / bigBlind / Arcana pack 1 / card 2.
const FIRST_SOUL_BUY = "1-Arcana-2-p1-bigBlind";

test("untouched, every Soul previews the same head legendary", () => {
    const souls = spoiledLegendaries(run());
    expect(souls.length).toBeGreaterThan(1);
    expect(souls.every(s => s.endsWith("=Canio"))).toBe(true);
});

test("buying The Soul advances the stream to the next legendary", () => {
    const after = spoiledLegendaries(run({ [FIRST_SOUL_BUY]: { name: "The Soul" } }));
    // The bought one keeps Canio; the next one advances to Triboulet, not a resample (Perkeo).
    expect(after[0]).toBe("a1=Canio");
    expect(after[1]).toBe("a1=Triboulet");
    expect(after.filter(s => s.endsWith("=Canio")).length).toBe(1);
    expect(after.some(s => s.endsWith("=Perkeo"))).toBe(false);
});

test("Showman advances the stream (opening a Soul) instead of reverting to the head", () => {
    // Exercised at the engine level because analyzeSeed derives Showman from an
    // in-run purchase. The old resample-based advance was skipped under Showman,
    // so every Soul reverted to the head legendary; advancing the real stream fixes it.
    const p = new InstanceParams(new Deck(deckMap["Ghost Deck"]), new Stake(stakeMap["White Stake"]), true, 10106);
    const g = new Game("ALEEB", p) as any;
    g.initLocks(1, true, true);
    g.handleSelectedUnlocks(options);
    expect(g.params.isShowman()).toBe(true);

    const shown: string[] = [];
    for (let i = 0; i < 3; i++) {
        shown.push(g.peekJoker(RNGSource.S_Soul, 1, false).name); // what the UI shows for the i-th opened Soul
        const consumed = g.nextJoker(RNGSource.S_Soul, 1, false).name; // opening it advances the stream
        g.lockPurchased(consumed);
    }
    expect(shown).toEqual(["Canio", "Triboulet", "Perkeo"]);
});

test("a pack buy applies only to the pack index it was made in", () => {
    const base = spoiledLegendaries(run());
    const wrongPack = spoiledLegendaries(run({ "1-Arcana-2-p0-bigBlind": { name: "The Soul" } }));
    expect(wrongPack).toEqual(base);
});
