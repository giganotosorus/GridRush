import { test } from "node:test";
import assert from "node:assert/strict";
import { GiveUpOffer, type OfferPopups } from "../client/src/GiveUpOffer.ts";
import { I18n } from "../client/src/I18n.ts";
import type { GridRushState, OutPlayer } from "../src/shared/protocol.ts";

/** Les toasts de Word Bomb : un seul ouvert, un nouveau ferme l'ancien (réponse null). */
class FakePopups implements OfferPopups {
    public readonly asked: Array<{ text: string; from: string }> = [];
    private answerOpen: ((answer: boolean | null) => void) | null = null;

    get isOpen(): boolean {
        return this.answerOpen !== null;
    }

    ask(options: { text: string; from: string }): Promise<boolean | null> {
        this.closePopup();
        this.asked.push(options);
        return new Promise((resolve) => (this.answerOpen = resolve));
    }

    closePopup(): void {
        this.answerOpen?.(null);
        this.answerOpen = null;
    }

    async answer(answer: boolean | null): Promise<void> {
        this.answerOpen?.(answer);
        this.answerOpen = null;
        await new Promise((resolve) => setImmediate(resolve));
    }
}

function out(sid: string, reason: OutPlayer["reason"] = "gaveUp", name = sid.toUpperCase()): OutPlayer {
    return { sid, name, round: 1, reason };
}

function state(alive: string[], outs: OutPlayer[] = [], more: Partial<GridRushState> = {}): GridRushState {
    return { match: 1, mode: "infinite", phase: "playing", alive, out: outs, ...more } as GridRushState;
}

function setup() {
    const popups = new FakePopups();
    const sent = { count: 0 };
    const offer = new GiveUpOffer(popups, new I18n("fr-FR"), () => sent.count++);
    return { popups, sent, offer };
}

test("toast d'abandon : proposé une fois à qui cherche encore, accepter abandonne", async () => {
    const { popups, sent, offer } = setup();
    offer.onState(state(["a", "b", "c"]), "a");
    offer.onState(state(["a", "c"], [out("b")]), "a");
    offer.onState(state(["a", "c"], [out("b")]), "a");
    assert.deepEqual(popups.asked.map((ask) => [ask.from, ask.text]), [["b", "B abandonne. Abandonner aussi ?"]]);
    await popups.answer(true);
    assert.equal(sent.count, 1);
});

test("toast d'abandon : refus ou silence, on continue ; un autre abandon le propose de nouveau", async () => {
    const { popups, sent, offer } = setup();
    offer.onState(state(["a", "b", "c", "d"]), "a");
    offer.onState(state(["a", "c", "d"], [out("b")]), "a");
    await popups.answer(false);
    offer.onState(state(["a", "d"], [out("b"), out("c")]), "a");
    assert.equal(popups.asked.length, 2);
    // Le toast de d remplace celui de c : une seule réponse compte.
    offer.onState(state(["a"], [out("b"), out("c"), out("d")]), "a");
    await popups.answer(null);
    assert.equal(popups.asked.length, 3);
    assert.equal(sent.count, 0);
});

test("toast d'abandon : rien pour un départ, un abandon d'avant l'arrivée, son propre abandon ou un spectateur", () => {
    const { popups, offer } = setup();
    offer.onState(state(["a", "c", "d"], [out("b")]), "a");
    offer.onState(state(["a", "d"], [out("b"), out("c", "left")]), "a");
    offer.onState(state(["d"], [out("b"), out("c", "left"), out("a")]), "a");
    assert.equal(popups.asked.length, 0);

    const watcher = setup();
    watcher.offer.onState(state(["a", "b"]), "z");
    watcher.offer.onState(state(["a"], [out("b")]), "z");
    assert.equal(watcher.popups.asked.length, 0);
});

test("toast d'abandon : fermé sans abandonner quand la partie finit ou change", async () => {
    for (const next of [state(["a"], [out("b")], { phase: "over" }), state(["a", "b"], [], { match: 2, phase: "countdown" })]) {
        const { popups, sent, offer } = setup();
        offer.onState(state(["a", "b"]), "a");
        offer.onState(state(["a"], [out("b")]), "a");
        assert.equal(popups.isOpen, true);
        offer.onState(next, "a");
        assert.equal(popups.isOpen, false);
        await popups.answer(null);
        assert.equal(sent.count, 0);
    }
});

test("toast d'abandon : un nom avec des caractères refusés par Word Bomb est nettoyé", () => {
    const { popups, offer } = setup();
    offer.onState(state(["a", "b"]), "a");
    offer.onState(state(["a"], [out("b", "gaveUp", "‮B\nob")]), "a");
    assert.equal(popups.asked[0]!.text, "Bob abandonne. Abandonner aussi ?");
});
