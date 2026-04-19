"use client"

import { useEffect, useState, useRef, useCallback, useMemo } from "react"

const API_URL =
  typeof window !== "undefined"
    ? process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
    : "http://localhost:3001"

const hardwarePoints = [
  { id: "HW-01", name: "Node A" },
  { id: "HW-02", name: "Node B" },
  { id: "HW-03", name: "Node C" },
  { id: "HW-04", name: "Node D" },
  { id: "HW-05", name: "Node E" },
]

interface SensorReading {
  deviceId: string
  mac: string | null
  temperature: number | null
  humidity: number | null
  light: number | null
  soil: number | null
  battery: number | null
  rssi: number | null
  timestamp: string
}

interface GatewayDevice {
  deviceId: string
  name?: string
  mac: string | null
  rssi?: number | null
  status?: string
}

const NODE_OFFLINE_TIMEOUT_MS = 30 * 1000

function isNodeOnline(timestamp: string, rssi?: number | null): boolean {
  if (rssi === -999) return false
  const timeoutThreshold = Date.now() - NODE_OFFLINE_TIMEOUT_MS
  const readingTime = new Date(timestamp).getTime()
  return readingTime > timeoutThreshold
}

const macToNodeMap = new Map<string, string>()

function mapReadingsToNodes(
  readings: SensorReading[],
  currentMapping?: Map<string, string>
): {
  statuses: Record<string, { status: "on" | "off"; mac?: string; rssi?: number }>
  newMapping: Map<string, string>
} {
  const activeReadings = readings.filter((reading) =>
    isNodeOnline(reading.timestamp, reading.rssi)
  )

  const latestByMac = new Map<string, SensorReading>()
  activeReadings.forEach((reading) => {
    const mac = reading.mac || reading.deviceId
    if (
      !latestByMac.has(mac) ||
      new Date(reading.timestamp).getTime() >
        new Date(latestByMac.get(mac)!.timestamp).getTime()
    ) {
      latestByMac.set(mac, reading)
    }
  })

  const mapping = new Map(currentMapping || macToNodeMap)
  const activeMacs = Array.from(latestByMac.keys())

  activeMacs.forEach((mac) => {
    if (!mapping.has(mac)) {
      const usedNodes = new Set(Array.from(mapping.values()))
      const availableNode = hardwarePoints.find((point) => !usedNodes.has(point.id))
      if (availableNode) {
        mapping.set(mac, availableNode.id)
      }
    }
  })

  const nodeStatuses: Record<
    string,
    { status: "on" | "off"; mac?: string; rssi?: number }
  > = {}

  hardwarePoints.forEach((point) => {
    const assignedMac = Array.from(mapping.entries()).find(
      ([, nodeId]) => nodeId === point.id
    )?.[0]

    if (assignedMac && latestByMac.has(assignedMac)) {
      const reading = latestByMac.get(assignedMac)!
      nodeStatuses[point.id] = {
        status: "on",
        mac: assignedMac,
        rssi: reading.rssi ?? undefined,
      }
    } else {
      nodeStatuses[point.id] = {
        status: "off",
        mac: assignedMac,
      }
    }
  })

  return {
    statuses: nodeStatuses,
    newMapping: mapping,
  }
}

export function NetworkTopology() {
  const [nodeStatuses, setNodeStatuses] = useState<
    Record<string, { status: "on" | "off"; mac?: string; rssi?: number }>
  >(
    hardwarePoints.reduce<Record<string, { status: "on" | "off" }>>((acc, point) => {
      acc[point.id] = { status: "off" }
      return acc
    }, {})
  )

  const macMappingRef = useRef<Map<string, string>>(new Map())
  const prevPositionsRef = useRef<Record<string, { x: number; y: number }>>({})

  useEffect(() => {
    const fetchGatewayData = async () => {
      try {
        const response = await fetch(`${API_URL}/api/gateway/devices`, {
          cache: "no-store",
        })
        if (!response.ok) throw new Error(`API Error: ${response.status}`)

        const payload = await response.json()
        const devices: GatewayDevice[] = Array.isArray(payload?.data)
          ? payload.data.map((item: any) => ({
              deviceId: String(item?.deviceId || ""),
              name: typeof item?.name === "string" ? item.name : undefined,
              mac: item?.mac ? String(item.mac) : null,
              rssi: typeof item?.rssi === "number" ? item.rssi : null,
              status: typeof item?.status === "string" ? item.status : undefined,
            }))
          : []

        const statuses: Record<
          string,
          { status: "on" | "off"; mac?: string; rssi?: number }
        > = {}
        hardwarePoints.forEach((point, index) => {
          const slotDevice = devices[index]
          const isOnline = slotDevice?.status === "online"
          statuses[point.id] = {
            status: isOnline ? "on" : "off",
            mac: slotDevice?.mac || undefined,
            rssi: typeof slotDevice?.rssi === "number" ? slotDevice.rssi : undefined,
          }
        })

        setNodeStatuses(statuses)
      } catch (error) {
        console.warn("[Network Topology] Failed to fetch gateway data:", error)
      }
    }

    fetchGatewayData()
    const interval = setInterval(fetchGatewayData, 10000)
    return () => clearInterval(interval)
  }, [])

  const activeCount = Object.values(nodeStatuses).filter((s) => s.status === "on").length
  const totalCount = hardwarePoints.length

  // ปรับเฉพาะ scale/position ให้ใช้พื้นที่การ์ดคุ้มขึ้น
  const svgWidth = 800
  const svgHeight = 400
  const gatewayY = 95
  const nodesY = 300
  const gatewayX = svgWidth / 2

  const getNodePositions = useCallback(() => {
    const positions: Record<string, { x: number; y: number }> = {}
    const spacing = svgWidth / (hardwarePoints.length + 1)

    hardwarePoints.forEach((node, index) => {
      positions[node.id] = {
        x: spacing * (index + 1),
        y: nodesY,
      }
    })

    return positions
  }, [svgWidth, nodesY])

  const nodePositions = useMemo(() => getNodePositions(), [getNodePositions])

  useEffect(() => {
    if (Object.keys(prevPositionsRef.current).length === 0) {
      prevPositionsRef.current = nodePositions
    }
  }, [nodePositions])

  return (
    <div className="relative h-full min-h-0 overflow-hidden rounded-3xl border-0 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-3 shadow-2xl">
      <div className="absolute inset-0 opacity-20">
        <div className="absolute left-0 top-0 h-96 w-96 animate-pulse rounded-full bg-blue-500 mix-blend-screen blur-3xl filter" />
        <div
          className="absolute bottom-0 right-0 h-96 w-96 animate-pulse rounded-full bg-cyan-500 mix-blend-screen blur-3xl filter"
          style={{ animationDelay: "1s" }}
        />
      </div>

      <div className="relative z-10 flex h-full min-h-0 flex-col">
        <div className="mb-2 shrink-0">
          <p className="flex items-center gap-2 text-slate-300">
            <span className="inline-flex items-center gap-2 rounded-full border border-green-500/50 bg-green-500/20 px-3 py-1 text-xs font-semibold text-green-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-green-400" />
              {activeCount}/{totalCount} เชื่อมต่อ
            </span>
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden rounded-3xl border border-slate-700/50 bg-gradient-to-br from-slate-800/50 to-slate-900/50 p-1.5 backdrop-blur-sm">
          <div className="h-full w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="mx-auto h-full w-full filter drop-shadow-2xl"
              style={{ filter: "drop-shadow(0 20px 30px rgba(0,0,0,0.3))" }}
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="gatewayGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#0ea5e9" />
                  <stop offset="100%" stopColor="#0284c7" />
                </linearGradient>
                <linearGradient id="nodeActiveGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
                <linearGradient id="nodeInactiveGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#475569" />
                  <stop offset="100%" stopColor="#334155" />
                </linearGradient>

                <filter id="glowActive">
                  <feGaussianBlur stdDeviation="4" result="coloredBlur" />
                  <feMerge>
                    <feMergeNode in="coloredBlur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>

                <filter id="glow">
                  <feGaussianBlur stdDeviation="3" result="coloredBlur" />
                  <feMerge>
                    <feMergeNode in="coloredBlur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {hardwarePoints.map((point) => {
                const isActive = nodeStatuses[point.id]?.status === "on"
                if (!isActive) return null

                const pos = nodePositions[point.id]
                if (!pos) return null

                const startX = gatewayX
                const startY = gatewayY + 20
                const endX = pos.x
                const endY = pos.y - 15

                return (
                  <g key={`line-${point.id}`}>
                    <line
                      x1={startX}
                      y1={startY}
                      x2={endX}
                      y2={endY}
                      stroke="#10b981"
                      strokeWidth={12}
                      opacity={0.15}
                      filter="url(#glowActive)"
                    >
                      <animate
                        attributeName="opacity"
                        values="0.1;0.25;0.1"
                        dur="2.5s"
                        repeatCount="indefinite"
                      />
                    </line>

                    <line
                      x1={startX}
                      y1={startY}
                      x2={endX}
                      y2={endY}
                      stroke="#10b981"
                      strokeWidth={4}
                      opacity={0.6}
                    />

                    {[0, 1, 2].map((packetIndex) => (
                      <g key={`packet-${point.id}-${packetIndex}`}>
                        <circle cx={startX} cy={startY} r={5} fill="#34d399" opacity={0.8}>
                          <animate
                            attributeName="cx"
                            from={startX}
                            to={endX}
                            dur={`${2 + packetIndex * 0.5}s`}
                            begin={`${packetIndex * 0.3}s`}
                            repeatCount="indefinite"
                          />
                          <animate
                            attributeName="cy"
                            from={startY}
                            to={endY}
                            dur={`${2 + packetIndex * 0.5}s`}
                            begin={`${packetIndex * 0.3}s`}
                            repeatCount="indefinite"
                          />
                          <animate
                            attributeName="opacity"
                            values="0.2;0.8;0.2"
                            dur={`${2 + packetIndex * 0.5}s`}
                            begin={`${packetIndex * 0.3}s`}
                            repeatCount="indefinite"
                          />
                        </circle>
                      </g>
                    ))}
                  </g>
                )
              })}

              <g filter="url(#glowActive)">
                <circle
                  cx={gatewayX}
                  cy={gatewayY}
                  r={56}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth={2}
                  opacity={0.3}
                >
                  <animate attributeName="r" values="56;70;56" dur="2s" repeatCount="indefinite" />
                  <animate
                    attributeName="opacity"
                    values="0.5;0.1;0.5"
                    dur="2s"
                    repeatCount="indefinite"
                  />
                </circle>

                <circle
                  cx={gatewayX}
                  cy={gatewayY}
                  r={44}
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth={2.5}
                  opacity={0.4}
                >
                  <animate attributeName="r" values="44;56;44" dur="2s" repeatCount="indefinite" />
                </circle>

                <circle
                  cx={gatewayX}
                  cy={gatewayY}
                  r={32}
                  fill="url(#gatewayGradient)"
                  stroke="#06b6d4"
                  strokeWidth={3}
                  opacity={0.95}
                />

                <circle cx={gatewayX} cy={gatewayY} r={25} fill="white" opacity={0.08}>
                  <animate
                    attributeName="r"
                    values="20;25;20"
                    dur="3s"
                    repeatCount="indefinite"
                    attributeType="XML"
                  />
                </circle>

                <text
                  x={gatewayX}
                  y={gatewayY + 8}
                  textAnchor="middle"
                  fill="white"
                  fontSize={20}
                  fontWeight="900"
                  letterSpacing={1}
                >
                  GW
                </text>
              </g>

              <text
                x={gatewayX}
                y={gatewayY + 50}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={14}
                fontWeight="600"
                letterSpacing={0.5}
              >
                Gateway
              </text>

              {hardwarePoints.map((point) => {
                const isActive = nodeStatuses[point.id]?.status === "on"
                const pos = nodePositions[point.id]
                const prevPos = prevPositionsRef.current[point.id]

                if (!pos) return null

                const fromY = prevPos?.y ?? pos.y
                const fromX = prevPos?.x ?? pos.x

                return (
                  <g key={point.id}>
                    {isActive && (
                      <rect
                        x={pos.x - 42}
                        y={pos.y - 32}
                        width={84}
                        height={64}
                        rx={15}
                        fill="#10b981"
                        opacity={0.15}
                        filter="url(#glowActive)"
                      >
                        <animate attributeName="x" from={fromX - 42} to={pos.x - 42} dur="0.3s" fill="freeze" />
                        <animate attributeName="y" from={fromY - 32} to={pos.y - 32} dur="0.3s" fill="freeze" />
                        <animate
                          attributeName="opacity"
                          values="0.08;0.25;0.08"
                          dur="2s"
                          repeatCount="indefinite"
                        />
                      </rect>
                    )}

                    <rect
                      x={pos.x - 38}
                      y={pos.y - 29}
                      width={76}
                      height={58}
                      rx={12}
                      fill={isActive ? "url(#nodeActiveGradient)" : "url(#nodeInactiveGradient)"}
                      stroke={isActive ? "#06b6d4" : "#64748b"}
                      strokeWidth={2.5}
                      opacity={0.95}
                    >
                      <animate attributeName="x" from={fromX - 38} to={pos.x - 38} dur="0.4s" fill="freeze" />
                      <animate attributeName="y" from={fromY - 29} to={pos.y - 29} dur="0.4s" fill="freeze" />
                    </rect>

                    <rect
                      x={pos.x - 34}
                      y={pos.y - 25}
                      width={68}
                      height={20}
                      rx={8}
                      fill="white"
                      opacity={isActive ? 0.25 : 0.1}
                    >
                      <animate attributeName="x" from={fromX - 34} to={pos.x - 34} dur="0.4s" fill="freeze" />
                      <animate attributeName="y" from={fromY - 25} to={pos.y - 25} dur="0.4s" fill="freeze" />
                      {isActive && (
                        <animate
                          attributeName="opacity"
                          values="0.15;0.35;0.15"
                          dur="2s"
                          repeatCount="indefinite"
                        />
                      )}
                    </rect>

                    <text
                      x={pos.x}
                      y={pos.y + 3}
                      textAnchor="middle"
                      fill="white"
                      fontSize={22}
                      fontWeight="900"
                      letterSpacing={1.5}
                    >
                      <animate attributeName="x" from={fromX} to={pos.x} dur="0.4s" fill="freeze" />
                      <animate attributeName="y" from={fromY + 3} to={pos.y + 3} dur="0.4s" fill="freeze" />
                      {point.name.split(" ")[1]}
                    </text>

                    <text
                      x={pos.x}
                      y={pos.y + 55}
                      textAnchor="middle"
                      fill={isActive ? "#d1d5db" : "#94a3b8"}
                      fontSize={16}
                      fontWeight="600"
                      letterSpacing={0.5}
                    >
                      <animate attributeName="x" from={fromX} to={pos.x} dur="0.4s" fill="freeze" />
                      <animate attributeName="y" from={fromY + 55} to={pos.y + 55} dur="0.4s" fill="freeze" />
                      {point.name}
                    </text>

                    {isActive ? (
                      <g>
                        <circle
                          cx={pos.x + 32}
                          cy={pos.y - 25}
                          r={10}
                          fill="none"
                          stroke="#34d399"
                          strokeWidth={1.5}
                          opacity={0.4}
                        >
                          <animate attributeName="cx" from={fromX + 32} to={pos.x + 32} dur="0.4s" fill="freeze" />
                          <animate attributeName="cy" from={fromY - 25} to={pos.y - 25} dur="0.4s" fill="freeze" />
                          <animate attributeName="r" values="10;15;10" dur="1.5s" repeatCount="indefinite" />
                          <animate
                            attributeName="opacity"
                            values="0.6;0.1;0.6"
                            dur="1.5s"
                            repeatCount="indefinite"
                          />
                        </circle>

                        <circle
                          cx={pos.x + 32}
                          cy={pos.y - 25}
                          r={6}
                          fill="#34d399"
                          opacity={0.9}
                        >
                          <animate attributeName="cx" from={fromX + 32} to={pos.x + 32} dur="0.4s" fill="freeze" />
                          <animate attributeName="cy" from={fromY - 25} to={pos.y - 25} dur="0.4s" fill="freeze" />
                          <animate
                            attributeName="opacity"
                            values="0.6;1;0.6"
                            dur="1.5s"
                            repeatCount="indefinite"
                          />
                        </circle>

                        <circle
                          cx={pos.x + 32}
                          cy={pos.y - 25}
                          r={7}
                          fill="#34d399"
                          opacity={0.3}
                        >
                          <animate attributeName="cx" from={fromX + 32} to={pos.x + 32} dur="0.4s" fill="freeze" />
                          <animate attributeName="cy" from={fromY - 25} to={pos.y - 25} dur="0.4s" fill="freeze" />
                          <animate attributeName="r" values="7;13;7" dur="1.5s" repeatCount="indefinite" />
                        </circle>
                      </g>
                    ) : (
                      <circle
                        cx={pos.x + 32}
                        cy={pos.y - 25}
                        r={6}
                        fill="#ef4444"
                        opacity={0.85}
                      >
                        <animate attributeName="cx" from={fromX + 32} to={pos.x + 32} dur="0.4s" fill="freeze" />
                        <animate attributeName="cy" from={fromY - 25} to={pos.y - 25} dur="0.4s" fill="freeze" />
                      </circle>
                    )}
                  </g>
                )
              })}
            </svg>
          </div>
        </div>

        <div className="mt-2 flex shrink-0 flex-wrap gap-2 px-0.5">
          <div className="flex items-center gap-1.5 rounded-full border border-green-500/30 bg-green-500/10 px-2.5 py-1">
            <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-500" />
            <span className="text-[10px] font-medium text-white">Connected</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-1">
            <div className="h-1.5 w-1.5 rounded-full bg-red-500" />
            <span className="text-[10px] font-medium text-white">Disconnected</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1">
            <div className="h-1 w-4 rounded-full bg-gradient-to-r from-green-400 to-emerald-500" />
            <span className="text-[10px] font-medium text-cyan-300">Data Flow</span>
          </div>
        </div>
      </div>
    </div>
  )
}