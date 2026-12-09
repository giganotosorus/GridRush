import {
    MIN_WORD_LENGTH,
    STOP_VOTE_INPUT,
    WORD_EVENT,
    modeIdOf,
    type GridRushState,
    type GridRushView,
    type StopVoteData,
    type SubmitData,
    type WordResult,
} from "../../src/shared/protocol.ts";
import { letterCount, wordForms } from "../../src/shared/qu.ts";
import { GameSounds } from "./audio/GameSounds.ts";
import { SoundDirector } from "./audio/SoundDirector.ts";
import { SoundEngine } from "./audio/SoundEngine.ts";
import { I18n } from "./I18n.ts";
import { modeUi } from "./modes.ts";
import { h } from "./util/dom.ts";
import { FinalView } from "./views/FinalView.ts";
import { GridView } from "./views/GridView.ts";
import { HeaderView } from "./views/HeaderView.ts";
import { MessageView } from "./views/MessageView.ts";
import { MuteButton } from "./views/MuteButton.ts";
import { RecapView } from "./views/RecapView.ts";
import { StopVoteButton } from "./views/StopVoteButton.ts";
import { WordBar } from "./views/WordBar.ts";
import { WordListView } from "./views/WordListView.ts";

const TICK_MS = 100;

/**
 * Un mot relâché dont le chemin passe par une case Qu peut s'écrire de plusieurs façons (QU ou Q) :
 * on les fait juger une par une, dans l'ordre, jusqu'à la première acceptée.
 */
interface Attempt {
    path: number[];
    /** Formes pas encore envoyées. */
    queue: string[];
    /** La forme en cours de jugement. */
    current: string;
    /** La forme affichée si toutes sont refusées. */
    shown: string;
}

/**
 * Le client d'un joueur : écoute wb (état public, vue privée, évènements) et répartit
 * le rendu entre les vues. Ne décide de rien : le process juge chaque mot.
 */
export class GridRushClient {
    private readonly wb: Wb<GridRushState, GridRushView>;
    private readonly i18n: I18n;
    private readonly header: HeaderView;
    private readonly banner = h("p", { class: "banner" });
    private readonly wordBar: WordBar;
    private readonly grid: GridView;
    private readonly message: MessageView;
    private readonly recap: RecapView;
    private readonly final: FinalView;
    private readonly words: WordListView;
    private readonly stopVote: StopVoteButton;
    private readonly audio = new SoundEngine();
    private readonly sounds = new GameSounds(this.audio);
    private readonly director = new SoundDirector(this.sounds);
    private attempt: Attempt | null = null;

    constructor(wb: Wb<GridRushState, GridRushView>, root: HTMLElement) {
        this.wb = wb;
        this.i18n = new I18n(wb.language);
        this.header = new HeaderView(this.i18n);
        this.wordBar = new WordBar(this.i18n);
        this.grid = new GridView({
            onSelect: (word) => this.wordBar.tracing(word),
            onRelease: (word, path) => this.submit(word, path),
        });
        this.message = new MessageView(this.i18n);
        this.recap = new RecapView(this.i18n);
        this.final = new FinalView(this.i18n);
        this.words = new WordListView(this.i18n);
        this.stopVote = new StopVoteButton(this.i18n, (stop) => this.voteStop(stop));
        this.header.addControl(this.stopVote.el);
        this.header.addControl(new MuteButton(this.i18n, (muted) => this.audio.setMuted(muted)).el);

        document.documentElement.lang = wb.language;
        root.append(
            this.header.el,
            this.banner,
            this.wordBar.el,
            h("div", { class: "stage" }, this.grid.el, this.message.el, this.recap.el, this.final.el),
            this.words.el,
        );
    }

    public start(): void {
        const wb = this.wb;
        wb.on("state", (state) => {
            if (state?.phase) this.director.onState(state);
            this.render();
        });
        wb.on("volume", (volume) => this.audio.setVolume(volume));
        // Le navigateur n'autorise le son qu'après un geste du joueur dans le cadre du jeu.
        for (const type of ["pointerdown", "keydown"] as const) addEventListener(type, () => this.audio.unlock(), { capture: true });
        wb.on("view", () => this.render());
        wb.on("players", () => this.render());
        wb.event<WordResult>(WORD_EVENT, (result) => this.onResult(result));
        setInterval(() => this.tick(), TICK_MS);
        this.render();
    }

    private get me(): string | null {
        return this.wb.me?.sid ?? null;
    }

    private get myWords() {
        return this.wb.view?.words ?? [];
    }

    /** Le joueur est en lice dans la manche en cours. */
    private isPlaying(state: GridRushState): boolean {
        const me = this.me;
        return me !== null && state.alive.includes(me);
    }

    private submit(word: string, path: number[]): void {
        const state = this.wb.state;
        if (!state || state.phase !== "playing" || !this.isPlaying(state)) return;
        this.attempt = null;
        const forms = wordForms(path.map((cell) => state.grid[cell] ?? "")).filter((form) => letterCount(form) >= MIN_WORD_LENGTH);
        if (forms.length === 0) {
            this.wordBar.result({ ok: false, word, reason: "tooShort", path });
            // Un simple clic sur une case n'est pas une tentative : pas de son.
            if (path.length > 1) this.sounds.rejected();
            return;
        }
        this.tryNext({ path, queue: forms, current: "", shown: forms[0]! });
    }

    /** Envoie la forme suivante d'un mot, ou conclut quand il n'en reste plus. */
    private tryNext(attempt: Attempt): void {
        const word = attempt.queue.shift();
        if (word === undefined) {
            this.attempt = null;
            this.showResult({ ok: false, word: attempt.shown, reason: "notAWord", path: attempt.path });
            return;
        }
        // Les formes précédentes ont été refusées : si celle-ci est déjà placée, c'est elle que le joueur a retracée.
        if (this.myWords.some((found) => found.word === word)) {
            this.attempt = null;
            this.showResult({ ok: false, word, reason: "alreadyFound", path: attempt.path });
            return;
        }
        attempt.current = word;
        this.attempt = attempt;
        const data: SubmitData = { path: attempt.path };
        this.wb.submit(word, data);
        this.wordBar.pending(attempt.shown);
    }

    private voteStop(stop: boolean): void {
        const data: StopVoteData = { stop };
        this.wb.send(STOP_VOTE_INPUT, data);
    }

    private onResult(result: WordResult): void {
        const attempt = this.attempt;
        if (attempt && result.word === attempt.current) {
            // Refusée par le dictionnaire : on essaie la forme suivante sans rien montrer.
            if (!result.ok && result.reason === "notAWord" && attempt.queue.length > 0) return this.tryNext(attempt);
            this.attempt = null;
            if (!result.ok && result.reason === "notAWord") result = { ...result, word: attempt.shown };
        }
        this.showResult(result);
    }

    private showResult(result: WordResult): void {
        this.wordBar.result(result);
        this.grid.flash(result.path, result.ok);
        this.director.onResult(result);
    }

    private render(): void {
        const state = this.wb.state;
        const now = this.wb.now();
        if (!state || !state.phase) {
            this.showPanel("message");
            this.message.waiting(modeIdOf(this.wb.options.mode));
            return;
        }
        const me = this.me;
        const phase = state.phase;
        const playing = this.isPlaying(state);

        this.header.render(state, me, now);
        this.stopVote.render(state, me);
        this.grid.setGrid(state.grid, state.bonusCell);
        this.grid.setEnabled(phase === "playing" && playing);
        this.words.render(this.myWords);
        // Pendant le récap, les mots de chacun sont dans le panneau ; les spectateurs n'ont pas de liste.
        this.words.show(playing && (phase === "playing" || phase === "countdown"));
        if (phase !== "playing") this.wordBar.clear();

        const inMatch = phase === "countdown" || phase === "playing" || phase === "recap";
        const eliminated = me !== null && state.out.some((out) => out.sid === me);
        this.banner.textContent = inMatch && !playing ? this.i18n.t(eliminated ? "eliminatedBanner" : "spectatorBanner") : "";
        this.banner.hidden = this.banner.textContent === "";

        switch (phase) {
            case "waiting":
                this.message.waiting(modeIdOf(state.mode));
                this.showPanel("message");
                break;
            case "unsupported":
                this.message.unsupported();
                this.showPanel("message");
                break;
            case "countdown":
                this.showPanel("message");
                break;
            case "playing":
                this.showPanel(null);
                break;
            case "recap":
                this.recap.render(state, me);
                this.showPanel("recap");
                break;
            case "over":
                this.final.render(state, me);
                this.showPanel("final");
                break;
        }
        this.tick();
    }

    /** Ce qui bouge avec le temps : chronos et comptes à rebours. */
    private tick(): void {
        const state = this.wb.state;
        if (!state?.phase) return;
        const now = this.wb.now();
        this.header.tick(state, now);
        this.director.onTick(state, now);
        if (state.phase === "countdown") {
            const title = modeUi(state.mode).numberedRounds ? this.i18n.round(state.round) : this.i18n.modeName(modeIdOf(state.mode));
            this.message.countdown(title, state.phaseEndsAt > 0 ? state.phaseEndsAt - now : null);
        }
        if (state.phase === "recap") this.recap.tick(state, now);
    }

    private showPanel(panel: "message" | "recap" | "final" | null): void {
        this.message.show(panel === "message");
        this.recap.show(panel === "recap");
        this.final.show(panel === "final");
        this.grid.el.classList.toggle("dimmed", panel !== null);
    }
}
