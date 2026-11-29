import { expect, test } from "bun:test"
import type {
  TinyHyperGraphProblem,
  TinyHyperGraphTopology,
} from "../../lib/core"
import { PreparedPortPointRoutingSolver } from "../../lib/prepared/PreparedPortPointRoutingSolver"
import { SelectiveReripTinyHyperGraphSolverWithStableInitialAssignments } from "../../lib/prepared/SelectiveReripTinyHyperGraphSolverWithStableInitialAssignments"

test("PreparedPortPointRoutingSolver respects initialRoutePortReservations and portReservationNetId", () => {
  const topology: TinyHyperGraphTopology = {
    portCount: 8,
    regionCount: 3,
    regionIncidentPorts: [
      [0, 1, 2, 3],
      [2, 3, 4, 5],
      [4, 5, 6, 7],
    ],
    incidentPortRegion: [[0], [0], [0, 1], [0, 1], [1, 2], [1, 2], [2], [2]],
    regionWidth: new Float64Array([10, 10, 10]),
    regionHeight: new Float64Array([10, 10, 10]),
    regionCenterX: new Float64Array([5, 15, 25]),
    regionCenterY: new Float64Array([5, 5, 5]),
    regionAvailableZMask: new Int32Array([3, 3, 3]),
    portAngleForRegion1: new Int32Array([
      18000, -18000, 3000, -3000, 3000, -3000, 3000, -3000,
    ]),
    portAngleForRegion2: new Int32Array([
      0, 0, 15000, -15000, 15000, -15000, 0, 0,
    ]),
    portX: new Float64Array([0, 0, 10, 10, 20, 20, 30, 30]),
    portY: new Float64Array([8, 2, 8, 2, 8, 2, 8, 2]),
    portZ: new Int32Array(8),
  }

  const problem: TinyHyperGraphProblem = {
    routeCount: 2,
    portSectionMask: new Int8Array(8).fill(1),
    routeStartPort: new Int32Array([0, 1]),
    routeEndPort: new Int32Array([6, 7]),
    routeNet: new Int32Array([4, 7]),
    regionNetId: new Int32Array([-1, -1, -1]),
    routeIsFixed: new Uint8Array([1, 0]),
    initialAssignments: [
      { routeId: 0, regionId: 0, fromPortId: 0, toPortId: 2 },
      { routeId: 0, regionId: 1, fromPortId: 2, toPortId: 4 },
      { routeId: 0, regionId: 2, fromPortId: 4, toPortId: 6 },
    ],
    initialRoutePortReservations: [{ portId: 5, ownerRouteId: 0 }],
  }

  const options = {
    USE_SPARSE_CANDIDATE_STORAGE: false,
    OUTSIDE_IN_ROUTING: false,
    PARTIAL_RIP_ENABLED: false,
  }

  const baseline =
    new SelectiveReripTinyHyperGraphSolverWithStableInitialAssignments(
      topology,
      problem,
      options,
    )
  baseline.solve()

  const prepared = new PreparedPortPointRoutingSolver(
    topology,
    problem,
    options,
  )
  prepared.solve()

  expect(prepared.solved).toBe(baseline.solved)
  expect(prepared.failed).toBe(baseline.failed)
  expect(prepared.state.regionSegments).toEqual(baseline.state.regionSegments)
})
