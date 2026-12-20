import { describe, expect, test } from "bun:test"
import { getGuidePortIds } from "../lib/bus-solver/busPathHelpers"
import type { BusCenterCandidate } from "../lib/bus-solver/busSolverTypes"
import type { SerializedHyperGraphPortPointPathingSolverParams } from "../lib/compat/convertPortPointPathingSolverInputToSerializedHyperGraph"
import type { TinyHyperGraphProblem, TinyHyperGraphTopology } from "../lib/core"
import { filterPortPointPathingSolverInputByConnectionPatches } from "../lib/region-graph/filterPortPointPathingSolverInputByConnectionPatches"
import { createRegionGraph } from "../lib/region-graph/graph"
import { RegionPathSolver } from "../lib/region-graph/region-path-solver"

const makeTopology = (
  regionCount: number,
  incidentPortRegion: number[][],
): TinyHyperGraphTopology => ({
  portCount: incidentPortRegion.length,
  regionCount,
  incidentPortRegion,
  regionIncidentPorts: Array.from({ length: regionCount }, (_, r) =>
    incidentPortRegion
      .map((regs, p) => (regs.includes(r) ? p : -1))
      .filter((p) => p >= 0),
  ),
  portAngleForRegion1: new Int32Array(incidentPortRegion.length),
  portX: new Float64Array(incidentPortRegion.length),
  portY: new Float64Array(incidentPortRegion.length),
  portZ: new Int32Array(incidentPortRegion.length),
  regionWidth: Float64Array.from({ length: regionCount }, () => 10),
  regionHeight: Float64Array.from({ length: regionCount }, () => 10),
  regionCenterX: Float64Array.from({ length: regionCount }, (_, r) => r * 10),
  regionCenterY: new Float64Array(regionCount),
  regionAvailableZMask: Int32Array.from({ length: regionCount }, () => 1),
})

describe("RegionPathSolver reservation enforcement on same-region endpoints", () => {
  test("fails instead of routing through a start/goal region reserved for another net", () => {
    const topology = makeTopology(2, [[0, 1]])
    const problem: TinyHyperGraphProblem = {
      routeCount: 1,
      portSectionMask: new Int8Array([1]),
      routeMetadata: [{ startRegionId: "r0", endRegionId: "r0" }],
      routeStartPort: new Int32Array([0]),
      routeEndPort: new Int32Array([0]),
      routeNet: new Int32Array([1]),
      regionNetId: new Int32Array([2, -1]),
    }
    topology.regionMetadata = [{ regionId: "r0" }, { regionId: "r1" }]

    const solver = new RegionPathSolver(topology, problem)
    solver.solve()

    expect(solver.failed).toBe(true)
    expect(solver.solved).toBe(false)
  })
})

describe("createRegionGraph hyperedge and self-loop handling", () => {
  test("creates edges for all distinct region pairs on multi-region ports and skips self-loops", () => {
    const topology = makeTopology(3, [
      [0, 1, 2],
      [1, 1],
    ])
    const graph = createRegionGraph(topology)

    const edgeKeys = graph.edges
      .map((edge) =>
        edge.regionIdA < edge.regionIdB
          ? `${edge.regionIdA}:${edge.regionIdB}`
          : `${edge.regionIdB}:${edge.regionIdA}`,
      )
      .sort()

    expect(edgeKeys).toEqual(["0:1", "0:2", "1:2"])
    expect(graph.incidentEdges[1]).toHaveLength(2)
  })
})

describe("filterPortPointPathingSolverInputByConnectionPatches duplicate connectionId handling", () => {
  const makeInput = (
    connectionIds: string[],
  ): SerializedHyperGraphPortPointPathingSolverParams => ({
    format: "serialized-hg-port-point-pathing-solver-params",
    graph: { regions: [], ports: [] },
    connections: connectionIds.map((connectionId) => ({
      connectionId,
      startRegionId: "r0",
      endRegionId: "r1",
    })),
  })

  test("preserves duplicate matching connections and still throws when a selected id is missing", () => {
    const input = makeInput(["c1", "c1", "c2"])

    const kept = filterPortPointPathingSolverInputByConnectionPatches(input, {
      connectionPatches: [{ connectionId: "c1" }],
    }) as SerializedHyperGraphPortPointPathingSolverParams
    expect(kept.connections).toHaveLength(2)

    expect(() =>
      filterPortPointPathingSolverInputByConnectionPatches(input, {
        connectionPatches: [
          { connectionId: "c1" },
          { connectionId: "c_missing" },
        ],
      }),
    ).toThrow(/c_missing/)
  })
})

describe("getGuidePortIds negative sharedStepCount guard", () => {
  test("clamps negative sharedStepCount to 0 instead of slicing from the end", () => {
    const path = [10, 20, 30].map(
      (portId) => ({ portId }) as BusCenterCandidate,
    )
    expect(getGuidePortIds(path, -1)).toEqual([10, 20, 30])
  })
})
