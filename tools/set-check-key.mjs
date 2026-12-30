// Makes a password for the nightly Claude check, gives it to the Worker, and puts it on your clipboard. Run it yourself.
// It is never printed or saved. Running it again replaces the old password.
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";

const key = randomBytes(32).toString("hex");
const put = spawnSync("npx", ["wrangler", "secret", "put", "CHECK_SECRET"], { input: key, stdio: ["pipe", "inherit", "inherit"] });
if (put.status) process.exit(put.status);
if (spawnSync("pbcopy", { input: key }).status) throw new Error("Could not copy it to the clipboard. This needs a Mac.");
console.log("\nThe password is on your clipboard. Paste it into the network secret now, before you copy anything else.");
