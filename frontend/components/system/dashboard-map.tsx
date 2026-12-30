"use client"

import { apiOrigin } from "@/lib/api-origin"
import { useEffect, useRef, useState } from "react"
import type { LayerGroup, Map as LeafletMap } from "leaflet"

const defaultCenter: [number, number] = [13.73006306007071, 100.78102409026238]
const API_URL = apiOrigin
const MAP_POSITIONS_STORAGE_KEY = "dashboard-map-node-positions-v1"
const MAP_GATEWAY_STORAGE_KEY = "dashboard-map-gateway-position-v1"

const hardwarePoints = [
  { id: "HW-01", name: "Node A", offset: [0.0006, 0.0003] },
  { id: "HW-02", name: "Node B", offset: [-0.0005, 0.0008] },
  { id: "HW-03", name: "Node C", offset: [0.0004, -0.0007] },
  { id: "HW-04", name: "Node D", offset: [-0.0007, -0.0003] },
  { id: "HW-05", name: "Node E", offset: [0.0002, 0.0009] },
]

interface DeviceData {
  deviceId: string
  name?: string
  status: string
  mac?: string | null
  temperature?: number | null
  humidity?: number | null
  battery?: number | null
  rssi?: number | null
  type?: string
  lastUpdate?: string
  timestamp?: string | null
  value?: number
}

interface NodeStatus {
  id: string
  status: "on" | "off"
  label?: string
  deviceId?: string
  mac?: string | null
  timestamp?: string | null
  temperature?: number | null
  humidity?: number | null
  battery?: number | null
  rssi?: number | null
  signal?: number
}

type DashboardMapProps = {
  demoDevices?: DeviceData[]
  center?: [number, number]
  zoom?: number
}

function buildDefaultNodePositions(center: [number, number]) {
  const positions: Record<string, [number, number]> = {}
  hardwarePoints.forEach((point) => {
    positions[point.id] = [center[0] + point.offset[0], center[1] + point.offset[1]]
  })
  return positions
}

function readSavedGatewayPosition(fallback: [number, number]): [number, number] {
  if (typeof window === "undefined") return fallback

  try {
    const raw = window.localStorage.getItem(MAP_GATEWAY_STORAGE_KEY)
    if (!raw) return fallback

    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length === 2) {
      const lat = Number(parsed[0])
      const lng = Number(parsed[1])
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return [lat, lng]
      }
    }
  } catch {
    // Ignore malformed storage and fallback to default center.
  }

  return fallback
}

function parseNodeSlot(device: DeviceData): number | null {
  const fromName = String(device.name || "").match(/(\d+)/)
  if (fromName) {
    const slot = Number.parseInt(fromName[1], 10)
    if (slot >= 1 && slot <= hardwarePoints.length) return slot
  }

  const fromDeviceId = String(device.deviceId || "").match(/(\d+)/)
  if (fromDeviceId) {
    const slot = Number.parseInt(fromDeviceId[1], 10)
    if (slot >= 1 && slot <= hardwarePoints.length) return slot
  }

  return null
}

function deriveNodeStatuses(devices: DeviceData[]) {
  const statuses: Record<string, NodeStatus> = {}

  hardwarePoints.forEach((point, index) => {
    const slot = index + 1
    const matched = devices.find((device) => parseNodeSlot(device) === slot)
    const isOnline =
      matched?.status === "online" ||
      matched?.status === "active" ||
      matched?.status === "on"

    statuses[point.id] = {
      id: point.id,
      status: isOnline ? "on" : "off",
      label: matched?.name || point.name,
      deviceId: matched?.deviceId || point.id,
      mac: matched?.mac || null,
      timestamp: matched?.timestamp || null,
      temperature: matched?.temperature ?? null,
      humidity: matched?.humidity ?? null,
      battery: matched?.battery ?? null,
      rssi: matched?.rssi ?? null,
    }
  })

  return statuses
}

export function DashboardMap({ demoDevices, center = defaultCenter, zoom = 16 }: DashboardMapProps) {
  const mapRef = useRef<HTMLDivElement | null>(null)
  const leafletRef = useRef<LeafletMap | null>(null)
  const hardwareLayerRef = useRef<LayerGroup | null>(null)
  const linesLayerRef = useRef<LayerGroup | null>(null)
  const leafletModuleRef = useRef<typeof import("leaflet") | null>(null)

  const [gatewayPosition, setGatewayPosition] = useState<[number, number]>(() => demoDevices ? center : readSavedGatewayPosition(center))

  const handleReset = () => {
    if (leafletRef.current) {
      leafletRef.current.setView(defaultCenter, 16, { animate: true })
    }
    setGatewayPosition(defaultCenter)
    const defaults = buildDefaultNodePositions(defaultCenter)
    setNodePositions(defaults)
    if (!demoDevices && typeof window !== "undefined") {
      window.localStorage.removeItem(MAP_POSITIONS_STORAGE_KEY)
      window.localStorage.removeItem(MAP_GATEWAY_STORAGE_KEY)
    }
  }

  const [nodeStatuses, setNodeStatuses] = useState<Record<string, NodeStatus>>(
    hardwarePoints.reduce<Record<string, NodeStatus>>((acc, point) => {
      acc[point.id] = { id: point.id, status: "off", label: point.name, deviceId: point.id, mac: null, timestamp: null }
      return acc
    }, {})
  )
  const [nodePositions, setNodePositions] = useState<Record<string, [number, number]>>(() => {
    if (demoDevices || typeof window === "undefined") {
      return buildDefaultNodePositions(center)
    }

    try {
      const raw = window.localStorage.getItem(MAP_POSITIONS_STORAGE_KEY)
      if (!raw) return buildDefaultNodePositions(center)
      const saved = JSON.parse(raw) as Record<string, [number, number]>
      const defaults = buildDefaultNodePositions(center)
      return { ...defaults, ...saved }
    } catch {
      return buildDefaultNodePositions(center)
    }
  })

  useEffect(() => {
    if (demoDevices || typeof window === "undefined") return
    window.localStorage.setItem(MAP_POSITIONS_STORAGE_KEY, JSON.stringify(nodePositions))
  }, [nodePositions])

  useEffect(() => {
    if (demoDevices || typeof window === "undefined") return
    window.localStorage.setItem(MAP_GATEWAY_STORAGE_KEY, JSON.stringify(gatewayPosition))
  }, [gatewayPosition])

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) {
      return
    }

    let isMounted = true

    const initMap = async () => {
      const leaflet = leafletModuleRef.current ?? (await import("leaflet"))
      leafletModuleRef.current = leaflet
      if (!isMounted || !mapRef.current || leafletRef.current) return

      const map = leaflet.map(mapRef.current).setView(center, zoom)
      leafletRef.current = map

      leaflet
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap",
        })
        .addTo(map)

      hardwareLayerRef.current = leaflet.layerGroup().addTo(map)
      linesLayerRef.current = leaflet.layerGroup().addTo(map)
    }

    void initMap()

    return () => {
      isMounted = false
      if (leafletRef.current) {
        leafletRef.current.remove()
        leafletRef.current = null
      }
    }
  }, [center, zoom])

  // Fetch node statuses from gateway API and map to real slots 1..5.
  useEffect(() => {
    let pollInterval: ReturnType<typeof setInterval> | null = null

    const applyStatuses = (devices: DeviceData[]) => {
      const statuses = deriveNodeStatuses(devices)
      setNodeStatuses((prev) => {
        const hasChanges = Object.keys(statuses).some((key) => {
          const next = statuses[key]
          const current = prev[key]
          return (
            !current ||
            current.status !== next.status ||
            current.deviceId !== next.deviceId ||
            current.mac !== next.mac ||
            current.timestamp !== next.timestamp ||
            current.label !== next.label
          )
        })
        return hasChanges ? statuses : prev
      })
    }

    const fetchNodeStatuses = async () => {
      try {
        const response = await fetch(`${API_URL}/api/gateway/devices`, { cache: "no-store" })
        if (!response.ok) throw new Error("Failed to fetch devices")

        const data = await response.json()
        const devices: DeviceData[] = Array.isArray(data.data) ? data.data : []
        applyStatuses(devices)
      } catch (error) {
        console.warn("[Dashboard Map] Failed to fetch node statuses:", error)
      }
    }

    if (demoDevices) return applyStatuses(demoDevices)
    fetchNodeStatuses()
    pollInterval = setInterval(fetchNodeStatuses, 10000)

    return () => {
      if (pollInterval) {
        clearInterval(pollInterval)
      }
    }
  }, [demoDevices])

  // Render markers and connection lines - Dynamic Network Topology
  useEffect(() => {
    const hwLayer = hardwareLayerRef.current
    const lineLayer = linesLayerRef.current
    if (!hwLayer || !lineLayer) return

    hwLayer.clearLayers()
    lineLayer.clearLayers()

    // Active nodes count
    const activeCount = Object.values(nodeStatuses).filter((s) => s.status === "on").length

    hardwarePoints.forEach((point) => {
      const nodeStatus = nodeStatuses[point.id]
      const isActive = nodeStatus?.status === "on"
      const position = nodePositions[point.id] || [gatewayPosition[0] + point.offset[0], gatewayPosition[1] + point.offset[1]]

      // Render node marker with pulsing effect for active nodes
      const markerColor = isActive ? "#10b981" : "#94a3b8"
      const markerBorder = isActive ? "#047857" : "#64748b"
      const markerRadius = isActive ? 9 : 7
      
      const leaflet = leafletModuleRef.current
      if (!leaflet) return

      const marker = leaflet.marker(position, {
        draggable: true,
        icon: leaflet.divIcon({
          className: "",
          html: `<div style="position:relative;width:${markerRadius * 2}px;height:${markerRadius * 2}px;">
            <div style="position:absolute;inset:0;border-radius:9999px;background:${markerColor};border:2px solid ${markerBorder};box-shadow:0 8px 16px rgba(15,23,42,0.22),0 0 0 3px rgba(255,255,255,0.9);"></div>
            ${isActive ? `<div style="position:absolute;inset:-5px;border-radius:9999px;border:2px solid rgba(16,185,129,0.45);animation:nodePulse 1.8s ease-out infinite;"></div>` : ""}
          </div>`,
          iconSize: [markerRadius * 2, markerRadius * 2],
          iconAnchor: [markerRadius, markerRadius],
        }),
      })
        .addTo(hwLayer)

      marker.on("dragend", () => {
        const latLng = marker.getLatLng()
        setNodePositions((previous) => ({
          ...previous,
          [point.id]: [latLng.lat, latLng.lng],
        }))
      })

      // Enhanced popup with more details
      const status = isActive ? "🟢 เปิด" : "🔴 ปิด"
      const updatedAt = nodeStatus?.timestamp
        ? new Date(nodeStatus.timestamp).toLocaleTimeString("th-TH")
        : new Date().toLocaleTimeString("th-TH")
      const tempText = nodeStatus?.temperature !== null && nodeStatus?.temperature !== undefined ? `${nodeStatus.temperature}°C` : "-"
      const humidText = nodeStatus?.humidity !== null && nodeStatus?.humidity !== undefined ? `${nodeStatus.humidity}%` : "-"
      const batteryText = nodeStatus?.battery !== null && nodeStatus?.battery !== undefined ? `${nodeStatus.battery}%` : "-"
      const rssiText = nodeStatus?.rssi !== null && nodeStatus?.rssi !== undefined ? `${nodeStatus.rssi} dBm` : "-"
      const popupContent = `
        <div style="font-family: sans-serif; font-size: 12px; line-height:1.45; min-width:180px;">
          <strong style="font-size:13px;">${nodeStatus?.label || point.name}</strong><br/>
          ID: ${nodeStatus?.deviceId || point.id}<br/>
          MAC: ${nodeStatus?.mac || "-"}<br/>
          สถานะ: ${status}<br/>
          อุณหภูมิ: ${tempText}<br/>
          ความชื้น: ${humidText}<br/>
          แบตเตอรี่: ${batteryText}<br/>
          สัญญาณ: ${rssiText}<br/>
          <small style="color: #666;">อัปเดตล่าสุด: ${updatedAt}</small>
        </div>
      `
      marker.bindPopup(popupContent)
      marker.bindTooltip(
        `${nodeStatus?.label || point.name} • ${isActive ? "เปิด" : "ปิด"}`,
        {
          permanent: true,
          direction: "top",
          offset: [0, -12],
          className: "node-map-tooltip",
        }
      )

      // Draw connection line from gateway to active nodes
      if (isActive) {
        const line = leaflet.polyline([gatewayPosition, position], {
          color: "#22c55e", // Green for connected
          weight: 3,
          opacity: 0.8,
          dashArray: "0", // Solid line (no dash)
          lineCap: "round",
          lineJoin: "round",
        })
          .addTo(lineLayer)
          .bindPopup(`เชื่อมต่อ → ${point.name}`)
      }
    })

    // Optional: Add status summary on gateway
    const gatewayPopup = `
      <div style="font-family: sans-serif; font-size: 12px;">
        <strong>🏢 Gateway (สจล.)</strong><br/>
        โหนดที่เชื่อมต่อ: ${activeCount} / ${hardwarePoints.length}<br/>
        <small style="color: #666;">เครือข่ายทั้งหมด: ${((activeCount / hardwarePoints.length) * 100).toFixed(0)}%</small>
      </div>
    `
    const leaflet = leafletModuleRef.current
    if (!leaflet) return

    const gatewayMarker = leaflet.marker(gatewayPosition, {
      draggable: true,
      icon: leaflet.divIcon({
        className: "",
        html: `<div style="position:relative;width:24px;height:24px;">
          <div style="position:absolute;inset:0;border-radius:9999px;background:linear-gradient(135deg,#3b82f6,#1d4ed8);border:2px solid #1e3a8a;box-shadow:0 10px 20px rgba(37,99,235,0.35),0 0 0 3px rgba(255,255,255,0.95);"></div>
          <div style="position:absolute;left:50%;top:50%;width:6px;height:6px;transform:translate(-50%,-50%);border-radius:9999px;background:#fff;"></div>
        </div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      }),
    }).addTo(hwLayer)
    gatewayMarker.on("dragend", () => {
      const latLng = gatewayMarker.getLatLng()
      setGatewayPosition([latLng.lat, latLng.lng])
    })
    gatewayMarker.bindPopup(gatewayPopup)
    gatewayMarker.bindTooltip("Gateway", {
      permanent: true,
      direction: "top",
      offset: [0, -14],
      className: "node-map-tooltip gateway-map-tooltip",
    })
  }, [nodeStatuses, nodePositions, gatewayPosition])

  return (
    <div className="relative">
      <style>{`
        @keyframes nodePulse {
          0% { transform: scale(0.95); opacity: 0.9; }
          70% { transform: scale(1.45); opacity: 0; }
          100% { transform: scale(1.45); opacity: 0; }
        }

        .node-map-tooltip {
          background: rgba(255, 255, 255, 0.95);
          border: 1px solid rgba(148, 163, 184, 0.55);
          border-radius: 9999px;
          color: #0f172a;
          box-shadow: 0 8px 20px rgba(15, 23, 42, 0.12);
          font-size: 11px;
          font-weight: 600;
          padding: 4px 10px;
        }

        .gateway-map-tooltip {
          border-color: rgba(59, 130, 246, 0.5);
          color: #1e3a8a;
        }

        .node-map-tooltip:before {
          border-top-color: rgba(148, 163, 184, 0.55) !important;
        }
      `}</style>
      <div id="map" ref={mapRef} className="h-[500px] w-full rounded-xl" />
      <button
        onClick={handleReset}
        className="absolute top-3 right-3 z-[1000] bg-white hover:bg-gray-50 text-gray-700 font-medium py-2 px-4 border border-gray-300 rounded-lg shadow-md transition-colors flex items-center gap-2"
        title="รีเซตแผนที่"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
          <path d="M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
          <path d="M3 21v-5h5" />
        </svg>
        รีเซต
      </button>
    </div>
  )
}
