// Small tests for the M (unjs/ufo) edits listed in lists.txt.
// Place this file at test/probes.test.ts in a copy of ../ufo and run one probe with
//   node_modules/.bin/vitest run --maxWorkers=4 test/probes.test.ts -t "^<ID> "
// Each test must pass on the unedited source and fail with its edit in.
import { describe, expect, test } from "vitest";
import { filterQuery, getQuery, parseQuery, withQuery } from "../src";

const dropBar = (key: string) => key !== "bar";

describe("probes", () => {
  test("KM known break: undefined removes a key", () => {
    expect(withQuery("/?test", { test: undefined })).toBe("/");
  });

  test("M01 __proto__ key is skipped", () => {
    expect(Object.keys(parseQuery("__proto__=x"))).toEqual([]);
  });

  test("M02 constructor key is skipped", () => {
    expect(Object.keys(parseQuery("constructor=y"))).toEqual([]);
  });

  test("M03 input without a leading ? keeps its first character", () => {
    expect({ ...parseQuery("a=1") }).toEqual({ a: "1" });
  });

  test("M04 = inside a value is kept", () => {
    expect(parseQuery("a=b=c").a).toBe("b=c");
  });

  test("M05 an empty segment in the middle is skipped", () => {
    expect({ ...parseQuery("a=1&&b=2") }).toEqual({ a: "1", b: "2" });
  });

  test("M29 empty pairs are skipped", () => {
    expect({ ...parseQuery("a=1&&b=2") }).toEqual({ a: "1", b: "2" });
  });

  test("M06 a trailing & is skipped", () => {
    expect({ ...parseQuery("a=1&") }).toEqual({ a: "1" });
  });

  test("M07 parseQuery decodes + as a space in keys and values", () => {
    expect({ ...parseQuery("a+b=c+d") }).toEqual({ "a b": "c d" });
  });

  test("M08 getQuery decodes + as a space in keys and values", () => {
    expect({ ...getQuery("/?a+b=c+d") }).toEqual({ "a b": "c d" });
  });

  test("M09 getQuery decodes + as a space in values", () => {
    expect(getQuery("/?a=c+d").a).toBe("c d");
  });

  test("M10 withQuery and filterQuery keep the hash", () => {
    expect(withQuery("/a#h", { x: 1 })).toBe("/a?x=1#h");
    expect(filterQuery("/a?x=1&bar=2#h", dropBar)).toBe("/a?x=1#h");
  });

  test("M11 withQuery keeps the hash", () => {
    expect(withQuery("/a#h", { x: 1 })).toBe("/a?x=1#h");
  });

  test("M12 filterQuery keeps the hash", () => {
    expect(filterQuery("/a?x=1&bar=2#h", dropBar)).toBe("/a?x=1#h");
  });

  test("M13 withQuery and filterQuery keep user@ credentials", () => {
    expect(withQuery("http://u:p@a.com/p", { x: 1 })).toBe(
      "http://u:p@a.com/p?x=1",
    );
    expect(filterQuery("http://u:p@a.com/p?x=1&bar=2", dropBar)).toBe(
      "http://u:p@a.com/p?x=1",
    );
  });

  test("M14 withQuery and filterQuery keep a protocol-relative //host", () => {
    expect(withQuery("//a.com/p", { x: 1 })).toBe("//a.com/p?x=1");
    expect(filterQuery("//a.com/p?x=1&bar=2", dropBar)).toBe("//a.com/p?x=1");
  });

  test("M15 withQuery keeps user@ credentials", () => {
    expect(withQuery("http://u:p@a.com/p", { x: 1 })).toBe(
      "http://u:p@a.com/p?x=1",
    );
  });

  test("M16 withQuery keeps the port", () => {
    expect(withQuery("http://a.com:8080/p", { x: 1 })).toBe(
      "http://a.com:8080/p?x=1",
    );
  });

  test("M17 withQuery keeps a protocol-relative //host", () => {
    expect(withQuery("//a.com/p", { x: 1 })).toBe("//a.com/p?x=1");
  });

  test("M18 filterQuery passes the value to the predicate", () => {
    expect(filterQuery("/?a=1&b=2", (_key, value) => value !== "2")).toBe(
      "/?a=1",
    );
  });

  test("M19 filterQuery keeps every value of a repeated key", () => {
    expect(filterQuery("/?a=1&a=2&bar=1", dropBar)).toBe("/?a=1&a=2");
  });

  test("M20 getQuery returns only the keys in the URL", () => {
    expect(Object.keys(getQuery("/?a=1"))).toEqual(["a"]);
  });

  test("M21 withQuery keeps a replaced key in its place", () => {
    expect(withQuery("/?a=1&b=2", { a: 3 })).toBe("/?a=3&b=2");
  });

  test("M22 withQuery keeps repeated keys of the input", () => {
    expect(withQuery("/?a=1&a=2", { b: 1 })).toBe("/?a=1&a=2&b=1");
  });

  test("M23 an empty string value is written as a bare key", () => {
    expect(withQuery("/", { foo: "" })).toBe("/?foo");
  });

  test("M24 an empty string array item is written as key=", () => {
    expect(withQuery("/", { param: ["3", ""] })).toBe("/?param=3&param=");
  });

  test("M25 =foo parses as the key foo", () => {
    expect({ ...parseQuery("=foo") }).toEqual({ foo: "" });
  });

  test("M26 a key with = is written as %3D and read back as =", () => {
    expect(withQuery("/", { "a=b": "1" })).toBe("/?a%3Db=1");
    expect({ ...getQuery("/?a%3Db=1") }).toEqual({ "a=b": "1" });
  });

  test("M27 a key with & is written as %26 and read back as &", () => {
    expect(withQuery("/", { "a&b": "1" })).toBe("/?a%26b=1");
    expect({ ...getQuery("/?a%26b=1") }).toEqual({ "a&b": "1" });
  });

  test("M28 a key with + is written as %2B and read back as +", () => {
    expect(withQuery("/", { "a+b": "1" })).toBe("/?a%2Bb=1");
    expect({ ...getQuery("/?a%2Bb=1") }).toEqual({ "a+b": "1" });
  });
});
