// Run after the web build to catch a missing public-site stylesheet in release artifacts.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

test("built CSS contains the public editorial theme", async () => {
  const assets = new URL("../build/client/assets/", import.meta.url);
  const files = (await readdir(assets)).filter((file) => file.endsWith(".css"));
  assert.ok(files.length, "build the web app before running this test");
  const css = (await Promise.all(files.map((file) => readFile(new URL(file, assets), "utf8")))).join("\n");
  for (const selector of [".evsir-shell", ".evsir-sidebar", ".editorial-headline"]) {
    assert.ok(css.includes(selector), `built CSS is missing ${selector}`);
  }
});
