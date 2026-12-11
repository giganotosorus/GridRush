import { CONFIG } from "../config.ts";
import type { OutPlayer } from "../shared/protocol.ts";
import type { Random } from "../util/Random.ts";

/** Une manche de duel jouée : son gagnant, et s'il a été tiré au sort parmi des ex æquo. */
export interface RoundResult {
    winner: string;
    tie: boolean;
}

/**
 * La progression d'une partie : qui est encore en lice, qui est sorti et quand.
 * Seul en démarrant, un joueur joue une manche et la partie s'arrête.
 * À deux en démarrant (duel), chaque manche se gagne au score de la manche (les points ne se cumulent pas) :
 * le premier à CONFIG.duelWins manches gagnées l'emporte, une manche à égalité est attribuée au hasard.
 */
export class Tournament {
    private readonly aliveSet: Set<string>;
    private readonly outList: OutPlayer[];
    private roundNumber: number;
    private readonly solo: boolean;
    public readonly duel: boolean;
    /** Manches gagnées, par joueur. */
    private readonly winsMap: Map<string, number>;

    constructor(players: Iterable<string>, out: OutPlayer[] = [], round = 0, wins: Record<string, number> = {}) {
        this.aliveSet = new Set(players);
        this.outList = [...out];
        this.roundNumber = round;
        const started = this.aliveSet.size + this.outList.length;
        this.solo = started === 1;
        this.duel = started === 2;
        this.winsMap = new Map(Object.entries(wins));
    }

    /** Manches à gagner pour remporter un duel, 0 hors duel. */
    public get duelWins(): number {
        return this.duel ? CONFIG.duelWins : 0;
    }

    /**
     * Enregistre une manche de duel terminée : le meilleur score de la manche la gagne.
     * À égalité en tête, le gagnant est tiré au sort (sinon deux joueurs qui ne marquent rien
     * feraient durer le duel à l'infini). Renvoie le gagnant de la manche, ou null sans joueur.
     */
    public addRound(scores: ReadonlyArray<{ sid: string; score: number }>, random: Random): RoundResult | null {
        if (scores.length === 0) return null;
        const best = Math.max(...scores.map((player) => player.score));
        const top = scores.filter((player) => player.score === best);
        const winner = random.pick(top).sid;
        this.winsMap.set(winner, this.winsOf(winner) + 1);
        return { winner, tie: top.length > 1 };
    }

    public winsOf(sid: string): number {
        return this.winsMap.get(sid) ?? 0;
    }

    public get wins(): Record<string, number> {
        return Object.fromEntries(this.winsMap);
    }

    /** Duel : le joueur qui a atteint le nombre de manches à gagner, s'il y en a un. */
    public get duelChampion(): string | null {
        if (!this.duel) return null;
        return this.alive.find((sid) => this.winsOf(sid) >= this.duelWins) ?? null;
    }

    public get round(): number {
        return this.roundNumber;
    }

    public get alive(): string[] {
        return [...this.aliveSet];
    }

    public get out(): OutPlayer[] {
        return [...this.outList];
    }

    public isAlive(sid: string): boolean {
        return this.aliveSet.has(sid);
    }

    public nextRound(): number {
        return ++this.roundNumber;
    }

    public eliminate(sid: string, name: string): void {
        this.remove(sid, name, "eliminated");
    }

    /** Le joueur a quitté la salle ou est passé spectateur. */
    public leave(sid: string, name: string): void {
        this.remove(sid, name, "left");
    }

    private remove(sid: string, name: string, reason: OutPlayer["reason"]): void {
        if (!this.aliveSet.delete(sid)) return;
        this.outList.push({ sid, name, round: this.roundNumber, reason });
    }

    /**
     * La partie est jouée : il reste au plus un joueur (ou personne), ou la manche solo est finie.
     * `roundFinished` : la manche en cours est terminée (récap).
     */
    public isDecided(roundFinished: boolean): boolean {
        if (this.aliveSet.size === 0) return true;
        if (this.solo) return roundFinished;
        return this.aliveSet.size === 1;
    }

    public get winner(): string | null {
        return this.aliveSet.size === 1 ? this.alive[0]! : null;
    }

    /** Classement final : le gagnant, puis les sortis du plus tardif au plus précoce. */
    public ranking(): string[] {
        const ranking = this.winner ? [this.winner] : [];
        for (let i = this.outList.length - 1; i >= 0; i--) ranking.push(this.outList[i]!.sid);
        return ranking;
    }
}
