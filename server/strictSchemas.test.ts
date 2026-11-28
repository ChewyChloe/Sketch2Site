import { describe, expect, it } from "vitest";
import { refineCreateJSONSchema, refineFillJSONSchema, refineJSONSchema } from "../src/outline";
import { regionJSONSchema } from "../src/regionPlan";
import { criticRequestJSONSchema } from "../src/visualCriticAi";
import { copyJSONSchema } from "../src/copySuggest";
import { referenceJSONSchema } from "../src/referenceStyle";

// Strict structured output (OpenAI) refuses a schema where an object does not list every one of its
// properties in "required" or allows extra keys; the request then fails before any answer (this is
// how the critic broke when a key was made optional). Every schema sent to the model is checked.
function problems(schema: unknown) {
  const out: string[] = [];
  const walk = (o: unknown, path: string) => {
    if (!o || typeof o !== "object") return;
    const n = o as Record<string, unknown>;
    if (n.properties && typeof n.properties === "object") {
      const keys = Object.keys(n.properties as object), req = (n.required as string[] | undefined) ?? [];
      const missing = keys.filter((k) => !req.includes(k));
      if (missing.length) out.push(`${path || "root"}: not required: ${missing.join(", ")}`);
      if (n.additionalProperties !== false) out.push(`${path || "root"}: additionalProperties is not false`);
    }
    for (const [k, v] of Object.entries(n)) walk(v, `${path}.${k}`);
  };
  walk(schema, "");
  return out;
}

describe("schemas sent to the model are valid strict schemas", () => {
  for (const [name, schema] of Object.entries({ refineJSONSchema, refineFillJSONSchema, refineCreateJSONSchema, regionJSONSchema, criticRequestJSONSchema, copyJSONSchema, referenceJSONSchema }))
    it(name, () => expect(problems(schema)).toEqual([]));
});
