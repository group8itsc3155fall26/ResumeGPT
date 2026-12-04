import { expect, it } from "vitest";
import { isAllowedOrigin } from "../src/server/security";

it("allows same-origin requests and requests without an Origin header", () => {
  expect(isAllowedOrigin(undefined)).toBe(true);
  expect(isAllowedOrigin("http://localhost:8443")).toBe(true);
  expect(isAllowedOrigin("http://127.0.0.1:8443")).toBe(true);
});

it("refuses a foreign origin", () => {
  expect(isAllowedOrigin("http://evil.example")).toBe(false);
  expect(isAllowedOrigin("http://localhost.evil.example")).toBe(false);
  expect(isAllowedOrigin("null")).toBe(false);
});

it("accepts extra origins from configuration", () => {
  expect(isAllowedOrigin("http://192.168.0.50:8443", ["http://localhost", "http://192.168.0.50"])).toBe(true);
  expect(isAllowedOrigin("http://192.168.0.51:8443", ["http://localhost", "http://192.168.0.50"])).toBe(false);
});
