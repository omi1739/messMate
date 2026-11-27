import assert from "node:assert/strict";
import { checkRateLimit, requestIp, resetRateLimit } from "../src/lib/rate-limit.js";

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.log(`  FAIL ${name}\n       ${error.message}`);
    process.exitCode = 1;
  }
}

console.log("security helpers");

test("rate limiter blocks after exceeding the limit and resets cleanly", () => {
  const key = "test-rate-limit-key";
  resetRateLimit(key);

  for (let i = 0; i < 3; i += 1) {
    const res = checkRateLimit(key, { limit: 3, windowMs: 60_000 });
    assert.equal(res.allowed, true);
  }

  const blocked = checkRateLimit(key, { limit: 3, windowMs: 60_000 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  resetRateLimit(key);
  assert.equal(checkRateLimit(key, { limit: 3, windowMs: 60_000 }).allowed, true);
  resetRateLimit(key);
});

test("requestIp prefers first x-forwarded-for address and handles missing headers", () => {
  const h = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
  assert.equal(requestIp(h), "203.0.113.9");
  assert.equal(requestIp(null), "unknown");
});

console.log(`\n${passed} passed, ${process.exitCode ? "some failed" : "all green"}`);

