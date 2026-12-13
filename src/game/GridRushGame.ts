import { WordBombError, type HostedPlayer, type HostedSubmit } from "@wordbombio/sdk";
import type { Dictionaries } from "../dict/Dictionaries.ts";
import type { LetterStats } from "../lang/LetterStats.ts";
import type { LetterStatsProvider } from "../lang/LetterStatsProvider.ts";
import { modeOf, rulesOf, type GameMode, type GameRules } from "../shared/options.ts";
import { WORD_EVENT, type GridRushState, type GridRushView, type Phase, type SubmitData, type UnsupportedReason, type WordResult } from "../shared/protocol.ts";
import { ClassicMatch } from "./ClassicMatch.ts";
import { InfiniteMatch } from "./InfiniteMatch.ts";
import { Random } from "../util/Random.ts";
import { emptyState, type Game, type Match, type MatchHost } from "./Match.ts";
import { RankedMatch } from "./ranked/RankedMatch.ts";
import { RankedQueue } from "./ranked/RankedQueue.ts";
import { GameTally } from "../stats/GameTally.ts";
import type { PlayerStats } from "../stats/PlayerStats.ts";

export type { Game } from "./Match.ts";

const ACTIVE_PHASES: ReadonlySet<Phase> = new Set(["countdown", "playing", "recap", "over"]);
const END_RETRY_MS = 3_000;
/** Erreurs passagères de game.end : on réessaie (les autres reviendraient à chaque fois). */
const END_RETRY_CODES: ReadonlySet<string> = new Set(["GAME_SERVER_DOWN", "RATE_LIMITED", "TIMEOUT"]);

/**
 * Une salle qui joue à GridRush : écoute la salle, choisit le mode (option « Mode » de l'hôte),
 * et confie chaque partie à un Match (ClassicMatch, InfiniteMatch ou RankedMatch).
 * Corrige aussi la base de mots d'après chaque verdict du serveur, dans les deux modes,
 * et enregistre les statistiques des joueurs à la fin de chaque partie classique ou infinie (le ranked a les siennes, RankedDuel).
 *
 * Le jeu vit dans le Match ; game.state n'en est que le reflet public, et game.view(sid) le reflet privé de chaque joueur.
 */
export class GridRushGame implements MatchHost {
    public readonly game: Game;
    public readonly dictionaries: Dictionaries;
    public readonly random = new Random();
    private readonly letters: LetterStatsProvider;
    /** File d'attente ranked, partagée par toutes les salles du process. */
    private readonly rankedQueue: RankedQueue;
    /** Statistiques des joueurs (null : pas enregistrées). */
    private readonly playerStats: PlayerStats | null;
    /** Ce que font les joueurs de la partie en cours, pour leurs statistiques. */
    private tally: GameTally | null = null;
    private letterStats: LetterStats | null = null;
    private match: Match | null = null;
    private cancelPhaseTimer: (() => void) | null = null;

    constructor(game: Game, letters: LetterStatsProvider, dictionaries: Dictionaries, rankedQueue = new RankedQueue(), playerStats: PlayerStats | null = null) {
        this.game = game;
        this.playerStats = playerStats;
        this.letters = letters;
        this.dictionaries = dictionaries;
        this.rankedQueue = rankedQueue;

        // Un état repris en cours de partie est gardé : onStart le reprendra. Sinon, état neuf.
        const kept = game.resumed && game.started && game.state.match === game.match && ACTIVE_PHASES.has(game.state.phase);
        if (!kept) game.state = emptyState(game, "waiting", this.mode, this.rules);
        // Un état gardé par une version d'avant les règles n'en a pas : c'étaient celles par défaut.
        else game.state.rules ??= rulesOf(game.state.mode);

        // Les écouteurs sont posés avant tout await : join et start partent juste après le retour du handler.
        game.on("join", ({ player }) => this.onJoin(player));
        game.on("leave", ({ player }) => this.match?.drop(player));
        game.on("change", ({ player, previous }) => this.onChange(player, previous));
        game.on("start", () => this.onStart());
        game.on("stop", () => this.onStop());
        game.on("submit", (submit) => this.onSubmit(submit));
        game.on("input", ({ player, name, data }) => this.match?.input(player, name, data));
        game.on("options", () => void this.checkPlayable());
        game.on("close", ({ reason }) => {
            this.match?.dispose();
            this.log(`fermée (${reason})`);
        });

        this.log(`ouverte en ${game.language}, mode ${this.mode}${game.resumed ? " (reprise)" : ""}`);
        void this.checkPlayable();
    }

    private get state(): GridRushState {
        return this.game.state;
    }

    /** Le mode choisi par l'hôte. */
    private get mode(): GameMode {
        return modeOf(this.game.options);
    }

    /** Les règles de ce mode avec les options de l'hôte. */
    private get rules(): GameRules {
        return rulesOf(this.mode, this.game.options);
    }

    public get stats(): LetterStats {
        if (!this.letterStats) throw new Error("statistiques de lettres pas encore chargées");
        return this.letterStats;
    }

    // ───────────────────────── Évènements de la salle ─────────────────────────

    private onJoin(player: HostedPlayer): void {
        this.state.names[player.sid] = player.name;
        const view = this.game.view(player.sid);
        view.words ??= [];
        this.admit(player);
    }

    /** Fait entrer un joueur dans la partie en cours, si son mode et son moment le permettent. */
    private admit(player: HostedPlayer): void {
        if (player.spectating || !this.match?.admit(player)) return;
        this.tally?.join(player.sid, player);
    }

    /** Un joueur en lice qui passe spectateur abandonne, comme s'il était parti ; un spectateur qui veut jouer est un arrivant. */
    private onChange(player: HostedPlayer, previous: HostedPlayer): void {
        this.state.names[player.sid] = player.name;
        if (player.spectating && !previous.spectating) this.match?.drop(player);
        else if (!player.spectating && previous.spectating) this.admit(player);
    }

    private async onStart(): Promise<void> {
        const signal = this.game.signal;
        const resuming = this.state.match === this.game.match && ACTIVE_PHASES.has(this.state.phase) && this.state.round > 0;
        // Une partie reprise garde son mode et ses règles ; une nouvelle prend ceux de l'hôte.
        const mode = resuming ? this.state.mode : this.mode;
        const rules = resuming ? this.state.rules : this.rules;
        this.tally = null;
        const stats = await this.loadStats();
        if (signal.aborted) return;
        // Mode infini : les mots de la langue, lus dans la base au premier besoin.
        const dictionary = mode === "infinite" ? this.dictionaries.list(this.game.language) : null;
        const unsupported = this.unsupportedReason(stats, mode) ?? (mode === "infinite" && !dictionary ? "dictionary" : null);
        if (unsupported || !stats) {
            this.game.state = { ...emptyState(this.game, "unsupported", mode, rules), unsupported: unsupported ?? "alphabet" };
            this.log(`partie annulée : ${unsupported === "dictionary" ? `pas de dictionnaire ${this.game.language} pour le mode infini` : `langue ${this.game.language} non jouable`}`);
            this.end([]);
            return;
        }
        this.letterStats = stats;
        if (mode === "ranked") this.match = new RankedMatch(this, this.rankedQueue);
        else this.match = dictionary ? new InfiniteMatch(this, dictionary) : new ClassicMatch(this);

        if (resuming) {
            this.tally = this.resumedTally(mode);
            this.match.resume();
            // Ceux qui sont arrivés pendant l'absence du process.
            for (const player of this.game.players.values()) this.admit(player);
            return;
        }
        const players = [...this.game.players.values()].filter((player) => !player.spectating);
        this.game.state = emptyState(this.game, "countdown", mode, rules);
        for (const player of this.game.players.values()) {
            this.state.names[player.sid] = player.name;
            this.game.view(player.sid, { words: [] });
        }
        if (players.length === 0) {
            this.end([]);
            return;
        }
        if (mode !== "ranked") {
            this.tally = new GameTally(this.game.language);
            for (const player of players) this.tally.join(player.sid, player);
        }
        const label = mode === "infinite" ? "infinie" : mode === "ranked" ? "ranked" : mode === "classic5x5" ? "5x5" : "classique";
        const extras = `${rules.bonusRequired ? ", case dorée obligatoire" : ""}, ${rules.minLength} lettres minimum`;
        this.log(`partie ${label} lancée avec ${players.length} joueur(s)${extras}`);
        this.match.begin(players.map((player) => player.sid));
    }

    private onStop(): void {
        this.match?.dispose();
        // Une partie arrêtée avant sa fin ne compte pas dans les statistiques.
        this.tally = null;
        this.cancelPhaseTimer = null;
        this.match = null;
        // Une partie finie garde son résultat affiché (sans décompte : la salle a pu la couper pendant la révélation) ;
        // une partie coupée par la salle revient à l'attente.
        this.state.phaseEndsAt = 0;
        if (this.state.phase !== "over" && this.state.phase !== "unsupported") {
            this.state.phase = "waiting";
            this.state.grid = [];
            this.state.bonusCell = -1;
        }
        this.log("partie arrêtée");
    }

    private onSubmit(submit: HostedSubmit<GridRushState, GridRushView>): void {
        const player = submit.player;
        const data = submit.data as Partial<SubmitData> | undefined;
        const result: WordResult =
            this.match && this.state.phase === "playing"
                ? this.match.submit(player, {
                      typed: submit.typed,
                      path: data?.path,
                      inDictionary: submit.valid || submit.folded,
                      at: this.game.now(),
                  })
                : { ok: false, word: submit.typed, reason: "notPlaying", path: [] };
        this.game.emit(WORD_EVENT, result, { to: player.sid });

        // Le verdict du serveur corrige la base de mots, quel que soit le sort du mot dans la partie.
        this.dictionaries.learn(player.language ?? this.game.language, submit.typed, { valid: submit.valid, folded: submit.folded });
    }

    // ───────────────────────── MatchHost ─────────────────────────

    public schedule(ms: number, next: () => void): void {
        this.cancelPhaseTimer?.();
        this.state.phaseEndsAt = this.game.now() + ms;
        this.state.phaseMs = ms;
        this.cancelPhaseTimer = this.game.after(ms, next);
    }

    public cancelSchedule(): void {
        this.cancelPhaseTimer?.();
        this.cancelPhaseTimer = null;
    }

    /** Termine la partie côté Word Bomb, en réessayant tant que le serveur est indisponible. */
    public end(ranking: readonly string[], scores?: Record<string, number>, outcome?: "loss"): void {
        this.saveStats();
        const signal = this.game.signal;
        const seated = ranking.filter((sid) => {
            const player = this.game.players.get(sid);
            return player !== undefined && !player.spectating;
        });
        const attempt = (): void => {
            const ending =
                seated.length > 0 ? this.game.end({ ranking: seated, ...(scores && { scores }), ...(outcome && { outcome }) }) : this.game.abort();
            ending.catch((error: unknown) => {
                const retry = error instanceof WordBombError && END_RETRY_CODES.has(error.code);
                if (retry && !signal.aborted) this.game.after(END_RETRY_MS, attempt);
                else if (!signal.aborted) this.log(`fin de partie refusée : ${String(error)}`);
            });
        };
        attempt();
    }

    // ───────────────────────── Statistiques ─────────────────────────

    public forget(sid: string): void {
        this.tally?.forget(sid);
    }

    public placed(sid: string, word: string): void {
        this.tally?.placed(sid, word);
    }

    /** Enregistre la partie qui finit (une seule fois). Une base en panne ne bloque jamais la fin de partie. */
    private saveStats(): void {
        const tally = this.tally;
        this.tally = null;
        if (!tally || !this.playerStats) return;
        try {
            this.playerStats.record(tally.result(this.state.winner));
        } catch (error) {
            this.log(`statistiques non enregistrées : ${String(error)}`);
        }
    }

    /**
     * Après un redémarrage du process, au mieux : les joueurs de la partie encore dans la salle (on ne connaît pas
     * le compte des autres), et les mots de leur vue (la manche en cours ; ceux des manches d'avant sont perdus).
     * Une partie classique reprise déjà finie a pu être enregistrée avant le redémarrage : elle ne l'est pas une seconde fois.
     * Une partie infinie en phase over n'est enregistrée qu'à la fin de sa révélation (game.end) : elle l'est.
     */
    private resumedTally(mode: GameMode): GameTally | null {
        if (mode === "ranked" || (this.state.phase === "over" && mode !== "infinite")) return null;
        const tally = new GameTally(this.game.language);
        const sids = new Set([...this.state.alive, ...this.state.out.map((out) => out.sid), ...Object.keys(this.state.wordCounts)]);
        for (const sid of sids) {
            const player = this.game.players.get(sid);
            if (!player) continue;
            tally.join(sid, player);
            for (const found of this.game.view(sid).words ?? []) tally.placed(sid, found.word);
        }
        return tally;
    }

    public nameOf(sid: string): string {
        return this.game.players.get(sid)?.name ?? this.state.names[sid] ?? "?";
    }

    public log(message: string): void {
        console.log(`[${this.game.key.slice(0, 8)}] ${message}`);
    }

    // ───────────────────────── Langue ─────────────────────────

    private async loadStats(): Promise<LetterStats | null> {
        try {
            return await this.letters.get(this.game.language);
        } catch (error) {
            this.log(`statistiques de lettres indisponibles pour ${this.game.language} : ${String(error)}`);
            return null;
        }
    }

    /** Pourquoi la salle ne peut pas jouer dans ce mode, ou null si elle peut. */
    private unsupportedReason(stats: LetterStats | null, mode: GameMode): UnsupportedReason | null {
        if (!stats) return "alphabet";
        if (mode === "infinite" && !this.dictionaries.has(this.game.language)) return "dictionary";
        return null;
    }

    /** Affiche dès le lobby le mode choisi et si la salle peut y jouer (langue, dictionnaire du mode infini). */
    private async checkPlayable(): Promise<void> {
        const stats = await this.loadStats();
        const phase = this.state.phase;
        if (phase !== "waiting" && phase !== "unsupported" && phase !== "over") return;
        const mode = this.mode;
        const unsupported = this.unsupportedReason(stats, mode);
        this.state.language = this.game.language;
        // Le résultat d'une partie finie reste affiché tant que la salle peut rejouer dans le mode choisi.
        if (phase === "over" && !unsupported) return;
        this.state.mode = mode;
        this.state.rules = this.rules;
        this.state.phase = unsupported ? "unsupported" : "waiting";
        this.state.unsupported = unsupported;
    }
}
