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
  List,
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
type AnalyticsPanel = "chart" | "log"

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

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false
  }
  return true
}

function formatHistoryTime(value: string, range: TimeRangeKey) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"

  if (range === "7d") {
    return date.toLocaleDateString("th-TH", {
      day: "2-digit",
      month: "short",
    }) + " " + date.toLocaleTimeString("th-TH", {
      hour: "2-digit",
      minute: "2-digit",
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

function pickMetricValue(item: any, keys: string[]): number | null {
  for (const key of keys) {
    const value = toNullableNumber(item?.[key])
    if (value !== null) return value
  }
  return null
}

function normalizeTimestamp(value: unknown, fallback?: unknown): string {
  const candidate = value ?? fallback

  if (typeof candidate === "number" && Number.isFinite(candidate)) {
    const ms = candidate < 1e12 ? candidate * 1000 : candidate
    return new Date(ms).toISOString()
  }

  if (typeof candidate === "string" && candidate.trim() !== "") {
    const numeric = Number(candidate)
    if (Number.isFinite(numeric)) {
      const ms = numeric < 1e12 ? numeric * 1000 : numeric
      return new Date(ms).toISOString()
    }

    const parsed = new Date(candidate)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString()
    }
  }

  return new Date().toISOString()
}

function isSyntheticLoadTestRecord(item: any): boolean {
  const deviceId = String(item?.deviceId || "").toUpperCase()
  const mac = String(item?.mac || "").toUpperCase()

  if (/^GW-\d+$/.test(deviceId)) return true
  if (deviceId === "ESP32-001") return true
  if (mac.startsWith("AA:BB:CC:DD:EE:")) return true

  return false
}

function normalizeHistoryItem(item: any): HistoryPoint {
  return {
    timestamp: normalizeTimestamp(item?.timestamp, item?.createdAt || item?.created_at),
    temperature: pickMetricValue(item, ["temperature", "temp"]),
    humidity: pickMetricValue(item, ["humidity", "hum"]),
    light: pickMetricValue(item, ["light", "light_intensity"]),
    soil: pickMetricValue(item, ["soil", "soil_moisture"]),
  }
}

function toBatteryPercent(rawBattery: number | null | undefined): number {
  if (rawBattery === null || rawBattery === undefined || !Number.isFinite(rawBattery)) return 0

  const raw = Number(rawBattery)
  let percentage: number

  if (raw >= 0 && raw <= 5) {
    percentage = ((raw - 3.0) * 100) / (4.2 - 3.0)
  } else if (raw > 5 && raw <= 100) {
    percentage = raw
  } else if (raw > 100 && raw < 10000) {
    const batteryVoltageMv = raw * 2.133
    percentage = ((batteryVoltageMv - 3000) * 100) / (4200 - 3000)
  } else {
    percentage = 0
  }

  if (percentage > 100) percentage = 100
  if (percentage < 0) percentage = 0

  return Math.round(percentage)
}

function getBatteryTone(batteryPercent: number) {
  if (batteryPercent >= 80) {
    return {
      text: "text-emerald-700",
      border: "border-emerald-200",
      label: "ดีมาก",
    }
  }

  if (batteryPercent >= 50) {
    return {
      text: "text-sky-700",
      border: "border-sky-200",
      label: "ปานกลาง",
    }
  }

  if (batteryPercent >= 20) {
    return {
      text: "text-amber-700",
      border: "border-amber-200",
      label: "ต่ำ",
    }
  }

  return {
    text: "text-rose-700",
    border: "border-rose-200",
    label: "วิกฤต",
  }
}

function getBatteryBarColor(batteryPercent: number): string {
  const clamped = Math.max(0, Math.min(100, batteryPercent))
  // 0% = red (0deg), 100% = green (120deg)
  const hue = Math.round((clamped / 100) * 120)
  return `hsl(${hue}, 78%, 45%)`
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
    { id: 1, name: "โหนด A", battery: 82 },
    { id: 2, name: "โหนด B", battery: 67 },
    { id: 3, name: "โหนด C", battery: 45 },
    { id: 4, name: "โหนด D", battery: 23 },
    { id: 5, name: "โหนด E", battery: 91 },
  ])
  const [selectedRange, setSelectedRange] = useState<TimeRangeKey>("24h")
  const [selectedMetric, setSelectedMetric] = useState<MetricKey | null>(null)
  const [analyticsPanel, setAnalyticsPanel] = useState<AnalyticsPanel>("chart")
  const [selectedMac, setSelectedMac] = useState<string>("")
  const [availableMacs, setAvailableMacs] = useState<string[]>([])
  const [historyData, setHistoryData] = useState<HistoryPoint[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyReady, setHistoryReady] = useState(false)

  // คำนวณค่าเฉลี่ยจากโหนดทั้งหมด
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

    // กรองเฉพาะโหนดที่มีข้อมูลใน 2 นาทีที่ผ่านมา
    const twoMinutesAgo = Date.now() - 2 * 60 * 1000
    const recentReadings = readings.filter(r => {
      const timestamp = new Date(r.timestamp).getTime()
      return timestamp > twoMinutesAgo
    })

    // Group by MAC address เพื่อหาค่าล่าสุดของแต่ละโหนด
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

    // คำนวณค่าเฉลี่ย (เฉพาะค่าที่ไม่เป็น null)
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

  // ดึงข้อมูลจาก API gateway/devices (5 โหนด)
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
            .filter((item: any) => item.status === "online") // เฉพาะโหนดที่ online
            .map((item: any) => ({
              deviceId: item.deviceId || item.mac || "Unknown",
              mac: item.mac || null,
              temperature: pickMetricValue(item, ["temperature", "temp"]),
              humidity: pickMetricValue(item, ["humidity", "hum"]),
              light: pickMetricValue(item, ["light", "light_intensity"]),
              soil: pickMetricValue(item, ["soil", "soil_moisture"]),
              battery: pickMetricValue(item, ["battery", "battery_level", "bat"]),
              rssi: pickMetricValue(item, ["rssi"]),
              timestamp: normalizeTimestamp(item.timestamp, item.created_at || item.createdAt),
            }))
        : []

      const allMacsFromDevices: string[] = Array.isArray(payload?.data)
        ? payload.data.map((item: any) => String(item?.mac || "").trim())
        : []

      const onlineMacs: string[] = allMacsFromDevices
        .filter((mac: string) => mac.length > 0)
      const uniqueMacs: string[] = Array.from(new Set<string>(onlineMacs)).sort((a: string, b: string) => a.localeCompare(b))
      setAvailableMacs((previous) => (sameStringArray(previous, uniqueMacs) ? previous : uniqueMacs))
      setSelectedMac((previous) => {
        if (previous && uniqueMacs.includes(previous)) {
          return previous
        }
        return uniqueMacs[0] || ""
      })

      console.log("[Dashboard] Filtered readings:", readings)
      
      const averages = calculateAverages(readings)
      setStats(averages)

      // สร้างข้อมูล gateway nodes จากข้อมูลจริง (ทั้ง 5 nodes)
      const nodes: GatewayNode[] = (payload?.data || []).map((reading: any, index: number) => {
        const batteryPercent = toBatteryPercent(reading.battery)
        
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
      const effectiveMac = selectedMac || availableMacs[0] || ""
      if (!effectiveMac) {
        const liveFallback = await fetch(`${API_URL}/api/gateway/live?limit=${limitByRange[range]}`, { cache: "no-store" })
        const livePayload = liveFallback.ok ? await liveFallback.json() : { data: [] }
        const liveRows = Array.isArray(livePayload?.data) ? livePayload.data : []

        const foundMacs: string[] = Array.from(
          new Set<string>(
            liveRows
              .map((item: any) => String(item?.mac || "").trim())
              .filter((mac: string) => mac.length > 0)
          )
        ).sort((a: string, b: string) => a.localeCompare(b))

        if (foundMacs.length > 0) {
          setAvailableMacs((previous) => (sameStringArray(previous, foundMacs) ? previous : foundMacs))
          setSelectedMac((previous) => previous || foundMacs[0])
        }

        const now = Date.now()
        const rangeMs = getTimeRangeMs(range)
        const normalized = liveRows
          .filter((item: any) => !isSyntheticLoadTestRecord(item))
          .map((item: any) => normalizeHistoryItem(item))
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
          .sort((a: HistoryPoint, b: HistoryPoint) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())

        setHistoryData(normalized)
        setHistoryReady(true)
        setHistoryError(normalized.length > 0 ? null : "ยังไม่พบข้อมูลเซนเซอร์ในช่วงเวลาที่เลือก")
        return
      }

      const macQuery = `&mac_address=${encodeURIComponent(effectiveMac)}`

      const [logsResult, liveResult] = await Promise.allSettled([
        fetch(`${API_URL}/api/sensor-logs?limit=${limitByRange[range]}${macQuery}`, { cache: "no-store" }),
        fetch(`${API_URL}/api/gateway/live?limit=${limitByRange[range]}`, { cache: "no-store" }),
      ])

      const logsPayload =
        logsResult.status === "fulfilled" && logsResult.value.ok
          ? await logsResult.value.json()
          : { data: [] }
      const livePayload =
        liveResult.status === "fulfilled" && liveResult.value.ok
          ? await liveResult.value.json()
          : { data: [] }
      const dbRows = Array.isArray(logsPayload?.data) ? logsPayload.data : []
      const liveRows = Array.isArray(livePayload?.data)
        ? livePayload.data.filter((item: any) => String(item?.mac || "") === effectiveMac)
        : []

      // Prefer true historical/live streams.
      const streamRows = [...dbRows, ...liveRows]
      const rows = streamRows
      const now = Date.now()
      const rangeMs = getTimeRangeMs(range)

      const dedup = new Map<string, HistoryPoint>()
      rows.forEach((item: any) => {
        if (isSyntheticLoadTestRecord(item)) return

        const normalized = normalizeHistoryItem(item)
        const sourceKey = item?.sensorId || item?.mac || item?.deviceId || "unknown"
        const key = `${sourceKey}-${normalized.timestamp}-${normalized.temperature}-${normalized.humidity}-${normalized.light}-${normalized.soil}`
        dedup.set(key, normalized)
      })

      const normalized: HistoryPoint[] = Array.from(dedup.values())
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

      if (normalized.length === 0) {
        setHistoryError("ยังไม่มีข้อมูลจากฐานข้อมูลหรือ MQTT ในช่วงเวลานี้")
      }
    } catch (error) {
      console.error("[Dashboard] Failed to fetch history data from database:", error)
      setHistoryError("ไม่สามารถดึงข้อมูลย้อนหลังได้ (DB/Live API)")
      if (!historyReady) setHistoryData([])
    } finally {
      setHistoryLoading(false)
    }
  }, [historyReady, selectedMac, availableMacs])

  useEffect(() => {
    fetchGatewayData()
    fetchGatewayStatus()
    fetchHistoryData(selectedRange)
    
    // อัปเดตทุก 10 วินาที
    const interval = setInterval(() => {
      fetchGatewayData()
      fetchGatewayStatus()
      fetchHistoryData(selectedRange)
    }, 10000)
    
    return () => clearInterval(interval)
  }, [fetchGatewayData, fetchGatewayStatus, fetchHistoryData, selectedRange])

  const chartData = useMemo(() => {
    return historyData.map((item) => ({
      fullTime: item.timestamp,
      temperature: item.temperature,
      humidity: item.humidity,
      light: item.light,
      soil: item.soil,
    }))
  }, [historyData, selectedRange])

  const latestChartPoint = chartData.length > 0 ? chartData[chartData.length - 1] : null
  const visibleHistoryRows = useMemo(() => historyData.slice(-10).reverse(), [historyData])

  const rangeLabels: Record<TimeRangeKey, string> = {
    "1h": "1 ชม.",
    "24h": "24 ชม.",
    "7d": "7 วัน",
  }

  const metricOptions: Array<{ key: MetricKey; label: string; textClass: string; borderClass: string }> = [
    { key: "temperature", label: "อุณหภูมิ", textClass: "text-rose-600", borderClass: "border-rose-200" },
    { key: "humidity", label: "ความชื้นอากาศ", textClass: "text-sky-600", borderClass: "border-sky-200" },
    { key: "light", label: "ความเข้มแสง", textClass: "text-amber-600", borderClass: "border-amber-200" },
    { key: "soil", label: "ความชื้นดิน", textClass: "text-emerald-600", borderClass: "border-emerald-200" },
  ]

  const uptime =
    stats.totalNodes > 0
      ? Math.round((stats.activeNodes / stats.totalNodes) * 100)
      : 0

  const alerts: string[] = []

  gatewayData.forEach((node) => {
    if (node.battery < 30) {
      alerts.push(`${node.name} แบตเตอรี่ต่ำ (${node.battery}%)`)
    }
  })

  if (stats.soil < 30) alerts.push("ความชื้นในดินต่ำกว่ากำหนด")
  if (stats.humidity < 40) alerts.push("ความชื้นในอากาศต่ำกว่ากำหนด")

  const systemOnline = stats.activeNodes > 0

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6 lg:px-14 py-6 sm:py-10 lg:py-14 space-y-8 sm:space-y-12 lg:space-y-16 bg-gradient-to-b from-white to-slate-50 dark:from-slate-950 dark:to-slate-900 min-h-screen">

      {/* ================= SENSOR SUMMARY ================= */}
      <div className="grid gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-4">
        {[
          { title: "อุณหภูมิ", value: stats.temperature, unit: "°C", icon: Thermometer },
          { title: "ความชื้นในอากาศ", value: stats.humidity, unit: "%", icon: Droplets },
          { title: "ความเข้มแสง", value: stats.light, unit: "%", icon: Sun },
          { title: "ความชื้นในดิน", value: stats.soil, unit: "%", icon: Leaf },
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
                ค่าเฉลี่ยข้อมูลล่าสุด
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
            แผนที่แสดงตำแหน่งอุปกรณ์ภายในระบบ
          </h2>
          <p className="text-sm text-slate-500 mt-2">
            ภาพรวมการกระจายตัวของอุปกรณ์และจุดติดตั้งในเครือข่าย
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
              <h3 className="text-lg sm:text-xl font-semibold text-slate-900">กราฟแนวโน้มข้อมูลย้อนหลัง</h3>
              <p className="text-sm text-slate-500">อัปเดตล่าสุด: {chartData.length > 0 ? formatThaiDateTime(String(chartData[chartData.length - 1]?.fullTime)) : "-"}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              onClick={() => setAnalyticsPanel("chart")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                analyticsPanel === "chart"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              กราฟ
            </button>
            <button
              onClick={() => setAnalyticsPanel("log")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                analyticsPanel === "log"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Log
            </button>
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
            <p className="text-[11px] text-slate-500">อุณหภูมิ</p>
            <p className="text-sm font-semibold text-rose-600">{latestChartPoint?.temperature ?? "-"}</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-500">ความชื้นอากาศ</p>
            <p className="text-sm font-semibold text-sky-600">{latestChartPoint?.humidity ?? "-"}</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-500">ความเข้มแสง</p>
            <p className="text-sm font-semibold text-amber-600">{latestChartPoint?.light ?? "-"}</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-500">ความชื้นดิน</p>
            <p className="text-sm font-semibold text-emerald-600">{latestChartPoint?.soil ?? "-"}</p>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="mr-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5">
            <span className="text-[11px] font-medium text-slate-500">MAC</span>
            <select
              value={selectedMac}
              onChange={(event) => setSelectedMac(event.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-slate-400"
            >
              {availableMacs.map((mac) => (
                <option key={mac} value={mac}>
                  {mac}
                </option>
              ))}
            </select>
          </div>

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
            {selectedMetric ? "แสดงเฉพาะค่าที่เลือก (กดซ้ำเพื่อกลับภาพรวม)" : "ภาพรวม: แสดงทุกค่า"} | {selectedMac ? `MAC: ${selectedMac}` : "ยังไม่พบอุปกรณ์"}
          </span>
        </div>

        {analyticsPanel === "chart" ? (
          <div className="relative h-[320px] rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
            {historyLoading && chartData.length > 0 ? (
              <div className="absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-sm">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                กำลังรีเฟรช {rangeLabels[selectedRange]}
              </div>
            ) : null}

            {!historyReady && historyLoading ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
                <RefreshCw className="mb-2 h-5 w-5 animate-spin" />
                <p className="font-medium text-slate-700">กำลังโหลดข้อมูลย้อนหลังจากฐานข้อมูล...</p>
              </div>
            ) : chartData.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
                <History className="mb-3 h-10 w-10 text-slate-300" />
                <p className="font-medium text-slate-700">ยังไม่มีข้อมูลย้อนหลัง</p>
                <p className="mt-1 text-sm">ยังไม่มีข้อมูลจากฐานข้อมูลในช่วงเวลาที่เลือก</p>
                {historyError ? <p className="mt-2 text-xs text-red-500">{historyError}</p> : null}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#d7e2ee" strokeDasharray="4 4" vertical={false} />
                  <XAxis
                    dataKey="fullTime"
                    tickFormatter={(value) => formatHistoryTime(String(value), selectedRange)}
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
                    <Line type="monotone" dataKey="temperature" name="อุณหภูมิ" stroke={metricColors.temperature} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                  ) : null}
                  {selectedMetric === null || selectedMetric === "humidity" ? (
                    <Line type="monotone" dataKey="humidity" name="ความชื้นอากาศ" stroke={metricColors.humidity} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                  ) : null}
                  {selectedMetric === null || selectedMetric === "light" ? (
                    <Line type="monotone" dataKey="light" name="ความเข้มแสง" stroke={metricColors.light} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                  ) : null}
                  {selectedMetric === null || selectedMetric === "soil" ? (
                    <Line type="monotone" dataKey="soil" name="ความชื้นดิน" stroke={metricColors.soil} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                  ) : null}
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 sm:p-4">
            {!historyReady && historyLoading ? (
              <div className="flex h-[280px] flex-col items-center justify-center text-center text-slate-500">
                <RefreshCw className="mb-2 h-5 w-5 animate-spin" />
                <p className="font-medium text-slate-700">กำลังโหลดข้อมูลย้อนหลังจากฐานข้อมูล...</p>
              </div>
            ) : visibleHistoryRows.length === 0 ? (
              <div className="flex h-[280px] flex-col items-center justify-center text-center text-slate-500">
                <History className="mb-3 h-10 w-10 text-slate-300" />
                <p className="font-medium text-slate-700">ยังไม่มีข้อมูลย้อนหลัง</p>
                <p className="mt-1 text-sm">ยังไม่มีข้อมูลจากฐานข้อมูลในช่วงเวลาที่เลือก</p>
                {historyError ? <p className="mt-2 text-xs text-red-500">{historyError}</p> : null}
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="grid grid-cols-[1.2fr,1fr,1fr,1fr,1fr] gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <span>เวลา</span>
                  <span>อุณหภูมิ</span>
                  <span>ชื้นอากาศ</span>
                  <span>แสง</span>
                  <span>ชื้นดิน</span>
                </div>
                <div className="max-h-[280px] overflow-y-auto">
                  {visibleHistoryRows.map((row, index) => (
                    <div
                      key={`${row.timestamp}-${index}`}
                      className="grid grid-cols-[1.2fr,1fr,1fr,1fr,1fr] gap-2 border-b border-slate-100 px-3 py-2 text-xs text-slate-700 last:border-b-0"
                    >
                      <span className="text-slate-500">{formatThaiDateTime(row.timestamp)}</span>
                      <span>{row.temperature ?? "-"}</span>
                      <span>{row.humidity ?? "-"}</span>
                      <span>{row.light ?? "-"}</span>
                      <span>{row.soil ?? "-"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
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
                ภาพรวมระบบ
              </h3>
            </div>

            <span
              className={`text-xs px-4 py-1.5 rounded-full font-medium border transition ${
                systemOnline
                  ? "bg-emerald-50 text-emerald-600 border-emerald-200"
                  : "bg-red-50 text-red-600 border-red-200 animate-pulse"
              }`}
            >
              {systemOnline ? "ระบบออนไลน์" : "ระบบออฟไลน์"}
            </span>
          </div>

          {/* Status Box */}
          <div className="rounded-2xl bg-slate-50 p-4 sm:p-6 space-y-4 sm:space-y-6 border border-slate-200/70">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 text-sm">

              <div>
                <div className="flex items-center gap-2 text-slate-500">
                  <Wifi className="h-4 w-4" />
                  สัญญาณ WiFi
                </div>
                <p className="text-lg font-semibold text-slate-900">
                  {gatewayStatus.wifiQuality}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  สัญญาณ RSSI: {gatewayStatus.rssi} dBm
                </p>
              </div>

              <div>
                <div className="flex items-center gap-2 text-slate-500">
                  <CloudOff className="h-4 w-4" />
                  เชื่อมต่อ
                </div>
                <p className="text-lg font-semibold text-slate-900">
                  {gatewayStatus.wifiStatus}
                </p>
              </div>

              <div className="col-span-2">
                <div className="flex items-center gap-2 text-slate-500">
                  <Clock className="h-4 w-4" />
                  เวลาทำงาน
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
                  {" "} / {gatewayStatus.totalNodes} โหนด
                </span>
              </p>
              <span className="text-sm text-slate-500">
                {gatewayStatus.totalNodes > 0 ? Math.round((gatewayStatus.activeNodes / gatewayStatus.totalNodes) * 100) : 0}% ออนไลน์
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
              สรุปการใช้พลังงาน
            </h3>
          </div>

          {gatewayData.map((node) => {
            const batteryPercent = Math.max(0, Math.min(100, Number(node.battery) || 0))
            const tone = getBatteryTone(batteryPercent)

            return (
              <div key={node.id} className={`space-y-2 rounded-xl border p-3 ${tone.border} bg-white`}>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">{node.name}</span>
                  <span className={`font-semibold ${tone.text}`}>
                    {batteryPercent}%
                  </span>
                </div>

                <p className={`text-[11px] font-medium ${tone.text}`}>{tone.label}</p>

                <div className="h-3 w-full overflow-hidden rounded-full border border-slate-300 bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-700"
                    style={{
                      width: `${batteryPercent}%`,
                      backgroundColor: getBatteryBarColor(batteryPercent),
                    }}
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
              การแจ้งเตือนที่ใช้งานอยู่
            </h3>
          </div>

          {alerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mb-3" />
              <p className="text-slate-900 font-medium">
                ทุกระบบปกติ
              </p>
              <p className="text-sm text-slate-500 mt-1">
                ไม่มีการแจ้งเตือน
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

