import { GridRushClient } from "./GridRushClient.ts";

await wb.ready;
new GridRushClient(wb, document.getElementById("app")!).start();
