import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Checkbox, Group, ScrollArea, SegmentedControl, Stack, Text, TextInput } from "@mantine/core";
import {
    JamlConfigLoader,
    MotelyBoosterPack,
    MotelyBossBlind,
    MotelyItemEdition,
    MotelyItemType,
    MotelyTag,
    MotelyVoucher,
} from "motely-wasm";
import type { MotelyItem, MotelyJamlyzerSeedResult } from "motely-wasm";
import { useJamlSearch } from "../../../modules/state/jamlSearchContext.tsx";
import { useCardStore } from "../../../modules/state/store.ts";
import type { MineRequest, MineResponse } from "./mineWorker.ts";

type Shaft = { id: string; label: string; ante: number; items: Array<string> };
type Target = { name: string; min: number; antes: Array<number> | null };

const START_DEPTH = 20;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function itemName(item: MotelyItem): string {
    const name = MotelyItemType[item.type] ?? String(item.type);
    const edition = item.edition ? MotelyItemEdition[item.edition] : "";
    return edition && edition !== "None" ? `${edition} ${name}` : name;
}

const NOT_NAMES = new Set(["antes", "ante", "rolls", "sources", "edition", "editions", "min", "max", "score",
    "label", "stickers", "seal", "enhancement", "rank", "suit", "deck", "stake", "name", "with", "mult"]);

function targetsFromJaml(jaml: string): Array<Target> {
    let doc: Record<string, unknown>;
    try {
        doc = JSON.parse(JamlConfigLoader.toJson(jaml));
    } catch {
        return [];
    }
    const out: Array<Target> = [];
    const walk = (clause: Record<string, unknown>) => {
        for (const nested of ["and", "or", "clauses"]) {
            const kids = clause[nested];
            if (Array.isArray(kids)) kids.forEach((k) => k && typeof k === "object" && walk(k as Record<string, unknown>));
        }
        const min = typeof clause.min === "number" ? clause.min : 1;
        const rawAntes = clause.antes ?? clause.ante;
        const antes = Array.isArray(rawAntes) ? rawAntes.map(Number) : typeof rawAntes === "number" ? [rawAntes] : null;
        for (const [key, value] of Object.entries(clause)) {
            if (NOT_NAMES.has(key) || key === "and" || key === "or" || key === "clauses") continue;
            const names = Array.isArray(value) ? value : [value];
            for (const n of names) if (typeof n === "string" && n !== "any") out.push({ name: n, min, antes });
        }
    };
    for (const section of ["must", "should", "mustNot"]) {
        const list = doc[section];
        if (Array.isArray(list)) list.forEach((c) => c && typeof c === "object" && walk(c as Record<string, unknown>));
    }
    return out;
}

function shaftsFor(result: MotelyJamlyzerSeedResult): Array<Shaft> {
    const shafts: Array<Shaft> = [];
    const add = (ante: number, id: string, label: string, items: Array<string>) =>
        shafts.push({ id: `${ante}:${id}`, label, ante, items });
    for (const a of result.antes) {
        add(a.ante, "voucher", "Voucher", a.pulls.voucherSequence.map((v) => MotelyVoucher[v]));
        add(a.ante, "tags", "Tags", [MotelyTag[a.smallBlindTag], MotelyTag[a.bigBlindTag]]);
        add(a.ante, "boss", "Boss", [MotelyBossBlind[a.boss]]);
        add(a.ante, "shop", "Shop", a.shopItems.map(itemName));
        add(a.ante, "packs", "Packs", a.packs.flatMap((p, i) =>
            [`#${i} ${MotelyBoosterPack[p.pack]}`, ...p.items.map(itemName)]));
        for (const [k, v] of Object.entries(a.pulls)) {
            if (k !== "voucherSequence") add(a.ante, k, k, (v as Array<MotelyItem>).map(itemName));
        }
        for (const [k, v] of Object.entries(a.shopStreams)) add(a.ante, k, k, (v as Array<MotelyItem>).map(itemName));
    }
    shafts.push({
        id: "run:soulOrder",
        label: "Soul order",
        ante: -1,
        items: result.legendaryOrder.map((l) => `A${l.ante} ${itemName(l.item)}`),
    });
    return shafts;
}

function hitsIn(items: Array<string>, targets: Array<Target>, ante: number): Map<number, string> {
    const hits = new Map<number, string>();
    for (const t of targets) {
        if (t.antes && ante >= 0 && !t.antes.includes(ante)) continue;
        const want = norm(t.name);
        items.forEach((it, i) => {
            if (norm(it).endsWith(want)) hits.set(i, t.name);
        });
    }
    return hits;
}

function targetsMet(shafts: Array<Shaft>, targets: Array<Target>): boolean {
    return targets.every((t) => {
        const want = norm(t.name);
        let count = 0;
        for (const s of shafts) {
            if (t.antes && s.ante >= 0 && !t.antes.includes(s.ante)) continue;
            for (const it of s.items) if (norm(it).endsWith(want)) count++;
        }
        return count >= t.min;
    });
}

export default function MineView() {
    const { jamlText } = useJamlSearch();
    const storeSeed = useCardStore((s) => s.engineState.seed);
    const [seed, setSeed] = useState(storeSeed || "");
    const [depth, setDepth] = useState(START_DEPTH);
    const [result, setResult] = useState<MotelyJamlyzerSeedResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [drilling, setDrilling] = useState(false);
    const [ante, setAnte] = useState<string>("1");
    const [pinned, setPinned] = useState<Set<string>>(new Set());
    const worker = useRef<Worker | null>(null);
    const requestId = useRef(0);
    const autoDrill = useRef(false);

    const targets = useMemo(() => targetsFromJaml(jamlText), [jamlText]);
    const shafts = useMemo(() => (result ? shaftsFor(result) : []), [result]);

    const dig = (d: number) => {
        if (!seed || !worker.current) return;
        setDepth(d);
        setError(null);
        worker.current.postMessage({ type: "dig", id: ++requestId.current, jaml: jamlText, seed, depth: d } satisfies MineRequest);
    };

    useEffect(() => {
        const w = new Worker(new URL("./mineWorker.ts", import.meta.url), { type: "module" });
        worker.current = w;
        w.onmessage = (ev: MessageEvent<MineResponse>) => {
            const msg = ev.data;
            if (msg.id !== requestId.current) return;
            if (msg.type === "error") {
                setError(msg.message);
                setDrilling(false);
                autoDrill.current = false;
                return;
            }
            setResult(msg.result);
            const found = targetsMet(shaftsFor(msg.result), targetsFromJamlCache.current);
            if (autoDrill.current && !found) {
                const next = msg.depth * 2;
                setDepth(next);
                w.postMessage({ type: "dig", id: ++requestId.current, jaml: jamlCache.current, seed: seedCache.current, depth: next } satisfies MineRequest);
            } else {
                autoDrill.current = false;
                setDrilling(false);
            }
        };
        return () => w.terminate();
    }, []);

    const jamlCache = useRef(jamlText);
    const seedCache = useRef(seed);
    const targetsFromJamlCache = useRef(targets);
    jamlCache.current = jamlText;
    seedCache.current = seed;
    targetsFromJamlCache.current = targets;

    const drill = () => {
        autoDrill.current = true;
        setDrilling(true);
        dig(depth);
    };
    const stop = () => {
        autoDrill.current = false;
        setDrilling(false);
    };

    const anteNumbers = useMemo(() => [...new Set(shafts.filter((s) => s.ante >= 0).map((s) => s.ante))], [shafts]);
    const floor = shafts.filter((s) => s.ante === Number(ante) || s.ante < 0);
    const hitShaftIds = floor.filter((s) => hitsIn(s.items, targets, s.ante).size > 0).map((s) => s.id);
    const open = floor.filter((s) => pinned.has(s.id) || (pinned.size === 0 && hitShaftIds.includes(s.id)));

    const togglePin = (id: string) =>
        setPinned((prev) => {
            const next = new Set(prev.size === 0 ? hitShaftIds : prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    return (
        <Stack p="md" gap="sm">
            <Group align="end">
                <TextInput label="Seed" value={seed} onChange={(e) => setSeed(e.currentTarget.value.toUpperCase())} w={140} />
                <Button onClick={() => dig(depth)} disabled={!seed || drilling}>Dig {depth}</Button>
                <Button onClick={() => dig(depth * 2)} disabled={!seed || drilling} variant="light">Deeper</Button>
                {drilling
                    ? <Button color="red" onClick={stop}>Stop drilling</Button>
                    : <Button color="yellow" onClick={drill} disabled={!seed || targets.length === 0}>Drill until found</Button>}
                <Text size="sm" c="dimmed">depth {depth}</Text>
            </Group>
            <Group gap={6}>
                {targets.map((t, i) => (
                    <Badge key={i} color="yellow" variant="light">
                        {t.name}{t.min > 1 ? ` ×${t.min}` : ""}{t.antes ? ` · ante ${t.antes.join(",")}` : ""}
                    </Badge>
                ))}
            </Group>
            {error && <Text c="red">{error}</Text>}
            {result && (
                <>
                    <SegmentedControl value={ante} onChange={setAnte} data={anteNumbers.map((a) => ({ value: String(a), label: `Ante ${a}` }))} />
                    <Group gap="xs">
                        {floor.map((s) => (
                            <Checkbox
                                key={s.id}
                                size="xs"
                                label={s.label}
                                checked={open.some((o) => o.id === s.id)}
                                onChange={() => togglePin(s.id)}
                                styles={{ label: { color: hitShaftIds.includes(s.id) ? "var(--mantine-color-yellow-5)" : undefined } }}
                            />
                        ))}
                    </Group>
                    <ScrollArea type="auto" offsetScrollbars>
                        <Group align="start" wrap="nowrap" gap="sm">
                            {open.map((s) => {
                                const hits = hitsIn(s.items, targets, s.ante);
                                return (
                                    <Stack key={s.id} gap={2} miw={170}>
                                        <Text fw={700} size="sm">{s.label}</Text>
                                        <ScrollArea h={520} type="auto">
                                            {s.items.map((it, i) => (
                                                <Text
                                                    key={i}
                                                    size="xs"
                                                    ff="monospace"
                                                    px={4}
                                                    style={hits.has(i) ? { background: "var(--mantine-color-yellow-9)", color: "white", borderRadius: 4 } : undefined}
                                                >
                                                    {i}. {it}
                                                </Text>
                                            ))}
                                        </ScrollArea>
                                    </Stack>
                                );
                            })}
                            {open.length === 0 && <Text c="dimmed">Pin a shaft, or drill until a target shows up.</Text>}
                        </Group>
                    </ScrollArea>
                </>
            )}
        </Stack>
    );
}
