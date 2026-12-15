import { rulesOf, type GameRules } from "../../src/shared/options.ts";
import { GIVE_UP_INPUT, WORD_EVENT, type GridRushState, type GridRushView, type SubmitData, type WordResult } from "../../src/shared/protocol.ts";
import { letterCount, wordForms } from "../../src/shared/qu.ts";
import { GameSounds } from "./audio/GameSounds.ts";
import { SoundDirector } from "./audio/SoundDirector.ts";
import { SoundEngine } from "./audio/SoundEngine.ts";
import { GiveUpOffer } from "./GiveUpOffer.ts";
import { I18n } from "./I18n.ts";
import { h } from "./util/dom.ts";
import { FinalView } from "./views/FinalView.ts";
import { GiveUpButton } from "./views/GiveUpButton.ts";
import { GridView } from "./views/GridView.ts";
import { HeaderView } from "./views/HeaderView.ts";
import { MessageView } from "./views/MessageView.ts";
import { MuteButton } from "./views/MuteButton.ts";
import { RecapView } from "./views/RecapView.ts";
import { RevealView } from "./views/RevealView.ts";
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
    /** Une forme déjà placée par le joueur, sautée : si les autres sont refusées, c'est un mot déjà trouvé. */
    placed: string | null;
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
    private readonly reveal: RevealView;
    private readonly giveUp: GiveUpButton;
    private readonly giveUpOffer: GiveUpOffer;
    private readonly words: WordListView;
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
        this.reveal = new RevealView(this.i18n);
        this.words = new WordListView(this.i18n);
        const giveUp = () => this.wb.send(GIVE_UP_INPUT, null);
        this.giveUp = new GiveUpButton(this.i18n, giveUp);
        this.giveUpOffer = new GiveUpOffer(wb, this.i18n, giveUp);
        this.header.addControl(this.giveUp.el);
        this.header.addControl(new MuteButton(this.i18n, (muted) => this.audio.setMuted(muted)).el);

        document.documentElement.lang = wb.language;
        root.append(
            this.header.el,
            this.banner,
            this.wordBar.el,
            h("div", { class: "stage" }, this.grid.el, this.message.el, this.recap.el, this.final.el, this.reveal.el),
            this.words.el,
        );
    }

    public start(): void {
        const wb = this.wb;
        wb.on("state", (state) => {
            if (state?.phase) {
                this.director.onState(state);
                this.giveUpOffer.onState(state, this.me);
            }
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

    /** Les règles de la partie (celles par défaut pour un état d'avant leur ajout). */
    private get rules(): GameRules {
        const state = this.wb.state;
        return state?.rules ?? rulesOf(state?.mode ?? "classic");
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
        const rules = this.rules;
        const forms = wordForms(path.map((cell) => state.grid[cell] ?? "")).filter((form) => letterCount(form) >= rules.minLength);
        if (forms.length === 0) {
            this.wordBar.result({ ok: false, word, reason: "tooShort", path }, rules.minLength);
            // Un simple clic sur une case n'est pas une tentative : pas de son.
            if (path.length > 1) this.sounds.rejected();
            return;
        }
        if (rules.bonusRequired && !path.includes(state.bonusCell)) {
            this.showResult({ ok: false, word: forms[0]!, reason: "noBonus", path });
            return;
        }
        this.tryNext({ path, queue: forms, current: "", shown: forms[0]!, placed: null });
    }

    /**
     * Envoie la forme suivante d'un mot, ou conclut quand il n'en reste plus.
     * Les formes déjà placées sont sautées : sur un chemin Qu où QUI et QI sont deux mots, retracer le chemin
     * après QUI essaie QI (sans quoi QI ne pourrait jamais être placé, et le mode infini jamais complété).
     */
    private tryNext(attempt: Attempt): void {
        const placed = (form: string) => this.myWords.some((found) => found.word === form);
        let word = attempt.queue.shift();
        while (word !== undefined && placed(word)) {
            attempt.placed ??= word;
            word = attempt.queue.shift();
        }
        if (word === undefined) {
            this.attempt = null;
            // Les autres formes sont refusées : c'est un mot déjà trouvé que le joueur a retracé.
            if (attempt.placed !== null) this.showResult({ ok: false, word: attempt.placed, reason: "alreadyFound", path: attempt.path });
            else this.showResult({ ok: false, word: attempt.shown, reason: "notAWord", path: attempt.path });
            return;
        }
        attempt.current = word;
        this.attempt = attempt;
        const data: SubmitData = { path: attempt.path };
        this.wb.submit(word, data);
        this.wordBar.pending(attempt.shown);
    }

    private onResult(result: WordResult): void {
        const attempt = this.attempt;
        if (attempt && result.word === attempt.current) {
            // Refusée par le dictionnaire : on essaie la forme suivante sans rien montrer (tryNext conclut s'il n'y en a plus).
            if (!result.ok && result.reason === "notAWord") return this.tryNext(attempt);
            this.attempt = null;
        }
        this.showResult(result);
    }

    private showResult(result: WordResult): void {
        this.wordBar.result(result, this.rules.minLength);
        this.grid.flash(result.path, result.ok);
        this.director.onResult(result);
    }

    private render(): void {
        const state = this.wb.state;
        const now = this.wb.now();
        if (!state || !state.phase) {
            this.showPanel("message");
            this.message.waiting();
            return;
        }
        const me = this.me;
        const phase = state.phase;
        const playing = this.isPlaying(state);

        this.header.render(state, me, now);
        this.grid.setGrid(state.grid, state.bonusCell, this.rules);
        this.grid.setEnabled(phase === "playing" && playing);
        const infinite = state.mode === "infinite";
        this.words.render(this.myWords, infinite ? state.total : 0);
        this.giveUp.show(infinite && playing && (phase === "countdown" || phase === "playing"));
        // Pendant le récap, les mots de chacun sont dans le panneau ; les spectateurs n'ont pas de liste.
        this.words.show(playing && (phase === "playing" || phase === "countdown"));
        if (phase !== "playing") this.wordBar.clear();

        const inMatch = phase === "countdown" || phase === "playing" || phase === "recap";
        const myOut = me === null ? undefined : state.out.find((out) => out.sid === me);
        // Assis mais pas en lice, sans avoir été éliminé : arrivé (ou revenu) trop tard pour cette partie.
        const watching = this.wb.me?.spectating === false ? "waitingBanner" : "spectatorBanner";
        const banner = myOut?.reason === "gaveUp" ? "gaveUpBanner" : myOut?.reason === "eliminated" ? "eliminatedBanner" : watching;
        this.banner.textContent = inMatch && !playing ? this.i18n.t(banner) : "";
        this.banner.hidden = this.banner.textContent === "";

        switch (phase) {
            case "waiting":
                this.message.waiting(state.mode, this.rules);
                this.showPanel("message");
                break;
            case "queue":
                this.showPanel("message");
                break;
            case "unsupported":
                this.message.unsupported(state.unsupported);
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
                if (infinite && state.reveal) {
                    this.reveal.render(state, me);
                    this.showPanel("reveal");
                } else {
                    this.final.render(state, me);
                    this.showPanel("final");
                }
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
        if (state.phase === "queue") this.message.queue(now - state.startedAt, state.ladder, this.isPlaying(state));
        if (state.phase === "countdown") {
            const msLeft = state.phaseEndsAt > 0 ? state.phaseEndsAt - now : null;
            if (state.mode === "ranked" && state.round === 1 && state.duel) this.message.duelIntro(state.duel, this.me, msLeft, state.duelWins);
            else this.message.countdown(state.round, msLeft);
        }
        if (state.phase === "over" && state.mode !== "infinite") this.final.tick(state, now);
        if (state.phase === "recap") this.recap.tick(state, now);
        if (state.phase === "over" && state.mode === "infinite") this.reveal.tick(state, now);
    }

    private showPanel(panel: "message" | "recap" | "final" | "reveal" | null): void {
        this.message.show(panel === "message");
        this.recap.show(panel === "recap");
        this.final.show(panel === "final");
        this.reveal.show(panel === "reveal");
        this.grid.el.classList.toggle("dimmed", panel !== null);
    }
}
