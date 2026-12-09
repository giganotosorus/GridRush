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

/**
 * Les modes de jeu, choisis par l'hôte dans les réglages de la salle (option « mode »).
 * Ajouter un mode : son id ici, sa règle dans src/modes/, son affichage dans client/src/modes.ts.
 */
export const MODE_IDS = ["classic", "endless"] as const;
export type ModeId = (typeof MODE_IDS)[number];
export const DEFAULT_MODE: ModeId = "classic";

export function isModeId(value: unknown): value is ModeId {
    return typeof value === "string" && (MODE_IDS as readonly string[]).includes(value);
}

/** Le mode d'une valeur venue de l'état ou des options ; le mode par défaut pour une valeur inconnue (ancien état). */
export function modeIdOf(value: unknown): ModeId {
    return isModeId(value) ? value : DEFAULT_MODE;
}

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
    /** Duel : manches gagnées, celle-ci comprise. null hors duel. */
    wins: number | null;
    /** Éliminé à la fin de cette manche. */
    eliminated: boolean;
}

export interface RoundRecap {
    round: number;
    /** Joueurs encore en lice pendant la manche, du meilleur score au moins bon. */
    players: RecapPlayer[];
    /** Égalité à la dernière place (en duel : en tête, la manche ne compte pour personne) : personne n'est éliminé. */
    tie: boolean;
    /** Duel pas encore joué : personne n'a assez de manches gagnées, personne n'est éliminé. */
    noElimination: boolean;
    /**
     * Les mots de la grille que personne n'a placés, triés. Vide : tous ont été trouvés.
     * null : le mode n'en a pas besoin, ou la liste des mots de la grille n'est pas connue (pas de GridSolver pour la langue).
     */
    missed: string[] | null;
}

/** Les mots de la grille placés par au moins un joueur, quand la liste des mots de la grille est connue. */
export interface GridProgress {
    found: number;
    total: number;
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
    /** Mode de la partie en cours, ou celui choisi pour la prochaine pendant l'attente. */
    mode: ModeId;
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
    /** Manches à gagner pour remporter un duel (partie lancée à 2), 0 sinon. */
    duelWins: number;
    /** Duel : manches gagnées, par joueur. Vide hors duel. */
    wins: Record<string, number>;
    /** Joueurs sortis, dans l'ordre de sortie. */
    out: OutPlayer[];
    /** Nom de chaque joueur passé par la partie, même partis. */
    names: Record<string, string>;
    /** Score de la manche en cours, par joueur en lice. */
    scores: Record<string, number>;
    /** Nombre de mots placés dans la manche en cours, par joueur en lice. */
    wordCounts: Record<string, number>;
    /** Joueurs qui ont voté pour finir la manche en cours. null : le mode n'a pas ce vote, ou hors manche. */
    stopVotes: string[] | null;
    /** Progression collective sur la grille. null : la liste des mots de la grille n'est pas connue. */
    progress: GridProgress | null;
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

/** Entrée (wb.send) du vote pour finir la manche, dans les modes qui l'ont. */
export const STOP_VOTE_INPUT = "stop";

/** Données de STOP_VOTE_INPUT : true pour voter, false pour retirer son vote. */
export interface StopVoteData {
    stop: boolean;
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
