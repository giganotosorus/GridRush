import type { Round, Standing } from "../game/Round.ts";
import type { Tournament } from "../game/Tournament.ts";
import type { ModeId, RoundRecap } from "../shared/protocol.ts";

/** Ce que décide la fin d'une manche. Le jeu applique les éliminations et publie le récap. */
export interface RoundEnd {
    eliminated: string[];
    /** Égalité qui empêche d'éliminer (ou, en duel, de gagner la manche). */
    tie: boolean;
    /** Personne n'est éliminé sans qu'il y ait égalité (duel pas encore joué). */
    noElimination: boolean;
}

/** Le résultat d'une partie, envoyé à Word Bomb (game.end). */
export interface MatchOutcome {
    /** Du meilleur au moins bon. Le jeu ne garde que les joueurs encore assis. */
    ranking: string[];
    winner: string | null;
    /** Points montrés sur l'écran de résultats de Word Bomb. Absent : classement seul. */
    scores?: Record<string, number>;
}

/**
 * Les règles d'un mode de jeu. GridRushGame s'occupe de tout le reste (phases, minuteurs, grille,
 * jugement des mots, état public) et demande au mode ce qui change d'un mode à l'autre.
 *
 * Un mode n'a pas d'état à lui : ce qui dure d'une manche à l'autre est dans Tournament, ce qui dure
 * une manche dans Round, et tout ce qu'il faut pour reprendre une partie est dans game.state.
 *
 * Ajouter un mode :
 * 1. son id dans MODE_IDS (src/shared/protocol.ts) ;
 * 2. une classe ici qui implémente GameMode, ajoutée à MODES (src/modes/index.ts) : elle apparaît dans les réglages de la salle ;
 * 3. son affichage dans client/src/modes.ts (règles, numéro de manche…) et ses textes dans client/src/I18n.ts.
 */
export interface GameMode {
    readonly id: ModeId;
    /** Nom dans les réglages de la salle (32 caractères au plus). */
    readonly label: { readonly fr: string; readonly en: string };
    /** Les joueurs en lice peuvent voter pour finir la manche en cours. */
    readonly stopVote: boolean;
    /** Les manches demandent la liste des mots de leur grille au GridSolver (progression, mots manqués au récap). */
    readonly needsSolutions: boolean;

    /** Durée de la prochaine manche en ms, ou null : sans limite, elle finit quand isRoundOver le dit. */
    roundMs(tournament: Tournament): number | null;
    /** Manches à gagner affichées (duel), 0 sans. */
    duelWins(tournament: Tournament): number;
    /** Vérifié après chaque mot accepté, vote, départ et arrivée de la liste des mots : vrai finit la manche tout de suite. */
    isRoundOver(round: Round, tournament: Tournament): boolean;
    /** Fin de manche (standings : du meilleur au moins bon). Peut compter des manches gagnées dans tournament. */
    closeRound(tournament: Tournament, standings: readonly Standing[]): RoundEnd;
    /** La partie est jouée. `roundFinished` : la manche en cours vient de finir (récap), sinon un joueur vient de partir. */
    isDecided(tournament: Tournament, roundFinished: boolean): boolean;
    /** Résultat de la partie. `recap` : celui de la dernière manche finie, s'il y en a un. */
    result(tournament: Tournament, recap: RoundRecap | null): MatchOutcome;
}
