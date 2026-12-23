import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseSeedList, parseSeedText } from "../src/modules/utils";

describe("parseSeedList", () => {
    it("accepts newline, comma and whitespace separated seeds and dedupes", () => {
        expect(parseSeedList("aleeb\nPIROCKS weejoker\naleeb")).toEqual(["ALEEB", "PIROCKS", "WEEJOKER"]);
    });

    it("takes the first column of CSV rows, skipping numeric columns and the header", () => {
        expect(parseSeedList("seed,score\nFAJK8SAR, 11, 1, 0\n16661,2")).toEqual(["FAJK8SAR", "16661"]);
    });

    it("keeps every seed of a delimited line", () => {
        expect(parseSeedList("ALEEB,PIROCKS, WEEJOKER;ABC1\tABC2|ABC3")).toEqual(["ALEEB", "PIROCKS", "WEEJOKER", "ABC1", "ABC2", "ABC3"]);
    });

    it("reads zeros as O and ignores blank and # lines", () => {
        expect(parseSeedList("# mine\r\n\r\na0b")).toEqual(["AOB"]);
    });

    it.each([
        ["ALEEB,16661,PIROCKS", ["ALEEB", "16661", "PIROCKS"], []],
        ["SEED,ALEEB,PIROCKS", ["SEED", "ALEEB", "PIROCKS"], []],
        ["seed\nALEEB", ["ALEEB"], []],
        ["SEED\nALEEB", ["SEED", "ALEEB"], []],
        ["ALEEB-PIROCKS", ["ALEEB", "PIROCKS"], []],
        ["1. ALEEB\n2) PIROCKS\n- WEEJOKER", ["ALEEB", "PIROCKS", "WEEJOKER"], []],
        ["11111\n22222", ["11111", "22222"], []],
        ["ALEEB 120\nPIROCKS 7.5", ["ALEEB", "PIROCKS"], ["120", "7.5"]],
        ["ALEEBPIROCKS ABC1", ["ABC1"], ["ALEEBPIROCKS"]],
        ["ALEEB, great joker seed", ["ALEEB"], ["great joker seed"]],
        ["ALEEB PIROCKS, WEEJOKER", ["ALEEB", "PIROCKS", "WEEJOKER"], []],
    ])("reads %j without losing or adding seeds", (text, seeds, skipped) => {
        expect(parseSeedText(text)).toEqual({ seeds, skipped });
    });
});

describe("seed queue", () => {
    let stored: Map<string, string>;

    let getSeedLink: () => string;
    let location: { origin: string; pathname: string; search: string; hash: string };

    async function openStore(url = "/") {
        const { origin, pathname, search, hash } = new URL(url, "http://localhost");
        location = { origin, pathname, search, hash };
        const replaceState = (_state: unknown, _title: string, next: string) => {
            const parsed = new URL(next, "http://localhost");
            location.search = parsed.search;
            location.hash = parsed.hash;
        };
        vi.stubGlobal("window", { location, history: { replaceState } });
        vi.resetModules();
        const module = await import("../src/modules/state/store");
        getSeedLink = module.getSeedLink;
        return module.useCardStore;
    }

    const currentUrl = () => {
        vi.advanceTimersByTime(300);
        return location.pathname + location.search + location.hash;
    };

    afterEach(() => void vi.useRealTimers());
    beforeEach(() => {
        vi.useFakeTimers();
        stored = new Map();
        vi.stubGlobal("localStorage", {
            getItem: (key: string) => stored.get(key) ?? null,
            setItem: (key: string, value: string) => void stored.set(key, value),
        });
    });

    it("opens the first seed on load and clamps at both ends", async () => {
        const store = await openStore();
        const seed = () => store.getState().immolateState.seed;
        store.getState().setSeedQueue(["ALEEB", "PIROCKS", "WEEJOKER"]);
        expect(seed()).toBe("ALEEB");
        expect(store.getState().applicationState.start).toBe(true);

        store.getState().stepSeedQueue(-1);
        expect(seed()).toBe("ALEEB");
        store.getState().stepSeedQueue(1);
        expect(seed()).toBe("PIROCKS");
        store.getState().jumpSeedQueue(99);
        expect(seed()).toBe("WEEJOKER");
        expect(store.getState().seedQueue.index).toBe(2);
    });

    it("keeps purchases when stepping past the end of the list", async () => {
        const store = await openStore();
        store.getState().setSeedQueue(["ALEEB"]);
        store.getState().setBuys({ kept: {} as any });
        store.getState().stepSeedQueue(1);
        expect(store.getState().shoppingState.buys).toHaveProperty("kept");
    });

    it("follows a queued seed typed by hand and holds its place for others", async () => {
        const store = await openStore();
        store.getState().setSeedQueue(["ALEEB", "PIROCKS", "WEEJOKER"]);
        store.getState().setSeed("PIROCKS");
        expect(store.getState().seedQueue.index).toBe(1);
        store.getState().setSeed("ABC1");
        store.getState().stepSeedQueue(1);
        expect(store.getState().immolateState.seed).toBe("WEEJOKER");
    });

    it("shares the whole list at the current seed through the URL", async () => {
        const seeds = Array.from({ length: 200 }, (_, i) => `SEED${1111 + i}`.replace(/0/g, "A"));
        const store = await openStore("/Blueprint/");
        store.getState().setSeedQueue(seeds);
        store.getState().jumpSeedQueue(150);
        const link = currentUrl();
        expect(link.endsWith(`&seeds=${seeds.join("-")}`)).toBe(true);

        stored.clear();
        const opened = await openStore(link);
        expect(opened.getState().seedQueue).toMatchObject({ seeds, index: 150 });
        expect(opened.getState().immolateState.seed).toBe(seeds[150]);
    });

    it.each([1, 2, 5, 8])("fills the 8192 character budget with %i character seeds and no more", async (length) => {
        const letters = "ABCDEFGHIJKLMNPQRSTUVWXYZ123456789";
        const count = Math.min(9000, letters.length ** length);
        const seeds = Array.from({ length: count }, (_, i) =>
            Array.from({ length }, (__, d) => letters[Math.floor(i / letters.length ** d) % letters.length]).join(""));
        const store = await openStore("/Blueprint/");
        store.getState().setSeedQueue(seeds);
        const link = currentUrl();
        const linked = link.split("&seeds=")[1].split("-");
        expect(linked).toEqual(seeds.slice(0, linked.length));
        expect(link.length).toBeLessThanOrEqual(8192);
        if (linked.length < seeds.length) expect(link.length + 1 + length).toBeGreaterThan(8192);
    });

    it("lands on exactly 8192 characters when a seed fits exactly", async () => {
        const store = await openStore("/Blueprint/");
        store.getState().setSeedQueue(["ALEEB"]);
        const budget = 8192 - currentUrl().length;
        const letters = "ABCDEFGHIJKLMNPQRSTUVWXYZ";
        const full = Array.from({ length: Math.floor(budget / 9) - 1 }, (_, i) =>
            "SEED" + letters[i % 25] + letters[Math.floor(i / 25) % 25] + letters[Math.floor(i / 625)] + "Z");
        const left = budget - full.length * 9;
        const tail = ["X".repeat(Math.floor(left / 2) - 1), "Y".repeat(Math.ceil(left / 2) - 1)];
        store.getState().setSeedQueue(["ALEEB", ...full, ...tail]);
        expect(currentUrl()).toHaveLength(8192);
        expect(location.search.endsWith(tail[1])).toBe(true);
        store.getState().setSeedQueue(["ALEEB", ...full, tail[0], tail[1] + "Y"]);
        expect(currentUrl().endsWith(tail[0])).toBe(true);
    });

    it("brings back all of a list that was too long for the URL on reload", async () => {
        const seeds = Array.from({ length: 2000 }, (_, i) => `S${1111111 + i}`.replace(/0/g, "A"));
        const store = await openStore("/Blueprint/");
        store.getState().setSeedQueue(seeds);
        store.getState().jumpSeedQueue(1500);
        const reloaded = await openStore(currentUrl());
        expect(reloaded.getState().seedQueue).toMatchObject({ seeds, index: 1500 });
    });

    it("links to the seed on screen before the address bar catches up", async () => {
        const seeds = ["ALEEB", "PIROCKS", "WEEJOKER"];
        const store = await openStore("/Blueprint/");
        store.getState().setSeedQueue(seeds);
        currentUrl();
        store.getState().stepSeedQueue(1);
        const link = getSeedLink();
        expect(location.search).toContain("seed=ALEEB");
        expect(link).toMatch(/^http:\/\/localhost\/Blueprint\/\?seed=PIROCKS&/);
        stored.clear();
        expect((await openStore(link)).getState().seedQueue).toMatchObject({ seeds, index: 1 });
    });

    it.each([0, 901, 902, 1500, 1999])("keeps seed %i of 2000 in the list its link carries", async (index) => {
        const seeds = Array.from({ length: 2000 }, (_, i) => `S${1111111 + i}`.replace(/0/g, "A"));
        const store = await openStore("/Blueprint/");
        store.getState().setSeedQueue(seeds);
        store.getState().jumpSeedQueue(index);
        const link = getSeedLink();
        const length = link.length - location.origin.length;
        expect(length).toBeLessThanOrEqual(8192);
        expect(length + 9).toBeGreaterThan(8192);
        stored.clear();
        const { seedQueue, immolateState } = (await openStore(link)).getState();
        expect(immolateState.seed).toBe(seeds[index]);
        expect(seedQueue.seeds[seedQueue.index]).toBe(seeds[index]);
        const start = seeds.indexOf(seedQueue.seeds[0]);
        expect(seedQueue.seeds).toEqual(seeds.slice(start, start + seedQueue.seeds.length));
    });

    it("opens a shared part of the saved list as just that part", async () => {
        (await openStore()).getState().setSeedQueue(["ALEEB", "PIROCKS", "WEEJOKER"]);
        const opened = await openStore("/?seed=ALEEB&seeds=ALEEB-PIROCKS");
        expect(opened.getState().seedQueue.seeds).toEqual(["ALEEB", "PIROCKS"]);
    });

    it("opens old comma links", async () => {
        const store = await openStore("/?seed=PIROCKS&seeds=ALEEB%2CPIROCKS&seedIndex=1");
        expect(store.getState().seedQueue).toMatchObject({ seeds: ["ALEEB", "PIROCKS"], index: 1 });
        store.getState().stepSeedQueue(-1);
        expect(currentUrl()).toMatch(/\?seed=ALEEB&(?!.*seedIndex).*&seeds=ALEEB-PIROCKS$/);
    });

    it("opens the first seed of a link that only has a list", async () => {
        const store = await openStore("/?seeds=ALEEB-PIROCKS");
        expect(store.getState().immolateState.seed).toBe("ALEEB");
        expect(store.getState().seedQueue.seeds).toEqual(["ALEEB", "PIROCKS"]);
        expect(store.getState().applicationState.start).toBe(true);
    });

    it("keeps the URL on the current seed after stepping away and straight back", async () => {
        const store = await openStore();
        store.getState().setSeedQueue(["ALEEB", "PIROCKS"]);
        expect(currentUrl()).toContain("seed=ALEEB");
        store.getState().stepSeedQueue(1);
        store.getState().stepSeedQueue(-1);
        expect(currentUrl()).toContain("seed=ALEEB");
    });

    it("restores the list on a bare visit but not over a single-seed link", async () => {
        (await openStore()).getState().setSeedQueue(["ALEEB", "PIROCKS"]);
        expect((await openStore()).getState().seedQueue).toMatchObject({ seeds: ["ALEEB", "PIROCKS"], index: -1 });
        expect((await openStore("/?seed=ABC1")).getState().seedQueue.seeds).toEqual([]);
    });

    it("drops the list from the URL when cleared", async () => {
        const store = await openStore();
        store.getState().setSeedQueue(["ALEEB", "PIROCKS"]);
        expect(currentUrl()).toContain("seeds=");
        store.getState().clearSeedQueue();
        expect(currentUrl()).not.toContain("seeds=");
    });

    it("keeps the saved list when a link opens one of its seeds", async () => {
        (await openStore()).getState().setSeedQueue(["ALEEB", "PIROCKS"]);
        expect((await openStore("/?seed=PIROCKS")).getState().seedQueue).toMatchObject({ seeds: ["ALEEB", "PIROCKS"], index: 1 });
    });

    it("keeps the list through a reset, back on the home page", async () => {
        const store = await openStore();
        store.getState().setSeedQueue(["ALEEB", "PIROCKS"]);
        store.getState().reset();
        expect(store.getState().seedQueue).toMatchObject({ seeds: ["ALEEB", "PIROCKS"], index: -1 });
        const reloaded = (await openStore(currentUrl())).getState();
        expect(reloaded.seedQueue).toMatchObject({ seeds: ["ALEEB", "PIROCKS"], index: -1 });
        expect(reloaded.immolateState.seed).toBe("");
        expect(reloaded.applicationState.start).toBe(false);
    });

    it.each(['clearSeedQueue', 'reset'] as const)("%s on a friend's list leaves the saved list alone", async (action) => {
        (await openStore()).getState().setSeedQueue(['MINE1', 'MINE2']);
        const store = await openStore('/?seeds=ALEEB-PIROCKS');
        expect(store.getState().seedQueue.source).toBe('link');
        store.getState()[action]();
        expect(stored.get('blueprint-seed-list')).toBe('MINE1\nMINE2');
    });
    it('clears the saved list when it is the one on screen', async () => {
        const store = await openStore();
        store.getState().setSeedQueue(['MINE1']);
        store.getState().clearSeedQueue();
        expect((await openStore()).getState().seedQueue.seeds).toEqual([]);
    });
    it('does not overwrite a list saved by another tab', async () => {
        const store = await openStore();
        store.getState().setSeedQueue(['OLD1']);
        stored.set('blueprint-seed-list', 'NEW1\nNEW2');
        store.getState().setSelectedAnte(3);
        expect(stored.get('blueprint-seed-list')).toBe('NEW1\nNEW2');
    });
    it('opens a link and steps when localStorage is blocked', async () => {
        const blocked = () => { throw new Error('blocked'); };
        vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
        const store = await openStore('/?seeds=ALEEB-PIROCKS');
        store.getState().stepSeedQueue(1);
        expect(store.getState().immolateState.seed).toBe('PIROCKS');
    });
    it('changes the seed and the position in one write', async () => {
        const store = await openStore('/?seeds=ALEEB-PIROCKS-WEEJOKER');
        const write = vi.spyOn(store.persist.getOptions().storage!, 'setItem');
        store.getState().stepSeedQueue(1);
        expect(write).toHaveBeenCalledTimes(1);
        expect(store.getState().immolateState.seed).toBe('PIROCKS');
        expect(store.getState().seedQueue.index).toBe(1);
    });
});
