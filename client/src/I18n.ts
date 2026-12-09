import type { ModeId, RejectReason } from "../../src/shared/protocol.ts";

const FR = {
    title: "GridRush",
    round: "Manche {n}",
    waitingTitle: "En attente de la partie",
    waitingText: "Relie des lettres voisines (diagonales comprises) pour former des mots. Chaque case ne sert qu'une fois par mot.",
    rulesPoints: "Points",
    rulesLetters: "{n} lettres",
    rulesLettersMore: "{n} lettres et +",
    rulesBonus: "Passer par la case dorée : +{n}",
    rulesElimination: "À la fin de chaque manche, le dernier est éliminé, jusqu'à ce qu'il n'en reste qu'un.",
    rulesDuel: "À 2 joueurs : chaque manche se gagne au score, le premier à {n} manches gagnées l'emporte.",
    rulesQu: "La case Qu vaut QU ou Q : QUI, CINQ, COQS.",
    rulesEndless: "Une seule grille, sans limite de temps ni élimination : le meilleur score gagne.",
    rulesEndlessStop: "La partie se termine quand plus de la moitié des joueurs votent « Terminer ».",
    modeLine: "Mode : {mode}",
    stop: "Terminer",
    stopVoted: "Annuler",
    stopHint: "Vote pour terminer la partie (plus de la moitié des joueurs)",
    progress: "{found}/{total} mots",
    preparing: "Préparation de la grille…",
    getReady: "Prêt ?",
    unsupportedTitle: "Langue non prise en charge",
    unsupportedText: "GridRush se joue dans les langues à alphabet latin. Choisis une autre langue pour la salle.",
    eliminatedBanner: "Tu es éliminé : tu regardes la suite de la partie.",
    spectatorBanner: "Tu regardes la partie.",
    myWords: "Mes mots",
    noWords: "Glisse sur les lettres pour former un mot.",
    words: "{n} mot(s)",
    pts: "{n} pts",
    pt: "{n} pt",
    recapTitle: "Récap de la manche {n}",
    recapTitleMatch: "Récap de la partie",
    missedTitle: "Mots non trouvés ({n})",
    allFound: "Tous les mots de la grille ont été trouvés !",
    eliminated: "Éliminé",
    tie: "Égalité à la dernière place : personne n'est éliminé.",
    duelNote: "{name} remporte la manche. Le premier à {n} manches gagnées l'emporte.",
    duelTie: "Égalité : la manche ne compte pour personne.",
    wins: "{n} manche(s) gagnée(s)",
    nextRoundIn: "Manche suivante dans {s} s",
    endIn: "Fin de la partie dans {s} s",
    winner: "{name} remporte la partie !",
    noWinner: "Partie terminée sans gagnant.",
    finalTitle: "Classement final",
    outEliminated: "éliminé manche {n}",
    outLeft: "a quitté (manche {n})",
    left: "a quitté la partie",
    champion: "vainqueur",
    you: "toi",
    mute: "Couper les sons",
    unmute: "Activer les sons",
    modes: {
        classic: "Classique",
        endless: "Infini",
    } satisfies Record<ModeId, string>,
    reject: {
        notAWord: "pas dans le dictionnaire",
        alreadyFound: "déjà trouvé",
        tooShort: "3 lettres minimum",
        badPath: "chemin invalide",
        notPlaying: "manche terminée",
    } satisfies Record<RejectReason, string>,
};

type Dictionary = typeof FR;

const EN: Dictionary = {
    title: "GridRush",
    round: "Round {n}",
    waitingTitle: "Waiting for the game",
    waitingText: "Link neighbouring letters (diagonals included) to make words. Each tile can be used once per word.",
    rulesPoints: "Points",
    rulesLetters: "{n} letters",
    rulesLettersMore: "{n}+ letters",
    rulesBonus: "Go through the golden tile: +{n}",
    rulesElimination: "At the end of each round the last player is eliminated, until only one remains.",
    rulesDuel: "With 2 players: the best score wins the round, first to {n} rounds wins.",
    rulesQu: "The Qu tile counts as QU or Q: QUIT, IRAQI.",
    rulesEndless: "One grid, no time limit and no elimination: the best score wins.",
    rulesEndlessStop: "The game ends when more than half of the players vote \"Finish\".",
    modeLine: "Mode: {mode}",
    stop: "Finish",
    stopVoted: "Cancel",
    stopHint: "Vote to finish the game (more than half of the players)",
    progress: "{found}/{total} words",
    preparing: "Preparing the grid…",
    getReady: "Get ready!",
    unsupportedTitle: "Language not supported",
    unsupportedText: "GridRush is played in languages written in the Latin alphabet. Pick another language for the room.",
    eliminatedBanner: "You're eliminated: you're watching the rest of the game.",
    spectatorBanner: "You're watching the game.",
    myWords: "My words",
    noWords: "Drag across the letters to make a word.",
    words: "{n} word(s)",
    pts: "{n} pts",
    pt: "{n} pt",
    recapTitle: "Round {n} recap",
    recapTitleMatch: "Game recap",
    missedTitle: "Words nobody found ({n})",
    allFound: "Every word in the grid was found!",
    eliminated: "Eliminated",
    tie: "Tie for last place: nobody is eliminated.",
    duelNote: "{name} wins the round. First to {n} rounds wins.",
    duelTie: "Tie: the round counts for nobody.",
    wins: "{n} round(s) won",
    nextRoundIn: "Next round in {s} s",
    endIn: "Game ends in {s} s",
    winner: "{name} wins the game!",
    noWinner: "Game over, no winner.",
    finalTitle: "Final ranking",
    outEliminated: "eliminated in round {n}",
    outLeft: "left (round {n})",
    left: "left the game",
    champion: "winner",
    you: "you",
    mute: "Mute sounds",
    unmute: "Unmute sounds",
    modes: {
        classic: "Classic",
        endless: "Endless",
    },
    reject: {
        notAWord: "not in the dictionary",
        alreadyFound: "already found",
        tooShort: "3 letters minimum",
        badPath: "invalid path",
        notPlaying: "round is over",
    },
};

type TextKey = { [K in keyof Dictionary]: Dictionary[K] extends string ? K : never }[keyof Dictionary];

/** Textes de l'interface : français pour les joueurs francophones, anglais pour les autres. */
export class I18n {
    private readonly dictionary: Dictionary;

    constructor(language: string) {
        this.dictionary = language.toLowerCase().startsWith("fr") ? FR : EN;
    }

    public t(key: TextKey, params: Record<string, string | number> = {}): string {
        return this.dictionary[key].replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
    }

    /** « 1 pt », « 6 pts ». */
    public points(n: number): string {
        return this.t(Math.abs(n) === 1 ? "pt" : "pts", { n });
    }

    public round(round: number): string {
        return this.t("round", { n: round });
    }

    public modeName(mode: ModeId): string {
        return this.dictionary.modes[mode];
    }

    public reject(reason: RejectReason): string {
        return this.dictionary.reject[reason];
    }
}
