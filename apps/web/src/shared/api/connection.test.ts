import { describe, expect, test } from "bun:test";
import { normalizeApiUrl } from "./connection.ts";

describe("connection", () => {
  test("normalizes an API URL", () => {
    expect(normalizeApiUrl(" https://api.example.com/ ")).toBe("https://api.example.com");
  });

  test("falls back to the default URL for an empty URL", () => {
    expect(normalizeApiUrl("")).toBe("http://localhost:3000");
    expect(normalizeApiUrl(undefined)).toBe("http://localhost:3000");
  });
});
