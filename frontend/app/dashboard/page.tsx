"use client"

import { getCurrentUser } from "@/lib/auth"
import { demoSnapshot } from "@/lib/dashboard-demo"
import { apiOrigin } from "@/lib/api-origin"
import { useState, useEffect, useCallback, useMemo } from "react"
import {
  Thermometer,
  Droplets,
  Sun,
  Leaf,
  Bell,
  Battery,
  CheckCircle2,
  History,
  MapPinned,
  BarChart3,
  Layers3,
} from "lucide-react"
import {
  ResponsiveContainer,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Area,
  ComposedChart,
} from "recharts"

import { DashboardMap } from "@/components/system/dashboard-map"
import { NetworkTopology, type GatewayNode } from "@/components/system/network-topology"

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
  node?: string
}

type MetricKey = "temperature" | "humidity" | "light" | "soil"
type TimeRangeKey = "5m" | "1h" | "24h" | "7d"
type LanguageKey = "th" | "en"
type AnalyticsMode = "combined" | "single"
type AnalyticsPanel = "chart" | "log"

const API_URL = apiOrigin
const API_FALLBACK_TOTAL_NODES = 5

const translations = {
  th: {
    metricTemperature: "อุณหภูมิ",
    metricHumidity: "ความชื้นในอากาศ",
    metricLight: "ความเข้มแสง",
    metricSoil: "ความชื้นในดิน",
    average: "ค่าเฉลี่ย",
    updatedAt: "อัปเดตล่าสุด",
    deviceMap: "แผนที่อุปกรณ์",
    mapTitle: "ตำแหน่งอุปกรณ์",
    analyticsOverview: "ภาพรวมการวิเคราะห์",
    analyticsTitle: "ข้อมูลย้อนหลัง",
    chartCombined: "กราฟรวม",
    chartSingle: "กราฟแยก",
    logView: "บันทึกข้อมูล",
    source: "แหล่งข้อมูล",
    historyApi: "API ย้อนหลัง",
    liveSession: "Live Session",
    noHistory: "ยังไม่มีข้อมูลย้อนหลังสำหรับการแสดงผล",
    waitForData: "ลองเปลี่ยนช่วงเวลา หรือตรวจสอบการเชื่อมต่อของอุปกรณ์",
    loadingHistory: "กำลังโหลดข้อมูลย้อนหลัง...",
    recentHistory: "ข้อมูลย้อนหลัง",
    alertCenter: "ศูนย์แจ้งเตือน",
    alertTitle: "การแจ้งเตือนล่าสุด",
    allNormal: "ทุกระบบปกติ",
    noAlert: "ยังไม่มีการแจ้งเตือนที่ต้องจัดการ",
    needAction: "ต้องดำเนินการ",
    shouldCheck: "ควรตรวจสอบ",
    critical: "วิกฤต",
    warning: "เฝ้าระวัง",
    additionalItems: "รายการเพิ่มเติม",
    oneHour: "1 ชั่วโมง",
    twentyFourHours: "24 ชั่วโมง",
    sevenDays: "7 วัน",
    temperatureShort: "อุณหภูมิ",
    humidityShort: "อากาศ",
    lightShort: "แสง",
    soilShort: "ดิน",
    logTimestamp: "เวลา",
    batteryTitle: "แบตเตอรี่แต่ละจุด",
    batteryNoData: "ไม่มีข้อมูล",
    batteryVeryGood: "ดีมาก",
    batteryModerate: "ปานกลาง",
    batteryWeak: "ต่ำ",
    batteryDanger: "วิกฤต",
    disconnected: "ยังไม่เชื่อมต่อ",
    awaitingConnection: "รอการเชื่อมต่ออุปกรณ์",
    noAlertWhenOffline: "ยังไม่แสดงการแจ้งเตือน เพราะระบบยังไม่เชื่อมต่อ",
    topologyTitle: "แผนผังเครือข่าย",
    notAvailable: "ไม่มีสถานะ",
    graphFor: "กราฟ",
    combinedGraphTitle: "กราฟย้อนหลังรวมทุกตัวแปร",
    activeNodesMini: "โหนดที่กำลังทำงาน",
    networkStatusMini: "สถานะเครือข่าย",
    wifiQualityMini: "คุณภาพ WiFi",
    sourceMini: "แหล่งข้อมูล",
  },
  en: {
    metricTemperature: "Temperature",
    metricHumidity: "Air Humidity",
    metricLight: "Light Intensity",
    metricSoil: "Soil Moisture",
    average: "Average",
    updatedAt: "Last Updated",
    deviceMap: "Device Map",
    mapTitle: "Device Positions in the System",
    analyticsOverview: "Analytics Overview",
    analyticsTitle: "Historical Trend Charts",
    chartCombined: "Combined Chart",
    chartSingle: "Single Chart",
    logView: "Log View",
    source: "Source",
    historyApi: "Historical API",
    liveSession: "Live Session",
    noHistory: "No historical data available yet.",
    waitForData: "Wait for more live data or connect a backend history endpoint.",
    loadingHistory: "Loading historical data...",
    recentHistory: "History Data",
    alertCenter: "Alert Center",
    alertTitle: "Latest Alerts",
    allNormal: "All Systems Normal",
    noAlert: "No active alerts at the moment.",
    needAction: "Action Required",
    shouldCheck: "Needs Review",
    critical: "Critical",
    warning: "Warning",
    additionalItems: "more items",
    oneHour: "1 Hour",
    twentyFourHours: "24 Hours",
    sevenDays: "7 Days",
    temperatureShort: "Temp",
    humidityShort: "Air",
    lightShort: "Light",
    soilShort: "Soil",
    logTimestamp: "Time",
    batteryTitle: "Node Battery",
    batteryNoData: "No Data",
    batteryVeryGood: "Excellent",
    batteryModerate: "Medium",
    batteryWeak: "Low",
    batteryDanger: "Critical",
    disconnected: "Disconnected",
    awaitingConnection: "Waiting for device connection",
    noAlertWhenOffline: "Alerts are hidden until a real connection is detected",
    topologyTitle: "Network topology",
    notAvailable: "Unavailable",
    graphFor: "Chart",
    combinedGraphTitle: "Combined Historical Metrics",
    activeNodesMini: "Active Nodes",
    networkStatusMini: "Network Status",
    wifiQualityMini: "WiFi Quality",
    sourceMini: "Source",
  },
} as const

const metricUnits: Record<MetricKey, string> = {
  temperature: "°C",
  humidity: "%",
  light: "%",
  soil: "%",
}

const metricColors: Record<
  MetricKey,
  {
    line: string
    text: string
    legendDot: string
    soft: string
    lineBg: string
  }
> = {
  temperature: {
    line: "#ef4444",
    text: "text-rose-600",
    legendDot: "bg-rose-500",
    soft: "from-rose-50/90 to-white",
    lineBg: "from-rose-400 via-rose-500 to-orange-400",
  },
  humidity: {
    line: "#0ea5e9",
    text: "text-sky-600",
    legendDot: "bg-sky-500",
    soft: "from-sky-50/90 to-white",
    lineBg: "from-sky-400 via-cyan-400 to-blue-500",
  },
  light: {
    line: "#f59e0b",
    text: "text-amber-600",
    legendDot: "bg-amber-500",
    soft: "from-amber-50/90 to-white",
    lineBg: "from-amber-300 via-yellow-400 to-orange-500",
  },
  soil: {
    line: "#10b981",
    text: "text-emerald-600",
    legendDot: "bg-emerald-500",
    soft: "from-emerald-50/90 to-white",
    lineBg: "from-emerald-400 via-teal-400 to-green-500",
  },
}

function formatThaiDateTime(value?: string, language: LanguageKey = "th") {
  if (!value) return "-"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"
  const locale = language === "th" ? "th-TH" : "en-US"
  return date.toLocaleString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

function formatHistoryTime(value: string, range: TimeRangeKey, language: LanguageKey = "th") {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"
  const locale = language === "th" ? "th-TH" : "en-US"

  if (range === "5m") return date.toLocaleTimeString(locale, { hour12: false })
  if (range === "7d") {
    return date.toLocaleDateString(locale, {
      day: "2-digit",
      month: "short",
    })
  }

  return date.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  })
}

function getTimeRangeMs(range: TimeRangeKey) {
  switch (range) {
    case "5m":
      return 300_000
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

function getMetricSummary(data: HistoryPoint[], metric: MetricKey) {
  const values = data
    .map((item) => item[metric])
    .filter((value): value is number => value !== null && value !== undefined)

  if (values.length === 0) {
    return {
      avg: 0,
      min: 0,
      max: 0,
      count: 0,
      latest: 0,
      delta: 0,
    }
  }

  const total = values.reduce((sum, value) => sum + value, 0)
  const latest = values[values.length - 1] ?? 0
  const previous = values.length > 1 ? values[values.length - 2] : latest

  return {
    avg: total / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    count: values.length,
    latest,
    delta: latest - previous,
  }
}

function getMetricLabel(metric: MetricKey, language: LanguageKey) {
  const t = translations[language]
  switch (metric) {
    case "temperature":
      return t.metricTemperature
    case "humidity":
      return t.metricHumidity
    case "light":
      return t.metricLight
    case "soil":
      return t.metricSoil
  }
}

function getMetricShortLabel(metric: MetricKey, language: LanguageKey) {
  const t = translations[language]
  switch (metric) {
    case "temperature":
      return t.temperatureShort
    case "humidity":
      return t.humidityShort
    case "light":
      return t.lightShort
    case "soil":
      return t.soilShort
  }
}

function getBatteryTone(battery: number | null, language: LanguageKey) {
  const t = translations[language]

  if (battery === null) {
    return {
      text: "text-slate-500",
      statusLabel: t.batteryNoData,
      valueLabel: "-",
      percentWidth: 0,
      fillClass: "from-slate-400 to-slate-500",
      trackClass: "bg-slate-200/95",
    }
  }

  if (battery >= 80) {
    return {
      text: "text-emerald-700",
      statusLabel: t.batteryVeryGood,
      valueLabel: `${battery}%`,
      percentWidth: Math.max(0, Math.min(100, battery)),
      fillClass: "from-emerald-400 via-emerald-500 to-green-600",
      trackClass: "bg-slate-200/95",
    }
  }

  if (battery >= 50) {
    return {
      text: "text-amber-700",
      statusLabel: t.batteryModerate,
      valueLabel: `${battery}%`,
      percentWidth: Math.max(0, Math.min(100, battery)),
      fillClass: "from-amber-300 via-amber-400 to-orange-500",
      trackClass: "bg-slate-200/95",
    }
  }

  if (battery >= 20) {
    return {
      text: "text-orange-700",
      statusLabel: t.batteryWeak,
      valueLabel: `${battery}%`,
      percentWidth: Math.max(0, Math.min(100, battery)),
      fillClass: "from-orange-400 via-orange-500 to-red-500",
      trackClass: "bg-slate-200/95",
    }
  }

  return {
    text: "text-rose-700",
    statusLabel: t.batteryDanger,
    valueLabel: `${battery}%`,
    percentWidth: Math.max(0, Math.min(100, battery)),
    fillClass: "from-rose-400 via-red-500 to-rose-600",
    trackClass: "bg-slate-200/95",
  }
}

function createPlaceholderNodes(count: number): GatewayNode[] {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `โหนด ${index + 1}`,
    battery: null,
  }))
}

function SectionCard({
  children,
  className = "",
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <section
      className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}
    >
      {children}
    </section>
  )
}

export default function DashboardPage() {
  const [demo, setDemo] = useState(true)
  useEffect(() => { setDemo(!getCurrentUser()) }, [])
  return <Dashboard key={demo ? "demo" : "live"} demo={demo} />
}

function Dashboard({ demo }: { demo: boolean }) {
  const [demoDevices, setDemoDevices] = useState<ReturnType<typeof demoSnapshot>["devices"]>([])
  const [language] = useState<LanguageKey>("th")
  const [stats, setStats] = useState<AverageStats>({
    temperature: 0,
    humidity: 0,
    light: 0,
    soil: 0,
    activeNodes: 0,
    totalNodes: API_FALLBACK_TOTAL_NODES,
  })

  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatus>({
    wifiStatus: "Disconnected",
    wifiQuality: "Unknown",
    rssi: -99,
    activeNodes: 0,
    totalNodes: API_FALLBACK_TOTAL_NODES,
    uptime: "0h 0m 0s",
    lastUpdate: new Date().toISOString(),
  })

  const [gatewayData, setGatewayData] = useState<GatewayNode[]>(
    createPlaceholderNodes(API_FALLBACK_TOTAL_NODES)
  )
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>("temperature")
  const [selectedRange, setSelectedRange] = useState<TimeRangeKey>(demo ? "5m" : "24h")
  const [historyData, setHistoryData] = useState<HistoryPoint[]>([])
  const [localLiveHistory, setLocalLiveHistory] = useState<HistoryPoint[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [analyticsMode, setAnalyticsMode] = useState<AnalyticsMode>(demo ? "single" : "combined")
  const [analyticsPanel, setAnalyticsPanel] = useState<AnalyticsPanel>("chart")

  const t = translations[language]

  const timeRangeLabels: Record<TimeRangeKey, string> = {
    "5m": "สด 5 นาที",
    "1h": t.oneHour,
    "24h": t.twentyFourHours,
    "7d": t.sevenDays,
  }

  const calculateAverages = useCallback((readings: SensorReading[]): AverageStats => {
    if (readings.length === 0) {
      return {
        temperature: 0,
        humidity: 0,
        light: 0,
        soil: 0,
        activeNodes: 0,
        totalNodes: API_FALLBACK_TOTAL_NODES,
      }
    }

    const twoMinutesAgo = Date.now() - 2 * 60 * 1000
    const recentReadings = readings.filter((r) => {
      const timestamp = new Date(r.timestamp).getTime()
      return timestamp > twoMinutesAgo
    })

    const latestByNode = new Map<string, SensorReading>()
    recentReadings.forEach((reading) => {
      const mac = reading.mac || reading.deviceId
      if (
        !latestByNode.has(mac) ||
        new Date(reading.timestamp).getTime() >
          new Date(latestByNode.get(mac)!.timestamp).getTime()
      ) {
        latestByNode.set(mac, reading)
      }
    })

    const nodeReadings = Array.from(latestByNode.values())
    const activeNodes = nodeReadings.length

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

    nodeReadings.forEach((reading) => {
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
      temperature: count.temperature > 0 ? sum.temperature / count.temperature : 0,
      humidity: count.humidity > 0 ? sum.humidity / count.humidity : 0,
      light: count.light > 0 ? sum.light / count.light : 0,
      soil: count.soil > 0 ? sum.soil / count.soil : 0,
      activeNodes,
      totalNodes: API_FALLBACK_TOTAL_NODES,
    }
  }, [])

  const fetchGatewayStatus = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/gateway/status`, {
        cache: "no-store",
      })
      if (!response.ok) throw new Error(`API Error: ${response.status}`)
      const payload = await response.json()

      if (payload?.gateway) {
        setGatewayStatus({
          wifiStatus: payload.gateway.wifiStatus || "Disconnected",
          wifiQuality: payload.gateway.wifiQuality || "Unknown",
          rssi: payload.gateway.rssi ?? -99,
          activeNodes: payload.gateway.activeNodes ?? 0,
          totalNodes: payload.gateway.totalNodes ?? API_FALLBACK_TOTAL_NODES,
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
      const rawData = Array.isArray(payload?.data) ? payload.data : []

      const readings: SensorReading[] = rawData
        .filter((item: any) => item.status === "online")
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

      const averages = calculateAverages(readings)
      const time = Math.max(...readings.map(reading => Date.parse(reading.timestamp)).filter(Number.isFinite))
      if (averages.activeNodes && Number.isFinite(time)) {
        const timestamp = new Date(time).toISOString()
        setLocalLiveHistory(prev => {
          // Repeated polls of the same device report must not invent new samples.
          if (prev.length && prev[prev.length - 1].timestamp >= timestamp) return prev
          const sample = (key: MetricKey) => readings.some(r => r[key] != null) ? averages[key] : null
          return [...prev.slice(-719), {
            timestamp, temperature: sample("temperature"), humidity: sample("humidity"),
            soil: sample("soil"), light: sample("light"),
          }]
        })
      }
      setStats((prev) => ({
        ...averages,
        totalNodes: gatewayStatus.totalNodes || prev.totalNodes || API_FALLBACK_TOTAL_NODES,
      }))

      const totalSlots = Math.max(
        gatewayStatus.totalNodes || API_FALLBACK_TOTAL_NODES,
        rawData.length || 0,
        1
      )

      if (rawData.length === 0) {
        setGatewayData(createPlaceholderNodes(totalSlots))
        return
      }

      const nodes: GatewayNode[] = Array.from({ length: totalSlots }, (_, index) => {
        const reading = rawData[index]

        if (!reading) {
          return {
            id: index + 1,
            name: `โหนด ${index + 1}`,
            battery: null,
          }
        }

        const batteryPercent =
          reading.battery !== null && reading.battery !== undefined
            ? Math.min(100, Math.max(0, Math.round(((reading.battery - 3.6) / 0.6) * 100)))
            : null

        return {
          id: index + 1,
          name: reading.name || `โหนด ${index + 1}`,
          battery: batteryPercent,
          online: reading.status === "online",
          rssi: reading.rssi,
        }
      })

      setGatewayData(nodes)
    } catch (error) {
      console.error("[Dashboard] Failed to fetch gateway data:", error)
      setGatewayData(createPlaceholderNodes(gatewayStatus.totalNodes || API_FALLBACK_TOTAL_NODES))
    }
  }, [calculateAverages, gatewayStatus.totalNodes])

  useEffect(() => {
    if (demo) return
    if (selectedRange === "5m") {
      setHistoryData([])
      setHistoryLoading(false)
      setHistoryError(null)
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    let request: AbortController
    setHistoryLoading(true)
    setHistoryData([])
    setHistoryError(null)

    async function refreshHistory() {
      request = new AbortController()
      const timeout = setTimeout(() => request.abort(), 8000)
      try {
        const response = await fetch(`${API_URL}/api/gateway/history?range=${selectedRange}`, {
          cache: "no-store", signal: request.signal,
        })
        if (!response.ok) throw new Error(String(response.status))
        const { data } = await response.json()
        if (!Array.isArray(data)) throw new Error("Invalid history")
        if (cancelled) return
        setHistoryData(data)
        setHistoryError(null)
      } catch {
        if (!cancelled) setHistoryError("โหลดไม่สำเร็จ กำลังลองใหม่")
      } finally {
        clearTimeout(timeout)
        if (!cancelled) {
          setHistoryLoading(false)
          timer = setTimeout(refreshHistory, 5000)
        }
      }
    }

    refreshHistory()
    return () => {
      cancelled = true
      clearTimeout(timer)
      request.abort()
    }
  }, [demo, selectedRange])

  useEffect(() => {
    if (demo) {
      const refresh = () => {
        const { latest, devices, history } = demoSnapshot(Date.now(), selectedRange)
        const counts = { activeNodes: devices.length, totalNodes: devices.length }
        setDemoDevices(devices)
        setStats({ ...latest, ...counts })
        setGatewayStatus({
          ...counts, wifiStatus: "Connected", wifiQuality: "Excellent",
          rssi: -46, uptime: "3d 4h", lastUpdate: latest.timestamp,
        })
        setGatewayData(devices.map(({ name, battery, rssi, status }, i) => ({ id: i + 1, name, battery, rssi, online: status === "online" })))
        setHistoryData(history)
      }
      refresh()
      const timer = setInterval(refresh, 5000)
      return () => clearInterval(timer)
    }
    fetchGatewayData()
    fetchGatewayStatus()

    const interval = setInterval(() => {
      fetchGatewayData()
      fetchGatewayStatus()
    }, 5000)

    return () => clearInterval(interval)
  }, [demo, fetchGatewayData, fetchGatewayStatus, selectedRange])

  const filteredLocalHistory = useMemo(() => {
    const now = Date.now()
    const rangeMs = getTimeRangeMs(selectedRange)

    return localLiveHistory
      .filter((item) => now - new Date(item.timestamp).getTime() <= rangeMs)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
  }, [localLiveHistory, selectedRange])

  const activeHistory =
    !demo && selectedRange === "5m" ? filteredLocalHistory : historyData.length > 0 ? historyData : filteredLocalHistory

  const isSystemConnected = useMemo(() => {
    const wifiText = `${gatewayStatus.wifiStatus} ${gatewayStatus.wifiQuality}`.toLowerCase()
    const hasActiveNode = gatewayStatus.activeNodes > 0 || stats.activeNodes > 0
    const hasLiveHistory = activeHistory.some((item) =>
      [item.temperature, item.humidity, item.light, item.soil].some(
        (value) => value !== null && value !== undefined
      )
    )
    const looksDisconnected =
      wifiText.includes("disconnected") ||
      wifiText.includes("unknown") ||
      wifiText.includes("offline")

    return hasActiveNode || (hasLiveHistory && !looksDisconnected)
  }, [gatewayStatus.wifiStatus, gatewayStatus.wifiQuality, gatewayStatus.activeNodes, stats.activeNodes, activeHistory])

  const alerts: string[] = []

  if (isSystemConnected) {
    gatewayData.forEach((node) => {
      if (node.battery !== null && node.battery < 30) {
        alerts.push(`${node.name} แบตเตอรี่ต่ำ (${node.battery}%)`)
      }
    })
  }

  const chartData = useMemo(() => {
    return activeHistory.map((item) => ({
      time: formatHistoryTime(item.timestamp, selectedRange, language),
      fullTime: item.timestamp,
      temperature: item.temperature,
      humidity: item.humidity,
      light: item.light,
      soil: item.soil,
      node: item.node,
    }))
  }, [activeHistory, selectedRange, language])

  const liveDot = ({ index, cx, cy, stroke }: { index?: number; cx?: number; cy?: number; stroke?: string }) =>
    index === chartData.length - 1 && cx != null && cy != null
      ? <circle key="latest" cx={cx} cy={cy} r={4} fill={stroke} stroke="white" strokeWidth={1.5} />
      : <g key={index} />

  const latestRows = useMemo(() => {
    return [...activeHistory]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
  }, [activeHistory])

  const sensorCards: Array<{
    title: string
    value: number
    unit: string
    icon: typeof Thermometer
    metric: MetricKey
  }> = [
    {
      title: getMetricLabel("temperature", language),
      value: stats.temperature,
      unit: "°C",
      icon: Thermometer,
      metric: "temperature",
    },
    {
      title: getMetricLabel("humidity", language),
      value: stats.humidity,
      unit: "%",
      icon: Droplets,
      metric: "humidity",
    },
    {
      title: getMetricLabel("light", language),
      value: stats.light,
      unit: "%",
      icon: Sun,
      metric: "light",
    },
    {
      title: getMetricLabel("soil", language),
      value: stats.soil,
      unit: "%",
      icon: Leaf,
      metric: "soil",
    },
  ]

  const showMetric = (metric: MetricKey) => {
    setSelectedMetric(metric)
    setAnalyticsMode("single")
    setAnalyticsPanel("chart")
    document.getElementById("trends")?.scrollIntoView({ block: "nearest" })
  }

  return (
    <div id="overview" className="space-y-4 text-slate-900 sm:space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold sm:text-3xl">ภาพรวมเซ็นเซอร์</h1>
            {demo && <span title="ข้อมูลจำลอง อัปเดตทุก 5 วินาที" className="rounded-full bg-sky-100 px-3 py-1 text-sm font-medium text-sky-800">ข้อมูลเดโม</span>}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            ค่าเฉลี่ยจากเซ็นเซอร์ที่ออนไลน์
            {isSystemConnected && <span className="inline-block"> · อัปเดต {new Date(gatewayStatus.lastUpdate).toLocaleTimeString("th-TH")} น.</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-2 font-medium">
            <span className={`size-2.5 rounded-full ${isSystemConnected ? "bg-emerald-500" : "bg-slate-400"}`} />
            ออนไลน์ {gatewayStatus.activeNodes}/{gatewayStatus.totalNodes} จุด
          </span>
          <span className="text-slate-600">Wi-Fi {isSystemConnected ? (gatewayStatus.wifiQuality === "Excellent" ? "ดีมาก" : gatewayStatus.wifiQuality) : "ไม่ได้เชื่อมต่อ"}</span>
          {isSystemConnected && alerts.length === 0 && <span className="inline-flex items-center gap-1.5 text-emerald-700"><CheckCircle2 size={16} />ไม่มีการแจ้งเตือน</span>}
        </div>
      </header>
      {alerts.length > 0 && (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
          <Bell size={20} /><ul>{alerts.map(alert => <li key={alert}>{alert}</li>)}</ul>
        </div>
      )}
      <section aria-label="ค่าล่าสุด" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {sensorCards.map(({ metric, title, value, unit, icon: Icon }) => {
          const theme = metricColors[metric]
          const summary = getMetricSummary(activeHistory, metric)
          const selected = analyticsPanel === "chart" && analyticsMode === "single" && selectedMetric === metric
          return (
            <button key={metric} type="button" onClick={() => showMetric(metric)}
              aria-pressed={selected} aria-controls="trends" title={`ดูกราฟ${title}`}
              className="rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-600 sm:p-5"
              style={selected ? { borderColor: theme.line, boxShadow: '0 0 0 1px ' + theme.line } : undefined}>
              <span className="flex items-center gap-2 text-sm font-medium text-slate-700 max-[360px]:flex-col max-[360px]:items-start sm:text-base">
                <span className={`rounded-lg bg-gradient-to-br p-1.5 ${theme.soft} ${theme.text}`}><Icon size={18} /></span>
                {title}
              </span>
              <span className="my-2 block text-3xl font-semibold tabular-nums sm:text-4xl">
                {isSystemConnected ? value.toFixed(1) : "—"} <span className="text-lg font-normal text-slate-500">{unit}</span>
              </span>
              <span className="block text-xs text-slate-600 sm:text-sm" title="ค่าต่ำสุดถึงสูงสุดในช่วงที่เลือก">
                {summary.count ? <>{timeRangeLabels[selectedRange]} <span className="inline-block whitespace-nowrap">· {summary.min.toFixed(1)}–{summary.max.toFixed(1)} {unit}</span></> : "รอข้อมูลย้อนหลัง"}
              </span>
            </button>
          )
        })}
      </section>
      <section id="trends" className="grid scroll-mt-20 gap-4 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-8">
              <SectionCard className="p-3 h-[510px] sm:p-4 sm:h-[420px]">
                <div className="flex h-full min-h-0 flex-col">
                  <div className="mb-4 flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                        <BarChart3 className="h-5 w-5" />
                      </div>
                      <div>

                        <h2 className="text-[18px] font-semibold tracking-tight text-slate-950 sm:text-[20px]">
                          {selectedRange === "5m" ? "ข้อมูลสด 5 นาที" : t.analyticsTitle}
                        </h2>
                        <p className="text-xs text-slate-600">
                          {historyError || (latestRows.length > 0 && (
                            <>{!demo && !historyData.length ? "ข้อมูลในหน้านี้" : "ล่าสุด"} {formatThaiDateTime(latestRows[0].timestamp, language)}</>
                          ))}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <select aria-label="ข้อมูลที่แสดง" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
                          value={analyticsPanel === "log" ? "log" : analyticsMode === "combined" ? "combined" : selectedMetric}
                          onChange={({target: {value}}) => {
                            if (value === "log") setAnalyticsPanel("log")
                            else if (value === "combined") { setAnalyticsPanel("chart"); setAnalyticsMode("combined") }
                            else showMetric(value as MetricKey)
                          }}>
                          <option value="combined">กราฟรวม</option>
                          {sensorCards.map(card => <option key={card.metric} value={card.metric}>{card.title} ({card.unit})</option>)}
                          <option value="log">ตารางข้อมูล</option>
                        </select>
                      </div>
                      <div className="flex w-full rounded-xl bg-slate-100 p-1 sm:w-auto">
                        {(["5m", "1h", "24h", "7d"] as TimeRangeKey[]).map(range => (
                          <button key={range} onClick={() => setSelectedRange(range)} aria-pressed={range === selectedRange}
                            className={`flex-1 whitespace-nowrap rounded-lg px-1 py-2 text-xs font-medium sm:flex-none sm:px-3 sm:text-sm ${range === selectedRange ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-blue-700"}`}>
                            {timeRangeLabels[range]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-x-auto">
                    {historyLoading ? (
                      <div className="flex h-full items-center justify-center text-slate-500">
                        {t.loadingHistory}
                      </div>
                    ) : chartData.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center px-6 text-center text-slate-500">
                        <History className="mb-3 h-10 w-10 text-slate-300" />
                        <p className="font-medium text-slate-700">{t.noHistory}</p>
                        <p className="mt-1 text-sm">{t.waitForData}</p>
                      </div>
                    ) : analyticsPanel === "log" ? (
                      <div className="h-full min-w-[540px] overflow-hidden rounded-xl bg-slate-50">
                        <div className="grid grid-cols-6 gap-2 bg-slate-100/80 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          <div className="col-span-2">{t.logTimestamp}</div>
                          <div>{getMetricShortLabel("temperature", language)}</div>
                          <div>{getMetricShortLabel("humidity", language)}</div>
                          <div>{getMetricShortLabel("light", language)}</div>
                          <div>{getMetricShortLabel("soil", language)}</div>
                        </div>

                        <div key={selectedRange} className="h-[calc(100%-44px)] overflow-auto divide-y divide-slate-100">
                          {latestRows.length === 0 ? (
                            <div className="px-4 py-8 text-center text-sm text-slate-500">
                              {t.noHistory}
                            </div>
                          ) : (
                            latestRows.map((row, index) => (
                              <div
                                key={index}
                                className="grid grid-cols-6 gap-2 px-4 py-3 text-[12px] text-slate-700 transition-colors hover:bg-white/70"
                              >
                                <div className="col-span-2">
                                  {formatThaiDateTime(row.timestamp, language)}
                                </div>
                                <div>{row.temperature !== null ? `${row.temperature.toFixed(1)}°` : "-"}</div>
                                <div>{row.humidity !== null ? `${row.humidity.toFixed(1)}%` : "-"}</div>
                                <div>{row.light !== null ? `${row.light.toFixed(1)}%` : "-"}</div>
                                <div>{row.soil !== null ? `${row.soil.toFixed(1)}%` : "-"}</div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ) : analyticsMode === "combined" ? (
                      <ResponsiveContainer key={selectedRange} width="100%" height="100%">
                        <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -4, bottom: 0 }}>
                          <CartesianGrid stroke="#d7e2ee" strokeDasharray="4 4" vertical={false} />
                          <XAxis
                            dataKey="time"
                            tickLine={false}
                            axisLine={false}
                            minTickGap={24}
                            tick={{ fill: "#475569", fontSize: 12 }}
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: "#475569", fontSize: 12 }}
                            width={42}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: 18,
                              border: "1px solid rgba(226,232,240,0.85)",
                              boxShadow: "0 20px 45px rgba(15,23,42,0.08)",
                              backgroundColor: "rgba(255,255,255,0.96)",
                            }}
                            formatter={(value: number | string | null, name: string) => {
                              if (value === null || value === undefined) return ["-", name]
                              return [String(value) + (name === t.metricTemperature ? " °C" : "%"), name]
                            }}
                            labelFormatter={(label, payload) => {
                              const raw = payload?.[0]?.payload?.fullTime
                              return raw ? formatThaiDateTime(raw, language) : String(label)
                            }}
                          />

                          <Line isAnimationActive={false}
                            type="monotone"
                            dataKey="temperature"
                            name={getMetricLabel("temperature", language)}
                            stroke={metricColors.temperature.line}
                            strokeWidth={2.5}
                            dot={selectedRange === "5m" ? liveDot : chartData.length === 1}
                            activeDot={{ r: 5 }}
                          />
                          <Line isAnimationActive={false}
                            type="monotone"
                            dataKey="humidity"
                            name={getMetricLabel("humidity", language)}
                            stroke={metricColors.humidity.line}
                            strokeWidth={2.5}
                            dot={selectedRange === "5m" ? liveDot : chartData.length === 1}
                            activeDot={{ r: 5 }}
                          />
                          <Line isAnimationActive={false}
                            type="monotone"
                            dataKey="light"
                            name={getMetricLabel("light", language)}
                            stroke={metricColors.light.line}
                            strokeWidth={2.5}
                            dot={selectedRange === "5m" ? liveDot : chartData.length === 1}
                            activeDot={{ r: 5 }}
                          />
                          <Line isAnimationActive={false}
                            type="monotone"
                            dataKey="soil"
                            name={getMetricLabel("soil", language)}
                            stroke={metricColors.soil.line}
                            strokeWidth={2.5}
                            dot={selectedRange === "5m" ? liveDot : chartData.length === 1}
                            activeDot={{ r: 5 }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer key={selectedRange} width="100%" height="100%">
                        <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -4, bottom: 0 }}>
                          <defs>
                            <linearGradient id="singleMetricFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={metricColors[selectedMetric].line} stopOpacity={0.22} />
                              <stop offset="70%" stopColor={metricColors[selectedMetric].line} stopOpacity={0.08} />
                              <stop offset="100%" stopColor={metricColors[selectedMetric].line} stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke="#d7e2ee" strokeDasharray="4 4" vertical={false} />
                          <XAxis
                            dataKey="time"
                            tickLine={false}
                            axisLine={false}
                            minTickGap={24}
                            tick={{ fill: "#475569", fontSize: 12 }}
                          />
                          <YAxis
                            domain={([min, max]: [number, number]) => [
                              Math.floor(min * 2 - 1) / 2, Math.ceil(max * 2 + 1) / 2
                            ]}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: "#475569", fontSize: 12 }}
                            width={42}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: 18,
                              border: "1px solid rgba(226,232,240,0.85)",
                              boxShadow: "0 20px 45px rgba(15,23,42,0.08)",
                              backgroundColor: "rgba(255,255,255,0.96)",
                            }}
                            formatter={(value: number | string | null) => {
                              if (value === null || value === undefined) {
                                return ["-", getMetricLabel(selectedMetric, language)]
                              }
                              return [
                                `${value} ${metricUnits[selectedMetric]}`,
                                getMetricLabel(selectedMetric, language),
                              ]
                            }}
                            labelFormatter={(label, payload) => {
                              const raw = payload?.[0]?.payload?.fullTime
                              return raw ? formatThaiDateTime(raw, language) : String(label)
                            }}
                          />
                          <Area isAnimationActive={false} type="monotone" dataKey={selectedMetric} stroke="none" fill="url(#singleMetricFill)" />
                          <Line isAnimationActive={false}
                            type="monotone"
                            dataKey={selectedMetric}
                            stroke={metricColors[selectedMetric].line}
                            strokeWidth={3}
                            dot={selectedRange === "5m" ? liveDot : chartData.length === 1}
                            activeDot={{
                              r: 6,
                              stroke: metricColors[selectedMetric].line,
                              strokeWidth: 2,
                              fill: "#fff",
                            }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">


                    {analyticsMode === "combined" && analyticsPanel === "chart" && chartData.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:gap-4">
                        {(["temperature", "humidity", "light", "soil"] as MetricKey[]).map((metric) => (
                          <div key={metric} className="inline-flex items-center gap-2 text-slate-600">
                            <span className={`h-2.5 w-2.5 rounded-full ${metricColors[metric].legendDot}`} />
                            {getMetricLabel(metric, language)} ({metricUnits[metric]})
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </SectionCard>
            </div>

            <div className="min-w-0 xl:col-span-4">
              <SectionCard className="p-4 xl:h-[420px]">
                <div className="flex h-full flex-col">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                      <Battery className="h-5 w-5" />
                    </div>
                    <div>

                      <h2 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.batteryTitle}
                      </h2>
                    </div>
                  </div>

                  <div className="grid min-h-0 gap-1 overflow-y-auto sm:grid-cols-2 xl:grid-cols-1">
                    {gatewayData.map((node) => {
                      const tone = getBatteryTone(node.battery, language)

                      return (
                        <div
                          key={node.id}
                          className="px-1 py-2"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-medium text-slate-800">{node.name}</p>
                            <span className={`text-sm font-medium ${tone.text}`}>{tone.valueLabel}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className={`relative h-3 flex-1 overflow-hidden rounded-full ${tone.trackClass}`}>
                              <div
                                className={`h-full rounded-full bg-gradient-to-r ${tone.fillClass} transition-all duration-700`}
                                style={{ width: `${tone.percentWidth}%` }}
                              />
                            </div>
                            <div className="h-2 w-1 rounded-r-sm bg-slate-300" />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </SectionCard>
            </div>
          </section>
          <section className="grid gap-3 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-7">
              <div className="h-[420px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex h-full flex-col p-4">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                      <Layers3 className="h-5 w-5" />
                    </div>
                    <div>

                      <h2 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.topologyTitle}
                      </h2>
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-hidden rounded-[22px]">
                    <NetworkTopology nodes={gatewayData} />
                  </div>
                </div>
              </div>
            </div>

            <div className="min-w-0 xl:col-span-5">
              <SectionCard className="p-4 h-[420px]">
                <div className="flex h-full flex-col">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                      <MapPinned className="h-5 w-5" />
                    </div>
                    <div>

                      <h2 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.mapTitle}
                      </h2>
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-hidden rounded-[20px]">
                    <div className="h-full w-full [&>*]:h-full [&>*]:w-full">
                      <DashboardMap demoDevices={demo ? demoDevices : undefined} />
                    </div>
                  </div>
                </div>
              </SectionCard>
            </div>
          </section>

    </div>
  )
}
