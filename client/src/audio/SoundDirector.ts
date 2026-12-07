import type { GridRushState, Phase, WordResult } from "../../../src/shared/protocol.ts";
import { letterCount } from "../../../src/shared/qu.ts";
import type { GameSounds } from "./GameSounds.ts";

/** Secondes de fin de manche pendant lesquelles on entend un tic. */
const TICK_FROM_S = 10;
const URGENT_FROM_S = 3;
/** Délai entre le son de fin de manche et la fanfare, quand c'était la dernière manche. */
const VICTORY_AFTER_ROUND_END_S = 0.7;

/**
 * Décide quand jouer quoi, à partir de l'état et du temps.
 * Ne joue rien pour ce qui s'est passé avant l'arrivée du joueur dans la salle.
 */
export class SoundDirector {
    private readonly sounds: GameSounds;
    private known = false;
    private lastPhase: Phase | null = null;
    private lastRound = 0;
    private lastTick = -1;
    /** Dernière partie (state.match) dont la victoire a déjà été jouée. */
    private celebrated = -1;

    constructor(sounds: GameSounds) {
        this.sounds = sounds;
    }

    public onState(state: GridRushState): void {
        if (!this.known) {
            // Premier état reçu : on note où en est la partie, sans rien jouer.
            this.known = true;
            if (state.winner !== null) this.celebrated = state.match;
            this.remember(state);
            return;
        }

        const roundEnded = this.lastPhase === "playing" && state.round === this.lastRound && (state.phase === "recap" || state.phase === "over");
        if (roundEnded) this.sounds.roundEnd();

        if (state.winner !== null && this.celebrated !== state.match) {
            this.celebrated = state.match;
            this.sounds.victory(roundEnded ? VICTORY_AFTER_ROUND_END_S : 0);
        }
        this.remember(state);
    }

    /** Appelé souvent : tics des dernières secondes de la manche. */
    public onTick(state: GridRushState, now: number): void {
        if (state.phase !== "playing" || state.phaseEndsAt <= 0) {
            this.lastTick = -1;
            return;
        }
        const seconds = Math.ceil((state.phaseEndsAt - now) / 1000);
        if (seconds < 1 || seconds > TICK_FROM_S || seconds === this.lastTick) return;
        this.lastTick = seconds;
        this.sounds.tick(seconds <= URGENT_FROM_S);
    }

    public onResult(result: WordResult): void {
        if (result.ok) this.sounds.wordFound(letterCount(result.word), result.bonus);
        else this.sounds.rejected();
    }

    private remember(state: GridRushState): void {
        this.lastPhase = state.phase;
        this.lastRound = state.round;
    }
}
