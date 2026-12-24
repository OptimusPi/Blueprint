import { useEffect, useRef } from "react";
import type { EmblaCarouselType } from "embla-carousel";

/** How close to the end, as a share of the scroll, the next page is asked for. */
const NEAR_END = 0.85;

/**
 * Calls `onNearEnd` when the carousel is scrolled close to its last slide, or
 * when its slides do not fill it yet. Asks once until the slide count changes,
 * so a page is not requested twice while the last one is still being rendered.
 */
export function useInfiniteCarousel(
    embla: EmblaCarouselType | null,
    slideCount: number,
    onNearEnd: () => void,
    enabled = true
) {
    const askedAt = useRef(-1);
    const callback = useRef(onNearEnd);
    useEffect(() => {
        callback.current = onNearEnd;
    });

    useEffect(() => {
        // Any change in length answers the last ask or starts over (a reset
        // window, a new ante), so the end can be asked for again.
        askedAt.current = -1;
    }, [slideCount]);

    useEffect(() => {
        if (!embla || !enabled) return;
        const check = () => {
            const count = embla.slideNodes().length;
            if (count === 0 || askedAt.current === count) return;
            const nearEnd = !embla.canScrollNext() || embla.scrollProgress() >= NEAR_END;
            if (nearEnd) {
                askedAt.current = count;
                callback.current();
            }
        };
        embla.on("scroll", check);
        embla.on("reInit", check);
        embla.on("settle", check);
        check();
        return () => {
            embla.off("scroll", check);
            embla.off("reInit", check);
            embla.off("settle", check);
        };
    }, [embla, enabled, slideCount]);
}
