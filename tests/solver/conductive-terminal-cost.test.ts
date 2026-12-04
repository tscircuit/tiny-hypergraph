import { expect, test } from "bun:test"
import type { SerializedHyperGraph } from "@tscircuit/hypergraph"
import { loadSerializedHyperGraph } from "lib/compat/loadSerializedHyperGraph"
import { TinyHyperGraphSolver } from "lib/core"
import { PreparedPortPointRoutingSolver } from "lib/prepared/PreparedPortPointRoutingSolver"

test("existing conducting terminal layers add no via construction cost in either solver", async () => {
  for (const isConductiveTerminal of [false, true]) {
    const graph: SerializedHyperGraph = {
      regions: [
        { regionId: "barrel", pointIds: ["top", "bottom"], d: { center: { x: 0, y: 0 }, width: 0.3, height: 0.3, availableZ: [0, 1], netId: 0, isConductiveTerminal } },
        { regionId: "start", pointIds: ["top"], d: { center: { x: 0, y: 0 }, width: 1e-6, height: 1e-6, availableZ: [0], netId: 0 } },
        { regionId: "end", pointIds: ["bottom"], d: { center: { x: 0, y: 0 }, width: 1e-6, height: 1e-6, availableZ: [1], netId: 0 } },
      ],
      ports: [
        { portId: "top", region1Id: "barrel", region2Id: "start", d: { x: 0, y: 0, z: 0 } },
        { portId: "bottom", region1Id: "barrel", region2Id: "end", d: { x: 0, y: 0, z: 1 } },
      ],
      connections: [{ connectionId: "signal", startRegionId: "start", endRegionId: "end", mutuallyConnectedNetworkId: "GROUND" }],
    }
    for (const Solver of [TinyHyperGraphSolver, PreparedPortPointRoutingSolver]) {
      const { topology, problem } = loadSerializedHyperGraph(graph)
      const solver = new Solver(topology, problem)
      if (solver instanceof PreparedPortPointRoutingSolver) await solver.solveAsync()
      else solver.solve()
      expect(solver.solved, solver.error ?? undefined).toBe(true)
      const cache = solver.state.regionIntersectionCaches[0]!
      expect(cache.existingEntryExitLayerChanges).toBe(1)
      if (isConductiveTerminal) expect(cache.existingRegionCost).toBe(0)
      else expect(cache.existingRegionCost).toBeGreaterThan(0)
    }
    if (isConductiveTerminal) {
      const unowned = structuredClone(graph)
      unowned.regions[0]!.d.netId = -1
      expect(() => loadSerializedHyperGraph(unowned)).toThrow("requires exclusive net ownership")
      const extended = structuredClone(graph)
      extended.ports[1]!.d.x = 0.05
      expect(() => loadSerializedHyperGraph(extended)).toThrow("coincident incident ports")
    }
  }
})
