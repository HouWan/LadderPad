import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
});
after(() => server.close());
const { lessons, createExample } = await server.ssrLoadModule(
  "/src/examples/index.ts",
);
const { validate } = await server.ssrLoadModule("/src/model.ts");
const { compile, scan, initial } =
  await server.ssrLoadModule("/src/simulator.ts");

// + / - set a maintained input, a bare input number pulses it. @ advances in 50 ms scans.
const flows = {
  A01: "0 Q0.0 Q0.1 1 !Q0.0 0 2 !Q0.1",
  A02: "+0 Q0.0 -0 !Q0.0 1 Q0.0 2 !Q0.0",
  A04: "0 Q0.0 1 Q0.1 !Q0.0 2 !Q0.1",
  A05: "+0 @200 Q0.0 -0 0 !Q0.0",
  A06: "0 Q0.0 0 !Q0.0 0 !Q0.1 @1100 Q0.1 0 !Q0.1",
  A07: "0 Q0.1 @5050 !Q0.1 !Q0.2 @500 Q0.2 +2 Q0.3 !Q0.0 -2 !Q0.3 !Q0.0",
  A09: "0 Q0.0 1 Q0.1 2 1 2 1 2 Q0.2 !Q0.0 3 !Q0.2",
  B01: "+0 Q0.0 @1100 !Q0.0 @1000 Q0.0",
  B02: "+0 Q0.0 @2100 !Q0.0 @1000 Q0.0",
  B06: "+0 @2950 !Q0.0 @50 Q0.0 -0 @1950 Q0.0 @50 !Q0.0",
  B12: "+0 Q0.0 @550 Q0.1 @3400 Q0.7 @500 Q0.0",
  C01: "0 0 0 0 0 0 C0=5 Q0.1 !Q0.0 1 Q0.0",
  C03: "1 C0=0 0 0 0 0 0 0 0 0 0 0 0 C0=10 Q0.1 1 VW10=1 2 VW10=10",
  D02: "0 Q0.2 !Q0.1 @2050 Q0.1 @2000 Q0.0 1 !Q0.0 @2100 !Q0.1 Q0.2 @2000 !Q0.2 0 @4100 2 !Q0.0 !Q0.1 !Q0.2",
  D05: "0 Q0.0 1 Q0.1 2 Q0.2 3 Q0.3 4 !Q0.3",
  E01: "0 Q0.0 1 !Q0.0 +0 +1 Q0.1 !Q0.0",
  E04: "v35 Q0.0 v45 Q0.0 v50 !Q0.0 v45 !Q0.0 v40 Q0.0",
  E05: "v750 VW4=150 v1001 Q0.0 VW4=150",
  F01: "+0 Q0.0 Q0.5 @13200 Q0.1 @2000 Q0.2 Q0.5 @1000 Q0.3 @16100 Q0.0",
  F02: "0 Q0.0 1 Q0.1 @24600 C0=3 Q0.3 2 Q0.4 @4200 Q0.5 @2000 !Q0.5",
  F03: "0 Q0.0 1 Q0.1 2 Q0.2 @5100 Q0.3 3 @1100 Q0.0 1 2 @5100 3 @1100 Q0.4 C0=2",
  F04: "+3 +7 2 Q0.0 -3 +4 Q0.0 -4 +5 !Q0.0 Q0.2 -7 +6 @2100 Q0.3 -6 +7 !Q0.3 0 Q0.1 -5 +3 !Q0.1 Q0.2",
  F05:
    "0 @10100 Q0.3 3 0 " +
    "+1 2 2 2 2 2 Q0.1 -1 ".repeat(3) +
    "C1=3 Q0.2 !Q0.1",
  F06: "2 VW0=5 3 Q0.0 VW0=2 @1100 4 !Q0.1 1 +7 4 VW0=4 -7 4 Q0.1 VW0=0 @1100 0 5 VW0=0",
  F07: "0 Q0.0 1 Q0.1 2 Q0.2 3 Q0.3 4 Q0.0 1 Q0.4 5 Q0.2 3 Q0.5 6 !Q0.5 0 @10200 Q0.6 8 !Q0.6",
  G03: "Q0.1 Q0.2 Q0.4 @50 !Q0.1 !Q0.4 @450 Q0.3",
  G06: "+0 Q0.0 1 !Q0.0 Q0.1 2 Q0.1 -0 2 !Q0.1",
};
test("catalog matches 27 lesson scenarios", () =>
  assert.deepEqual(
    lessons.map((l) => l.id),
    Object.keys(flows),
  ));
for (const item of lessons)
  test(item.id + " " + item.name, () => {
    for (const align of [false, true]) {
      const p = createExample(item, align);
      assert.deepEqual(validate(JSON.parse(JSON.stringify(p))), p);
      const program = compile(p);
      for (const e of program.index.values()) {
        assert.ok(e.name, e.addr);
        assert.deepEqual(e.issues, [], e.addr);
      }
      let state = scan(program, initial(), 0);
      function step(dt = 0) {
        state = scan(program, state, dt);
        if (["A04", "A06", "F04"].includes(item.id))
          assert.ok(!(state.bits.get("Q0.0") && state.bits.get("Q0.1")));
        if (item.id === "A07")
          assert.ok(!(state.bits.get("Q0.1") && state.bits.get("Q0.2")));
        if (item.id === "F01")
          assert.ok(!(state.bits.get("Q0.0") && state.bits.get("Q0.3")));
      }
      for (const t of flows[item.id].trim().split(/ +/)) {
        if (t.startsWith("@")) {
          for (let ms = Number(t.slice(1)); ms > 0; ms -= 50) step(50);
        } else if (t.startsWith("v")) {
          state.numbers.set("VW0", Number(t.slice(1)));
          step();
        } else if (t.includes("=")) {
          const [a, n] = t.split("=");
          assert.equal(state.numbers.get(a), Number(n), t);
        } else if (/^[+-]?\d+$/.test(t)) {
          const i = Math.abs(Number(t)),
            a = "I" + Math.floor(i / 8) + "." + (i % 8);
          state.bits.set(a, !t.startsWith("-"));
          step();
          if (/^\d/.test(t)) {
            state.bits.set(a, false);
            step();
          }
        } else
          assert.equal(
            state.bits.get(t.replace("!", "")),
            !t.startsWith("!"),
            t + " at " + state.ms,
          );
      }
    }
  });
