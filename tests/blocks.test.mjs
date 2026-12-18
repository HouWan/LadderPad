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
const { example, examples } = await server.ssrLoadModule("/tests/fixtures.ts");
const { part, validate, blockAt } =
  await server.ssrLoadModule("/src/model.ts");
const {
  canDrop,
  insert,
  branch,
  removeBranch,
  clearCell,
  insertRow,
  removeRow,
} = await server.ssrLoadModule("/src/editing.ts");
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

test("terminal coils follow the rail setting in the editor and exported sheet", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { Diagram } = await server.ssrLoadModule("/src/Diagram.tsx");
  const { Sheet } = await server.ssrLoadModule("/src/files.tsx");
  const { defaults } = await server.ssrLoadModule("/src/editing.ts");
  const project = example(-1);
  const n = project.nets[0];
  const draw = (rail) =>
    renderToStaticMarkup(
      createElement(Diagram, {
        n,
        i: 0,
        width: 1040,
        options: { ...defaults, rail },
      }),
    );
  n.rows[0][0] = part("NO");
  for (const [r, type] of ["OUT", "S", "R"].entries()) {
    if (r) branch(n, r - 1, 1, 2);
    n.rows[r][1] = part(type);
  }
  const original = structuredClone(project);
  for (const rail of [false, true]) {
    const sheet = renderToStaticMarkup(
      createElement(Sheet, { p: project, rail }),
    );
    for (const svg of [draw(rail), sheet]) {
      const tail = rail ? "M14 0H780" : "";
      assert.equal(svg.split('d="M-60 0H-14' + tail + '"').length - 1, 3);
      assert.ok(svg.includes("M9 0H60"));
    }
  }
  assert.deepEqual(project, original);
  n.rows[1][2] = part("wire");
  assert.equal(draw(false).split("M14 0H60").length - 1, 3);
  for (const align of [false, true]) {
    for (const i of examples.keys()) {
      const p = example(i, align);
      const off = renderToStaticMarkup(
        createElement(Sheet, { p, rail: false }),
      );
      const on = renderToStaticMarkup(createElement(Sheet, { p, rail: true }));
      const count = p.nets
        .flatMap((net) => net.rows.flat())
        .filter((cell) => cell?.type === "OUT").length;
      assert.equal(off.split("M14 0H").length - 1, 0);
      assert.equal(on.split("M14 0H").length - 1, count);
    }
  }
});

test("drop targets protect occupied cells, reserved lanes and the row limit", () => {
  const n = example(4).nets[0];
  const item = part("NO");
  assert.equal(canDrop(n, 0, 0, item), false);
  assert.equal(canDrop(n, 1, 1, item), false);
  assert.equal(canDrop(n, 0, 2, item), true);
  n.rows[1][2] = part("wire");
  assert.equal(canDrop(n, 1, 2, item), true);
  assert.equal(canDrop(n, 0, 2, part("CTU")), false);
  assert.equal(canDrop(n, 58, 2, part("CTU")), false);
});
