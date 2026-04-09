"use client"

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
  ShieldAlert,
  Sparkles,
  LineChart,
  Layers3,
  List,
  CircleOff,
} from "lucide-react"
import {
  ResponsiveContainer,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Area,
  AreaChart,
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
  battery: number | null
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
type TimeRangeKey = "1h" | "24h" | "7d"
type LanguageKey = "th" | "en"
type AnalyticsMode = "combined" | "single"
type AnalyticsPanel = "chart" | "log"

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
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
    mapTitle: "ตำแหน่งอุปกรณ์ภายในระบบ",
    analyticsOverview: "ภาพรวมการวิเคราะห์",
    analyticsTitle: "กราฟแนวโน้มข้อมูลย้อนหลัง",
    chartCombined: "กราฟรวม",
    chartSingle: "กราฟแยก",
    logView: "บันทึกข้อมูล",
    source: "แหล่งข้อมูล",
    historyApi: "API ย้อนหลัง",
    liveSession: "Live Session",
    noHistory: "ยังไม่มีข้อมูลย้อนหลังสำหรับการแสดงผล",
    waitForData: "ลองรอให้ระบบเก็บข้อมูลสดเพิ่ม หรือเชื่อม endpoint ข้อมูลย้อนหลังจาก backend",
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
    batteryTitle: "แบตเตอรี่โหนด",
    batteryNoData: "ไม่มีข้อมูล",
    batteryVeryGood: "ดีมาก",
    batteryModerate: "ปานกลาง",
    batteryWeak: "ต่ำ",
    batteryDanger: "วิกฤต",
    disconnected: "ยังไม่เชื่อมต่อ",
    awaitingConnection: "รอการเชื่อมต่ออุปกรณ์",
    noAlertWhenOffline: "ยังไม่แสดงการแจ้งเตือน เพราะระบบยังไม่เชื่อมต่อ",
    topologyTitle: "Dynamic Network Topology",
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
    topologyTitle: "Dynamic Network Topology",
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

const metricIcons: Record<MetricKey, typeof Thermometer> = {
  temperature: Thermometer,
  humidity: Droplets,
  light: Sun,
  soil: Leaf,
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
  })
}

function formatHistoryTime(value: string, range: TimeRangeKey, language: LanguageKey = "th") {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"
  const locale = language === "th" ? "th-TH" : "en-US"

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
      percentWidth: Math.max(8, battery),
      fillClass: "from-emerald-400 via-emerald-500 to-green-600",
      trackClass: "bg-slate-200/95",
    }
  }

  if (battery >= 50) {
    return {
      text: "text-amber-700",
      statusLabel: t.batteryModerate,
      valueLabel: `${battery}%`,
      percentWidth: Math.max(8, battery),
      fillClass: "from-amber-300 via-amber-400 to-orange-500",
      trackClass: "bg-slate-200/95",
    }
  }

  if (battery >= 20) {
    return {
      text: "text-orange-700",
      statusLabel: t.batteryWeak,
      valueLabel: `${battery}%`,
      percentWidth: Math.max(8, battery),
      fillClass: "from-orange-400 via-orange-500 to-red-500",
      trackClass: "bg-slate-200/95",
    }
  }

  return {
    text: "text-rose-700",
    statusLabel: t.batteryDanger,
    valueLabel: `${battery}%`,
    percentWidth: Math.max(8, battery),
    fillClass: "from-rose-400 via-red-500 to-rose-600",
    trackClass: "bg-slate-200/95",
  }
}

function getAlertStyle(alert: string, language: LanguageKey) {
  const text = alert.toLowerCase()
  const t = translations[language]

  if (
    text.includes("แบตเตอรี่ต่ำ") ||
    text.includes("offline") ||
    text.includes("ขาดการเชื่อมต่อ") ||
    text.includes("battery low")
  ) {
    return {
      wrap: "border-red-200/80 bg-[linear-gradient(135deg,rgba(254,242,242,0.88)_0%,rgba(255,255,255,0.95)_100%)]",
      dot: "bg-red-500",
      badge: "bg-red-100 text-red-700 border-red-200",
      iconWrap: "bg-red-500/12 text-red-600",
      level: t.critical,
      title: t.needAction,
    }
  }

  return {
    wrap: "border-amber-200/80 bg-[linear-gradient(135deg,rgba(255,251,235,0.88)_0%,rgba(255,255,255,0.95)_100%)]",
    dot: "bg-amber-500",
    badge: "bg-amber-100 text-amber-700 border-amber-200",
    iconWrap: "bg-amber-500/12 text-amber-600",
    level: t.warning,
    title: t.shouldCheck,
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
      className={`overflow-hidden rounded-[28px] border border-white/40 bg-[linear-gradient(180deg,rgba(255,255,255,0.82)_0%,rgba(246,249,253,0.92)_100%)] shadow-[0_22px_55px_rgba(15,23,42,0.10)] backdrop-blur-2xl ${className}`}
    >
      {children}
    </section>
  )
}

function TopMiniStatusCard({
  label,
  value,
  valueClassName = "text-slate-900",
}: {
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <div className="rounded-2xl border border-white/60 bg-white/60 px-3 py-2 shadow-[0_8px_20px_rgba(15,23,42,0.04)] backdrop-blur-xl">
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">
        {label}
      </p>
      <p className={`mt-1 text-[14px] font-semibold ${valueClassName}`}>
        {value}
      </p>
    </div>
  )
}

export default function DashboardPage() {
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
  const [selectedRange, setSelectedRange] = useState<TimeRangeKey>("24h")
  const [historyData, setHistoryData] = useState<HistoryPoint[]>([])
  const [localLiveHistory, setLocalLiveHistory] = useState<HistoryPoint[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historySource, setHistorySource] = useState<"api" | "local">("local")
  const [analyticsMode, setAnalyticsMode] = useState<AnalyticsMode>("combined")
  const [analyticsPanel, setAnalyticsPanel] = useState<AnalyticsPanel>("chart")

  const t = translations[language]

  const timeRangeLabels: Record<TimeRangeKey, string> = {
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
        }
      })

      setGatewayData(nodes)
    } catch (error) {
      console.error("[Dashboard] Failed to fetch gateway data:", error)
      setGatewayData(createPlaceholderNodes(gatewayStatus.totalNodes || API_FALLBACK_TOTAL_NODES))
    }
  }, [calculateAverages, gatewayStatus.totalNodes])

  const fetchHistoryData = useCallback(async (range: TimeRangeKey) => {
    setHistoryLoading(true)
    setHistoryError(null)

    const candidateEndpoints = [
      `${API_URL}/api/gateway/history?range=${range}`,
      `${API_URL}/api/history?range=${range}`,
      `${API_URL}/api/gateway/readings/history?range=${range}`,
    ]

    try {
      let payload: any = null
      let success = false

      for (const endpoint of candidateEndpoints) {
        try {
          const response = await fetch(endpoint, { cache: "no-store" })
          if (!response.ok) continue

          const result = await response.json()
          const list = Array.isArray(result?.data)
            ? result.data
            : Array.isArray(result)
            ? result
            : []

          if (list.length > 0) {
            payload = result
            success = true
            break
          }
        } catch {
          // continue
        }
      }

      if (!success || !payload) {
        setHistorySource("local")
        setHistoryData([])
        return
      }

      const history: HistoryPoint[] = (Array.isArray(payload?.data) ? payload.data : [])
        .map((item: any) => ({
          timestamp: item.timestamp || item.createdAt || new Date().toISOString(),
          temperature: item.temperature ?? null,
          humidity: item.humidity ?? null,
          light: item.light ?? null,
          soil: item.soil ?? null,
          node: item.node || item.name || item.deviceId || undefined,
        }))
        .sort(
          (a: HistoryPoint, b: HistoryPoint) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        )

      setHistoryData(history)
      setHistorySource("api")
    } catch (error) {
      console.error("[Dashboard] Failed to fetch history data:", error)
      setHistoryError("ไม่สามารถดึงข้อมูลย้อนหลังจาก API ได้")
      setHistorySource("local")
      setHistoryData([])
    } finally {
      setHistoryLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchGatewayData()
    fetchGatewayStatus()
    fetchHistoryData(selectedRange)

    const interval = setInterval(() => {
      fetchGatewayData()
      fetchGatewayStatus()
      fetchHistoryData(selectedRange)
    }, 5000)

    return () => clearInterval(interval)
  }, [fetchGatewayData, fetchGatewayStatus, fetchHistoryData, selectedRange])

  useEffect(() => {
    const snapshot: HistoryPoint = {
      timestamp: gatewayStatus.lastUpdate || new Date().toISOString(),
      temperature: Number.isFinite(stats.temperature) ? stats.temperature : null,
      humidity: Number.isFinite(stats.humidity) ? stats.humidity : null,
      light: Number.isFinite(stats.light) ? stats.light : null,
      soil: Number.isFinite(stats.soil) ? stats.soil : null,
    }

    setLocalLiveHistory((prev) => {
      const merged = [...prev, snapshot]
      const maxAge = getTimeRangeMs("7d")
      const now = Date.now()

      return merged.filter((item) => now - new Date(item.timestamp).getTime() <= maxAge)
    })
  }, [stats.temperature, stats.humidity, stats.light, stats.soil, gatewayStatus.lastUpdate])

  const filteredLocalHistory = useMemo(() => {
    const now = Date.now()
    const rangeMs = getTimeRangeMs(selectedRange)

    return localLiveHistory
      .filter((item) => now - new Date(item.timestamp).getTime() <= rangeMs)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
  }, [localLiveHistory, selectedRange])

  const activeHistory =
    historySource === "api" && historyData.length > 0 ? historyData : filteredLocalHistory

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

  const metricSummary = useMemo(
    () => getMetricSummary(activeHistory, selectedMetric),
    [activeHistory, selectedMetric]
  )

  const latestRows = useMemo(() => {
    return [...activeHistory]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10)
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

  const SelectedMetricIcon = metricIcons[selectedMetric]

  const miniTopCards = [
    {
      label: t.activeNodesMini,
      value: `${gatewayStatus.activeNodes}/${gatewayStatus.totalNodes}`,
      valueClassName: isSystemConnected ? "text-emerald-700" : "text-slate-600",
    },
    {
      label: t.networkStatusMini,
      value: isSystemConnected ? gatewayStatus.wifiStatus : t.disconnected,
      valueClassName: isSystemConnected ? "text-slate-900" : "text-slate-500",
    },
    {
      label: t.wifiQualityMini,
      value: isSystemConnected ? gatewayStatus.wifiQuality : t.notAvailable,
      valueClassName: isSystemConnected ? "text-slate-900" : "text-slate-500",
    },
    {
      label: t.sourceMini,
      value: historySource === "api" ? t.historyApi : t.liveSession,
      valueClassName: "text-slate-900",
    },
  ]

  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.18),transparent_22%),radial-gradient(circle_at_top_right,rgba(167,139,250,0.16),transparent_24%),radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.12),transparent_20%),linear-gradient(180deg,#e8f1fb_0%,#edf3fb_22%,#ecf2f8_55%,#e6edf6_100%)] text-slate-900 [font-family:-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',Inter,'Segoe_UI',sans-serif]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-[-120px] top-[-80px] h-[360px] w-[360px] rounded-full bg-sky-300/16 blur-3xl" />
        <div className="absolute right-[-80px] top-[80px] h-[330px] w-[330px] rounded-full bg-fuchsia-300/14 blur-3xl" />
        <div className="absolute bottom-[-100px] left-[25%] h-[360px] w-[360px] rounded-full bg-emerald-300/12 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-[1500px] px-3 py-3 sm:px-4 sm:py-4 lg:px-5 lg:py-5">
        <div className="space-y-3 lg:space-y-4">
          <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {miniTopCards.map((card) => (
              <TopMiniStatusCard
                key={card.label}
                label={card.label}
                value={card.value}
                valueClassName={card.valueClassName}
              />
            ))}
          </section>

          <section className="grid gap-3 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <div className="grid gap-3 sm:grid-cols-2">
                {sensorCards.map((card) => {
                  const Icon = card.icon
                  const theme = metricColors[card.metric]

                  return (
                    <div
                      key={card.title}
                      className={`relative overflow-hidden rounded-[24px] border border-white/45 bg-gradient-to-br ${theme.soft} p-4 shadow-[0_18px_42px_rgba(15,23,42,0.08)] backdrop-blur-2xl`}
                    >
                      <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${theme.lineBg}`} />
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-[16px] font-semibold text-slate-950">
                            {card.title}
                          </h3>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-2xl text-slate-700">
                          <Icon className="h-4.5 w-4.5" />
                        </div>
                      </div>

                      <div className="mt-5 flex items-end gap-1.5">
                        <span className="text-[34px] font-semibold tracking-[-0.05em] text-slate-950">
                          {isSystemConnected ? card.value.toFixed(1) : "-"}
                        </span>
                        <span className="pb-1 text-[14px] font-medium text-slate-500">
                          {isSystemConnected ? card.unit : ""}
                        </span>
                      </div>

                      <div className="mt-4 rounded-[16px] border border-white/60 bg-white/70 px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-400">{t.average}</span>
                          <span className="text-[14px] font-semibold text-slate-900">
                            {isSystemConnected ? `${card.value.toFixed(1)}${card.unit}` : "-"}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="xl:col-span-5">
              <SectionCard className="p-4 h-full">
                <div className="flex h-full min-h-[240px] flex-col">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                      <Bell className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
                        {t.alertCenter}
                      </p>
                      <h3 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.alertTitle}
                      </h3>
                    </div>
                  </div>

                  {!isSystemConnected ? (
                    <div className="mt-3 flex flex-1 flex-col items-center justify-center rounded-[20px] bg-[linear-gradient(135deg,rgba(248,250,252,0.96)_0%,rgba(255,255,255,0.95)_100%)] p-5 text-center ring-1 ring-slate-200/80">
                      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                        <CircleOff className="h-6 w-6" />
                      </div>
                      <p className="text-[16px] font-semibold text-slate-950">{t.awaitingConnection}</p>
                      <p className="mt-1 text-[13px] text-slate-500">{t.noAlertWhenOffline}</p>
                    </div>
                  ) : alerts.length === 0 ? (
                    <div className="mt-3 flex flex-1 flex-col items-center justify-center rounded-[20px] bg-[linear-gradient(135deg,rgba(236,253,245,0.88)_0%,rgba(255,255,255,0.95)_100%)] p-5 text-center ring-1 ring-emerald-100/80">
                      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600">
                        <CheckCircle2 className="h-6 w-6" />
                      </div>
                      <p className="text-[16px] font-semibold text-slate-950">{t.allNormal}</p>
                      <p className="mt-1 text-[13px] text-slate-500">{t.noAlert}</p>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-1 flex-col gap-2">
                      {alerts.slice(0, 4).map((alert, i) => {
                        const alertStyle = getAlertStyle(alert, language)
                        return (
                          <div
                            key={i}
                            className={`rounded-[18px] border px-3 py-3 shadow-[0_8px_22px_rgba(15,23,42,0.03)] ${alertStyle.wrap}`}
                          >
                            <div className="flex items-start gap-3">
                              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${alertStyle.iconWrap}`}>
                                <ShieldAlert className="h-4.5 w-4.5" />
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="mb-1.5 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className={`h-2 w-2 rounded-full ${alertStyle.dot}`} />
                                    <p className="text-[12px] font-semibold text-slate-900">{alertStyle.title}</p>
                                  </div>
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${alertStyle.badge}`}>
                                    {alertStyle.level}
                                  </span>
                                </div>

                                <p className="text-[12px] leading-5 text-slate-700">{alert}</p>
                              </div>
                            </div>
                          </div>
                        )
                      })}

                      {alerts.length > 4 ? (
                        <div className="mt-auto pt-1 text-right">
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
                            <Sparkles className="h-3.5 w-3.5" />+ {alerts.length - 4} {t.additionalItems}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </SectionCard>
            </div>
          </section>

          <section className="grid gap-3 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <div className="h-[420px] overflow-hidden rounded-[28px] border border-white/40 bg-[linear-gradient(180deg,rgba(255,255,255,0.82)_0%,rgba(246,249,253,0.92)_100%)] shadow-[0_22px_55px_rgba(15,23,42,0.10)] backdrop-blur-2xl">
                <div className="flex h-full flex-col p-4">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                      <Layers3 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
                        {t.analyticsOverview}
                      </p>
                      <h2 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.topologyTitle}
                      </h2>
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-hidden rounded-[22px]">
                    <NetworkTopology />
                  </div>
                </div>
              </div>
            </div>

            <div className="xl:col-span-5">
              <SectionCard className="p-4 h-[420px]">
                <div className="flex h-full flex-col">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                      <MapPinned className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
                        {t.deviceMap}
                      </p>
                      <h2 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.mapTitle}
                      </h2>
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-hidden rounded-[20px]">
                    <div className="h-full w-full [&>*]:h-full [&>*]:w-full">
                      <DashboardMap />
                    </div>
                  </div>
                </div>
              </SectionCard>
            </div>
          </section>

          <section className="grid gap-3 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <SectionCard className="p-4 h-[520px]">
                <div className="flex h-full min-h-0 flex-col">
                  <div className="mb-4 flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                        <BarChart3 className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
                          {t.analyticsOverview}
                        </p>
                        <h2 className="text-[18px] font-semibold tracking-tight text-slate-950 sm:text-[20px]">
                          {t.analyticsTitle}
                        </h2>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <div className="inline-flex rounded-2xl border border-white/60 bg-white/70 p-1 shadow-sm">
                        <button
                          onClick={() => {
                            setAnalyticsPanel("chart")
                            setAnalyticsMode("combined")
                          }}
                          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] font-semibold transition ${
                            analyticsPanel === "chart" && analyticsMode === "combined"
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <Layers3 className="h-4 w-4" />
                          {t.chartCombined}
                        </button>

                        <button
                          onClick={() => {
                            setAnalyticsPanel("chart")
                            setAnalyticsMode("single")
                          }}
                          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] font-semibold transition ${
                            analyticsPanel === "chart" && analyticsMode === "single"
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <LineChart className="h-4 w-4" />
                          {t.chartSingle}
                        </button>

                        <button
                          onClick={() => setAnalyticsPanel("log")}
                          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] font-semibold transition ${
                            analyticsPanel === "log"
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <List className="h-4 w-4" />
                          {t.logView}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(["1h", "24h", "7d"] as TimeRangeKey[]).map((range) => (
                          <button
                            key={range}
                            onClick={() => setSelectedRange(range)}
                            className={`rounded-2xl px-3 py-2 text-[12px] font-semibold transition-all ${
                              selectedRange === range
                                ? "bg-slate-900 text-white shadow-sm"
                                : "border border-slate-200/80 bg-white/72 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {timeRangeLabels[range]}
                          </button>
                        ))}
                      </div>
                    </div>

                    {analyticsPanel === "chart" && analyticsMode === "single" ? (
                      <div className="border-b border-slate-100/80 pb-3">
                        <div className="flex flex-wrap gap-2">
                          {(["temperature", "humidity", "light", "soil"] as MetricKey[]).map((metric) => {
                            const Icon = metricIcons[metric]
                            return (
                              <button
                                key={metric}
                                onClick={() => setSelectedMetric(metric)}
                                className={`inline-flex items-center gap-2 rounded-2xl border px-3 py-2 text-[12px] font-semibold transition-all ${
                                  selectedMetric === metric
                                    ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                                    : "border-slate-200/80 bg-white/72 text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                <Icon className="h-4 w-4" />
                                {getMetricLabel(metric, language)}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="h-[49px]" />
                    )}
                  </div>

                  <div className="min-h-0 flex-1 overflow-hidden rounded-[22px] border border-white/60 bg-white/72 shadow-[0_10px_26px_rgba(15,23,42,0.04)]">
                    {historyLoading ? (
                      <div className="flex h-full items-center justify-center text-slate-500">
                        {t.loadingHistory}
                      </div>
                    ) : chartData.length === 0 || !isSystemConnected ? (
                      <div className="flex h-full flex-col items-center justify-center px-6 text-center text-slate-500">
                        <History className="mb-3 h-10 w-10 text-slate-300" />
                        <p className="font-medium text-slate-700">{t.noHistory}</p>
                        <p className="mt-1 text-sm">{t.waitForData}</p>
                        {historyError ? <p className="mt-3 text-xs text-red-500">{historyError}</p> : null}
                      </div>
                    ) : analyticsPanel === "log" ? (
                      <div className="h-full overflow-hidden rounded-[16px] bg-slate-50/80">
                        <div className="grid grid-cols-6 gap-2 bg-slate-100/80 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          <div className="col-span-2">{t.logTimestamp}</div>
                          <div>{getMetricShortLabel("temperature", language)}</div>
                          <div>{getMetricShortLabel("humidity", language)}</div>
                          <div>{getMetricShortLabel("light", language)}</div>
                          <div>{getMetricShortLabel("soil", language)}</div>
                        </div>

                        <div className="h-[calc(100%-44px)] overflow-auto divide-y divide-slate-100">
                          {latestRows.length === 0 ? (
                            <div className="px-4 py-8 text-center text-sm text-slate-500">
                              {t.noHistory}
                            </div>
                          ) : (
                            latestRows.map((row, index) => (
                              <div
                                key={`${row.timestamp}-${index}`}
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
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                          <CartesianGrid stroke="#d7e2ee" strokeDasharray="4 4" vertical={false} />
                          <XAxis
                            dataKey="time"
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: "#7c8ba1", fontSize: 12 }}
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: "#7c8ba1", fontSize: 12 }}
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
                              return [String(value), name]
                            }}
                            labelFormatter={(label, payload) => {
                              const raw = payload?.[0]?.payload?.fullTime
                              return raw ? formatThaiDateTime(raw, language) : String(label)
                            }}
                          />
                          <Legend
                            wrapperStyle={{ fontSize: "12px", paddingTop: "6px" }}
                            formatter={(value) => <span style={{ color: "#475569" }}>{value}</span>}
                          />
                          <Line
                            type="monotone"
                            dataKey="temperature"
                            name={getMetricLabel("temperature", language)}
                            stroke={metricColors.temperature.line}
                            strokeWidth={2.5}
                            dot={false}
                            activeDot={{ r: 5 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="humidity"
                            name={getMetricLabel("humidity", language)}
                            stroke={metricColors.humidity.line}
                            strokeWidth={2.5}
                            dot={false}
                            activeDot={{ r: 5 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="light"
                            name={getMetricLabel("light", language)}
                            stroke={metricColors.light.line}
                            strokeWidth={2.5}
                            dot={false}
                            activeDot={{ r: 5 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="soil"
                            name={getMetricLabel("soil", language)}
                            stroke={metricColors.soil.line}
                            strokeWidth={2.5}
                            dot={false}
                            activeDot={{ r: 5 }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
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
                            tick={{ fill: "#7c8ba1", fontSize: 12 }}
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: "#7c8ba1", fontSize: 12 }}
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
                          <Area type="monotone" dataKey={selectedMetric} stroke="none" fill="url(#singleMetricFill)" />
                          <Line
                            type="monotone"
                            dataKey={selectedMetric}
                            stroke={metricColors[selectedMetric].line}
                            strokeWidth={3}
                            dot={false}
                            activeDot={{
                              r: 6,
                              stroke: metricColors[selectedMetric].line,
                              strokeWidth: 2,
                              fill: "#fff",
                            }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px]">
                    <span className="text-slate-500">
                      {t.source}:{" "}
                      <span className="font-semibold text-slate-700">
                        {historySource === "api" ? t.historyApi : t.liveSession}
                      </span>
                    </span>

                    {analyticsMode === "combined" && analyticsPanel === "chart" && isSystemConnected ? (
                      <div className="flex flex-wrap items-center gap-3">
                        {(["temperature", "humidity", "light", "soil"] as MetricKey[]).map((metric) => (
                          <div key={metric} className="inline-flex items-center gap-2 text-slate-600">
                            <span className={`h-2.5 w-2.5 rounded-full ${metricColors[metric].legendDot}`} />
                            {getMetricLabel(metric, language)}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </SectionCard>
            </div>

            <div className="xl:col-span-4">
              <SectionCard className="p-4 h-[520px]">
                <div className="flex h-full flex-col">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-[0_10px_22px_rgba(15,23,42,0.08)]">
                      <Battery className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
                        {t.batteryTitle}
                      </p>
                      <h2 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.batteryTitle}
                      </h2>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                    {gatewayData.map((node) => {
                      const tone = getBatteryTone(node.battery, language)

                      return (
                        <div
                          key={node.id}
                          className="rounded-[16px] border border-white/65 bg-white/62 px-3 py-3 shadow-[0_8px_22px_rgba(15,23,42,0.03)]"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <p className="truncate text-[12px] font-semibold text-slate-800">{node.name}</p>
                            <span className={`text-[12px] font-semibold ${tone.text}`}>{tone.valueLabel}</span>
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
        </div>
      </div>
    </div>
  )
}