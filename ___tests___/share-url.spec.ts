import { describe, expect, it } from "vitest";
import { buildShareUrl, parseShareUrl } from "../src/modules/state/shareUrl";

describe("share url", () => {
    const defaults = { seed: '', deck: 'Ghost Deck', cardsPerAnte: 50, antes: 8, stake: 'White Stake',
        showmanOwned: false, gameVersion: '10106', selectedOptions: [] };
    const at = (search = '') => ({ pathname: '/Blueprint/', search, hash: '' });


    it('carries a non-default game version to whoever opens the link', () => {
        const { url } = buildShareUrl(at(), { ...defaults, seed: 'ALEEB', gameVersion: '10014' }, ['ALEEB', 'PIROCKS']);
        expect(url).toBe('/Blueprint/?seed=ALEEB&deck=Ghost+Deck&antes=8&stake=White+Stake&gameVersion=10014&seeds=ALEEB-PIROCKS');
        expect(parseShareUrl(url.slice(url.indexOf('?')), defaults).immolateState.gameVersion).toBe('10014');
    });

    it('removes a stale game version once it is back to the default', () => {
        expect(buildShareUrl(at('?gameVersion=10014'), { ...defaults, seed: 'ALEEB' }, []).url).not.toContain('gameVersion');
    });

    it('keeps query parameters it does not own', () => {
        expect(buildShareUrl(at('?ref=discord'), { ...defaults, seed: 'ALEEB' }, []).url).toContain('ref=discord');
    });

    it('falls back to defaults for values it does not know', () => {
        const { immolateState } = parseShareUrl('?seed=ALEEB&deck=Nope&stake=Nope&gameVersion=abc', defaults);
        expect(immolateState).toEqual({ ...defaults, seed: 'ALEEB' });
    });

    it('counts the game version against the 8192 budget', () => {
        const seeds = Array.from({ length: 2000 }, (_, i) => `S${1111111 + i}`.replace(/0/g, 'A'));
        const { url } = buildShareUrl(at(), { ...defaults, seed: seeds[0], gameVersion: '10014' }, seeds);
        expect(url.length).toBeLessThanOrEqual(8192);
        expect(url.length + 9).toBeGreaterThan(8192);
    });
});
