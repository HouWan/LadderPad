import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

// Load the same TypeScript modules as the app, without an extra test compiler.
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
});
after(() => server.close());
const { example, examples, part, validate, blockAt } =
  await server.ssrLoadModule("/src/model.ts");
const { insert, branch, removeBranch, clearCell, insertRow, removeRow } =
  await server.ssrLoadModule("/src/editing.ts");
const { instruction, blockGroups, bitError, operandError } =
  await server.ssrLoadModule("/src/instructions.ts");

test("all examples round trip in both layouts", () => {
  for (const align of [false, true])
    for (const i of examples.keys()) {
      const project = example(i, align);
      assert.deepEqual(validate(JSON.parse(JSON.stringify(project))), project);
    }
});
test("each registered instruction reserves all pin rows", () => {
  for (const code of Object.values(blockGroups).flat()) {
    const project = example(-1),
      n = project.nets[0];
    insert(n, 0, 2, part(code));
    validate(project);
    for (const pin of instruction(code).pins)
      assert.equal(blockAt(n, pin.row, 2).cell.type, code);
  }
});
test("counter inputs remain aligned through series and parallel edits", () => {
  const project = example(7),
    n = project.nets[0];
  insert(n, 1, 0, part("NC", "M0.0"));
  assert.equal(n.rows[1][1].addr, "I0.1");
  assert.equal(n.rows[0][2].type, "CTU");
  const original = structuredClone(n);
  branch(n, 0, 0, 2);
  assert.deepEqual(n.rows[0][2].lanes, [0, 2, 3]);
  assert.equal(n.rows[2][1].addr, "I0.1");
  validate(project);
  removeBranch(n, 1, 0, false);
  assert.deepEqual(n, original);
  branch(n, 1, 0, 2);
  assert.deepEqual(n.rows[0][2].lanes, [0, 1, 3]);
  validate(project);
});
test("pin rows resist overlap and deletion, intermediate rows are removable", () => {
  const project = example(12),
    n = project.nets[0];
  assert.throws(() => removeRow(n, 1));
  insertRow(n, 1);
  removeRow(n, 1);
  validate(project);
  n.rows[2][1] = part("NO");
  assert.throws(() => validate(project));
  n.rows[2][1] = null;
  clearCell(n, 0, 1);
  assert.equal(blockAt(n, 2, 1), undefined);
  assert.equal(n.rows[2][0].addr, "I0.2");
});
test("operand sizes, ranges and output direction", () => {
  assert.equal(operandError("VW10", "WORD", true), "");
  assert.ok(operandError("VB10", "WORD", true));
  assert.ok(operandError("IW0", "INT", true));
  assert.ok(operandError("10", "INT", true));
  assert.ok(operandError("32768", "INT", false));
  assert.equal(operandError("-32768", "INT", false), "");
  assert.equal(operandError("3.14", "REAL", false), "");
  assert.ok(bitError("I0.8", false));
  assert.ok(bitError("I0.0", true));
});
test("invalid documents cannot introduce a malformed block", () => {
  const p = example(7);
  p.nets[0].rows[0][1].lanes = [0, 0, 2];
  assert.throws(() => validate(p));
  assert.throws(() => validate({ name: "x", nets: [] }));
});
