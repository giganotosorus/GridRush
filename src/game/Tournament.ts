import type { OutPlayer } from "../shared/protocol.ts";

/**
 * La progression d'une partie : qui est encore en lice, qui est sorti et quand.
 * Seul en démarrant, un joueur joue une manche et la partie s'arrête.
 */
export class Tournament {
    private readonly aliveSet: Set<string>;
    private readonly outList: OutPlayer[];
    private roundNumber: number;
    private readonly solo: boolean;

    constructor(players: Iterable<string>, out: OutPlayer[] = [], round = 0) {
        this.aliveSet = new Set(players);
        this.outList = [...out];
        this.roundNumber = round;
        this.solo = this.aliveSet.size + this.outList.length === 1;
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
