/** Source de hasard injectable, pour pouvoir rendre les tests déterministes. */
export class Random {
    private readonly next: () => number;

    constructor(next: () => number = Math.random) {
        this.next = next;
    }

    /** Générateur déterministe (mulberry32), pour les tests. */
    public static seeded(seed: number): Random {
        let a = seed >>> 0;
        return new Random(() => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        });
    }

    /** Entier dans [0, max). */
    public int(max: number): number {
        return Math.floor(this.next() * max);
    }

    public pick<T>(items: readonly T[]): T {
        if (items.length === 0) throw new Error("Random.pick sur une liste vide");
        return items[this.int(items.length)]!;
    }

    /** Tire un élément proportionnellement à son poids (poids > 0). */
    public weighted<T>(items: ReadonlyArray<readonly [T, number]>): T {
        let total = 0;
        for (const [, weight] of items) total += weight;
        if (total <= 0) throw new Error("Random.weighted sans poids");
        let roll = this.next() * total;
        for (const [item, weight] of items) {
            roll -= weight;
            if (roll < 0) return item;
        }
        return items[items.length - 1]![0];
    }
}
