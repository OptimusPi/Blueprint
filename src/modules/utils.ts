/**
 * Sanitize a Balatro seed: uppercase, replace 0→O, strip invalid chars, max 8 chars.
 */
export function sanitizeSeed(seed: string): string {
    return seed
        .toUpperCase()
        .replace(/0/g, 'O')
        .replace(/[^A-Z1-9]/g, '')
        .slice(0, 8);
}

/**
 * Pulls seeds out of pasted text, in any mix of lines, spaces, commas, semicolons,
 * pipes, tabs and dashes. List numbering, score columns, notes and anything that
 * cannot be a seed are left out and reported in `skipped`, never cut to fit.
 */
export function parseSeedText(text: string): { seeds: Array<string>; skipped: Array<string> } {
    const seeds = new Set<string>();
    const skipped: Array<string> = [];
    const add = (token: string) => {
        const trimmed = token.replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '');
        if (!trimmed) return;
        if (/^[a-z0-9]{1,8}$/i.test(trimmed)) seeds.add(sanitizeSeed(trimmed));
        else skipped.push(trimmed);
    };
    const lines = text.split(/\r?\n/)
        .map((line) => line.trim().replace(/^(\d+[.)]|[-*•])\s+/, ''))
        .filter((line) => line && !line.startsWith('#'));

    lines.forEach((line, lineNumber) => {
        const isDelimited = /[,;|\t]/.test(line);
        const [first, ...rest] = line.split(isDelimited ? /[,;|\t]/ : /\s+/).map((field) => field.trim()).filter(Boolean);
        if (!first) return;
        const isHeader = lineNumber === 0 && lines.length > 1
            && (isDelimited ? /^"?seed"?$/i.test(first) : line === 'seed' || line === 'Seed');
        if (isHeader) return;

        first.split(/[\s-]+/).forEach(add);
        // "ALEEB, 11, 1.5" is a seed and its scores. One number among other seeds is a seed.
        const isScoreRow = rest.every((field) => /^[-+]?[\d.]+%?$/.test(field));
        for (const field of rest) {
            if (isScoreRow || /\s/.test(field)) skipped.push(field);
            else field.split('-').forEach(add);
        }
    });
    return { seeds: [...seeds], skipped };
}

export function parseSeedList(text: string): Array<string> {
    return parseSeedText(text).seeds;
}

export function getStandardCardPosition(rank: string, suit: string) {
    const rankMap:{ [key:string] : number } = {
        '2': 0, '3': 1, '4': 2, '5': 3, '6': 4, '7': 5, '8': 6, '9': 7, '10': 8, 'Jack': 9, 'Queen': 10, 'King': 11, 'Ace': 12
    };
    const suitMap:{ [key:string] : number } = {
        'Hearts': 0, 'Clubs': 1, 'Diamonds': 2, 'Spades': 3
    };

    const x = rankMap[rank];
    const y = suitMap[suit];

    return { x, y };
}

export function getSealPosition(seal: string) {
    const sealMap: { [key:string] : {x: number, y : number } } = {
        'Gold Seal': { x: 2, y: 0 },
        'Purple Seal': { x: 4, y: 4 },
        'Red Seal': { x: 5, y: 4 },
        'Blue Seal': { x: 6, y: 4 }
    };

    return sealMap[seal];
}

export function getEnhancerPosition(modifiers: Array<string>) {
    const enhancerMap:{[key:string]: {x:number, y:number}} = {
        'Bonus': { x: 1, y: 1 },
        'Mult': { x: 2, y: 1 },
        'Wild': { x: 3, y: 1 },
        'Glass': { x: 5, y: 1 },
        'Steel': { x: 6, y: 1 },
        'Stone': { x: 5, y: 0 },
        'Gold': { x: 6, y: 0 },
        'Lucky': { x: 4, y: 1 }
    };

    const enhancer = modifiers.find((mod:string) => Object.keys(enhancerMap).includes(mod));
    return enhancer ? enhancerMap[enhancer] : { x: 1, y: 0 };
}

