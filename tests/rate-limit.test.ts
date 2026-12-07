import { expect, it } from "vitest";
import { createRateLimiter } from "../src/server/rateLimit";

it("allows the limit per client, then blocks until the window resets", () => {
  const allow = createRateLimiter(2, 60_000);

  expect(allow("10.0.0.1", 0)).toBe(true);
  expect(allow("10.0.0.1", 1_000)).toBe(true);
  expect(allow("10.0.0.1", 2_000)).toBe(false);
  expect(allow("10.0.0.2", 2_000)).toBe(true);
  expect(allow("10.0.0.1", 60_000)).toBe(true);
});
