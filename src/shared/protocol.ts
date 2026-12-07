/**
 * Contrat entre le process (src/) et le client (client/src/).
 * Uniquement des types et des constantes sans dépendance : le client l'importe aussi.
 */

/**
 * Phases d'une partie :
 * - waiting     : pas de partie en cours (lobby de la salle).
 * - countdown   : compte à rebours avant une manche, la grille est cachée.
 * - playing     : manche en cours.
 * - recap       : récap de la manche qui vient de finir, avant la suivante.
 * - over        : la partie est finie, le gagnant est connu.
 * - unsupported : la langue de la salle n'est pas jouable (alphabet non latin).
 */
export type Phase = "waiting" | "countdown" | "playing" | "recap" | "over" | "unsupported";

/** Un mot placé par un joueur. */
export interface FoundWord {
    word: string;
    points: number;
    /** Le chemin passe par la case bonus. */
    bonus: boolean;
}

export interface RecapPlayer {
    sid: string;
    name: string;
    score: number;
    words: FoundWord[];
    /** Duel : total des manches jouées, celle-ci comprise. null hors duel. */
    total: number | null;
    /** Éliminé à la fin de cette manche. */
    eliminated: boolean;
}

export interface RoundRecap {
    round: number;
    /** Joueurs encore en lice pendant la manche, du meilleur score au moins bon (en duel : du meilleur total). */
    players: RecapPlayer[];
    /** Égalité à la dernière place (en duel : au total) : personne n'est éliminé. */
    tie: boolean;
    /** Duel avant sa dernière manche prévue : personne ne pouvait être éliminé. */
    noElimination: boolean;
}

export interface OutPlayer {
    sid: string;
    name: string;
    /** Manche à la fin de laquelle le joueur est sorti. */
    round: number;
    reason: "eliminated" | "left";
}

/** État public, vu par tous les joueurs et spectateurs de la salle. */
export interface GridRushState {
    /** Compteur de parties de la salle (game.match) auquel cet état appartient. */
    match: number;
    phase: Phase;
    language: string;
    round: number;
    /** Fin de la phase en cours sur l'horloge partagée (wb.now()), 0 sans limite. */
    phaseEndsAt: number;
    /** 16 lettres, ligne par ligne. Vide hors des phases playing et recap. */
    grid: string[];
    /** Index de la case bonus dans `grid`, -1 sans grille. */
    bonusCell: number;
    /** Joueurs encore en lice. */
    alive: string[];
    /** Manches prévues d'un duel (partie lancée à 2, scores cumulés), 0 sinon. */
    duelRounds: number;
    /** Duel : points cumulés des manches terminées, par joueur. Vide hors duel. */
    totals: Record<string, number>;
    /** Joueurs sortis, dans l'ordre de sortie. */
    out: OutPlayer[];
    /** Nom de chaque joueur passé par la partie, même partis. */
    names: Record<string, string>;
    /** Score de la manche en cours, par joueur en lice. */
    scores: Record<string, number>;
    /** Nombre de mots placés dans la manche en cours, par joueur en lice. */
    wordCounts: Record<string, number>;
    /** Récap de la dernière manche jouée (phases recap et over). */
    recap: RoundRecap | null;
    winner: string | null;
}

/** Vue privée d'un joueur. */
export interface GridRushView {
    /** Les mots que ce joueur a placés dans la manche en cours. */
    words: FoundWord[];
}

/** Données envoyées avec wb.submit : le chemin tracé, en index de cases. */
export interface SubmitData {
    path: number[];
}

export type RejectReason = "notAWord" | "alreadyFound" | "tooShort" | "badPath" | "notPlaying";

/** Évènement "word", envoyé au seul joueur qui a soumis le mot. */
export type WordResult =
    | { ok: true; word: string; points: number; bonus: boolean; path: number[] }
    | { ok: false; word: string; reason: RejectReason; path: number[] };

export const WORD_EVENT = "word";
export const GRID_SIZE = 4;
export const MIN_WORD_LENGTH = 3;
export const BONUS_POINTS = 3;
