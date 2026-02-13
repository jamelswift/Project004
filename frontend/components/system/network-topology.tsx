"use client"

import { useEffect, useState } from "react"

const API_URL = typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001") : "http://localhost:3001"

const hardwarePoints = [
  { id: "HW-01", name: "Node A" },
  { id: "HW-02", name: "Node B" },
  { id: "HW-03", name: "Node C" },
  { id: "HW-04", name: "Node D" },
  { id: "HW-05", name: "Node E" },
]

interface DeviceData {
  deviceId: string
  name?: string
  status: string
}

export function NetworkTopology() {
  const [nodeStatuses, setNodeStatuses] = useState<Record<string, "on" | "off">>(
    hardwarePoints.reduce<Record<string, "on" | "off">>((acc, point) => {
      acc[point.id] = "on"
      return acc
    }, {})
  )

  useEffect(() => {
    const fetchNodeStatuses = async () => {
      try {
        const response = await fetch(`${API_URL}/api/devices`, {
          credentials: "include",
        })
        if (!response.ok) throw new Error("Failed to fetch devices")

        const data = await response.json()
        const devices: DeviceData[] = Array.isArray(data.data) ? data.data : []

        const statuses: Record<string, "on" | "off"> = {}
        hardwarePoints.forEach((point) => {
          const device = devices.find(
            (d: DeviceData) =>
              d.deviceId === point.id ||
              d.deviceId?.includes(point.id) ||
              d.name?.includes(point.name)
          )
          const isOnline =
            device?.status === "online" ||
            device?.status === "active" ||
            device?.status === "on"
          statuses[point.id] = isOnline ? "on" : "off"
        })

        setNodeStatuses((prev) => {
          const changed = Object.keys(statuses).some((key) => statuses[key] !== prev[key])
          return changed ? statuses : prev
        })
      } catch (error) {
        console.warn("[Network Topology] Failed to fetch node statuses:", error)
      }
    }

    fetchNodeStatuses()
    const interval = setInterval(fetchNodeStatuses, 5000)
    return () => clearInterval(interval)
  }, [])

  const activeCount = Object.values(nodeStatuses).filter((s) => s === "on").length
  const totalCount = hardwarePoints.length

  // SVG dimensions
  const svgWidth = 600
  const svgHeight = 300
  const gatewayY = 40
  const nodesY = 200

  // Gateway position (center top)
  const gatewayX = svgWidth / 2

  // Nodes distributed horizontally
  const nodeSpacing = svgWidth / (totalCount + 1)
  const nodePositions = hardwarePoints.map((_, index) => ({
    x: nodeSpacing * (index + 1),
    y: nodesY,
  }))

  return (
    <div className="rounded-2xl border border-gray-200 bg-gradient-to-br from-white to-gray-50 p-6 shadow-sm">
      <div className="mb-6">
        <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <span className="text-2xl">📊</span>
          Dynamic Network Topology
        </h3>
        <p className="mt-2 text-sm text-gray-600 flex items-center gap-2">
          <span className="inline-flex items-center gap-1">
            Gateway ↔ Nodes 
            <span className="inline-flex items-center gap-1 ml-1 px-2 py-0.5 bg-green-50 text-green-700 rounded-full text-xs font-semibold">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
              {activeCount}/{totalCount} เชื่อมต่อ
            </span>
          </span>
        </p>
      </div>

      <div className="overflow-x-auto bg-white rounded-xl border border-gray-100 p-4">
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="mx-auto"
        >
          {/* Gradient definitions */}
          <defs>
            <linearGradient id="gatewayGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#60a5fa" />
              <stop offset="100%" stopColor="#3b82f6" />
            </linearGradient>
            <linearGradient id="nodeActiveGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
            <linearGradient id="nodeInactiveGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e5e7eb" />
              <stop offset="100%" stopColor="#d1d5db" />
            </linearGradient>
            <filter id="glow">
              <feGaussianBlur stdDeviation="3" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="shadow">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodOpacity="0.3" />
            </filter>
          </defs>

          {/* Draw connection lines */}
          {hardwarePoints.map((point, index) => {
            const isActive = nodeStatuses[point.id] === "on"
            if (!isActive) return null

            return (
              <g key={`line-${point.id}`}>
                {/* Glow effect for line */}
                <line
                  x1={gatewayX}
                  y1={gatewayY + 20}
                  x2={nodePositions[index].x}
                  y2={nodePositions[index].y - 15}
                  stroke="#22c55e"
                  strokeWidth={4}
                  opacity={0.3}
                  filter="url(#glow)"
                >
                  <animate
                    attributeName="opacity"
                    values="0.3;0.6;0.3"
                    dur="2s"
                    repeatCount="indefinite"
                  />
                </line>
                {/* Main line */}
                <line
                  x1={gatewayX}
                  y1={gatewayY + 20}
                  x2={nodePositions[index].x}
                  y2={nodePositions[index].y - 15}
                  stroke="#22c55e"
                  strokeWidth={2.5}
                  strokeDasharray="5,5"
                  opacity={0.9}
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    from="0"
                    to="10"
                    dur="1s"
                    repeatCount="indefinite"
                  />
                </line>
              </g>
            )
          })}

          {/* Gateway (top center) */}
          <g filter="url(#shadow)">
            {/* Outer glow */}
            <circle
              cx={gatewayX}
              cy={gatewayY}
              r={24}
              fill="#3b82f6"
              opacity={0.2}
            >
              <animate
                attributeName="r"
                values="24;28;24"
                dur="2s"
                repeatCount="indefinite"
              />
            </circle>
            {/* Main circle */}
            <circle
              cx={gatewayX}
              cy={gatewayY}
              r={22}
              fill="url(#gatewayGradient)"
              stroke="#2563eb"
              strokeWidth={3}
            />
            {/* Inner highlight */}
            <circle
              cx={gatewayX - 5}
              cy={gatewayY - 5}
              r={8}
              fill="white"
              opacity={0.3}
            />
            <text
              x={gatewayX}
              y={gatewayY + 6}
              textAnchor="middle"
              fill="white"
              fontSize={13}
              fontWeight="bold"
            >
              GW
            </text>
          </g>
          <text
            x={gatewayX}
            y={gatewayY + 38}
            textAnchor="middle"
            fill="#111827"
            fontSize={12}
            fontWeight="600"
          >
            Gateway
          </text>

          {/* Nodes */}
          {hardwarePoints.map((point, index) => {
            const isActive = nodeStatuses[point.id] === "on"
            const pos = nodePositions[index]

            return (
              <g key={point.id} filter="url(#shadow)">
                {/* Node box with gradient */}
                <rect
                  x={pos.x - 25}
                  y={pos.y - 18}
                  width={50}
                  height={36}
                  rx={8}
                  fill={isActive ? "url(#nodeActiveGradient)" : "url(#nodeInactiveGradient)"}
                  stroke={isActive ? "#d97706" : "#9ca3af"}
                  strokeWidth={2.5}
                />
                
                {/* Inner highlight */}
                <rect
                  x={pos.x - 23}
                  y={pos.y - 16}
                  width={46}
                  height={16}
                  rx={6}
                  fill="white"
                  opacity={0.2}
                />

                {/* Node icon/label */}
                <text
                  x={pos.x}
                  y={pos.y + 2}
                  textAnchor="middle"
                  fill="white"
                  fontSize={14}
                  fontWeight="bold"
                >
                  {point.name.split(" ")[1]}
                </text>

                {/* Node label below */}
                <text
                  x={pos.x}
                  y={pos.y + 38}
                  textAnchor="middle"
                  fill="#111827"
                  fontSize={12}
                  fontWeight="600"
                >
                  {point.name}
                </text>

                {/* Status indicator dot with pulse */}
                <circle
                  cx={pos.x + 22}
                  cy={pos.y - 20}
                  r={5}
                  fill={isActive ? "#22c55e" : "#9ca3af"}
                  stroke="white"
                  strokeWidth={2}
                >
                  {isActive && (
                    <animate
                      attributeName="r"
                      values="5;7;5"
                      dur="1.5s"
                      repeatCount="indefinite"
                    />
                  )}
                </circle>
                {isActive && (
                  <circle
                    cx={pos.x + 22}
                    cy={pos.y - 20}
                    r={8}
                    fill="#22c55e"
                    opacity={0.3}
                  >
                    <animate
                      attributeName="r"
                      values="8;12;8"
                      dur="1.5s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.3;0;0.3"
                      dur="1.5s"
                      repeatCount="indefinite"
                    />
                  </circle>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      {/* Status legend */}
      <div className="mt-6 flex flex-wrap gap-4 border-t border-gray-200 pt-5">
        <div className="flex items-center gap-2.5 px-3 py-1.5 bg-orange-50 rounded-lg border border-orange-100">
          <div className="h-3 w-3 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500" />
          <span className="text-sm font-medium text-orange-900">Connected</span>
        </div>
        <div className="flex items-center gap-2.5 px-3 py-1.5 bg-gray-50 rounded-lg border border-gray-200">
          <div className="h-3 w-3 rounded-full bg-gradient-to-br from-gray-300 to-gray-400" />
          <span className="text-sm font-medium text-gray-700">Disconnected</span>
        </div>
        <div className="flex items-center gap-2.5 px-3 py-1.5 bg-green-50 rounded-lg border border-green-100">
          <div className="h-1 w-8 bg-gradient-to-r from-green-400 to-green-600 rounded-full" />
          <span className="text-sm font-medium text-green-900">Active Link</span>
        </div>
      </div>
    </div>
  )
}
