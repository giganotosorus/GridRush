import type { GridRushState, GridRushView } from "../../src/shared/protocol.ts";

// Type wb.state et wb.view pour tout le client.
declare global {
    interface WbTypes {
        state: GridRushState;
        view: GridRushView;
    }
}

export {};
