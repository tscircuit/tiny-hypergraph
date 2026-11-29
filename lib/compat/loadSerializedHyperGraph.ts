import type { SerializedHyperGraph } from "@tscircuit/hypergraph"
import type {
  TinyHyperGraphProblem,
  TinyHyperGraphSolution,
  TinyHyperGraphTopology,
} from "../index"
import { getAvailableZFromMask, getZLayerLabel } from "../layerLabels"

/** Check both serialized views of incidence before building numeric indexes. */
const validateSerializedIncidence = (graph: SerializedHyperGraph) => {
  const regions = new Map<string, Set<string>>()
  for (const region of graph.regions) {
    if (regions.has(region.regionId)) {
      throw new Error(`Duplicate region ID "${region.regionId}"`)
    }
    const points = new Set<string>()
    for (const portId of region.pointIds) {
      if (points.has(portId)) {
        throw new Error(`Region "${region.regionId}" repeats port "${portId}"`)
      }
      points.add(portId)
    }
    regions.set(region.regionId, points)
  }

  const ports = new Map<string, SerializedHyperGraph["ports"][number]>()
  for (const port of graph.ports) {
    if (ports.has(port.portId)) {
      throw new Error(`Duplicate port ID "${port.portId}"`)
    }
    ports.set(port.portId, port)
    for (const regionId of [port.region1Id, port.region2Id]) {
      const points = regions.get(regionId)
      if (!points) {
        throw new Error(
          `Port "${port.portId}" references missing region "${regionId}"`,
        )
      }
      if (!points.has(port.portId)) {
        throw new Error(
          `Region "${regionId}" is missing incident port "${port.portId}"`,
        )
      }
    }
  }

  for (const [regionId, points] of regions) {
    for (const portId of points) {
      const port = ports.get(portId)
      if (!port) {
        throw new Error(
          `Region "${regionId}" references missing port "${portId}"`,
        )
      }
      if (port.region1Id !== regionId && port.region2Id !== regionId) {
        throw new Error(
          `Region "${regionId}" lists nonincident port "${portId}"`,
        )
      }
    }
  }

  const connectionIds = new Set<string>()
  for (const connection of graph.connections ?? []) {
    if (connectionIds.has(connection.connectionId)) {
      throw new Error(`Duplicate connection ID "${connection.connectionId}"`)
    }
    connectionIds.add(connection.connectionId)
  }
}

const getSerializedRegionNetId = (
  region: SerializedHyperGraph["regions"][number],
) => {
  const netId =
    typeof region.d?.netId === "number"
      ? region.d.netId
      : typeof region.d?.NetId === "number"
        ? region.d.NetId
        : undefined

  return Number.isFinite(netId) ? netId : undefined
}

const isFullObstacleRegion = (
  region: SerializedHyperGraph["regions"][number],
) => {
  if (region.d?._containsObstacle !== true) {
    return false
  }

  const netId = getSerializedRegionNetId(region)
  return netId === undefined || netId === -1
}

const filterObstacleRegions = (serializedHyperGraph: SerializedHyperGraph) => {
  const connectedRegionIds = new Set<string>()
  for (const connection of serializedHyperGraph.connections ?? []) {
    connectedRegionIds.add(connection.startRegionId)
    connectedRegionIds.add(connection.endRegionId)
  }

  const removedRegionIds = new Set(
    serializedHyperGraph.regions
      .filter(
        (region) =>
          isFullObstacleRegion(region) &&
          !connectedRegionIds.has(region.regionId),
      )
      .map((region) => region.regionId),
  )

  if (removedRegionIds.size === 0) {
    return serializedHyperGraph
  }

  const filteredPorts = serializedHyperGraph.ports.filter(
    (port) =>
      !removedRegionIds.has(port.region1Id) &&
      !removedRegionIds.has(port.region2Id),
  )

  const invalidConnection = (serializedHyperGraph.connections ?? []).find(
    (connection) =>
      removedRegionIds.has(connection.startRegionId) ||
      removedRegionIds.has(connection.endRegionId),
  )

  if (invalidConnection) {
    throw new Error(
      `Connection "${invalidConnection.connectionId}" references full-obstacle region`,
    )
  }

  const retainedPortIds = new Set(filteredPorts.map((port) => port.portId))

  return {
    ...serializedHyperGraph,
    regions: serializedHyperGraph.regions
      .filter((region) => !removedRegionIds.has(region.regionId))
      .map((region) => ({
        ...region,
        pointIds: region.pointIds.filter((portId) =>
          retainedPortIds.has(portId),
        ),
      })),
    ports: filteredPorts,
  }
}

const addSerializedRegionIdToMetadata = (
  region: SerializedHyperGraph["regions"][number],
  layer: string,
) => {
  const metadata =
    region.d && typeof region.d === "object" && !Array.isArray(region.d)
      ? { ...region.d }
      : { value: region.d }

  metadata.layer = layer

  Object.defineProperty(metadata, "serializedRegionId", {
    value: region.regionId,
    enumerable: false,
    configurable: true,
    writable: true,
  })

  return metadata
}

const addSerializedPortIdToMetadata = (
  port: SerializedHyperGraph["ports"][number],
  layer: string,
) => {
  const metadata =
    port.d && typeof port.d === "object" && !Array.isArray(port.d)
      ? { ...port.d }
      : { value: port.d }

  metadata.layer = layer

  Object.defineProperty(metadata, "serializedPortId", {
    value: port.portId,
    enumerable: false,
    configurable: true,
    writable: true,
  })

  return metadata
}

const getRegionBounds = (region: SerializedHyperGraph["regions"][number]) => {
  const bounds = region.d?.bounds
  if (bounds) {
    return bounds
  }

  const center = region.d?.center
  const width = region.d?.width
  const height = region.d?.height
  if (
    center &&
    typeof center.x === "number" &&
    typeof center.y === "number" &&
    typeof width === "number" &&
    typeof height === "number"
  ) {
    return {
      minX: center.x - width / 2,
      maxX: center.x + width / 2,
      minY: center.y - height / 2,
      maxY: center.y + height / 2,
    }
  }

  return {
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
  }
}

const getRegionGeometry = (
  region: SerializedHyperGraph["regions"][number],
): { centerX: number; centerY: number; width: number; height: number } => {
  const bounds = getRegionBounds(region)
  const width =
    typeof region.d?.width === "number"
      ? region.d.width
      : bounds.maxX - bounds.minX
  const height =
    typeof region.d?.height === "number"
      ? region.d.height
      : bounds.maxY - bounds.minY

  return {
    centerX:
      typeof region.d?.center?.x === "number"
        ? region.d.center.x
        : (bounds.minX + bounds.maxX) / 2,
    centerY:
      typeof region.d?.center?.y === "number"
        ? region.d.center.y
        : (bounds.minY + bounds.maxY) / 2,
    width,
    height,
  }
}

/** A region's via area fraction from `d.viaAreaFraction`; 1 when absent. */
const getRegionViaAreaFraction = (
  region: SerializedHyperGraph["regions"][number],
): number => {
  const viaAreaFraction = region.d?.viaAreaFraction
  if (viaAreaFraction === undefined) return 1
  if (
    typeof viaAreaFraction !== "number" ||
    !(viaAreaFraction > 0 && viaAreaFraction <= 1)
  ) {
    throw new Error(
      `Region "${region.regionId}" has viaAreaFraction ${String(viaAreaFraction)}; expected a number in (0, 1]`,
    )
  }
  return viaAreaFraction
}

const getRegionAvailableZMask = (
  region: SerializedHyperGraph["regions"][number],
): number => {
  const availableZ = region.d?.availableZ
  if (!Array.isArray(availableZ)) {
    return 0
  }

  let mask = 0
  for (const z of availableZ) {
    if (!Number.isInteger(z) || z < 0 || z >= 31) {
      continue
    }
    mask |= 1 << z
  }

  return mask
}

const getSerializedPortZ = (
  port: SerializedHyperGraph["ports"][number],
): number => {
  const z = Number(port.d?.z ?? 0)
  return Number.isFinite(z) ? z : 0
}

const getSerializedPortX = (
  port: SerializedHyperGraph["ports"][number],
): number => Number(port.d?.x ?? 0)

const getSerializedPortY = (
  port: SerializedHyperGraph["ports"][number],
): number => Number(port.d?.y ?? 0)

const computePortAngle = (
  port: SerializedHyperGraph["ports"][number],
  region: SerializedHyperGraph["regions"][number] | undefined,
): number => {
  if (!region) return 0

  const bounds = getRegionBounds(region)
  const x = getSerializedPortX(port)
  const y = getSerializedPortY(port)
  const withinXBounds = bounds.minX <= x && x <= bounds.maxX
  const withinYBounds = bounds.minY <= y && y <= bounds.maxY

  // Prefer the side whose outward half-plane actually contains the port.
  // This keeps ports above/below a region from being misclassified onto a
  // nearby vertical edge when they sit close to a corner.
  if (withinYBounds && x >= bounds.maxX) {
    const safeHeight = Math.max(bounds.maxY - bounds.minY, 1e-9)
    const t = (y - bounds.minY) / safeHeight
    return Math.round(t * 9000)
  }

  if (withinXBounds && y >= bounds.maxY) {
    const safeWidth = Math.max(bounds.maxX - bounds.minX, 1e-9)
    const t = (bounds.maxX - x) / safeWidth
    return 9000 + Math.round(t * 9000)
  }

  if (withinYBounds && x <= bounds.minX) {
    const safeHeight = Math.max(bounds.maxY - bounds.minY, 1e-9)
    const t = (bounds.maxY - y) / safeHeight
    return 18000 + Math.round(t * 9000)
  }

  if (withinXBounds && y <= bounds.minY) {
    const safeWidth = Math.max(bounds.maxX - bounds.minX, 1e-9)
    const t = (x - bounds.minX) / safeWidth
    return 27000 + Math.round(t * 9000)
  }

  const distLeft = Math.abs(x - bounds.minX)
  const distRight = Math.abs(x - bounds.maxX)
  const distBottom = Math.abs(y - bounds.minY)
  const distTop = Math.abs(y - bounds.maxY)
  const minDist = Math.min(distLeft, distRight, distBottom, distTop)

  const safeWidth = Math.max(bounds.maxX - bounds.minX, 1e-9)
  const safeHeight = Math.max(bounds.maxY - bounds.minY, 1e-9)

  if (minDist === distRight) {
    const t = (y - bounds.minY) / safeHeight
    return Math.round(t * 9000)
  }

  if (minDist === distTop) {
    const t = (bounds.maxX - x) / safeWidth
    return 9000 + Math.round(t * 9000)
  }

  if (minDist === distLeft) {
    const t = (bounds.maxY - y) / safeHeight
    return 18000 + Math.round(t * 9000)
  }

  const t = (x - bounds.minX) / safeWidth
  return 27000 + Math.round(t * 9000)
}

const getCentermostPortIdForRegion = (
  region: SerializedHyperGraph["regions"][number] | undefined,
  portById: Map<string, SerializedHyperGraph["ports"][number]>,
): string | undefined => {
  if (!region) return undefined

  const sortedPortIds = [...region.pointIds].sort((a, b) => {
    const portA = portById.get(a)
    const portB = portById.get(b)
    const distA = Number(
      portA?.d?.distToCentermostPortOnZ ?? Number.POSITIVE_INFINITY,
    )
    const distB = Number(
      portB?.d?.distToCentermostPortOnZ ?? Number.POSITIVE_INFINITY,
    )

    if (distA !== distB) return distA - distB

    const zA = Number(portA?.d?.z ?? 0)
    const zB = Number(portB?.d?.z ?? 0)
    if (zA !== zB) return zA - zB

    return a.localeCompare(b)
  })

  return sortedPortIds[0]
}

const getSharedPortIdsForConnection = (
  serializedHyperGraph: SerializedHyperGraph,
  connection: NonNullable<SerializedHyperGraph["connections"]>[number],
): string[] =>
  serializedHyperGraph.ports
    .filter(
      (port) =>
        (port.region1Id === connection.startRegionId &&
          port.region2Id === connection.endRegionId) ||
        (port.region2Id === connection.startRegionId &&
          port.region1Id === connection.endRegionId),
    )
    .map((port) => port.portId)

export const loadSerializedHyperGraph = (
  serializedHyperGraph: SerializedHyperGraph,
): {
  topology: TinyHyperGraphTopology
  problem: TinyHyperGraphProblem
  solution: TinyHyperGraphSolution
} => {
  validateSerializedIncidence(serializedHyperGraph)
  const filteredHyperGraph = filterObstacleRegions(serializedHyperGraph)
  const regionIdToIndex = new Map<string, number>()
  const portIdToIndex = new Map<string, number>()
  const portById = new Map<string, SerializedHyperGraph["ports"][number]>()
  const solvedRouteByConnectionId = new Map(
    (filteredHyperGraph.solvedRoutes ?? []).map((route) => [
      route.connection.connectionId,
      route,
    ]),
  )

  filteredHyperGraph.regions.forEach((region, regionIndex) => {
    regionIdToIndex.set(region.regionId, regionIndex)
  })

  filteredHyperGraph.ports.forEach((port, portIndex) => {
    portIdToIndex.set(port.portId, portIndex)
    portById.set(port.portId, port)
  })

  const regionCount = filteredHyperGraph.regions.length
  const portCount = filteredHyperGraph.ports.length

  const regionIncidentPorts = filteredHyperGraph.regions.map((region) =>
    region.pointIds.map((portId) => portIdToIndex.get(portId)!),
  )

  const incidentPortRegion = Array.from(
    { length: portCount },
    () => [] as number[],
  )
  const regionWidth = new Float64Array(regionCount)
  const regionHeight = new Float64Array(regionCount)
  const regionCenterX = new Float64Array(regionCount)
  const regionCenterY = new Float64Array(regionCount)
  const regionAvailableZMask = new Int32Array(regionCount)
  const regionViaAreaFraction = new Float64Array(regionCount)
  const regionNetId = new Int32Array(regionCount).fill(-1)
  const hasSerializedRegionNetId = new Int8Array(regionCount)

  filteredHyperGraph.regions.forEach((region, regionIndex) => {
    const geometry = getRegionGeometry(region)
    regionWidth[regionIndex] = geometry.width
    regionHeight[regionIndex] = geometry.height
    regionCenterX[regionIndex] = geometry.centerX
    regionCenterY[regionIndex] = geometry.centerY
    regionAvailableZMask[regionIndex] = getRegionAvailableZMask(region)
    regionViaAreaFraction[regionIndex] = getRegionViaAreaFraction(region)

    const serializedRegionNetId = getSerializedRegionNetId(region)
    if (serializedRegionNetId !== undefined) {
      regionNetId[regionIndex] = serializedRegionNetId
      hasSerializedRegionNetId[regionIndex] = 1
    }
  })

  const portAngleForRegion1 = new Int32Array(portCount)
  const portAngleForRegion2 = new Int32Array(portCount)
  const portX = new Float64Array(portCount)
  const portY = new Float64Array(portCount)
  const portZ = new Int32Array(portCount)

  filteredHyperGraph.ports.forEach((port, portIndex) => {
    const region1Index = regionIdToIndex.get(port.region1Id)
    const region2Index = regionIdToIndex.get(port.region2Id)

    if (region1Index === undefined || region2Index === undefined) {
      throw new Error(
        `Port "${port.portId}" references missing regions "${port.region1Id}" or "${port.region2Id}"`,
      )
    }

    incidentPortRegion[portIndex] = [region1Index, region2Index]
    portX[portIndex] = getSerializedPortX(port)
    portY[portIndex] = getSerializedPortY(port)
    portZ[portIndex] = getSerializedPortZ(port)
    portAngleForRegion1[portIndex] = computePortAngle(
      port,
      filteredHyperGraph.regions[region1Index],
    )
    portAngleForRegion2[portIndex] = computePortAngle(
      port,
      filteredHyperGraph.regions[region2Index],
    )
  })

  const getRegionLayer = (regionIndex: number): string =>
    getZLayerLabel(getAvailableZFromMask(regionAvailableZMask[regionIndex])) ??
    getZLayerLabel(
      (regionIncidentPorts[regionIndex] ?? []).map(
        (portIndex) => portZ[portIndex],
      ),
    ) ??
    "z0"

  const regionMetadata = filteredHyperGraph.regions.map((region, regionIndex) =>
    addSerializedRegionIdToMetadata(region, getRegionLayer(regionIndex)),
  )
  const portMetadata = filteredHyperGraph.ports.map((port, portIndex) =>
    addSerializedPortIdToMetadata(
      port,
      getZLayerLabel([portZ[portIndex]]) ?? "z0",
    ),
  )

  const connections = filteredHyperGraph.connections ?? []
  const netIdToIndex = new Map<string, number>()
  let nextNetIndex = 0
  const getNetIndex = (connection: (typeof connections)[number]) => {
    const netId =
      connection.mutuallyConnectedNetworkId ?? connection.connectionId
    let netIndex = netIdToIndex.get(netId)
    if (netIndex === undefined) {
      netIndex = nextNetIndex++
      netIdToIndex.set(netId, netIndex)
    }
    return netIndex
  }

  const regionNetCandidates = Array.from(
    { length: regionCount },
    () => new Set<number>(),
  )

  const assignRegionNet = (regionId: string, netIndex: number) => {
    const regionIndex = regionIdToIndex.get(regionId)
    if (regionIndex === undefined) {
      throw new Error(`Connection references missing region "${regionId}"`)
    }

    regionNetCandidates[regionIndex]!.add(netIndex)
  }

  connections.forEach((connection) => {
    const netIndex = getNetIndex(connection)
    assignRegionNet(connection.startRegionId, netIndex)
    assignRegionNet(connection.endRegionId, netIndex)
  })

  regionNetCandidates.forEach((candidateNetIndexes, regionIndex) => {
    if (hasSerializedRegionNetId[regionIndex] === 1) {
      return
    }

    if (candidateNetIndexes.size === 1) {
      regionNetId[regionIndex] = [...candidateNetIndexes][0]!
    }
  })

  const routableConnections = connections
    .map((connection) => {
      const solvedRoute = solvedRouteByConnectionId.get(connection.connectionId)
      const sharedPortIds = getSharedPortIdsForConnection(
        filteredHyperGraph,
        connection,
      )

      return {
        connection,
        solvedRoute,
        sharedPortIds,
      }
    })
    .filter(
      ({ solvedRoute, sharedPortIds }) =>
        sharedPortIds.length === 0 || (solvedRoute?.path.length ?? 0) > 1,
    )

  const routeCount = routableConnections.length
  const routeIndexByConnectionId = new Map(
    routableConnections.map(({ connection }, routeIndex) => [
      connection.connectionId,
      routeIndex,
    ]),
  )
  const portSectionMask = new Int8Array(portCount).fill(1)
  const routeStartPort = new Int32Array(routeCount)
  const routeEndPort = new Int32Array(routeCount)
  const routeNet = new Int32Array(routeCount)
  const routeIsFixed = new Uint8Array(routeCount)

  routableConnections.forEach(({ connection, solvedRoute }, routeIndex) => {
    const fallbackStartPortId = getCentermostPortIdForRegion(
      filteredHyperGraph.regions.find(
        (region) => region.regionId === connection.startRegionId,
      ),
      portById,
    )
    const fallbackEndPortId = getCentermostPortIdForRegion(
      filteredHyperGraph.regions.find(
        (region) => region.regionId === connection.endRegionId,
      ),
      portById,
    )

    const startPortId = solvedRoute?.path[0]?.portId ?? fallbackStartPortId
    const endPortId =
      solvedRoute?.path[solvedRoute.path.length - 1]?.portId ??
      fallbackEndPortId

    const startPortIndex =
      startPortId !== undefined ? portIdToIndex.get(startPortId) : undefined
    const endPortIndex =
      endPortId !== undefined ? portIdToIndex.get(endPortId) : undefined

    if (startPortIndex === undefined || endPortIndex === undefined) {
      throw new Error(
        `Connection "${connection.connectionId}" could not be mapped to route endpoints`,
      )
    }

    routeStartPort[routeIndex] = startPortIndex
    routeEndPort[routeIndex] = endPortIndex

    routeNet[routeIndex] = getNetIndex(connection)
    if ("isFixed" in connection && connection.isFixed === true) {
      routeIsFixed[routeIndex] = 1
    }
  })

  const topology: TinyHyperGraphTopology = {
    portCount,
    regionCount,
    regionIncidentPorts,
    incidentPortRegion,
    regionWidth,
    regionHeight,
    regionCenterX,
    regionCenterY,
    regionAvailableZMask,
    regionViaAreaFraction,
    regionMetadata,
    portAngleForRegion1,
    portAngleForRegion2,
    portX,
    portY,
    portZ,
    portMetadata,
  }

  const initialAssignments = filteredHyperGraph.regions.flatMap(
    (region, regionIndex) =>
      (region.assignments ?? []).map((assignment) => {
        const routeId = routeIndexByConnectionId.get(assignment.connectionId)
        if (routeId === undefined) {
          throw new Error(
            `Region "${region.regionId}" assignment references unknown routable connection "${assignment.connectionId}"`,
          )
        }
        const fromPortId = portIdToIndex.get(assignment.regionPort1Id)
        const toPortId = portIdToIndex.get(assignment.regionPort2Id)
        if (fromPortId === undefined || toPortId === undefined) {
          throw new Error(
            `Region "${region.regionId}" assignment references missing port "${fromPortId === undefined ? assignment.regionPort1Id : assignment.regionPort2Id}"`,
          )
        }
        if (
          !regionIncidentPorts[regionIndex]?.includes(fromPortId) ||
          !regionIncidentPorts[regionIndex]?.includes(toPortId)
        ) {
          throw new Error(
            `Region "${region.regionId}" assignment ports must both belong to the region`,
          )
        }

        return {
          routeId,
          regionId: regionIndex,
          fromPortId,
          toPortId,
        }
      }),
  )

  const portPenalty = Float64Array.from(filteredHyperGraph.ports, (port) => {
    const penalty = Number(port.d?.tinyHypergraphPortPenalty ?? 0)
    return Number.isFinite(penalty) && penalty > 0 ? penalty : 0
  })
  const hasPortPenalties = portPenalty.some((penalty) => penalty > 0)

  const problem: TinyHyperGraphProblem = {
    routeCount,
    portSectionMask,
    routeMetadata: routableConnections.map(({ connection }) => connection),
    routeStartPort,
    routeEndPort,
    routeNet,
    regionNetId,
    ...(routeIsFixed.some((isFixed) => isFixed === 1) && { routeIsFixed }),
    ...(initialAssignments.length > 0 && { initialAssignments }),
    ...(hasPortPenalties && { portPenalty }),
  }

  const solvedRoutePathSegments: TinyHyperGraphSolution["solvedRoutePathSegments"] =
    []
  const solvedRoutePathRegionIds: NonNullable<
    TinyHyperGraphSolution["solvedRoutePathRegionIds"]
  > = []

  for (const { solvedRoute: route } of routableConnections) {
    if (!route) {
      solvedRoutePathSegments.push([])
      solvedRoutePathRegionIds.push([])
      continue
    }

    const segments: Array<[number, number]> = []
    const segmentRegionIds: Array<number | undefined> = []

    for (let i = 1; i < route.path.length; i++) {
      const fromCandidate = route.path[i - 1]
      const toCandidate = route.path[i]
      const fromPortId = fromCandidate?.portId
      const toPortId = toCandidate?.portId
      const fromPortIndex =
        fromPortId !== undefined ? portIdToIndex.get(fromPortId) : undefined
      const toPortIndex =
        toPortId !== undefined ? portIdToIndex.get(toPortId) : undefined

      if (fromPortIndex === undefined || toPortIndex === undefined) {
        continue
      }

      const serializedRegionId =
        typeof fromCandidate?.nextRegionId === "string"
          ? fromCandidate.nextRegionId
          : typeof toCandidate?.lastRegionId === "string"
            ? toCandidate.lastRegionId
            : undefined

      segments.push([fromPortIndex, toPortIndex])
      segmentRegionIds.push(
        serializedRegionId !== undefined
          ? regionIdToIndex.get(serializedRegionId)
          : undefined,
      )
    }

    solvedRoutePathSegments.push(segments)
    solvedRoutePathRegionIds.push(segmentRegionIds)
  }

  const solution: TinyHyperGraphSolution = {
    solvedRoutePathSegments,
    solvedRoutePathRegionIds,
  }

  return { topology, problem, solution }
}
