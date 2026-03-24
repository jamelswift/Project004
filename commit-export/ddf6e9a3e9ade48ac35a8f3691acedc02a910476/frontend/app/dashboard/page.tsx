"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import {
  Thermometer,
  Droplets,
  Sun,
  Leaf,
  Server,
  Wifi,
  CloudOff,
  Clock,
  Bell,
  Battery,
  CheckCircle2,
  BarChart3,
  History,
  RefreshCw,
} from "lucide-react"
import {
  ResponsiveContainer,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ComposedChart,
  Legend,
} from "recharts"

import { DashboardMap } from "@/components/system/dashboard-map"
import { NetworkTopology } from "@/components/system/network-topology"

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

interface AverageStats {
  temperature: number
  humidity: number
  light: number
  soil: number
  activeNodes: number
  totalNodes: number
}

interface GatewayNode {
  id: number
  name: string
  battery: number
}

interface GatewayStatus {
  wifiStatus: string
  wifiQuality: string
  rssi: number
  activeNodes: number
  totalNodes: number
  uptime: string
  lastUpdate: string
}

interface HistoryPoint {
  timestamp: string
  temperature: number | null
  humidity: number | null
  light: number | null
  soil: number | null
}

type MetricKey = "temperature" | "humidity" | "light" | "soil"
type TimeRangeKey = "1h" | "24h" | "7d"

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

const metricColors: Record<MetricKey, string> = {
  temperature: "#ef4444",
  humidity: "#0ea5e9",
  light: "#f59e0b",
  soil: "#10b981",
}

function getTimeRangeMs(range: TimeRangeKey) {
  switch (range) {
    case "1h":
      return 60 * 60 * 1000
    case "24h":
      return 24 * 60 * 60 * 1000
    case "7d":
      return 7 * 24 * 60 * 60 * 1000
    default:
      return 24 * 60 * 60 * 1000
  }
}

function formatHistoryTime(value: string, range: TimeRangeKey) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"

  if (range === "7d") {
    return date.toLocaleDateString("th-TH", {
      day: "2-digit",
      month: "short",
    })
  }

  return date.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatThaiDateTime(value?: string) {
  if (!value) return "-"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"
  return date.toLocaleString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = typeof value === "number" ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export default function DashboardPage() {
  const [stats, setStats] = useState<AverageStats>({
    temperature: 28.4,
    humidity: 65.2,
    light: 74,
    soil: 52,
    activeNodes: 4,
    totalNodes: 5,
  })

  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatus>({
    wifiStatus: "Disconnected",
    wifiQuality: "Unknown",
    rssi: -99,
    activeNodes: 0,
    totalNodes: 5,
    uptime: "0h 0m 0s",
    lastUpdate: new Date().toISOString(),
  })

  const [gatewayData, setGatewayData] = useState<GatewayNode[]>([
    { id: 1, name: "α╣éα╕½α╕Öα╕ö A", battery: 82 },
    { id: 2, name: "α╣éα╕½α╕Öα╕ö B", battery: 67 },
    { id: 3, name: "α╣éα╕½α╕Öα╕ö C", battery: 45 },
    { id: 4, name: "α╣éα╕½α╕Öα╕ö D", battery: 23 },
    { id: 5, name: "α╣éα╕½α╕Öα╕ö E", battery: 91 },
  ])
  const [selectedRange, setSelectedRange] = useState<TimeRangeKey>("24h")
  const [selectedMetric, setSelectedMetric] = useState<MetricKey | null>(null)
  const [historyData, setHistoryData] = useState<HistoryPoint[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyReady, setHistoryReady] = useState(false)

  // α╕äα╕│α╕Öα╕ºα╕ôα╕äα╣êα╕▓α╣Çα╕ëα╕Ñα╕╡α╣êα╕óα╕êα╕▓α╕üα╣éα╕½α╕Öα╕öα╕ùα╕▒α╣ëα╕çα╕½α╕íα╕ö
  const calculateAverages = useCallback((readings: SensorReading[]): AverageStats => {
    if (readings.length === 0) {
  return {
    temperature: 0,
    humidity: 0,
    light: 0,
    soil: 0,
    activeNodes: 0,
    totalNodes: 0,
  }
}

    // α╕üα╕úα╕¡α╕çα╣Çα╕ëα╕₧α╕▓α╕░α╣éα╕½α╕Öα╕öα╕ùα╕╡α╣êα╕íα╕╡α╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣âα╕Ö 2 α╕Öα╕▓α╕ùα╕╡α╕ùα╕╡α╣êα╕£α╣êα╕▓α╕Öα╕íα╕▓
    const twoMinutesAgo = Date.now() - 2 * 60 * 1000
    const recentReadings = readings.filter(r => {
      const timestamp = new Date(r.timestamp).getTime()
      return timestamp > twoMinutesAgo
    })

    // Group by MAC address α╣Çα╕₧α╕╖α╣êα╕¡α╕½α╕▓α╕äα╣êα╕▓α╕Ñα╣êα╕▓α╕¬α╕╕α╕öα╕éα╕¡α╕çα╣üα╕òα╣êα╕Ñα╕░α╣éα╕½α╕Öα╕ö
    const latestByNode = new Map<string, SensorReading>()
    recentReadings.forEach(reading => {
      const mac = reading.mac || reading.deviceId
      if (!latestByNode.has(mac) || 
          new Date(reading.timestamp).getTime() > new Date(latestByNode.get(mac)!.timestamp).getTime()) {
        latestByNode.set(mac, reading)
      }
    })

    const nodeReadings = Array.from(latestByNode.values())
    const activeNodes = nodeReadings.length

    // α╕äα╕│α╕Öα╕ºα╕ôα╕äα╣êα╕▓α╣Çα╕ëα╕Ñα╕╡α╣êα╕ó (α╣Çα╕ëα╕₧α╕▓α╕░α╕äα╣êα╕▓α╕ùα╕╡α╣êα╣äα╕íα╣êα╣Çα╕¢α╣çα╕Ö null)
    const sum = {
      temperature: 0,
      humidity: 0,
      light: 0,
      soil: 0,
    }
    const count = {
      temperature: 0,
      humidity: 0,
      light: 0,
      soil: 0,
    }

    nodeReadings.forEach(reading => {
      if (reading.temperature !== null && reading.temperature !== undefined) {
        sum.temperature += reading.temperature
        count.temperature++
      }
      if (reading.humidity !== null && reading.humidity !== undefined) {
        sum.humidity += reading.humidity
        count.humidity++
      }
      if (reading.light !== null && reading.light !== undefined) {
        sum.light += reading.light
        count.light++
      }
      if (reading.soil !== null && reading.soil !== undefined) {
        sum.soil += reading.soil
        count.soil++
      }
    })

    return {
      temperature: count.temperature > 0 ? sum.temperature / count.temperature : 28.4,
      humidity: count.humidity > 0 ? sum.humidity / count.humidity : 65.2,
      light: count.light > 0 ? sum.light / count.light : 74,
      soil: count.soil > 0 ? sum.soil / count.soil : 52,
      activeNodes,
      totalNodes: 5,
    }
  }, [])

  // α╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕êα╕▓α╕ü API gateway/devices (5 α╣éα╕½α╕Öα╕ö)
  const fetchGatewayStatus = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/gateway/status`, {
        cache: "no-store",
      })
      if (!response.ok) throw new Error(`API Error: ${response.status}`)
      
      const payload = await response.json()
      console.log("[Dashboard] Gateway Status:", payload)
      
      if (payload?.gateway) {
        setGatewayStatus({
          wifiStatus: payload.gateway.wifiStatus || "Disconnected",
          wifiQuality: payload.gateway.wifiQuality || "Unknown",
          rssi: payload.gateway.rssi ?? -99,
          activeNodes: payload.gateway.activeNodes ?? 0,
          totalNodes: payload.gateway.totalNodes ?? 5,
          uptime: payload.gateway.uptime || "0h 0m 0s",
          lastUpdate: payload.gateway.lastUpdate || new Date().toISOString(),
        })
      }
    } catch (error) {
      console.error("[Dashboard] Failed to fetch gateway status:", error)
    }
  }, [])

  const fetchGatewayData = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/gateway/devices`, {
        cache: "no-store",
      })
      if (!response.ok) throw new Error(`API Error: ${response.status}`)
      
      const payload = await response.json()
      console.log("[Dashboard] API Response:", payload)
      
      const readings: SensorReading[] = Array.isArray(payload?.data)
        ? payload.data
            .filter((item: any) => item.status === "online") // α╣Çα╕ëα╕₧α╕▓α╕░α╣éα╕½α╕Öα╕öα╕ùα╕╡α╣ê online
            .map((item: any) => ({
              deviceId: item.deviceId || item.mac || "Unknown",
              mac: item.mac || null,
              temperature: item.temperature ?? null,
              humidity: item.humidity ?? null,
              light: item.light ?? null,
              soil: item.soil ?? null,
              battery: item.battery ?? null,
              rssi: item.rssi ?? null,
              timestamp: item.timestamp || new Date().toISOString(),
            }))
        : []

      console.log("[Dashboard] Filtered readings:", readings)
      
      const averages = calculateAverages(readings)
      setStats(averages)

      // α╕¬α╕úα╣ëα╕▓α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñ gateway nodes α╕êα╕▓α╕üα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕êα╕úα╕┤α╕ç (α╕ùα╕▒α╣ëα╕ç 5 nodes)
      const nodes: GatewayNode[] = (payload?.data || []).map((reading: any, index: number) => {
        const batteryPercent = reading.battery
          ? Math.min(100, Math.max(0, Math.round(((reading.battery - 3.6) / 0.6) * 100)))
          : 0
        
        return {
          id: index + 1,
          name: reading.name || `Node ${String.fromCharCode(65 + index)}`,
          battery: batteryPercent,
        }
      })
      
      console.log("[Dashboard] Gateway nodes:", nodes)
      if (nodes.length > 0) {
        setGatewayData(nodes)
      }
    } catch (error) {
      console.error("[Dashboard] Failed to fetch gateway data:", error)
    }
  }, [calculateAverages])

  const fetchHistoryData = useCallback(async (range: TimeRangeKey) => {
    setHistoryLoading(true)
    setHistoryError(null)

    const limitByRange: Record<TimeRangeKey, number> = {
      "1h": 2000,
      "24h": 10000,
      "7d": 30000,
    }

    try {
      const response = await fetch(`${API_URL}/api/sensor/all?limit=${limitByRange[range]}`, {
        cache: "no-store",
      })

      if (!response.ok) {
        throw new Error(`API Error: ${response.status}`)
      }

      const payload = await response.json()
      if (payload?.fallback) {
        throw new Error("Database unavailable: backend returned fallback data")
      }

      const rows = Array.isArray(payload?.data) ? payload.data : []
      const now = Date.now()
      const rangeMs = getTimeRangeMs(range)

      const normalized: HistoryPoint[] = rows
        .map((item: any) => ({
          timestamp: item.timestamp || item.createdAt || new Date().toISOString(),
          temperature: toNullableNumber(item.temperature),
          humidity: toNullableNumber(item.humidity),
          light: toNullableNumber(item.light),
          soil: toNullableNumber(item.soil),
        }))
        .filter((item: HistoryPoint) => {
          const time = new Date(item.timestamp).getTime()
          if (Number.isNaN(time)) return false

          const hasMetric =
            item.temperature !== null ||
            item.humidity !== null ||
            item.light !== null ||
            item.soil !== null

          return hasMetric && now - time <= rangeMs
        })
        .sort(
          (a: HistoryPoint, b: HistoryPoint) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        )

      setHistoryData(normalized)
      setHistoryReady(true)
    } catch (error) {
      console.error("[Dashboard] Failed to fetch history data from database:", error)
      setHistoryError("α╣äα╕íα╣êα╕¬α╕▓α╕íα╕▓α╕úα╕ûα╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕óα╣ëα╕¡α╕Öα╕½α╕Ñα╕▒α╕çα╕êα╕▓α╕üα╕Éα╕▓α╕Öα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣äα╕öα╣ë")
      if (!historyReady) setHistoryData([])
    } finally {
      setHistoryLoading(false)
    }
  }, [historyReady])

  useEffect(() => {
    fetchGatewayData()
    fetchGatewayStatus()
    fetchHistoryData(selectedRange)
    
    // α╕¡α╕▒α╕¢α╣Çα╕öα╕òα╕ùα╕╕α╕ü 5 α╕ºα╕┤α╕Öα╕▓α╕ùα╕╡
    const interval = setInterval(() => {
      fetchGatewayData()
      fetchGatewayStatus()
      fetchHistoryData(selectedRange)
    }, 15000)
    
    return () => clearInterval(interval)
  }, [fetchGatewayData, fetchGatewayStatus, fetchHistoryData, selectedRange])

  const chartData = useMemo(() => {
    return historyData.map((item) => ({
      time: formatHistoryTime(item.timestamp, selectedRange),
      fullTime: item.timestamp,
      temperature: item.temperature,
      humidity: item.humidity,
      light: item.light,
      soil: item.soil,
    }))
  }, [historyData, selectedRange])

  const latestChartPoint = chartData.length > 0 ? chartData[chartData.length - 1] : null

  const rangeLabels: Record<TimeRangeKey, string> = {
    "1h": "1 α╕èα╕í.",
    "24h": "24 α╕èα╕í.",
    "7d": "7 α╕ºα╕▒α╕Ö",
  }

  const metricOptions: Array<{ key: MetricKey; label: string; textClass: string; borderClass: string }> = [
    { key: "temperature", label: "α╕¡α╕╕α╕ôα╕½α╕áα╕╣α╕íα╕┤", textClass: "text-rose-600", borderClass: "border-rose-200" },
    { key: "humidity", label: "α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╕¡α╕▓α╕üα╕▓α╕¿", textClass: "text-sky-600", borderClass: "border-sky-200" },
    { key: "light", label: "α╕äα╕ºα╕▓α╕íα╣Çα╕éα╣ëα╕íα╣üα╕¬α╕ç", textClass: "text-amber-600", borderClass: "border-amber-200" },
    { key: "soil", label: "α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╕öα╕┤α╕Ö", textClass: "text-emerald-600", borderClass: "border-emerald-200" },
  ]

  const uptime =
    stats.totalNodes > 0
      ? Math.round((stats.activeNodes / stats.totalNodes) * 100)
      : 0

  const alerts: string[] = []

  gatewayData.forEach((node) => {
    if (node.battery < 30) {
      alerts.push(`${node.name} α╣üα╕Üα╕òα╣Çα╕òα╕¡α╕úα╕╡α╣êα╕òα╣êα╕│ (${node.battery}%)`)
    }
  })

  if (stats.soil < 30) alerts.push("α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╣âα╕Öα╕öα╕┤α╕Öα╕òα╣êα╕│α╕üα╕ºα╣êα╕▓α╕üα╕│α╕½α╕Öα╕ö")
  if (stats.humidity < 40) alerts.push("α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╣âα╕Öα╕¡α╕▓α╕üα╕▓α╕¿α╕òα╣êα╕│α╕üα╕ºα╣êα╕▓α╕üα╕│α╕½α╕Öα╕ö")

  const systemOnline = stats.activeNodes > 0

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6 lg:px-14 py-6 sm:py-10 lg:py-14 space-y-8 sm:space-y-12 lg:space-y-16 bg-gradient-to-b from-white to-slate-50 dark:from-slate-950 dark:to-slate-900 min-h-screen">

      {/* ================= SENSOR SUMMARY ================= */}
      <div className="grid gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-4">
        {[
          { title: "α╕¡α╕╕α╕ôα╕½α╕áα╕╣α╕íα╕┤", value: stats.temperature, unit: "┬░C", icon: Thermometer },
          { title: "α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╣âα╕Öα╕¡α╕▓α╕üα╕▓α╕¿", value: stats.humidity, unit: "%", icon: Droplets },
          { title: "α╕äα╕ºα╕▓α╕íα╣Çα╕éα╣ëα╕íα╣üα╕¬α╕ç", value: stats.light, unit: "%", icon: Sun },
          { title: "α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╣âα╕Öα╕öα╕┤α╕Ö", value: stats.soil, unit: "%", icon: Leaf },
        ].map((card) => {
          const Icon = card.icon
          return (
            <div
              key={card.title}
              className="group relative rounded-3xl border border-slate-200/70
              bg-white backdrop-blur-xl p-5 sm:p-6 lg:p-7 min-h-[180px] sm:min-h-[220px]
              shadow-sm hover:shadow-2xl hover:-translate-y-1
              transition-all duration-500"
            >
              <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition
              bg-gradient-to-br from-blue-50/60 to-transparent rounded-3xl" />

              <div className="relative flex justify-between items-start">
                <p className="text-sm font-medium text-slate-500">
                  {card.title}
                </p>

                <div className="h-11 w-11 sm:h-14 sm:w-14 rounded-2xl bg-slate-100
                flex items-center justify-center group-hover:scale-110 transition">
                  <Icon className="h-5 w-5 sm:h-6 sm:w-6 text-slate-700" />
                </div>
              </div>

              <div className="relative mt-4 sm:mt-6 text-3xl sm:text-4xl lg:text-5xl font-semibold text-slate-900">
                {card.value.toFixed(1)}
                <span className="ml-2 text-sm sm:text-base lg:text-lg text-slate-400">
                  {card.unit}
                </span>
              </div>

              <div className="relative pt-4 mt-4 sm:pt-5 sm:mt-6 border-t border-slate-200 text-xs sm:text-sm text-slate-500">
                α╕äα╣êα╕▓α╣Çα╕ëα╕Ñα╕╡α╣êα╕óα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕Ñα╣êα╕▓α╕¬α╕╕α╕ö
              </div>
            </div>
          )
        })}
      </div>

      {/* ================= MAP SECTION ================= */}
      <div className="rounded-3xl border border-slate-200 bg-white
      p-4 sm:p-6 lg:p-10 shadow-sm hover:shadow-xl transition-all duration-500">

        <div className="mb-6">
          <h2 className="text-lg sm:text-xl lg:text-2xl font-semibold text-slate-900">
            α╣üα╕£α╕Öα╕ùα╕╡α╣êα╣üα╕¬α╕öα╕çα╕òα╕│α╣üα╕½α╕Öα╣êα╕çα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╕áα╕▓α╕óα╣âα╕Öα╕úα╕░α╕Üα╕Ü
          </h2>
          <p className="text-sm text-slate-500 mt-2">
            α╕áα╕▓α╕₧α╕úα╕ºα╕íα╕üα╕▓α╕úα╕üα╕úα╕░α╕êα╕▓α╕óα╕òα╕▒α╕ºα╕éα╕¡α╕çα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╣üα╕Ñα╕░α╕êα╕╕α╕öα╕òα╕┤α╕öα╕òα╕▒α╣ëα╕çα╣âα╕Öα╣Çα╕äα╕úα╕╖α╕¡α╕éα╣êα╕▓α╕ó
          </p>
        </div>

        <DashboardMap />
      </div>

      <NetworkTopology />

      <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 lg:p-8 shadow-sm hover:shadow-xl transition-all duration-500">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center">
              <BarChart3 className="h-5 w-5 text-slate-700" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-semibold text-slate-900">α╕üα╕úα╕▓α╕ƒα╣üα╕Öα╕ºα╣éα╕Öα╣ëα╕íα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕óα╣ëα╕¡α╕Öα╕½α╕Ñα╕▒α╕ç</h3>
              <p className="text-sm text-slate-500">α╕¡α╕▒α╕¢α╣Çα╕öα╕òα╕Ñα╣êα╕▓α╕¬α╕╕α╕ö: {chartData.length > 0 ? formatThaiDateTime(String(chartData[chartData.length - 1]?.fullTime)) : "-"}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["1h", "24h", "7d"] as TimeRangeKey[]).map((range) => (
              <button
                key={range}
                onClick={() => setSelectedRange(range)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                  selectedRange === range
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {range}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-500">α╕¡α╕╕α╕ôα╕½α╕áα╕╣α╕íα╕┤</p>
            <p className="text-sm font-semibold text-rose-600">{latestChartPoint?.temperature ?? "-"}</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-500">α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╕¡α╕▓α╕üα╕▓α╕¿</p>
            <p className="text-sm font-semibold text-sky-600">{latestChartPoint?.humidity ?? "-"}</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-500">α╕äα╕ºα╕▓α╕íα╣Çα╕éα╣ëα╕íα╣üα╕¬α╕ç</p>
            <p className="text-sm font-semibold text-amber-600">{latestChartPoint?.light ?? "-"}</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-500">α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╕öα╕┤α╕Ö</p>
            <p className="text-sm font-semibold text-emerald-600">{latestChartPoint?.soil ?? "-"}</p>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          {metricOptions.map((metric) => {
            const isActive = selectedMetric === metric.key

            return (
              <button
                key={metric.key}
                onClick={() => setSelectedMetric((prev) => (prev === metric.key ? null : metric.key))}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                  isActive
                    ? `${metric.borderClass} bg-white ${metric.textClass}`
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {metric.label}
              </button>
            )
          })}

          <span className="text-[11px] text-slate-400">
            {selectedMetric ? "α╣üα╕¬α╕öα╕çα╣Çα╕ëα╕₧α╕▓α╕░α╕äα╣êα╕▓α╕ùα╕╡α╣êα╣Çα╕Ñα╕╖α╕¡α╕ü (α╕üα╕öα╕ïα╣ëα╕│α╣Çα╕₧α╕╖α╣êα╕¡α╕üα╕Ñα╕▒α╕Üα╕áα╕▓α╕₧α╕úα╕ºα╕í)" : "α╕áα╕▓α╕₧α╕úα╕ºα╕í: α╣üα╕¬α╕öα╕çα╕ùα╕╕α╕üα╕äα╣êα╕▓"}
          </span>
        </div>

        <div className="relative h-[320px] rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
          {historyLoading && chartData.length > 0 ? (
            <div className="absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-sm">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              α╕üα╕│α╕Ñα╕▒α╕çα╕úα╕╡α╣Çα╕ƒα╕úα╕è {rangeLabels[selectedRange]}
            </div>
          ) : null}

          {!historyReady && historyLoading ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
              <RefreshCw className="mb-2 h-5 w-5 animate-spin" />
              <p className="font-medium text-slate-700">α╕üα╕│α╕Ñα╕▒α╕çα╣éα╕½α╕Ñα╕öα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕óα╣ëα╕¡α╕Öα╕½α╕Ñα╕▒α╕çα╕êα╕▓α╕üα╕Éα╕▓α╕Öα╕éα╣ëα╕¡α╕íα╕╣α╕Ñ...</p>
            </div>
          ) : chartData.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
              <History className="mb-3 h-10 w-10 text-slate-300" />
              <p className="font-medium text-slate-700">α╕óα╕▒α╕çα╣äα╕íα╣êα╕íα╕╡α╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕óα╣ëα╕¡α╕Öα╕½α╕Ñα╕▒α╕ç</p>
              <p className="mt-1 text-sm">α╕óα╕▒α╕çα╣äα╕íα╣êα╕íα╕╡α╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕êα╕▓α╕üα╕Éα╕▓α╕Öα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣âα╕Öα╕èα╣êα╕ºα╕çα╣Çα╕ºα╕Ñα╕▓α╕ùα╕╡α╣êα╣Çα╕Ñα╕╖α╕¡α╕ü</p>
              {historyError ? <p className="mt-2 text-xs text-red-500">{historyError}</p> : null}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#d7e2ee" strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="time"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#7c8ba1", fontSize: 12 }}
                  minTickGap={28}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#7c8ba1", fontSize: 12 }}
                  width={42}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 16,
                    border: "1px solid rgba(226,232,240,0.85)",
                    boxShadow: "0 16px 36px rgba(15,23,42,0.08)",
                    backgroundColor: "rgba(255,255,255,0.96)",
                  }}
                  formatter={(value, name) => {
                    if (value === null || value === undefined) return ["-", name]
                    if (Array.isArray(value)) return [value.join(", "), name]
                    return [String(value), name]
                  }}
                  labelFormatter={(label, payload) => {
                    const raw = payload?.[0]?.payload?.fullTime
                    return raw ? formatThaiDateTime(raw) : String(label)
                  }}
                />
                {!selectedMetric ? <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "6px" }} /> : null}

                {selectedMetric === null || selectedMetric === "temperature" ? (
                  <Line type="monotone" dataKey="temperature" name="α╕¡α╕╕α╕ôα╕½α╕áα╕╣α╕íα╕┤" stroke={metricColors.temperature} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                ) : null}
                {selectedMetric === null || selectedMetric === "humidity" ? (
                  <Line type="monotone" dataKey="humidity" name="α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╕¡α╕▓α╕üα╕▓α╕¿" stroke={metricColors.humidity} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                ) : null}
                {selectedMetric === null || selectedMetric === "light" ? (
                  <Line type="monotone" dataKey="light" name="α╕äα╕ºα╕▓α╕íα╣Çα╕éα╣ëα╕íα╣üα╕¬α╕ç" stroke={metricColors.light} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                ) : null}
                {selectedMetric === null || selectedMetric === "soil" ? (
                  <Line type="monotone" dataKey="soil" name="α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╕öα╕┤α╕Ö" stroke={metricColors.soil} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                ) : null}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* ================= OVERVIEW SECTION ================= */}
      <div className="grid gap-4 sm:gap-6 lg:gap-8 lg:grid-cols-3">

        {/* ===== SYSTEM OVERVIEW CARD ===== */}
        <div className="rounded-3xl border border-slate-200 bg-white
        p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-8 shadow-sm hover:shadow-xl transition-all duration-500">

          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-50 flex items-center justify-center">
                <Server className="h-5 w-5 text-blue-600" />
              </div>
              <h3 className="text-lg sm:text-xl font-semibold text-slate-900">
                α╕áα╕▓α╕₧α╕úα╕ºα╕íα╕úα╕░α╕Üα╕Ü
              </h3>
            </div>

            <span
              className={`text-xs px-4 py-1.5 rounded-full font-medium border transition ${
                systemOnline
                  ? "bg-emerald-50 text-emerald-600 border-emerald-200"
                  : "bg-red-50 text-red-600 border-red-200 animate-pulse"
              }`}
            >
              {systemOnline ? "α╕úα╕░α╕Üα╕Üα╕¡α╕¡α╕Öα╣äα╕Ñα╕Öα╣î" : "α╕úα╕░α╕Üα╕Üα╕¡α╕¡α╕ƒα╣äα╕Ñα╕Öα╣î"}
            </span>
          </div>

          {/* Status Box */}
          <div className="rounded-2xl bg-slate-50 p-4 sm:p-6 space-y-4 sm:space-y-6 border border-slate-200/70">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 text-sm">

              <div>
                <div className="flex items-center gap-2 text-slate-500">
                  <Wifi className="h-4 w-4" />
                  α╕¬α╕▒α╕ìα╕ìα╕▓α╕ô WiFi
                </div>
                <p className="text-lg font-semibold text-slate-900">
                  {gatewayStatus.wifiQuality}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  α╕¬α╕▒α╕ìα╕ìα╕▓α╕ô RSSI: {gatewayStatus.rssi} dBm
                </p>
              </div>

              <div>
                <div className="flex items-center gap-2 text-slate-500">
                  <CloudOff className="h-4 w-4" />
                  α╣Çα╕èα╕╖α╣êα╕¡α╕íα╕òα╣êα╕¡
                </div>
                <p className="text-lg font-semibold text-slate-900">
                  {gatewayStatus.wifiStatus}
                </p>
              </div>

              <div className="col-span-2">
                <div className="flex items-center gap-2 text-slate-500">
                  <Clock className="h-4 w-4" />
                  α╣Çα╕ºα╕Ñα╕▓α╕ùα╕│α╕çα╕▓α╕Ö
                </div>
                <p className="text-lg font-semibold text-slate-900">
                  {gatewayStatus.uptime}
                </p>
              </div>

            </div>
          </div>

          {/* Online Progress */}
          <div className="rounded-2xl bg-slate-50 p-4 sm:p-6 space-y-4 border border-slate-200/70">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-2">
              <p className="text-3xl sm:text-4xl font-semibold text-slate-900">
                {gatewayStatus.activeNodes}
                <span className="text-base sm:text-lg text-slate-400">
                  {" "} / {gatewayStatus.totalNodes} α╣éα╕½α╕Öα╕ö
                </span>
              </p>
              <span className="text-sm text-slate-500">
                {gatewayStatus.totalNodes > 0 ? Math.round((gatewayStatus.activeNodes / gatewayStatus.totalNodes) * 100) : 0}% α╕¡α╕¡α╕Öα╣äα╕Ñα╕Öα╣î
              </span>
            </div>

            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-2 bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-700"
                style={{ width: `${uptime}%` }}
              />
            </div>
          </div>
        </div>

        {/* ===== ENERGY CARD ===== */}
        <div className="rounded-3xl border border-slate-200 bg-white
        p-8 space-y-6 shadow-sm hover:shadow-xl transition-all duration-500">

          <div className="flex items-center gap-3">
            <Battery className="h-5 w-5 text-indigo-600" />
            <h3 className="text-xl font-semibold text-slate-900">
              α╕¬α╕úα╕╕α╕¢α╕üα╕▓α╕úα╣âα╕èα╣ëα╕₧α╕Ñα╕▒α╕çα╕çα╕▓α╕Ö
            </h3>
          </div>

          {gatewayData.map((node) => {
            const battery = node.battery
            const color =
              battery > 60
                ? "from-emerald-400 to-green-500"
                : battery > 30
                ? "from-amber-400 to-orange-500"
                : "from-red-400 to-rose-500"

            return (
              <div key={node.id} className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">{node.name}</span>
                  <span className="text-slate-900 font-semibold">
                    {battery}%
                  </span>
                </div>

                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-2 rounded-full bg-gradient-to-r ${color} transition-all duration-700`}
                    style={{ width: `${battery}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        {/* ===== ALERT CARD ===== */}
        <div className="rounded-3xl border border-slate-200 bg-white
        p-8 space-y-6 shadow-sm hover:shadow-xl transition-all duration-500">

          <div className="flex items-center gap-3">
            <Bell className="h-5 w-5 text-rose-500" />
            <h3 className="text-xl font-semibold text-slate-900">
              α╕üα╕▓α╕úα╣üα╕êα╣ëα╕çα╣Çα╕òα╕╖α╕¡α╕Öα╕ùα╕╡α╣êα╣âα╕èα╣ëα╕çα╕▓α╕Öα╕¡α╕óα╕╣α╣ê
            </h3>
          </div>

          {alerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mb-3" />
              <p className="text-slate-900 font-medium">
                α╕ùα╕╕α╕üα╕úα╕░α╕Üα╕Üα╕¢α╕üα╕òα╕┤
              </p>
              <p className="text-sm text-slate-500 mt-1">
                α╣äα╕íα╣êα╕íα╕╡α╕üα╕▓α╕úα╣üα╕êα╣ëα╕çα╣Çα╕òα╕╖α╕¡α╕Ö
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-red-50 text-red-600
                  text-sm font-medium border border-red-200 animate-pulse"
                >
                  {alert}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}

