/**
 * La case « Qu » : dans une langue qui a des U, un Q tiré est toujours collé à son U sur la même case.
 * Elle vaut QU ou Q seul, n'importe où dans le mot (QUI, CINQ, COQS, QATAR).
 * Sans dépendance : le process et le client s'en servent tous les deux.
 */
export const QU_TILE = "QU";
const Q_ALONE = "Q";

/**
 * Les mots que forment les cases d'un chemin, dans l'ordre où les essayer, sans doublon.
 * D'abord la forme la plus probable : chaque Qu vaut QU, sauf en dernière case où il vaut Q
 * (aucun mot ne finit par QU : CINQU → CINQ). Puis les autres combinaisons, des plus proches aux plus éloignées.
 */
export function wordForms(tiles: readonly string[]): string[] {
    const quAt: number[] = [];
    tiles.forEach((tile, index) => {
        if (tile === QU_TILE) quAt.push(index);
    });
    const last = tiles.length - 1;
    const preferred = (index: number) => (index === last ? Q_ALONE : QU_TILE);

    const combos: Array<{ word: string; changes: number }> = [];
    for (let mask = 0; mask < 1 << quAt.length; mask++) {
        // Bit à 1 : cette case Qu prend l'autre valeur que la préférée.
        const parts = [...tiles];
        let changes = 0;
        quAt.forEach((index, bit) => {
            const flipped = (mask >> bit) & 1;
            changes += flipped;
            parts[index] = flipped ? (preferred(index) === QU_TILE ? Q_ALONE : QU_TILE) : preferred(index);
        });
        combos.push({ word: parts.join(""), changes });
    }
    combos.sort((a, b) => a.changes - b.changes);
    return [...new Set(combos.map((combo) => combo.word))];
}

/** Nombre de lettres d'un mot (et non d'unités UTF-16) : c'est lui qui compte pour les points. */
export function letterCount(word: string): number {
    return [...word].length;
}
