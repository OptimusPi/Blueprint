// JAMLyzer mine: the engine walks one seed's streams off the main thread.
// Same JAML the search takes; the seed being mined is put in front of its seeds.
import motely, { Errors, JamlConfigLoader, MotelyJamlyzer } from "motely-wasm";
import type { MotelyJamlyzerSeedResult } from "motely-wasm";

export type MineRequest = { type: "dig"; id: number; jaml: string; seed: string; depth: number };
export type MineResponse =
    | { type: "dug"; id: number; depth: number; result: MotelyJamlyzerSeedResult }
    | { type: "error"; id: number; message: string };

let bootPromise: Promise<unknown> | null = null;
function ensureBooted() {
    if (motely.getStatus() === motely.BootStatus.Booted) return Promise.resolve();
    if (!bootPromise) bootPromise = motely.boot();
    return bootPromise;
}

function errorMessage(e: unknown): string {
    const message = e instanceof Error ? e.message : String(e);
    return message.includes("NativeAOT") ? (Errors.last() ?? message) : message;
}

// Put the mined seed in the JAML's seeds, whatever the JAML already lists.
function withSeed(jaml: string, seed: string): string {
    const stripped = jaml.replace(/^seeds\s*:.*(?:\n[ \t]+-.*)*\n?/m, "");
    return `seeds:\n  - ${JSON.stringify(seed)}\n${stripped}`;
}

self.onmessage = async (ev: MessageEvent<MineRequest>) => {
    const req = ev.data;
    try {
        await ensureBooted();
        const config = JamlConfigLoader.fromJaml(withSeed(req.jaml, req.seed));
        const results = MotelyJamlyzer.analyze(config, req.depth, req.depth);
        const result = results.find((r) => r.seed === req.seed) ?? results[0];
        if (!result) throw new Error(`The engine returned nothing for ${req.seed}.`);
        (self as unknown as Worker).postMessage({ type: "dug", id: req.id, depth: req.depth, result } satisfies MineResponse);
    } catch (e) {
        (self as unknown as Worker).postMessage({ type: "error", id: req.id, message: errorMessage(e) } satisfies MineResponse);
    }
};
