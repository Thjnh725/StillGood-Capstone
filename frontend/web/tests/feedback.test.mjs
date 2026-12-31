import test from "node:test";
import assert from "node:assert/strict";
import { validateEvidence } from "../features/feedback/evidence-validation.ts";
test("feedback evidence permits optional images and rejects unsupported or oversized uploads", () => {
  assert.doesNotThrow(() => validateEvidence([]));
  assert.doesNotThrow(() =>
    validateEvidence([{ type: "image/jpeg", size: 10 * 1024 * 1024 }]),
  );
  assert.throws(() => validateEvidence([{ type: "image/svg+xml", size: 100 }]));
  assert.throws(() =>
    validateEvidence([{ type: "image/png", size: 10 * 1024 * 1024 + 1 }]),
  );
  assert.throws(() => validateEvidence([{ type: "image/png", size: 0 }]));
  assert.throws(() =>
    validateEvidence(Array(6).fill({ type: "image/webp", size: 100 })),
  );
});
