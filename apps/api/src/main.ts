import { assertModelCatalogEncryptionKey, assertProductionSecrets, config } from "@evsir/backend/config";
import { closeDb } from "@evsir/backend/db";
import { startHeartbeat } from "@evsir/backend/operations/heartbeat";
import { startWorkerWatchdog } from "@evsir/backend/operations/watch";
import { buildApp } from "./app.ts";

assertProductionSecrets([
  ["auth", "SESSION_SECRET"],
  ["auth", "USER_SESSION_SECRET"],
  ["auth", "IMG_PROXY_SIGN_SECRET"],
]);
assertModelCatalogEncryptionKey();
// Somebody must be able to sign in to the admin.
if (config.environmentName === "production" && !(config.adminPassword && config.adminPassword.length >= 12) && !process.env.FEISHU_LOGIN_APP_ID) {
  throw new Error("Refusing to start in production: set ADMIN_PASSWORD (at least 12 characters) or configure Feishu sign-in");
}

const app = await buildApp();
await app.listen({ port: config.apiPort, host: process.env.API_HOST || "127.0.0.1" });
startHeartbeat(`api:${config.apiPort}`);
startWorkerWatchdog();

let stopping = false;
const shutdown = async () => {
  if (stopping) return;
  stopping = true;
  await app.close();

  await closeDb();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
