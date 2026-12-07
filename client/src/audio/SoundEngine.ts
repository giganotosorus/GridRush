export interface ToneOptions {
    /** Fréquence de départ, en Hz. */
    freq: number;
    /** Décalage en secondes par rapport à maintenant. */
    at?: number;
    /** Durée totale de la note, en secondes. */
    duration: number;
    type?: OscillatorType;
    /** Volume crête de la note (avant le volume général). */
    gain?: number;
    /** Montée du volume, en secondes. */
    attack?: number;
    /** Fréquence d'arrivée : la note glisse vers elle. */
    glideTo?: number;
    /** Désaccord en cents. */
    detune?: number;
}

/** Volume général maximal : les sons restent en retrait par rapport à ceux de Word Bomb. */
const MASTER_LEVEL = 0.6;
const SILENT = 0.0001;

/**
 * Synthèse Web Audio de bas niveau : aucune ressource à charger, tout est généré.
 * Suit le volume de jeu du joueur (wb.volume) et un réglage muet propre à GridRush.
 * Le navigateur n'autorise le son qu'après un geste du joueur : `unlock()` sur le premier clic ou appui.
 */
export class SoundEngine {
    private context: AudioContext | null = null;
    private master: GainNode | null = null;
    private volume = 1;
    private mutedFlag = false;

    public get muted(): boolean {
        return this.mutedFlag;
    }

    public setMuted(muted: boolean): void {
        this.mutedFlag = muted;
        this.applyLevel();
    }

    /** Volume de jeu du joueur, de 0 à 1. */
    public setVolume(volume: number): void {
        this.volume = Math.min(1, Math.max(0, volume));
        this.applyLevel();
    }

    /** À appeler sur un geste du joueur : crée ou relance le contexte audio. */
    public unlock(): void {
        if (!this.context) {
            this.context = new AudioContext();
            this.master = this.context.createGain();
            this.master.connect(this.context.destination);
            this.applyLevel();
        }
        if (this.context.state === "suspended") void this.context.resume();
    }

    /** Le son peut sortir maintenant (contexte lancé, volume non nul, pas muet). */
    public get audible(): boolean {
        return this.context?.state === "running" && this.level > 0;
    }

    /** Joue une note avec une enveloppe douce (montée rapide, extinction exponentielle). */
    public tone(options: ToneOptions): void {
        const context = this.context;
        const master = this.master;
        // Un contexte suspendu n'avance pas : les notes s'empileraient et sortiraient d'un coup plus tard.
        if (!context || !master || !this.audible) return;

        const start = context.currentTime + (options.at ?? 0);
        const end = start + options.duration;
        const attack = Math.min(options.attack ?? 0.005, options.duration / 2);

        const oscillator = context.createOscillator();
        oscillator.type = options.type ?? "sine";
        oscillator.frequency.setValueAtTime(options.freq, start);
        if (options.glideTo) oscillator.frequency.exponentialRampToValueAtTime(options.glideTo, end);
        oscillator.detune.value = options.detune ?? 0;

        const envelope = context.createGain();
        envelope.gain.setValueAtTime(SILENT, start);
        envelope.gain.exponentialRampToValueAtTime(options.gain ?? 0.2, start + attack);
        envelope.gain.exponentialRampToValueAtTime(SILENT, end);

        oscillator.connect(envelope).connect(master);
        oscillator.start(start);
        oscillator.stop(end + 0.02);
        oscillator.onended = () => envelope.disconnect();
    }

    private get level(): number {
        return this.mutedFlag ? 0 : this.volume * MASTER_LEVEL;
    }

    private applyLevel(): void {
        if (this.master && this.context) this.master.gain.setTargetAtTime(this.level, this.context.currentTime, 0.02);
    }
}
