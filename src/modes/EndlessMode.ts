import { CONFIG } from "../config.ts";
import type { Round } from "../game/Round.ts";
import type { Tournament } from "../game/Tournament.ts";
import type { RoundRecap } from "../shared/protocol.ts";
import type { GameMode, MatchOutcome, RoundEnd } from "./GameMode.ts";

/**
 * Mode infini : une seule grille, sans limite de temps et sans élimination. La manche finit :
 * - quand tous les mots de la grille ont été placés, si un GridSolver les connaît pour la langue ;
 * - sinon (ou avant), quand plus de CONFIG.endlessStopShare des joueurs en lice a voté pour terminer ;
 * - ou quand il ne reste personne.
 * Le récap montre alors les mots de la grille que personne n'a trouvés (si la liste est connue),
 * et le classement se fait au score.
 */
export class EndlessMode implements GameMode {
    public readonly id = "endless";
    public readonly label = { fr: "Infini", en: "Endless" };
    public readonly stopVote = true;
    public readonly needsSolutions = true;

    public roundMs(): null {
        return null;
    }

    public duelWins(): number {
        return 0;
    }

    public isRoundOver(round: Round): boolean {
        if (round.allFound()) return true;
        return round.size > 0 && round.stopVoters.length > round.size * CONFIG.endlessStopShare;
    }

    public closeRound(): RoundEnd {
        return { eliminated: [], tie: false, noElimination: false };
    }

    public isDecided(tournament: Tournament, roundFinished: boolean): boolean {
        return roundFinished || tournament.alive.length === 0;
    }

    /** Les joueurs restés jusqu'au bout, au score de la manche, puis ceux partis avant, du plus tardif au plus précoce. */
    public result(tournament: Tournament, recap: RoundRecap | null): MatchOutcome {
        const stayed = (recap?.players ?? []).filter((player) => tournament.isAlive(player.sid));
        const left = tournament.out.map((out) => out.sid).reverse();
        return {
            ranking: [...stayed.map((player) => player.sid), ...left],
            winner: stayed[0]?.sid ?? null,
            scores: Object.fromEntries(stayed.map((player) => [player.sid, player.score])),
        };
    }
}
