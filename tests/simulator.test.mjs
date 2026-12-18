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
const { compile, initial, scan } =
  await server.ssrLoadModule("/src/simulator.ts");
const { example, examples } = await server.ssrLoadModule("/tests/fixtures.ts");
const { part, addBranch } =
  await server.ssrLoadModule("/src/model.ts");
function run(p) {
  const program = compile(p);
  let s = initial();
  return (values = {}, ms = 50) => {
    for (const [a, v] of Object.entries(values))
      (typeof v === "boolean" ? s.bits : s.numbers).set(a, v);
    return (s = scan(program, s, ms));
  };
}
test("every sample compiles in both layouts without project changes", () => {
  for (const align of [true, false])
    examples.forEach((name, i) => {
      const p = example(i, align),
        json = JSON.stringify(p);
      const step = run(p);
      step();
      step({ "I0.0": true });
      assert.equal(JSON.stringify(p), json, name);
    });
});
test("latch holds across networks and releases on stop or overload", () => {
  const step = run(example(0));
  assert.equal(step().bits.get("Q0.0"), false);
  assert.equal(step({ "I0.0": true }).bits.get("Q0.1"), true);
  assert.equal(step({ "I0.0": false }).bits.get("Q0.0"), true);
  assert.equal(step({ "I0.1": true }).bits.get("Q0.0"), false);
  assert.equal(
    step({ "I0.1": false, "I0.0": true, "I0.2": true }).bits.get("Q0.0"),
    false,
  );
});
test("timers accumulate only simulated elapsed time", () => {
  const step = run(example(4));
  assert.equal(step({ "I0.0": true }, 4950).bits.get("Q0.0"), false);
  assert.equal(step().bits.get("Q0.0"), true);
  assert.equal(step({ "I0.0": false }).numbers.get("T37"), 0);
  const off = run(example(5));
  off({ "I0.0": true });
  assert.ok(off({ "I0.0": false }, 4900).bits.get("T37"));
  assert.equal(off({}, 100).bits.get("T37"), false);
  const ret = run(example(10));
  ret({ "Q0.0": true }, 5000);
  ret({ "Q0.0": false }, 5000);
  assert.equal(ret({ "Q0.0": true }, 5000).bits.get("T1"), true);
});
test("CTU counts edges once and prioritizes reset", () => {
  const step = run(example(7));
  for (let i = 1; i <= 10; i++) {
    step({ "I0.0": false });
    step({ "I0.0": true });
    assert.equal(step().numbers.get("C0"), i);
  }
  assert.ok(step().bits.get("Q0.0"));
  assert.equal(step({ "I0.1": true }).numbers.get("C0"), 0);
});
test("compare, move and arithmetic", () => {
  assert.ok(run(example(14))({ "M0.0": true, VW0: 100 }).bits.get("Q0.0"));
  assert.equal(
    run(example(13))({ "I0.0": true, VD8: 5 }).numbers.get("VD18"),
    5,
  );
  const results = run(example(15))({ "I0.0": true, VW0: 11 }).numbers;
  assert.deepEqual(
    ["VW10", "VW12", "VW14", "VW16"].map((addr) => results.get(addr)),
    [13, 9, 22, 5],
  );
});
test("missing address, incomplete and unsupported diagrams stop before running", () => {
  for (const cell of [null, part("NO"), part("CALL"), part("NO", "I0.9")]) {
    const p = example(1);
    p.nets[0].rows[0][0] = cell;
    assert.throws(() => compile(p));
  }
});
test("parallel coils and nested paths share power without joining coil outputs", () => {
  const p = example(1),
    n = p.nets[0];
  addBranch(n, 0, 1, 2);
  n.rows[1][1] = part("OUT", "Q0.1");
  addBranch(n, 0, 0, 1);
  n.rows[1][0] = part("NO", "I0.1");
  addBranch(n, 1, 0, 1);
  n.rows[2][0] = part("NO", "I0.2");
  const s = run(p)({ "I0.2": true });
  assert.ok(s.bits.get("Q0.0") && s.bits.get("Q0.1"));
});
test("set/reset retain state and positive edges last one scan", () => {
  const p = example(0);
  p.nets[0].rows[0][3] = part("S", "Q0.0");
  p.nets[1].rows[0][0] = part("NO", "I0.4");
  p.nets[1].rows[0][1] = part("R", "Q0.0");
  const step = run(p);
  step({ "I0.0": true });
  assert.ok(step({ "I0.0": false, "I0.1": true }).bits.get("Q0.0"));
  assert.equal(step({ "I0.4": true }).bits.get("Q0.0"), false);
  const edge = example(1);
  edge.nets[0].rows[0][1] = part("P");
  edge.nets[0].rows[0][2] = part("OUT", "Q0.0");
  const pulse = run(edge);
  assert.ok(pulse({ "I0.0": true }).bits.get("Q0.0"));
  assert.equal(pulse().bits.get("Q0.0"), false);
});

test("SM startup and scan clock signals drive contacts across networks", () => {
  const addresses = ["SM0.1", "SM0.3", "SM0.6", "SM0.5", "SM0.0"];
  const p = example(1);
  p.nets = addresses.map((addr, i) => {
    const net = example(1).nets[0];
    net.rows[0][0] = part("NO", addr);
    net.rows[0][1] = part("OUT", "Q0." + i);
    return net;
  });
  const program = compile(p);
  let state = initial();
  function check(dt, expected) {
    state = scan(program, state, dt);
    assert.deepEqual(addresses.map((a) => state.bits.get(a)), expected);
    assert.deepEqual(addresses.map((_, i) => state.bits.get("Q0." + i)), expected);
  }
  check(0, [true, true, true, false, true]);
  check(0, [false, false, false, false, true]);
  check(500, [false, false, true, true, true]);
  check(50, [false, false, false, true, true]);
  state = initial();
  check(50, [true, true, true, false, true]);
  check(50, [false, false, false, false, true]);
});

test("special bits remain read-only and unknown SM addresses are rejected", () => {
  const p = example(1);
  for (const addr of ["SM0.1", "SM0.3", "SM0.6"]) {
    p.nets[0].rows[0][1] = part("OUT", addr);
    assert.throws(() => compile(p), /不能写入/);
  }
  p.nets[0].rows[0][1] = part("OUT", "Q0.0");
  p.nets[0].rows[0][0] = part("NO", "SM0.2");
  assert.throws(() => compile(p), /暂不支持模拟/);
});

test("latched address is independent of conduction and instant scans add no time", () => {
  const p = example(1);
  const row = p.nets[0].rows[0];
  row[1] = part("S", "Q0.0");
  const step = run(p);
  const first = step({ "I0.0": true }, 0);
  assert.ok(first.lit.has(row[1]));
  const second = step({ "I0.0": false }, 0);
  assert.equal(second.bits.get("Q0.0"), true);
  assert.equal(second.lit.has(row[1]), false);
  assert.equal(second.scans, 2);
  assert.equal(second.ms, 0);
});
