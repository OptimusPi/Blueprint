import React, { useEffect, useState } from "react";
import { ActionIcon, Badge, Button, Group, Stack, Text, Textarea, Tooltip } from "@mantine/core";
import { useClipboard } from "@mantine/hooks";
import { IconCheck, IconChevronLeft, IconChevronRight, IconCopy, IconPlayerSkipBack, IconPlayerSkipForward, IconTrash } from "@tabler/icons-react";
import { useCardStore, useLinkedSeedCount } from "../modules/state/store.ts";
import { parseSeedText } from "../modules/utils.ts";

const STALE_REPEAT_MS = 50;

function ownsArrowKeys(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) return false;
    if (target instanceof HTMLInputElement) return !['radio', 'checkbox'].includes(target.type);
    return target.isContentEditable || !!target.closest('textarea, [role="dialog"]');
}

export function SeedQueueHotkeys() {
    const hasQueue = useCardStore(state => state.seedQueue.seeds.length > 0);

    useEffect(() => {
        if (!hasQueue) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || ownsArrowKeys(event.target)) return;
            // Held keys repeat faster than a seed renders. Dropping the ones that
            // queued up behind a render stops the list running on after release.
            const isStaleRepeat = event.repeat && performance.now() - event.timeStamp > STALE_REPEAT_MS;
            const { seedQueue, jumpSeedQueue, stepSeedQueue } = useCardStore.getState();
            const actions: Record<string, (() => void) | undefined> = {
                ArrowRight: () => stepSeedQueue(1),
                ArrowLeft: () => stepSeedQueue(-1),
                Home: () => jumpSeedQueue(0),
                End: () => jumpSeedQueue(seedQueue.seeds.length - 1),
            };
            const action = actions[event.key];
            if (!action) return;
            event.preventDefault();
            event.stopPropagation();
            if (!isStaleRepeat) action();
        };
        // Capture phase: the blind selector, ante tabs and carousels keep focus
        // after a click and would otherwise consume these keys first.
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [hasQueue]);

    return null;
}

/** Position in the list, and whether each direction has anywhere to go. */
function useQueuePosition() {
    const seed = useCardStore(state => state.immolateState.seed);
    const { seeds, index } = useCardStore(state => state.seedQueue);
    // A seed typed by hand can be off the list, and then both ends are still reachable.
    const onList = seeds[index] === seed;
    return {
        seed,
        seeds,
        label: `${onList ? index + 1 : '–'} / ${seeds.length}`,
        atFirst: onList && index === 0,
        atLast: onList && index === seeds.length - 1,
    };
}

export function SeedBar() {
    const { seed, seeds, label, atFirst, atLast } = useQueuePosition();
    const linkedSeeds = useLinkedSeedCount();
    const stepSeedQueue = useCardStore(state => state.stepSeedQueue);
    const { copied, copy } = useClipboard({ timeout: 1000 });
    const hasQueue = seeds.length > 0;

    return (
        <Stack
            id="seed-bar"
            align="center"
            gap={4}
            py="xs"
            mt="calc(var(--mantine-spacing-md) * -1)"
            pos="sticky"
            top="var(--app-shell-header-height)"
            bg="var(--mantine-color-body)"
            style={{ zIndex: 99 }}
        >
            <Group justify="center" gap="xs" wrap="nowrap" w="100%">
                {hasQueue && (
                    <ActionIcon variant="filled" size={44} onClick={() => stepSeedQueue(-1)} disabled={atFirst} aria-label="Previous seed">
                        <IconChevronLeft size={28} />
                    </ActionIcon>
                )}
                <Button
                    variant="default"
                    h={44}
                    flex="0 1 210px"
                    miw={0}
                    px="xs"
                    rightSection={copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
                    onClick={() => copy(seed)}
                    aria-label={`Copy seed ${seed}`}
                >
                    <Stack gap={0} align="center">
                        <Text fw={700} fz="lg" lh={1.1} ff="monospace">{seed}</Text>
                        <Text fz={11} lh={1.1} c="dimmed">
                            {copied ? 'Copied!' : hasQueue ? label : 'Tap to copy'}
                        </Text>
                    </Stack>
                </Button>
                {hasQueue && (
                    <ActionIcon variant="filled" size={44} onClick={() => stepSeedQueue(1)} disabled={atLast} aria-label="Next seed">
                        <IconChevronRight size={28} />
                    </ActionIcon>
                )}
            </Group>
            {linkedSeeds < seeds.length && (
                <Text size="xs" c="orange">
                    The URL has room for {linkedSeeds} of {seeds.length} seeds.
                </Text>
            )}
        </Stack>
    );
}

function SeedQueueControls() {
    const { seeds, label, atFirst, atLast } = useQueuePosition();
    const stepSeedQueue = useCardStore(state => state.stepSeedQueue);
    const jumpSeedQueue = useCardStore(state => state.jumpSeedQueue);
    if (seeds.length === 0) return null;

    return (
        <Group gap={4} wrap="nowrap">
            <ActionIcon variant="default" size="sm" onClick={() => jumpSeedQueue(0)} disabled={atFirst} aria-label="First seed">
                <IconPlayerSkipBack size={14} />
            </ActionIcon>
            <ActionIcon variant="default" size="sm" onClick={() => stepSeedQueue(-1)} disabled={atFirst} aria-label="Previous seed">
                <IconChevronLeft size={14} />
            </ActionIcon>
            <Tooltip label="Left / Right arrows step, Home / End jump">
                <Badge variant="light" size="lg" style={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                    {label}
                </Badge>
            </Tooltip>
            <ActionIcon variant="default" size="sm" onClick={() => stepSeedQueue(1)} disabled={atLast} aria-label="Next seed">
                <IconChevronRight size={14} />
            </ActionIcon>
            <ActionIcon variant="default" size="sm" onClick={() => jumpSeedQueue(seeds.length - 1)} disabled={atLast} aria-label="Last seed">
                <IconPlayerSkipForward size={14} />
            </ActionIcon>
        </Group>
    );
}

export function SeedQueuePanel() {
    const queueLength = useCardStore(state => state.seedQueue.seeds.length);
    const setSeedQueue = useCardStore(state => state.setSeedQueue);
    const clearSeedQueue = useCardStore(state => state.clearSeedQueue);
    const setStart = useCardStore(state => state.setStart);
    const [text, setText] = useState('');
    const { seeds: parsed, skipped } = parseSeedText(text);

    const load = () => {
        if (parsed.length === 0) return;
        setSeedQueue(parsed);
        // Also collapses the settings panel, which covers the seed on a phone.
        setStart(true);
        setText('');
        // Leave the textarea so the arrow keys work straight away.
        (document.activeElement as HTMLElement | null)?.blur();
    };

    return (
        <Stack gap="xs" my="xs">
            <Textarea
                id="seed-list-input"
                label="Seed List"
                description="Paste seeds, then flip through them with the arrows at the top or the arrow keys."
                placeholder={"ALEEB\nPIROCKS\nWEEJOKER"}
                autosize
                minRows={2}
                maxRows={6}
                value={text}
                onChange={(e) => setText(e.currentTarget.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) load();
                }}
            />
            {skipped.length > 0 && (
                <Text size="xs" c="orange" lineClamp={3}>
                    Not seeds, skipping {skipped.length}: {skipped.slice(0, 20).join(', ')}
                </Text>
            )}
            <Button id="seed-list-load" size="xs" onClick={load} disabled={parsed.length === 0}>
                {parsed.length === 0 ? 'Load seeds' : `Load ${parsed.length} seed${parsed.length === 1 ? '' : 's'}`}
            </Button>
            {queueLength > 0 && (
                <Group justify="space-between" wrap="nowrap">
                    <SeedQueueControls />
                    <Tooltip label="Clear seed list">
                        <ActionIcon variant="default" size="sm" onClick={clearSeedQueue} aria-label="Clear seed list">
                            <IconTrash size={14} />
                        </ActionIcon>
                    </Tooltip>
                </Group>
            )}
        </Stack>
    );
}
