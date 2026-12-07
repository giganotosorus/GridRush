import { GridRushApp } from "./App.ts";

const app = await GridRushApp.start({ watchClient: process.env.GRIDRUSH_WATCH === "1" });

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
        if (stopping) process.exit(1);
        stopping = true;
        console.log("[GridRush] arrêt…");
        void app.stop().finally(() => process.exit(0));
    });
}
