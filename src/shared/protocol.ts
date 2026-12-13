/**
 * Contrat entre le process (src/) et le client (client/src/).
 * Uniquement des types et des constantes sans dépendance : le client l'importe aussi.
 */

import type { GameMode, GameRules } from "./options.ts";

/**
 * Phases d'une partie :
 * - waiting     : pas de partie en cours (lobby de la salle).
 * - queue       : mode ranked, le joueur attend un adversaire d'une autre salle.
 * - countdown   : compte à rebours avant une manche, la grille est cachée.
 * - playing     : manche en cours.
 * - recap       : récap de la manche qui vient de finir, avant la suivante.
 * - over        : la partie est finie, le gagnant est connu.
 * - unsupported : la langue de la salle n'est pas jouable (voir UnsupportedReason).
 *
 * En mode infini, une seule « manche » : countdown → playing (sans limite de temps) → over.
 * En mode ranked : queue → puis comme un duel classique. L'adversaire, dans une autre salle, apparaît dans
 * alive, names, scores, wins, recap et out comme s'il était là.
 */
export type Phase = "waiting" | "queue" | "countdown" | "playing" | "recap" | "over" | "unsupported";

/**
 * Pourquoi la salle n'est pas jouable :
 * - alphabet   : la langue n'est pas à alphabet latin ;
 * - dictionary : mode infini, mais pas de base de mots pour cette langue (ou pas de base du tout).
 */
export type UnsupportedReason = "alphabet" | "dictionary";

/** Un mot placé par un joueur. */
export interface FoundWord {
    word: string;
    points: number;
    /** Le mot a rapporté le bonus de la case dorée (jamais quand elle est obligatoire). */
    bonus: boolean;
    /** Moment où il a été accepté, pour départager les égalités même après un redémarrage (absent d'un état d'avant cet ajout). */
    at?: number;
}

/**
 * Comment une égalité a été départagée :
 * - speed : au temps, le premier à avoir atteint le score passe devant ;
 * - draw  : au sort, personne n'ayant marqué (ou score atteint au même instant).
 * null : pas d'égalité.
 */
export type Tie = "speed" | "draw" | null;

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
    /** Égalité à la dernière place (en duel : en tête) : comment l'éliminé (en duel : le gagnant de la manche) a été départagé. */
    tie: Tie;
    /** Duel pas encore joué : personne n'a assez de manches gagnées, personne n'est éliminé. */
    noElimination: boolean;
    /** Duel : le gagnant de la manche. null hors duel. */
    roundWinner: string | null;
}

export interface OutPlayer {
    sid: string;
    name: string;
    /** Manche à la fin de laquelle le joueur est sorti. */
    round: number;
    /** gaveUp : mode infini, le joueur a abandonné (il reste classé). */
    reason: "eliminated" | "left" | "gaveUp";
}

/** Mode infini : un mot possible de la grille et les joueurs qui l'ont trouvé. */
export interface RevealWord {
    word: string;
    by: string[];
}

export interface RevealPlayer {
    sid: string;
    name: string;
    /** Mots trouvés. */
    count: number;
    score: number;
    /** A placé tous les mots. */
    complete: boolean;
    /** Comment le joueur a fini : tout placé, abandonné, parti, ou encore en jeu quand un autre a tout placé. */
    status: "complete" | "gaveUp" | "left" | "playing";
}

/** Mode infini : la révélation de fin. */
export interface Reveal {
    /** Tous les mots possibles (ceux de la base, plus ceux acceptés pendant la partie), du plus long au plus court. */
    words: RevealWord[];
    /** Classement : au nombre de mots, puis aux points, puis au premier arrivé à son score. */
    players: RevealPlayer[];
}

/** Mode ranked : une ligne du classement. */
export interface LadderEntry {
    /** Rang (à élo égal, même rang). */
    rank: number;
    name: string;
    rating: number;
    wins: number;
    losses: number;
    /** C'est le joueur de la salle. */
    player: boolean;
}

/** Mode ranked : le classement montré pendant la recherche d'adversaire. */
export interface RankedLadder {
    /** Les premiers du classement. */
    top: LadderEntry[];
    /** Le joueur de la salle : rank null tant qu'il n'a fini aucun duel. */
    player: Omit<LadderEntry, "rank" | "player"> & { rank: number | null };
    /** Joueurs classés (au moins un duel fini). */
    total: number;
}

/** Mode ranked : un joueur du duel et son élo à un moment donné. */
export interface DuelPlayer {
    sid: string;
    name: string;
    rating: number;
    wins: number;
    losses: number;
    /** Rang au classement, null tant qu'il n'a fini aucun duel. */
    rank: number | null;
    /** Joueurs classés à ce moment-là. */
    total: number;
}

/** Mode ranked : l'élo des deux joueurs au début du duel, puis après (dès que le gagnant est connu). */
export interface DuelRatings {
    before: DuelPlayer[];
    /** null tant que le duel n'a pas de gagnant. */
    after: DuelPlayer[] | null;
}

/** État public, vu par tous les joueurs et spectateurs de la salle. */
export interface GridRushState {
    /** Compteur de parties de la salle (game.match) auquel cet état appartient. */
    match: number;
    /** Mode de la partie en cours (ou de celle qui commencera, dans le lobby). */
    mode: GameMode;
    /** Règles de cette même partie. */
    rules: GameRules;
    phase: Phase;
    /** Phase unsupported : pourquoi. null sinon. */
    unsupported: UnsupportedReason | null;
    language: string;
    round: number;
    /** Fin de la phase en cours sur l'horloge partagée (wb.now()), 0 sans limite. */
    phaseEndsAt: number;
    /** Durée totale de la phase en cours (pour la barre de temps), 0 sans limite. */
    phaseMs: number;
    /** rules.gridSize² lettres, ligne par ligne. Vide hors des phases playing et recap. */
    grid: string[];
    /** Index de la case bonus dans `grid`, -1 sans grille. */
    bonusCell: number;
    /** Joueurs encore en lice (mode infini : ceux qui cherchent encore). */
    alive: string[];
    /** Manches à gagner pour remporter un duel (partie lancée à 2), 0 sinon. */
    duelWins: number;
    /** Duel : manches gagnées, par joueur. Vide hors duel. */
    wins: Record<string, number>;
    /** Joueurs sortis, dans l'ordre de sortie. */
    out: OutPlayer[];
    /** Nom de chaque joueur passé par la partie, même partis. */
    names: Record<string, string>;
    /** Score de la manche en cours, par joueur en lice (mode infini : par participant, abandons compris). */
    scores: Record<string, number>;
    /** Nombre de mots placés dans la manche en cours, par joueur en lice (mode infini : par participant). */
    wordCounts: Record<string, number>;
    /** Mode infini : nombre de mots possibles sur la grille (bouge quand la base apprend un mot ou en perd un). 0 sinon. */
    total: number;
    /**
     * Sur l'horloge partagée, pour le chrono : mode infini, début de la phase playing ;
     * mode ranked, début de la recherche d'un adversaire (phase queue). 0 sinon.
     */
    startedAt: number;
    /** Mode infini : la révélation de fin (phase over). null sinon. */
    reveal: Reveal | null;
    /** Mode ranked, phase queue : le classement et l'élo du joueur de la salle. null sinon. */
    ladder: RankedLadder | null;
    /** Mode ranked, pendant le duel : l'élo des deux joueurs, avant et après. null sinon. */
    duel: DuelRatings | null;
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

/** noBonus : la case dorée est obligatoire et le chemin n'y passe pas. */
export type RejectReason = "notAWord" | "alreadyFound" | "tooShort" | "noBonus" | "badPath" | "notPlaying";

/** Évènement "word", envoyé au seul joueur qui a soumis le mot. */
export type WordResult =
    | { ok: true; word: string; points: number; bonus: boolean; path: number[] }
    | { ok: false; word: string; reason: RejectReason; path: number[] };

export const WORD_EVENT = "word";
/** Input wb.send du mode infini : le joueur abandonne. */
export const GIVE_UP_INPUT = "giveup";
export const BONUS_POINTS = 3;
