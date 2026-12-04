import { expect, test } from "bun:test"
import type { TinyHyperGraphProblem, TinyHyperGraphTopology } from "lib/core"
import { PreparedPortPointRoutingSolver } from "lib/prepared/PreparedPortPointRoutingSolver"
import { SelectiveReripTinyHyperGraphSolver } from "lib/selective-rerip-tiny-hyper-graph-solver"

test("congestion repair moves the route occupying a conflicting neighboring port", (): void => {
  const incident: number[][] = [[0, 3], [0, 1], [1, 2], [2, 4], [5, 8], [6, 9], [5, 1], [5, 7], [1, 6], [7, 6]]
  const points: number[][] = [[-2, 0], [-1, 0], [1, 0], [2, 0], [-2, 1], [2, 1], [-1, 0.05], [-1, 2], [1, 0.05], [1, 2]]
  const topology: TinyHyperGraphTopology = {
    portCount: incident.length,
    regionCount: 10,
    regionIncidentPorts: Array.from({ length: 10 }, (_, region) => incident.flatMap((regions, port) => regions.includes(region) ? [port] : [])),
    incidentPortRegion: incident,
    regionWidth: new Float64Array(10).fill(3),
    regionHeight: new Float64Array(10).fill(3),
    regionCenterX: new Float64Array(10),
    regionCenterY: new Float64Array(10),
    regionAvailableZMask: new Int32Array(10).fill(3),
    portAngleForRegion1: new Int32Array(incident.length),
    portAngleForRegion2: new Int32Array(incident.length),
    portX: Float64Array.from(points.map(point => point[0]!)),
    portY: Float64Array.from(points.map(point => point[1]!)),
    portZ: new Int32Array(incident.length),
  }
  const problem: TinyHyperGraphProblem = {
    routeCount: 2,
    routeStartPort: new Int32Array([0, 4]),
    routeEndPort: new Int32Array([3, 5]),
    routeNet: new Int32Array([0, 1]),
    regionNetId: new Int32Array(10).fill(-1),
    portSectionMask: new Int8Array(incident.length).fill(1),
    initialAssignments: [
      { routeId: 1, regionId: 5, fromPortId: 4, toPortId: 6 },
      { routeId: 1, regionId: 1, fromPortId: 6, toPortId: 8 },
      { routeId: 1, regionId: 6, fromPortId: 8, toPortId: 5 },
    ],
    portConflicts: [[], [6], [], [], [], [], [1], [], [], []],
  }
  for (const Solver of [SelectiveReripTinyHyperGraphSolver, PreparedPortPointRoutingSolver]) {
    const solver = new Solver(topology, problem, {
      STATIC_REACHABILITY_PRECHECK: false,
      RIP_THRESHOLD_RAMP_ATTEMPTS: 0,
      ACCEPT_BEST_SOLUTION_ON_TIMEOUT: false,
      GREEDY_FINAL_ROUTE_ITERS: 0,
      MAX_ITERATIONS: 10_000,
    })
    solver.solve()
    expect(solver.solved, solver.error ?? undefined).toBe(true)
    expect(solver.state.portAssignment[1]).toBe(0)
    expect(solver.state.portAssignment[6]).toBe(-1)
    expect(solver.state.portAssignment[7]).toBe(1)
    expect(solver.state.portAssignment[9]).toBe(1)
    expect(solver.getSelectiveReripStats().selectiveRipCount).toBe(1)
    expect(solver.getSelectiveReripStats().globalReripCount).toBe(0)

    const fixed = new Solver(topology, { ...problem, routeIsFixed: new Uint8Array([0, 1]) }, { MAX_ITERATIONS: 10_000 })
    fixed.solve()
    expect(fixed.failed).toBe(true)
    expect(fixed.error).toContain("No path for")
    expect(fixed.state.portAssignment[6]).toBe(1)

    const sameNet = new Solver(topology, { ...problem, routeNet: new Int32Array([0, 0]) }, { RIP_THRESHOLD_RAMP_ATTEMPTS: 0 })
    sameNet.solve()
    expect(sameNet.solved, sameNet.error ?? undefined).toBe(true)
    expect(sameNet.state.portAssignment[6]).toBe(0)
    expect(sameNet.getSelectiveReripStats().selectiveRipCount).toBe(0)
  }
})
