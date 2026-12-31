import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// feedback-api.ts imports the rest of the app without file extensions, so it runs in a child process that registers the
// same resolver the other TypeScript tests use.
const register = new URL("./helpers/register-ts-resolve.mjs", import.meta.url).href;
const module = pathToFileURL(fileURLToPath(new URL("../features/feedback/feedback-api.ts", import.meta.url))).href;
const script = `
import { refundStep, refundSteps, walletRefundSteps } from ${JSON.stringify(module)};
const refund = (trangThai, extra = {}) => ({ phuongAnXuLy: "FULL_REFUND", phuongAnMongMuon: "FULL_REFUND", trangThai, ...extra });
console.log(JSON.stringify({
  walletSteps: walletRefundSteps, bankStepCount: refundSteps.length,
  wallet: {
    review: refundStep(refund("IN_REVIEW"), undefined, "WALLET"),
    accepted: refundStep(refund("ACCEPTED"), undefined, "WALLET"),
    resolvingNoBank: refundStep(refund("RESOLVING"), false, "WALLET"),
    resolvingBank: refundStep(refund("RESOLVING"), true, "WALLET"),
    resolved: refundStep(refund("RESOLVED"), undefined, "WALLET"),
    closed: refundStep(refund("CLOSED"), undefined, "WALLET"),
    rejected: refundStep(refund("REJECTED"), undefined, "WALLET"),
    withdrawn: refundStep(refund("CLOSED", { lyDoDong: "WITHDRAWN" }), undefined, "WALLET"),
    replace: refundStep({ phuongAnXuLy: "REPLACE", trangThai: "RESOLVING" }, undefined, "WALLET"),
  },
  bank: { noBank: refundStep(refund("RESOLVING"), false), hasBank: refundStep(refund("RESOLVING"), true), resolved: refundStep(refund("RESOLVED")) },
}));
`;
const run = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--import", register, "--input-type=module", "-e", script], { encoding: "utf8" });
assert.equal(run.status, 0, run.stderr);
const out = JSON.parse(run.stdout);

test("a refund into the StillGood wallet has four steps and never asks for bank details", () => {
  assert.equal(out.walletSteps.length, 4);
  assert.match(out.walletSteps[3], /Ví StillGood/);
  assert.deepEqual([out.wallet.review, out.wallet.accepted], [0, 1]);
  // Waiting for the wallet credit, whether or not the buyer ever typed an account: the bank flag is irrelevant.
  assert.equal(out.wallet.resolvingNoBank, 2);
  assert.equal(out.wallet.resolvingBank, 2);
  assert.deepEqual([out.wallet.resolved, out.wallet.closed], [3, 3]);
});

test("a rejected or withdrawn request, and a replacement, read the same in wallet mode", () => {
  assert.equal(out.wallet.rejected, 5);
  assert.equal(out.wallet.withdrawn, null);
  assert.equal(out.wallet.replace, null);
});

test("the older bank-transfer flow keeps its six steps (default mode)", () => {
  assert.equal(out.bankStepCount, 6);
  assert.deepEqual([out.bank.noBank, out.bank.hasBank, out.bank.resolved], [2, 3, 4]);
});
