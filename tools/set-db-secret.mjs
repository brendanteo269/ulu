// Gives ulu_worker a fresh random password and hands its connection string to Cloudflare.
// Nothing is printed or saved. Run it yourself: node tools/set-db-secret.mjs
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { neon } from "@neondatabase/serverless";

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const owner = await new Promise((done) => {
  rl.question("Paste the neondb_owner connection string from Neon, then Enter (it stays hidden): ", done);
  rl._writeToOutput = () => {}; // do not echo what is pasted
});
rl.close();
console.log();

let url;
try {
  url = new URL(owner.trim().replace(/^psql\s+/, "").replace(/^'|'$/g, ""));
} catch {
  throw new Error("That is not a connection string. It should start with postgresql://");
}
const password = randomBytes(24).toString("hex"); // hex only, so it is safe inside the SQL below
try {
  await neon(url.href).query(`alter role ulu_worker login password '${password}'`);
} catch (err) {
  throw new Error(`Neon refused: ${err.message}`);
}
url.username = "ulu_worker";
url.password = password;
const put = spawnSync("npx", ["wrangler", "secret", "put", "DATABASE_URL"], { input: url.href, stdio: ["pipe", "inherit", "inherit"] });
process.exit(put.status ?? 1);
