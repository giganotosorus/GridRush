import type { Grid } from "../grid/Grid.ts";

/**
 * Donne tous les mots qu'une grille permet de placer, pour les modes qui en ont besoin
 * (mode infini : fin quand tout est trouvé, mots manqués au récap).
 *
 * Word Bomb ne donne pas de dictionnaire aux applications : il faut une liste à soi.
 * Une implémentation renvoie les mots :
 * - d'au moins MIN_WORD_LENGTH lettres (src/shared/protocol.ts), comptées comme Round les compte (case Qu = QU ou Q) ;
 * - écrits comme le process les juge : les lettres des cases du chemin, en majuscules (Round normalise en NFC et
 *   en majuscules de la langue, donc la casse n'importe pas) ;
 * - seulement ceux que le dictionnaire Word Bomb de la langue accepte aussi : un mot de la liste que le serveur refuse
 *   ne pourra jamais être placé, et la manche ne finira que par le vote.
 */
export interface GridSolver {
    /** Les mots de la grille dans cette langue, ou null si on n'a pas de liste pour elle. */
    solve(grid: Grid, language: string): Promise<Iterable<string> | null>;
}

/** Pas de liste : aucun mode ne connaît les mots de la grille. */
export class NoGridSolver implements GridSolver {
    public async solve(): Promise<null> {
        return null;
    }
}
