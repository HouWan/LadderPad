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
const { example } = await server.ssrLoadModule("/tests/fixtures.ts");
const { part, validate } = await server.ssrLoadModule("/src/model.ts");
const {
  indexProject,
  applyEdit,
  checkEdit,
  canonical,
  addressError,
  typesFor,
} = await server.ssrLoadModule("/src/symbols.ts");
const symbol = (addr, name = "电机", type = "BOOL") => ({
  addr,
  name,
  type,
  note: "说明",
});
test("address spelling, ranges, write access and blank drafts", () => {
  assert.equal(canonical(" q000.7 "), "Q0.7");
  for (const a of ["", "SM0.5", "I0.7", "T255", "C0"])
    assert.equal(addressError(a, "NO"), "");
  for (const a of ["Q0", "I0.8", "C256", "T-1"])
    assert.ok(addressError(a, "NO"));
  assert.ok(addressError("I0.0", "S"));
  assert.deepEqual(typesFor("VD0"), ["DWORD", "DINT", "REAL"]);
});
test("self-hold references, replacement, local captions, names and notes", () => {
  const p = example(0),
    index = indexProject(p),
    src = index.get("Q0.0");
  assert.equal(src.refs.length, 3);
  assert.equal(src.name, "电机");
  assert.deepEqual(src.issues, []);
  for (const target of ["Q0.1", "I1.0", "VB0"])
    assert.ok(checkEdit(index, src, symbol(target)));
  assert.ok(checkEdit(index, src, symbol("Q0.7", "启动按钮")));
  assert.equal(checkEdit(index, src, symbol("Q0.7")), "");
  const copy = structuredClone(p);
  applyEdit(copy, src, symbol("Q0.7"));
  assert.equal(copy.nets[0].rows[1][0].label, "自锁触点");
  assert.equal(indexProject(copy).get("Q0.7").refs.length, 3);
  assert.equal(src.refs[0].cell.addr, "Q0.0");
  applyEdit(copy, indexProject(copy).get("Q0.7"), symbol("Q0.7", "驱动"));
  assert.ok(
    indexProject(copy)
      .get("Q0.7")
      .refs.every((r) => r.cell.label === "驱动"),
  );
  assert.equal(
    validate(JSON.parse(JSON.stringify(copy))).symbols[0].note,
    "说明",
  );
});
test("timer and counter references include contacts, exclude constants and respect instance type", () => {
  for (const [i, a, b] of [
    [4, "T37", "T38"],
    [7, "C0", "C1"],
  ]) {
    const p = example(i),
      idx = indexProject(p),
      e = idx.get(a);
    assert.equal(e.refs.length, 2);
    assert.ok(checkEdit(idx, e, symbol("M0.1")));
    assert.ok(!idx.has("10") && !idx.has("50"));
    applyEdit(p, e, symbol(b, "编号", e.type));
    assert.equal(indexProject(validate(p)).get(b).refs.length, 2);
  }
});
test("data pins count separately and check width and writable targets", () => {
  const p = example(15);
  assert.deepEqual(indexProject(p).get("VW10").issues, []);
  p.nets[1].rows[0][1].params.OUT = "VW10";
  p.nets[0].rows[0][1].params.IN2 = "vw0";
  const idx = indexProject(p),
    src = idx.get("VW0");
  assert.equal(src.refs.length, 5);
  assert.ok(checkEdit(idx, src, symbol("VD0", "源", "DINT")));
  assert.ok(checkEdit(idx, idx.get("VW10"), symbol("IW0", "目标", "INT")));
  assert.match(idx.get("VW10").issues.join(), /重复输出/);
  applyEdit(p, src, symbol("VW20", "源", "INT"));
  assert.equal(indexProject(validate(p)).get("VW20").refs.length, 5);
  assert.equal(p.nets[1].rows[0][1].params.IN2, "2");
});
test("S/R pairs are allowed, two coils and invalid drafts are flagged", () => {
  const p = example(1),
    row = p.nets[0].rows[0];
  row[1] = part("S", "Q0.0");
  row[2] = part("R", "q00.0");
  assert.deepEqual(indexProject(p).get("Q0.0").issues, []);
  row[1] = part("OUT", "Q0.0");
  row[2] = part("OUT", "Q0.0");
  row[3] = part("NC", "M0.9");
  assert.match(indexProject(p).get("Q0.0").issues.join(), /重复输出/);
  assert.match(indexProject(p).get("M0.9").issues.join(), /位号/);
});
test("unused symbols persist and malformed or duplicate definitions are rejected", () => {
  const p = example(-1),
    a = symbol("M0.0");
  assert.equal(validate(p).symbols, undefined);
  applyEdit(p, undefined, a);
  assert.equal(indexProject(validate(p)).get(a.addr).refs.length, 0);
  for (const symbols of [
    null,
    {},
    [null],
    [a, a],
    [a, symbol("M0.1")],
    [symbol("VB0")],
    [symbol("M0.8")],
  ])
    assert.throws(() => validate({ ...p, symbols }));
});
