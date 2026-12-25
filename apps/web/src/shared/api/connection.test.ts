import { describe, expect, test } from "bun:test";
import { normalizeConnection, parseStoredConnection } from "./connection.ts";

const fallback = { apiUrl: "http://localhost:3000", token: "dev-token" };

describe("connection", () => {
  test("normalizes URL and token", () => {
    expect(normalizeConnection({ apiUrl: " https://api.example.com/ ", token: " abc " })).toEqual({
      apiUrl: "https://api.example.com",
      token: "abc",
    });
  });

  test("falls back to the default URL for an empty URL", () => {
    expect(normalizeConnection({ apiUrl: "", token: "" })).toEqual({
      apiUrl: "http://localhost:3000",
      token: "",
    });
  });

  test("parses stored values and keeps fallback fields", () => {
    expect(parseStoredConnection(null, fallback)).toEqual(fallback);
    expect(parseStoredConnection("not json", fallback)).toEqual(fallback);
    expect(parseStoredConnection('{"apiUrl":"https://x.test/"}', fallback)).toEqual({
      apiUrl: "https://x.test",
      token: "dev-token",
    });
    expect(parseStoredConnection('{"token":"new"}', fallback)).toEqual({
      apiUrl: "http://localhost:3000",
      token: "new",
    });
  });
});
