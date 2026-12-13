import type { HostedGame, HostedPlayer } from "@wordbombio/sdk";
import type { Dictionaries } from "../dict/Dictionaries.ts";
import type { LetterStats } from "../lang/LetterStats.ts";
import type { MODE_OPTIONS, GameMode, GameRules } from "../shared/options.ts";
import type { GridRushState, GridRushView, OutPlayer, Phase, WordResult } from "../shared/protocol.ts";
import type { Random } from "../util/Random.ts";
import type { Submission } from "./Round.ts";

export type Game = HostedGame<GridRushState, GridRushView, typeof MODE_OPTIONS>;

/**
 * Ce qu'une partie lit et écrit de la salle : l'état public, les joueurs présents, leurs vues privées, l'horloge.
 * Une vraie salle (Game) en est un ; un duel ranked en fournit un qui couvre deux salles (RankedDuel).
 */
export type MatchGame = Pick<Game, "state" | "players" | "language" | "view" | "now">;

/** Ce que la salle (GridRushGame) fournit à une partie. */
export interface MatchHost {
    readonly game: MatchGame;
    readonly stats: LetterStats;
    readonly dictionaries: Dictionaries;
    /** Hasard des grilles et des tirages au sort (égalités à zéro) (une seed en ranked, pour que les deux salles aient les mêmes). */
    readonly random: Random;
    /** Programme la fin de la phase en cours et la publie (state.phaseEndsAt) pour les comptes à rebours. */
    schedule(ms: number, next: () => void): void;
    /** Annule la fin de phase programmée. */
    cancelSchedule(): void;
    /**
     * Termine la partie côté Word Bomb (classement du meilleur au moins bon ; vide : sans résultat).
     * outcome "loss" : personne ne gagne dans cette salle (ranked : le joueur de la salle a perdu contre l'autre).
     */
    end(ranking: readonly string[], scores?: Record<string, number>, outcome?: "loss"): void;
    /** Un joueur entré en cours de partie est reparti sans laisser de trace : il ne compte pas dans les statistiques. Appelé avant end. */
    forget(sid: string): void;
    /** Un mot accepté, pour les statistiques. Appelé avant que la partie puisse finir (end) à cause de lui. */
    placed(sid: string, word: string): void;
    nameOf(sid: string): string;
    log(message: string): void;
}

/** État public neuf, pour une phase, un mode et ses règles. */
export function emptyState(game: Pick<Game, "match" | "language">, phase: Phase, mode: GameMode, rules: GameRules): GridRushState {
    return {
        match: game.match,
        mode,
        rules,
        phase,
        unsupported: null,
        language: game.language,
        round: 0,
        phaseEndsAt: 0,
        phaseMs: 0,
        grid: [],
        bonusCell: -1,
        alive: [],
        duelWins: 0,
        wins: {},
        out: [],
        names: {},
        scores: {},
        wordCounts: {},
        total: 0,
        startedAt: 0,
        recap: null,
        reveal: null,
        ladder: null,
        duel: null,
        winner: null,
    };
}

/**
 * Une partie, du lancement par la salle jusqu'à game.end. Une sous-classe par mode :
 * ClassicMatch (manches chronométrées et éliminations) et InfiniteMatch (une grille, tous les mots).
 */
export abstract class Match {
    protected readonly host: MatchHost;
    /** Compte (userId) des joueurs partis, par session : qui revient dans la salle y a une nouvelle session. */
    private readonly departed = new Map<string, string>();

    constructor(host: MatchHost) {
        this.host = host;
    }

    protected get game(): MatchGame {
        return this.host.game;
    }

    protected get state(): GridRushState {
        return this.host.game.state;
    }

    /** Lance une partie neuve avec ces joueurs (assis, non spectateurs). */
    public abstract begin(players: readonly string[]): void;

    /** Reprend la partie de l'état gardé par le serveur, après un redémarrage du process. */
    public abstract resume(): void;

    /** Juge un mot soumis pendant la phase playing. */
    public abstract submit(player: HostedPlayer, submission: Submission): WordResult;

    /** Un joueur quitte la salle ou passe spectateur. */
    public abstract drop(player: HostedPlayer): void;

    /**
     * Un joueur arrive en cours de partie, ou redevient joueur après avoir été spectateur (bouton « Rejoindre » de Word Bomb,
     * que le SDK ne permet pas de désactiver). Renvoie true s'il entre dans la partie ; sinon il regarde (le cas du ranked).
     */
    public admit(_player: HostedPlayer): boolean {
        return false;
    }

    /** Un input envoyé par un client avec wb.send. Ignoré par défaut. */
    public input(_player: HostedPlayer, _name: string, _data: unknown): void {}

    /** La salle arrête ou ferme la partie (game.stop, close) : rien par défaut, le ranked prévient l'adversaire. */
    public dispose(): void {}

    /** Retient le compte d'un joueur qui part, pour le reconnaître s'il revient. */
    protected rememberDeparture(player: HostedPlayer): void {
        this.departed.set(player.sid, player.userId);
    }

    /** Les sorties de ce joueur déjà dans state.out, même sous une session d'avant. */
    protected formerExits(player: HostedPlayer): OutPlayer[] {
        return this.state.out.filter((out) => out.sid === player.sid || this.departed.get(out.sid) === player.userId);
    }

    /** Les mots placés par un joueur, dans sa vue privée. */
    protected setView(sid: string, words: GridRushView["words"]): void {
        if (this.game.players.has(sid)) this.game.view(sid, { words });
    }
}
