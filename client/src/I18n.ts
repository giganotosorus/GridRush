import type { RejectReason } from "../../src/shared/protocol.ts";

const FR = {
    title: "GridRush",
    round: "Manche {n}",
    roundOf: "Manche {n}/{total}",
    waitingTitle: "En attente de la partie",
    waitingText: "Relie des lettres voisines (diagonales comprises) pour former des mots. Chaque case ne sert qu'une fois par mot.",
    rulesPoints: "Points",
    rulesLetters: "{n} lettres",
    rulesLettersMore: "{n} lettres et +",
    rulesBonus: "Passer par la case dorée : +{n}",
    rulesElimination: "À la fin de chaque manche, le dernier est éliminé, jusqu'à ce qu'il n'en reste qu'un.",
    rulesDuel: "À 2 joueurs : {n} manches, les scores s'additionnent.",
    rulesQu: "La case Qu vaut QU ou Q : QUI, CINQ, COQS.",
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
    eliminated: "Éliminé",
    tie: "Égalité à la dernière place : personne n'est éliminé.",
    duelNote: "Duel en {n} manches : les scores s'additionnent.",
    duelTie: "Égalité au total : une manche de plus.",
    total: "total {pts}",
    nextRoundIn: "Manche suivante dans {s} s",
    endIn: "Fin de la partie dans {s} s",
    winner: "{name} remporte la partie !",
    noWinner: "Partie terminée sans gagnant.",
    finalTitle: "Classement final",
    outEliminated: "éliminé manche {n}",
    outLeft: "a quitté (manche {n})",
    champion: "vainqueur",
    you: "toi",
    mute: "Couper les sons",
    unmute: "Activer les sons",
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
    roundOf: "Round {n}/{total}",
    waitingTitle: "Waiting for the game",
    waitingText: "Link neighbouring letters (diagonals included) to make words. Each tile can be used once per word.",
    rulesPoints: "Points",
    rulesLetters: "{n} letters",
    rulesLettersMore: "{n}+ letters",
    rulesBonus: "Go through the golden tile: +{n}",
    rulesElimination: "At the end of each round the last player is eliminated, until only one remains.",
    rulesDuel: "With 2 players: {n} rounds, scores add up.",
    rulesQu: "The Qu tile counts as QU or Q: QUIT, IRAQI.",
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
    eliminated: "Eliminated",
    tie: "Tie for last place: nobody is eliminated.",
    duelNote: "{n}-round duel: scores add up.",
    duelTie: "Tied on total: one more round.",
    total: "total {pts}",
    nextRoundIn: "Next round in {s} s",
    endIn: "Game ends in {s} s",
    winner: "{name} wins the game!",
    noWinner: "Game over, no winner.",
    finalTitle: "Final ranking",
    outEliminated: "eliminated in round {n}",
    outLeft: "left (round {n})",
    champion: "winner",
    you: "you",
    mute: "Mute sounds",
    unmute: "Unmute sounds",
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

    /** « Manche 2 », ou « Manche 1/2 » pendant les manches prévues d'un duel. */
    public round(round: number, duelRounds: number): string {
        return round <= duelRounds ? this.t("roundOf", { n: round, total: duelRounds }) : this.t("round", { n: round });
    }

    public reject(reason: RejectReason): string {
        return this.dictionary.reject[reason];
    }
}
