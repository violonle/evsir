import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

function snapshot(value?: string): { model: boolean; sources: string[] } {
  const env = { ...process.env };
  delete env.COLLECT_ENABLED;
  delete env.MODEL_CALLS_ENABLED;
  if (value !== undefined) {
    env.COLLECT_ENABLED = value;
    env.MODEL_CALLS_ENABLED = value;
  }
  const script = 'import {config} from "./packages/backend/src/config.ts"; import {SCHEDULES} from "./apps/worker/src/schedules.ts"; console.log(JSON.stringify({model:config.modelCallsEnabled,sources:SCHEDULES.filter(s=>s.name.startsWith("sources.")).map(s=>s.name)}));';
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd, env, encoding: "utf8" }));
}

test("collection and model calls require explicit opt-in", () => {
  for (const value of [undefined, "", "false", "invalid"]) {
    const result = snapshot(value);
    assert.equal(result.model, false);
    assert.deepEqual(result.sources, []);
  }
  for (const value of ["true", "1"]) {
    const result = snapshot(value);
    assert.equal(result.model, true);
    assert.ok(result.sources.includes("sources.schedule"));
    assert.ok(result.sources.includes("sources.icons"));
  }
});
