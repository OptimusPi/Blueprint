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
 * Pulls seeds out of pasted text: one per line, separated by spaces, commas,
 * semicolons, pipes or tabs, or as the first column of a CSV. Purely numeric
 * fields after the first are treated as score columns and skipped.
 */
export function parseSeedList(text: string): Array<string> {
    const seeds = new Set<string>();
    const add = (token: string) => {
        const seed = sanitizeSeed(token);
        if (seed) seeds.add(seed);
    };
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        if (/[,;|\t]/.test(line)) {
            const [first, ...rest] = line.split(/[,;|\t]/).map((field) => field.trim());
            if (first.toLowerCase() === 'seed') continue;
            add(first);
            rest.filter((field) => /[a-z]/i.test(field)).forEach(add);
        } else {
            line.split(/\s+/).forEach(add);
        }
    }
    return [...seeds];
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

