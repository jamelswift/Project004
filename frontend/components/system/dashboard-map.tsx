"use client"

import { useEffect, useRef, useState } from "react"
import L from "leaflet"

const defaultCenter: [number, number] = [13.73006306007071, 100.78102409026238]
const API_URL = typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001") : "http://localhost:3001"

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
  type?: string
  lastUpdate?: string
  value?: number
}

interface NodeStatus {
  id: string
  status: "on" | "off"
  signal?: number
}

type DashboardMapProps = {
  center?: [number, number]
  zoom?: number
}

export function DashboardMap({ center = defaultCenter, zoom = 16 }: DashboardMapProps) {
  const mapRef = useRef<HTMLDivElement | null>(null)
  const leafletRef = useRef<L.Map | null>(null)
  const hardwareLayerRef = useRef<L.LayerGroup | null>(null)
  const linesLayerRef = useRef<L.LayerGroup | null>(null)

  const handleReset = () => {
    if (leafletRef.current) {
      leafletRef.current.setView(defaultCenter, 16, { animate: true })
    }
  }

  const [nodeStatuses, setNodeStatuses] = useState<Record<string, "on" | "off">>(
    hardwarePoints.reduce<Record<string, "on" | "off">>((acc, point) => {
      acc[point.id] = "on"
      return acc
    }, {})
  )

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) {
      return
    }

    const map = L.map(mapRef.current).setView(center, zoom)
    leafletRef.current = map

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
    }).addTo(map)

    L.circleMarker(center, {
      radius: 8,
      color: "#2563eb",
      fillColor: "#3b82f6",
      fillOpacity: 0.9,
    })
      .addTo(map)
      .bindPopup("คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี สจล.")

    hardwareLayerRef.current = L.layerGroup().addTo(map)
    linesLayerRef.current = L.layerGroup().addTo(map)


    return () => {
      map.remove()
      leafletRef.current = null
    }
  }, [center, zoom])

  // Fetch node statuses from API every 5 seconds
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
          // Only update if there's a change
          const changed = Object.keys(statuses).some((key) => statuses[key] !== prev[key])
          return changed ? statuses : prev
        })
      } catch (error) {
        console.warn("[Dashboard Map] Failed to fetch node statuses:", error)
        // Keep existing statuses on error
      }
    }

    fetchNodeStatuses()
    const interval = setInterval(fetchNodeStatuses, 5000)
    return () => clearInterval(interval)
  }, [])

  // Render markers and connection lines - Dynamic Network Topology
  useEffect(() => {
    const hwLayer = hardwareLayerRef.current
    const lineLayer = linesLayerRef.current
    if (!hwLayer || !lineLayer) return

    hwLayer.clearLayers()
    lineLayer.clearLayers()

    // Active nodes count
    const activeCount = Object.values(nodeStatuses).filter((s) => s === "on").length

    hardwarePoints.forEach((point) => {
      const isActive = nodeStatuses[point.id] === "on"
      const position: [number, number] = [
        center[0] + point.offset[0],
        center[1] + point.offset[1],
      ]

      // Render node marker with pulsing effect for active nodes
      const markerColor = isActive ? "#22c55e" : "#9ca3af"
      const markerBorder = isActive ? "#16a34a" : "#6b7280"
      const markerRadius = isActive ? 7 : 5
      
      const marker = L.circleMarker(position, {
        radius: markerRadius,
        color: markerBorder,
        fillColor: markerColor,
        fillOpacity: 0.95,
        weight: 2,
      })
        .addTo(hwLayer)

      // Enhanced popup with more details
      const status = isActive ? "🟢 เชื่อมต่อ" : "🔴 ปิด"
      const popupContent = `
        <div style="font-family: sans-serif; font-size: 12px;">
          <strong>${point.name}</strong><br/>
          ID: ${point.id}<br/>
          สถานะ: ${status}<br/>
          <small style="color: #666;">อัปเดตแล้ว: ${new Date().toLocaleTimeString("th-TH")}</small>
        </div>
      `
      marker.bindPopup(popupContent)

      // Draw connection line from gateway to active nodes
      if (isActive) {
        const line = L.polyline([center, position], {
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
    const gatewayMarker = L.circleMarker(center, {
      radius: 8,
      color: "#2563eb",
      fillColor: "#3b82f6",
      fillOpacity: 0.95,
      weight: 2,
    })
      .addTo(hwLayer)
    gatewayMarker.bindPopup(gatewayPopup)
  }, [nodeStatuses, center])

  return (
    <div className="relative">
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
