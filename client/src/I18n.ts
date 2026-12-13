import type { RejectReason } from "../../src/shared/protocol.ts";

const FR = {
    title: "GridRush",
    round: "Manche {n}",
    waitingTitle: "En attente de la partie",
    waitingText: "Relie des lettres voisines (diagonales comprises) pour former des mots. Chaque case ne sert qu'une fois par mot.",
    rulesPoints: "Points",
    rulesLetters: "{n} lettres",
    rulesLettersMore: "{n} lettres et +",
    rulesBonus: "Passer par la case dorée : +{n}",
    rulesBonusRequired: "Case dorée obligatoire : chaque mot doit passer par elle.",
    rulesMinLength: "Mots de {n} lettres minimum.",
    rulesElimination: "À la fin de chaque manche, le dernier est éliminé, jusqu'à ce qu'il n'en reste qu'un.",
    rulesDuel: "À 2 joueurs : chaque manche se gagne au score, le premier à {n} manches gagnées l'emporte.",
    rulesQu: "La case Qu vaut QU ou Q : QUI, CINQ, COQS.",
    infinite: "Infini",
    waitingInfiniteText: "Mode infini : une seule grille, sans limite de temps. Trouve tous les mots possibles !",
    rulesInfinite: "La partie s'arrête dès qu'un joueur a placé tous les mots, ou quand tout le monde a abandonné : tous les mots sont alors révélés. Classement au nombre de mots, puis aux points.",
    ranked: "Ranked",
    waitingRankedText: "Mode ranked : tu affrontes un joueur d'une autre salle qui parle ta langue, sur les mêmes grilles.",
    rulesRanked: "Chaque manche se gagne au score, le premier à {n} manches gagnées l'emporte. Partir ou passer spectateur, c'est abandonner.",
    queueTitle: "Recherche d'un adversaire…",
    queueText: "Le duel commence dès qu'un joueur lance une partie ranked dans ta langue.",
    myRating: "Ton élo",
    unranked: "pas encore classé",
    rankOf: "{rank}e sur {total}",
    rankFirst: "1er sur {total}",
    record: "{w} V · {l} D",
    ladderTitle: "Classement ranked",
    ladderEmpty: "Personne n'est encore classé : gagne le premier duel !",
    opponentFound: "Adversaire trouvé !",
    duelIntroText: "Le premier à {n} manches gagnées l'emporte.",
    eloTitle: "Élo ranked",
    unsupportedDictionaryTitle: "Mode infini indisponible",
    unsupportedDictionaryText: "Pas de liste de mots pour cette langue : choisis le mode Classique ou une autre langue.",
    giveUp: "Abandonner",
    giveUpConfirm: "Sûr ?",
    gaveUpBanner: "Tu as abandonné : tu regardes la suite de la partie.",
    progressWords: "{n} / {total} mots",
    allWordsFound: "{name} a trouvé tous les mots !",
    revealWords: "Tous les mots : {found} trouvé(s) sur {total}",
    revealLength: "{n} lettres",
    statusComplete: "tous les mots",
    statusGaveUp: "a abandonné",
    statusLeft: "a quitté",
    statusPlaying: "cherchait encore",
    preparing: "Préparation de la grille…",
    getReady: "Prêt ?",
    unsupportedTitle: "Langue non prise en charge",
    unsupportedText: "GridRush se joue dans les langues à alphabet latin. Choisis une autre langue pour la salle.",
    eliminatedBanner: "Tu es éliminé : tu regardes la suite de la partie.",
    spectatorBanner: "Tu regardes la partie.",
    waitingBanner: "Partie en cours : tu joueras la prochaine.",
    myWords: "Mes mots",
    noWords: "Glisse sur les lettres pour former un mot.",
    words: "{n} mot(s)",
    pts: "{n} pts",
    pt: "{n} pt",
    recapTitle: "Récap de la manche {n}",
    eliminated: "Éliminé",
    tie: "Égalité à la dernière place : {name} est éliminé par tirage au sort.",
    tieSpeed: "Égalité à la dernière place : {name} a mis le plus de temps à atteindre ce score et est éliminé.",
    duelNote: "{name} remporte la manche. Le premier à {n} manches gagnées l'emporte.",
    duelTieSpeed: "Égalité : {name} a atteint ce score en premier et remporte la manche.",
    duelTie: "Égalité : {name} remporte la manche par tirage au sort.",
    wins: "{n} manche(s) gagnée(s)",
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
        tooShort: "{n} lettres minimum",
        noBonus: "doit passer par la case dorée",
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
    rulesBonusRequired: "Golden tile required: every word must go through it.",
    rulesMinLength: "Words of at least {n} letters.",
    rulesElimination: "At the end of each round the last player is eliminated, until only one remains.",
    rulesDuel: "With 2 players: the best score wins the round, first to {n} rounds wins.",
    rulesQu: "The Qu tile counts as QU or Q: QUIT, IRAQI.",
    infinite: "Infinite",
    waitingInfiniteText: "Infinite mode: a single grid, no time limit. Find every possible word!",
    rulesInfinite: "The game ends as soon as a player has found every word, or when everyone has given up: all the words are then revealed. Ranked by number of words, then points.",
    ranked: "Ranked",
    waitingRankedText: "Ranked mode: you face a player from another room who plays in your language, on the same grids.",
    rulesRanked: "The best score wins each round, first to {n} rounds wins. Leaving or spectating means giving up.",
    queueTitle: "Looking for an opponent…",
    queueText: "The duel starts as soon as a player starts a ranked game in your language.",
    myRating: "Your Elo",
    unranked: "not ranked yet",
    rankOf: "#{rank} of {total}",
    rankFirst: "#1 of {total}",
    record: "{w} W · {l} L",
    ladderTitle: "Ranked leaderboard",
    ladderEmpty: "Nobody is ranked yet: win the first duel!",
    opponentFound: "Opponent found!",
    duelIntroText: "First to {n} rounds wins.",
    eloTitle: "Ranked Elo",
    unsupportedDictionaryTitle: "Infinite mode unavailable",
    unsupportedDictionaryText: "No word list for this language: pick Classic mode or another language.",
    giveUp: "Give up",
    giveUpConfirm: "Sure?",
    gaveUpBanner: "You gave up: you're watching the rest of the game.",
    progressWords: "{n} / {total} words",
    allWordsFound: "{name} found every word!",
    revealWords: "All words: {found} found out of {total}",
    revealLength: "{n} letters",
    statusComplete: "every word",
    statusGaveUp: "gave up",
    statusLeft: "left",
    statusPlaying: "still searching",
    preparing: "Preparing the grid…",
    getReady: "Get ready!",
    unsupportedTitle: "Language not supported",
    unsupportedText: "GridRush is played in languages written in the Latin alphabet. Pick another language for the room.",
    eliminatedBanner: "You're eliminated: you're watching the rest of the game.",
    spectatorBanner: "You're watching the game.",
    waitingBanner: "Game in progress: you'll play in the next one.",
    myWords: "My words",
    noWords: "Drag across the letters to make a word.",
    words: "{n} word(s)",
    pts: "{n} pts",
    pt: "{n} pt",
    recapTitle: "Round {n} recap",
    eliminated: "Eliminated",
    tie: "Tie for last place: {name} is eliminated by random draw.",
    tieSpeed: "Tie for last place: {name} took the longest to reach that score and is eliminated.",
    duelNote: "{name} wins the round. First to {n} rounds wins.",
    duelTieSpeed: "Tie: {name} reached that score first and wins the round.",
    duelTie: "Tie: {name} wins the round by random draw.",
    wins: "{n} round(s) won",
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
        tooShort: "{n} letters minimum",
        noBonus: "must use the golden tile",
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
        return I18n.fill(this.dictionary[key], params);
    }

    private static fill(text: string, params: Record<string, string | number>): string {
        return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
    }

    /** « 1 pt », « 6 pts ». */
    public points(n: number): string {
        return this.t(Math.abs(n) === 1 ? "pt" : "pts", { n });
    }

    /** « 1er sur 12 », « 3e sur 12 ». */
    public rank(rank: number, total: number): string {
        return rank === 1 ? this.t("rankFirst", { total }) : this.t("rankOf", { rank, total });
    }

    public round(round: number): string {
        return this.t("round", { n: round });
    }

    /** Pourquoi un mot est refusé. `minLength` : nombre de lettres minimum de la partie. */
    public reject(reason: RejectReason, minLength: number): string {
        return I18n.fill(this.dictionary.reject[reason], { n: minLength });
    }
}
