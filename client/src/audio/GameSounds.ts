import type { SoundEngine } from "./SoundEngine.ts";

/** Gamme pentatonique de do (C5 → E6) : toutes les notes sonnent bien ensemble, aucune dissonance en boucle. */
const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
const SPARKLE = 1567.98; // sol 6, pour la case bonus

/** Les bruitages de GridRush, construits sur SoundEngine. */
export class GameSounds {
    private readonly engine: SoundEngine;

    constructor(engine: SoundEngine) {
        this.engine = engine;
    }

    /**
     * Mot trouvé : deux notes douces et brèves, d'autant plus aiguës que le mot est long,
     * légèrement désaccordées au hasard pour ne jamais sonner exactement pareil.
     * Une petite note brillante en plus si le mot passe par la case bonus.
     */
    public wordFound(letters: number, bonus: boolean): void {
        const step = Math.min(Math.max(letters - 3, 0), 5);
        const detune = () => (Math.random() - 0.5) * 16;
        const low = SCALE[step]!;
        const high = SCALE[step + 2]!;
        this.engine.tone({ freq: low, duration: 0.18, gain: 0.16, detune: detune() });
        this.engine.tone({ freq: low * 2, duration: 0.1, gain: 0.025, detune: detune() });
        this.engine.tone({ freq: high, at: 0.07, duration: 0.24, gain: 0.15, detune: detune() });
        this.engine.tone({ freq: high * 2, at: 0.07, duration: 0.12, gain: 0.02, detune: detune() });
        if (bonus) {
            this.engine.tone({ freq: SPARKLE, at: 0.15, duration: 0.3, type: "triangle", gain: 0.07 });
            this.engine.tone({ freq: SPARKLE * 1.5, at: 0.19, duration: 0.25, gain: 0.03 });
        }
    }

    /** Mot refusé : un « bloup » grave qui descend, bref et feutré. */
    public rejected(): void {
        this.engine.tone({ freq: 220, glideTo: 150, duration: 0.14, gain: 0.12, attack: 0.01 });
    }

    /** Tic des 10 dernières secondes ; un peu plus présent pour les 3 dernières. */
    public tick(urgent: boolean): void {
        this.engine.tone({ freq: urgent ? 880 : 660, duration: 0.05, type: "triangle", gain: urgent ? 0.09 : 0.06, attack: 0.002 });
    }

    /** Fin d'une manche : trois notes qui descendent, « temps écoulé ». */
    public roundEnd(): void {
        const notes = [783.99, 659.25, 523.25];
        notes.forEach((freq, i) => {
            const last = i === notes.length - 1;
            this.engine.tone({ freq, at: i * 0.12, duration: last ? 0.5 : 0.22, type: "triangle", gain: 0.12 });
        });
        this.engine.tone({ freq: 261.63, at: 0.24, duration: 0.55, gain: 0.1 });
    }

    /** Gagnant connu : arpège montant puis accord tenu. */
    public victory(delay = 0): void {
        const arpeggio = [523.25, 659.25, 783.99];
        arpeggio.forEach((freq, i) => this.engine.tone({ freq, at: delay + i * 0.11, duration: 0.28, type: "triangle", gain: 0.11 }));
        const chordAt = delay + arpeggio.length * 0.11 + 0.03;
        for (const freq of [523.25, 659.25, 783.99, 1046.5]) {
            this.engine.tone({ freq, at: chordAt, duration: 1.3, type: "triangle", gain: 0.07, attack: 0.02 });
            this.engine.tone({ freq: freq * 2, at: chordAt, duration: 0.8, gain: 0.012, attack: 0.02 });
        }
        this.engine.tone({ freq: 261.63, at: chordAt, duration: 1.4, gain: 0.09, attack: 0.02 });
    }
}
