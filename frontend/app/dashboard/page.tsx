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
  History,
  Database,
  MapPinned,
  BarChart3,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  ShieldAlert,
  Sparkles,
  RadioTower,
  Cpu,
  LineChart,
  Layers3,
  List,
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

const translations = {
  th: {
    appTitle: "แดชบอร์ดตรวจวัดสภาพแวดล้อม",
    metricTemperature: "อุณหภูมิ",
    metricHumidity: "ความชื้นในอากาศ",
    metricLight: "ความเข้มแสง",
    metricSoil: "ความชื้นในดิน",
    sensorMetric: "ค่าจากเซนเซอร์",
    average: "ค่าเฉลี่ย",
    latest: "ล่าสุด",
    systemOverview: "ภาพรวมระบบ",
    gatewayAndNodes: "สถานะเกตเวย์และโหนด",
    onlineNodes: "โหนดที่กำลังทำงาน",
    wifiQuality: "คุณภาพ WiFi",
    networkStatus: "สถานะเครือข่าย",
    uptime: "Uptime",
    updatedAt: "อัปเดตล่าสุด",
    deviceMap: "แผนที่อุปกรณ์",
    mapTitle: "ตำแหน่งอุปกรณ์ภายในระบบ",
    analyticsOverview: "ภาพรวมการวิเคราะห์",
    analyticsTitle: "กราฟแนวโน้มข้อมูลย้อนหลัง",
    analyticsDesc: "แสดงข้อมูลย้อนหลังแบบรวมทุกตัว หรือเลือกดูเฉพาะตัวแปรที่ต้องการได้",
    rollingAverage: "ค่าเฉลี่ยย้อนหลัง",
    maxValue: "ค่าสูงสุด",
    minValue: "ค่าต่ำสุด",
    dataPoints: "จำนวนจุดข้อมูล",
    source: "แหล่งข้อมูล",
    historyApi: "API ย้อนหลัง",
    liveSession: "Live Session",
    noHistory: "ยังไม่มีข้อมูลย้อนหลังสำหรับการแสดงผล",
    waitForData: "ลองรอให้ระบบเก็บข้อมูลสดเพิ่ม หรือเชื่อม endpoint ข้อมูลย้อนหลังจาก backend",
    loadingHistory: "กำลังโหลดข้อมูลย้อนหลัง...",
    recentHistory: "ข้อมูลย้อนหลัง",
    chartCombined: "กราฟรวม",
    chartSingle: "กราฟแยก",
    logView: "บันทึกข้อมูล",
    deviceEnergy: "พลังงานอุปกรณ์",
    batteryTitle: "แบตเตอรี่ของโหนด",
    noData: "ไม่มีข้อมูล",
    alertCenter: "ศูนย์แจ้งเตือน",
    alertTitle: "การแจ้งเตือนล่าสุด",
    allNormal: "ทุกระบบปกติ",
    noAlert: "ยังไม่มีการแจ้งเตือนที่ต้องจัดการ",
    needAction: "ต้องดำเนินการ",
    shouldCheck: "ควรตรวจสอบ",
    normalStatus: "สถานะปกติ",
    critical: "วิกฤต",
    warning: "เฝ้าระวัง",
    normal: "ปกติ",
    additionalItems: "รายการเพิ่มเติม",
    oneHour: "1 ชั่วโมง",
    twentyFourHours: "24 ชั่วโมง",
    sevenDays: "7 วัน",
    temperatureShort: "อุณหภูมิ",
    humidityShort: "อากาศ",
    lightShort: "แสง",
    soilShort: "ดิน",
    logTimestamp: "เวลา",
    statusHigh: "สูง",
    statusLow: "ต่ำ",
    statusNormal: "ปกติ",
    batteryVeryGood: "ดีมาก",
    batteryModerate: "ปานกลาง",
    batteryWeak: "ต่ำ",
    batteryDanger: "วิกฤต",
    batteryNoData: "ไม่มีข้อมูล",
    allSystemsOnline: "ออนไลน์",
    graphFor: "กราฟ",
    combinedGraphTitle: "กราฟย้อนหลังรวมทุกตัวแปร",
  },
  en: {
    appTitle: "Environmental Monitoring Dashboard",
    metricTemperature: "Temperature",
    metricHumidity: "Air Humidity",
    metricLight: "Light Intensity",
    metricSoil: "Soil Moisture",
    sensorMetric: "Sensor Metric",
    average: "Average",
    latest: "Latest",
    systemOverview: "System Overview",
    gatewayAndNodes: "Gateway and Node Status",
    onlineNodes: "Active Nodes",
    wifiQuality: "WiFi Quality",
    networkStatus: "Network Status",
    uptime: "Uptime",
    updatedAt: "Last Updated",
    deviceMap: "Device Map",
    mapTitle: "Device Positions in the System",
    analyticsOverview: "Analytics Overview",
    analyticsTitle: "Historical Trend Charts",
    analyticsDesc: "View all metrics together or switch to a focused single-metric chart.",
    rollingAverage: "Rolling Average",
    maxValue: "Maximum",
    minValue: "Minimum",
    dataPoints: "Data Points",
    source: "Source",
    historyApi: "Historical API",
    liveSession: "Live Session",
    noHistory: "No historical data available yet.",
    waitForData: "Wait for more live data or connect a backend history endpoint.",
    loadingHistory: "Loading historical data...",
    recentHistory: "History Data",
    chartCombined: "Combined Chart",
    chartSingle: "Single Chart",
    logView: "Log View",
    deviceEnergy: "Device Energy",
    batteryTitle: "Node Battery Levels",
    noData: "No Data",
    alertCenter: "Alert Center",
    alertTitle: "Latest Alerts",
    allNormal: "All Systems Normal",
    noAlert: "No active alerts at the moment.",
    needAction: "Action Required",
    shouldCheck: "Needs Review",
    normalStatus: "Normal Status",
    critical: "Critical",
    warning: "Warning",
    normal: "Normal",
    additionalItems: "more items",
    oneHour: "1 Hour",
    twentyFourHours: "24 Hours",
    sevenDays: "7 Days",
    temperatureShort: "Temp",
    humidityShort: "Air",
    lightShort: "Light",
    soilShort: "Soil",
    logTimestamp: "Time",
    statusHigh: "High",
    statusLow: "Low",
    statusNormal: "Normal",
    batteryVeryGood: "Excellent",
    batteryModerate: "Medium",
    batteryWeak: "Low",
    batteryDanger: "Critical",
    batteryNoData: "No Data",
    allSystemsOnline: "Online",
    graphFor: "Chart",
    combinedGraphTitle: "Combined Historical Metrics",
  },
} as const

const API_FALLBACK_TOTAL_NODES = 5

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
  }
> = {
  temperature: {
    line: "#ef4444",
    text: "text-rose-600",
    legendDot: "bg-rose-500",
  },
  humidity: {
    line: "#0ea5e9",
    text: "text-sky-600",
    legendDot: "bg-sky-500",
  },
  light: {
    line: "#f59e0b",
    text: "text-amber-600",
    legendDot: "bg-amber-500",
  },
  soil: {
    line: "#10b981",
    text: "text-emerald-600",
    legendDot: "bg-emerald-500",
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
    default:
      return metric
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
    default:
      return metric
  }
}

function getMetricStatus(metric: MetricKey, value: number, language: LanguageKey) {
  const t = translations[language]

  switch (metric) {
    case "temperature":
      if (value > 35) return { label: t.statusHigh, tone: "text-red-700 bg-red-50/90 border-red-200/80" }
      if (value < 20) return { label: t.statusLow, tone: "text-sky-700 bg-sky-50/90 border-sky-200/80" }
      return { label: t.statusNormal, tone: "text-emerald-700 bg-emerald-50/90 border-emerald-200/80" }
    case "humidity":
      if (value > 85) return { label: t.statusHigh, tone: "text-red-700 bg-red-50/90 border-red-200/80" }
      if (value < 40) return { label: t.statusLow, tone: "text-amber-700 bg-amber-50/90 border-amber-200/80" }
      return { label: t.statusNormal, tone: "text-emerald-700 bg-emerald-50/90 border-emerald-200/80" }
    case "light":
      if (value > 90) return { label: t.statusHigh, tone: "text-red-700 bg-red-50/90 border-red-200/80" }
      if (value < 20) return { label: t.statusLow, tone: "text-amber-700 bg-amber-50/90 border-amber-200/80" }
      return { label: t.statusNormal, tone: "text-emerald-700 bg-emerald-50/90 border-emerald-200/80" }
    case "soil":
      if (value > 85) return { label: t.statusHigh, tone: "text-red-700 bg-red-50/90 border-red-200/80" }
      if (value < 30) return { label: t.statusLow, tone: "text-amber-700 bg-amber-50/90 border-amber-200/80" }
      return { label: t.statusNormal, tone: "text-emerald-700 bg-emerald-50/90 border-emerald-200/80" }
    default:
      return { label: t.statusNormal, tone: "text-emerald-700 bg-emerald-50/90 border-emerald-200/80" }
  }
}

function getMetricCardTheme(metric: MetricKey) {
  switch (metric) {
    case "temperature":
      return {
        iconWrap: "bg-gradient-to-br from-rose-500 via-rose-500 to-orange-400 text-white shadow-[0_16px_30px_rgba(244,63,94,0.24)]",
        iconWrapHover: "group-hover:from-rose-600 group-hover:via-rose-600 group-hover:to-orange-500 group-hover:shadow-[0_18px_32px_rgba(244,63,94,0.34)]",
        glow: "from-rose-200/70 via-rose-100/30 to-transparent",
        line: "from-rose-400 via-rose-500 to-orange-400",
        soft: "from-rose-50/88 via-white/92 to-white/80",
      }
    case "humidity":
      return {
        iconWrap: "bg-gradient-to-br from-sky-500 via-cyan-500 to-blue-500 text-white shadow-[0_16px_30px_rgba(14,165,233,0.24)]",
        iconWrapHover: "group-hover:from-sky-600 group-hover:via-cyan-600 group-hover:to-blue-600 group-hover:shadow-[0_18px_32px_rgba(14,165,233,0.34)]",
        glow: "from-sky-200/70 via-sky-100/30 to-transparent",
        line: "from-sky-400 via-cyan-400 to-blue-500",
        soft: "from-sky-50/88 via-white/92 to-white/80",
      }
    case "light":
      return {
        iconWrap: "bg-gradient-to-br from-amber-400 via-yellow-400 to-orange-500 text-white shadow-[0_16px_30px_rgba(245,158,11,0.24)]",
        iconWrapHover: "group-hover:from-amber-500 group-hover:via-yellow-500 group-hover:to-orange-600 group-hover:shadow-[0_18px_32px_rgba(245,158,11,0.34)]",
        glow: "from-amber-200/70 via-amber-100/30 to-transparent",
        line: "from-amber-300 via-yellow-400 to-orange-500",
        soft: "from-amber-50/88 via-white/92 to-white/80",
      }
    case "soil":
      return {
        iconWrap: "bg-gradient-to-br from-emerald-500 via-teal-500 to-green-500 text-white shadow-[0_16px_30px_rgba(16,185,129,0.24)]",
        iconWrapHover: "group-hover:from-emerald-600 group-hover:via-teal-600 group-hover:to-green-600 group-hover:shadow-[0_18px_32px_rgba(16,185,129,0.34)]",
        glow: "from-emerald-200/70 via-emerald-100/30 to-transparent",
        line: "from-emerald-400 via-teal-400 to-green-500",
        soft: "from-emerald-50/88 via-white/92 to-white/80",
      }
    default:
      return {
        iconWrap: "bg-gradient-to-br from-slate-500 via-slate-600 to-slate-700 text-white",
        iconWrapHover: "",
        glow: "from-slate-200/70 via-slate-100/30 to-transparent",
        line: "from-slate-400 via-slate-500 to-slate-600",
        soft: "from-slate-50/88 via-white/92 to-white/80",
      }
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
    text.includes("อุณหภูมิสูง") ||
    text.includes("offline") ||
    text.includes("ขาดการเชื่อมต่อ") ||
    text.includes("battery low") ||
    text.includes("high temperature")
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

  if (
    text.includes("ต่ำกว่ากำหนด") ||
    text.includes("สูงกว่ากำหนด") ||
    text.includes("ความชื้น") ||
    text.includes("below") ||
    text.includes("above") ||
    text.includes("humidity")
  ) {
    return {
      wrap: "border-amber-200/80 bg-[linear-gradient(135deg,rgba(255,251,235,0.88)_0%,rgba(255,255,255,0.95)_100%)]",
      dot: "bg-amber-500",
      badge: "bg-amber-100 text-amber-700 border-amber-200",
      iconWrap: "bg-amber-500/12 text-amber-600",
      level: t.warning,
      title: t.shouldCheck,
    }
  }

  return {
    wrap: "border-emerald-200/80 bg-[linear-gradient(135deg,rgba(236,253,245,0.88)_0%,rgba(255,255,255,0.95)_100%)]",
    dot: "bg-emerald-500",
    badge: "bg-emerald-100 text-emerald-700 border-emerald-200",
    iconWrap: "bg-emerald-500/12 text-emerald-600",
    level: t.normal,
    title: t.normalStatus,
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
      className={`overflow-hidden rounded-[28px] border border-white/40 bg-[linear-gradient(180deg,rgba(255,255,255,0.78)_0%,rgba(246,249,253,0.88)_100%)] shadow-[0_22px_55px_rgba(15,23,42,0.10)] backdrop-blur-2xl ${className}`}
    >
      {children}
    </section>
  )
}

function CompactStat({
  label,
  value,
  valueClassName = "text-slate-950",
}: {
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <div className="rounded-2xl border border-white/60 bg-white/58 px-3 py-2 shadow-[0_10px_24px_rgba(15,23,42,0.04)]">
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <p className={`mt-1 text-[14px] font-semibold ${valueClassName}`}>{value}</p>
    </div>
  )
}

export default function DashboardPage() {
  const [language] = useState<LanguageKey>("th")
  const [stats, setStats] = useState<AverageStats>({
    temperature: 28.4,
    humidity: 65.2,
    light: 74,
    soil: 52,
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

  const [gatewayData, setGatewayData] = useState<GatewayNode[]>(createPlaceholderNodes(API_FALLBACK_TOTAL_NODES))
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
      temperature: count.temperature > 0 ? sum.temperature / count.temperature : 28.4,
      humidity: count.humidity > 0 ? sum.humidity / count.humidity : 65.2,
      light: count.light > 0 ? sum.light / count.light : 74,
      soil: count.soil > 0 ? sum.soil / count.soil : 52,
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

      const totalSlots = Math.max(gatewayStatus.totalNodes || API_FALLBACK_TOTAL_NODES, rawData.length || 0, 1)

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
  }, [
    stats.temperature,
    stats.humidity,
    stats.light,
    stats.soil,
    gatewayStatus.lastUpdate,
  ])

  const uptime =
    stats.totalNodes > 0 ? Math.round((stats.activeNodes / stats.totalNodes) * 100) : 0

  const alerts: string[] = []

  gatewayData.forEach((node) => {
    if (node.battery !== null && node.battery < 30) {
      alerts.push(`${node.name} แบตเตอรี่ต่ำ (${node.battery}%)`)
    }
  })

  if (stats.soil < 30) alerts.push("ความชื้นในดินต่ำกว่ากำหนด")
  if (stats.humidity < 40) alerts.push("ความชื้นในอากาศต่ำกว่ากำหนด")
  if (stats.temperature > 35) alerts.push("อุณหภูมิสูงกว่ากำหนด")

  const filteredLocalHistory = useMemo(() => {
    const now = Date.now()
    const rangeMs = getTimeRangeMs(selectedRange)

    return localLiveHistory
      .filter((item) => now - new Date(item.timestamp).getTime() <= rangeMs)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
  }, [localLiveHistory, selectedRange])

  const activeHistory =
    historySource === "api" && historyData.length > 0 ? historyData : filteredLocalHistory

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

  const selectedMetricStatus = getMetricStatus(selectedMetric, metricSummary.latest, language)
  const SelectedMetricIcon = metricIcons[selectedMetric]

  const sensorCards: Array<{
    title: string
    value: number
    unit: string
    icon: typeof Thermometer
    metric: MetricKey
  }> = [
    { title: getMetricLabel("temperature", language), value: stats.temperature, unit: "°C", icon: Thermometer, metric: "temperature" },
    { title: getMetricLabel("humidity", language), value: stats.humidity, unit: "%", icon: Droplets, metric: "humidity" },
    { title: getMetricLabel("light", language), value: stats.light, unit: "%", icon: Sun, metric: "light" },
    { title: getMetricLabel("soil", language), value: stats.soil, unit: "%", icon: Leaf, metric: "soil" },
  ]

  const miniMetricSummary = useMemo(() => {
    return {
      temperature: getMetricSummary(activeHistory, "temperature"),
      humidity: getMetricSummary(activeHistory, "humidity"),
      light: getMetricSummary(activeHistory, "light"),
      soil: getMetricSummary(activeHistory, "soil"),
    }
  }, [activeHistory])

  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(125,211,252,0.18),transparent_22%),radial-gradient(circle_at_top_right,rgba(196,181,253,0.18),transparent_24%),radial-gradient(circle_at_bottom_left,rgba(52,211,153,0.12),transparent_20%),linear-gradient(180deg,#e8f1fb_0%,#edf3fb_22%,#ecf2f8_55%,#e6edf6_100%)] text-slate-900 [font-family:-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',Inter,'Segoe_UI',sans-serif]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-[-120px] top-[-80px] h-[360px] w-[360px] rounded-full bg-sky-300/16 blur-3xl" />
        <div className="absolute right-[-80px] top-[80px] h-[330px] w-[330px] rounded-full bg-fuchsia-300/14 blur-3xl" />
        <div className="absolute bottom-[-100px] left-[25%] h-[360px] w-[360px] rounded-full bg-emerald-300/12 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.14)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[size:34px_34px] opacity-[0.14]" />
      </div>

      <div className="relative mx-auto max-w-[1450px] px-3 py-3 sm:px-4 sm:py-4 lg:px-5 lg:py-5">
        <div className="space-y-3 lg:space-y-4">
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {sensorCards.map((card) => {
              const Icon = card.icon
              const summary = getMetricSummary(activeHistory, card.metric)
              const status = getMetricStatus(card.metric, card.value, language)
              const theme = getMetricCardTheme(card.metric)
              const trendUp = summary.delta > 0
              const trendDown = summary.delta < 0

              return (
                <div
                  key={card.title}
                  className={`group relative overflow-hidden rounded-[24px] border border-white/45 bg-gradient-to-br ${theme.soft} p-3.5 shadow-[0_18px_42px_rgba(15,23,42,0.08)] backdrop-blur-2xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_52px_rgba(15,23,42,0.12)]`}
                >
                  <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${theme.line}`} />
                  <div className={`pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-br ${theme.glow}`} />
                  <div className="relative flex h-full flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">
                          {t.sensorMetric}
                        </p>
                        <h3 className="mt-1 text-[16px] font-semibold tracking-tight text-slate-950">
                          {card.title}
                        </h3>
                      </div>

                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] ring-1 ring-white/40 transition-all duration-300 ${theme.iconWrap} ${theme.iconWrapHover}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="mt-3 flex items-end gap-1.5">
                      <div className="text-[32px] font-semibold leading-none tracking-[-0.05em] text-slate-950">
                        {card.value.toFixed(1)}
                      </div>
                      <span className="pb-1 text-[13px] font-medium text-slate-500">
                        {card.unit}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold ${status.tone}`}
                      >
                        {status.label}
                      </span>

                      <div
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                          trendUp
                            ? "bg-rose-50 text-rose-600"
                            : trendDown
                            ? "bg-sky-50 text-sky-600"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {trendUp ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : trendDown ? (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        ) : (
                          <Activity className="h-3.5 w-3.5" />
                        )}
                        {summary.delta > 0 ? "+" : ""}
                        {summary.delta.toFixed(1)}
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-[16px] border border-white/60 bg-white/55 p-2">
                      <div className="rounded-2xl bg-white/82 px-3 py-2">
                        <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
                          {t.average}
                        </p>
                        <p className="mt-1 text-[13px] font-semibold text-slate-900">
                          {summary.avg.toFixed(1)}
                          {card.unit}
                        </p>
                      </div>

                      <div className="rounded-2xl bg-white/82 px-3 py-2">
                        <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
                          {t.latest}
                        </p>
                        <p className="mt-1 text-[13px] font-semibold text-slate-900">
                          {summary.latest.toFixed(1)}
                          {card.unit}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </section>

          <section className="overflow-hidden rounded-[28px] border border-white/40 bg-[linear-gradient(180deg,rgba(255,255,255,0.80)_0%,rgba(245,248,252,0.90)_100%)] shadow-[0_22px_55px_rgba(15,23,42,0.10)] backdrop-blur-2xl">
            <NetworkTopology />
          </section>

          <div className="grid gap-3 xl:grid-cols-[1.02fr_1.58fr]">
            <SectionCard className="p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-[0_12px_24px_rgba(16,185,129,0.22)]">
                    <MapPinned className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">{t.deviceMap}</p>
                    <h2 className="text-[18px] font-semibold tracking-tight text-slate-950">
                      {t.mapTitle}
                    </h2>
                  </div>
                </div>

                <span className="hidden rounded-full border border-white/60 bg-white/70 px-3 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm sm:inline-flex">
                  {t.updatedAt}: {formatThaiDateTime(gatewayStatus.lastUpdate, language)}
                </span>
              </div>

              <DashboardMap />
            </SectionCard>

            <SectionCard className="p-4">
              <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 text-white shadow-[0_10px_22px_rgba(15,23,42,0.16)]">
                    <BarChart3 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">{t.analyticsOverview}</p>
                    <h2 className="text-[18px] font-semibold tracking-tight text-slate-950 sm:text-[20px]">
                      {t.analyticsTitle}
                    </h2>
                    <p className="mt-1 text-[13px] text-slate-500">
                      {t.analyticsDesc}
                    </p>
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
                </div>
              </div>

              <div className="mb-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-[18px] bg-gradient-to-br from-slate-100/85 via-white to-white p-3 ring-1 ring-white/70">
                  <p className="text-[11px] font-medium text-slate-400">{t.rollingAverage}</p>
                  <p className={`mt-1.5 text-[22px] font-semibold tracking-tight ${metricColors[selectedMetric].text}`}>
                    {metricSummary.avg.toFixed(1)} {metricUnits[selectedMetric]}
                  </p>
                </div>

                <div className="rounded-[18px] bg-white/65 p-3 ring-1 ring-white/70">
                  <p className="text-[11px] font-medium text-slate-400">{t.maxValue}</p>
                  <p className="mt-1.5 text-[22px] font-semibold tracking-tight text-slate-950">
                    {metricSummary.max.toFixed(1)} {metricUnits[selectedMetric]}
                  </p>
                </div>

                <div className="rounded-[18px] bg-white/65 p-3 ring-1 ring-white/70">
                  <p className="text-[11px] font-medium text-slate-400">{t.minValue}</p>
                  <p className="mt-1.5 text-[22px] font-semibold tracking-tight text-slate-950">
                    {metricSummary.min.toFixed(1)} {metricUnits[selectedMetric]}
                  </p>
                </div>

                <div className="rounded-[18px] bg-white/65 p-3 ring-1 ring-white/70">
                  <p className="text-[11px] font-medium text-slate-400">{t.dataPoints}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="text-[21px] font-semibold tracking-tight text-slate-950">
                      {metricSummary.count}
                    </p>
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold ${selectedMetricStatus.tone}`}
                    >
                      {selectedMetricStatus.label}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <CompactStat
                  label={getMetricShortLabel("temperature", language)}
                  value={`${miniMetricSummary.temperature.latest.toFixed(1)} °C`}
                  valueClassName="text-rose-600"
                />
                <CompactStat
                  label={getMetricShortLabel("humidity", language)}
                  value={`${miniMetricSummary.humidity.latest.toFixed(1)} %`}
                  valueClassName="text-sky-600"
                />
                <CompactStat
                  label={getMetricShortLabel("light", language)}
                  value={`${miniMetricSummary.light.latest.toFixed(1)} %`}
                  valueClassName="text-amber-600"
                />
                <CompactStat
                  label={getMetricShortLabel("soil", language)}
                  value={`${miniMetricSummary.soil.latest.toFixed(1)} %`}
                  valueClassName="text-emerald-600"
                />
              </div>

              <div className="overflow-hidden rounded-[22px] border border-white/60 bg-white/72 shadow-[0_10px_26px_rgba(15,23,42,0.04)]">
                <div className="bg-gradient-to-r from-slate-50 via-white to-slate-50 px-4 py-3">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        {analyticsPanel === "chart" ? (
                          analyticsMode === "combined" ? (
                            <>
                              <Layers3 className="h-5 w-5 text-slate-700" />
                              <h3 className="text-[16px] font-semibold text-slate-950">
                                {t.combinedGraphTitle} ({timeRangeLabels[selectedRange]})
                              </h3>
                            </>
                          ) : (
                            <>
                              <SelectedMetricIcon className={`h-5 w-5 ${metricColors[selectedMetric].text}`} />
                              <h3 className="text-[16px] font-semibold text-slate-950">
                                {t.graphFor} {getMetricLabel(selectedMetric, language)} ({timeRangeLabels[selectedRange]})
                              </h3>
                            </>
                          )
                        ) : (
                          <>
                            <Database className="h-5 w-5 text-slate-700" />
                            <h3 className="text-[16px] font-semibold text-slate-950">
                              {t.recentHistory}
                            </h3>
                          </>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] text-slate-500">
                        {t.updatedAt}: {formatThaiDateTime(gatewayStatus.lastUpdate, language)}
                      </p>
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
                </div>

                {analyticsPanel === "chart" && analyticsMode === "single" ? (
                  <div className="border-b border-slate-100/80 px-4 py-3">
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
                ) : null}

                <div className="h-[320px] p-3">
                  {historyLoading ? (
                    <div className="flex h-full items-center justify-center text-slate-500">
                      {t.loadingHistory}
                    </div>
                  ) : chartData.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center px-6 text-center text-slate-500">
                      <History className="mb-3 h-10 w-10 text-slate-300" />
                      <p className="font-medium text-slate-700">{t.noHistory}</p>
                      <p className="mt-1 text-sm">{t.waitForData}</p>
                      {historyError ? <p className="mt-3 text-xs text-red-500">{historyError}</p> : null}
                    </div>
                  ) : analyticsPanel === "log" ? (
                    <div className="h-full overflow-hidden rounded-[16px] bg-slate-50/80">
                      <div className="grid grid-cols-6 gap-2 bg-slate-100/80 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <div className="col-span-2 sm:col-span-2">{t.logTimestamp}</div>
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
                              <div className="col-span-2 sm:col-span-2">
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

                        <Line type="monotone" dataKey="temperature" name={getMetricLabel("temperature", language)} stroke={metricColors.temperature.line} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                        <Line type="monotone" dataKey="humidity" name={getMetricLabel("humidity", language)} stroke={metricColors.humidity.line} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                        <Line type="monotone" dataKey="light" name={getMetricLabel("light", language)} stroke={metricColors.light.line} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                        <Line type="monotone" dataKey="soil" name={getMetricLabel("soil", language)} stroke={metricColors.soil.line} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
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
                            return [`${value} ${metricUnits[selectedMetric]}`, getMetricLabel(selectedMetric, language)]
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

                <div className="border-t border-slate-100/80 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3 text-[12px]">
                    <span className="text-slate-500">
                      {t.source}:{" "}
                      <span className="font-semibold text-slate-700">
                        {historySource === "api" ? t.historyApi : t.liveSession}
                      </span>
                    </span>

                    {analyticsMode === "combined" && analyticsPanel === "chart" ? (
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
              </div>
            </SectionCard>
          </div>

          <section className="grid gap-3 xl:grid-cols-3 xl:auto-rows-fr">
            <SectionCard className="h-full p-4">
              <div className="relative flex h-full min-h-[270px] flex-col overflow-hidden">
                <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-blue-300/18 blur-3xl" />
                <div className="pointer-events-none absolute -left-10 bottom-0 h-28 w-28 rounded-full bg-cyan-300/12 blur-3xl" />

                <div className="relative flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-500 text-white shadow-[0_12px_24px_rgba(59,130,246,0.20)]">
                      <Server className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">{t.systemOverview}</p>
                      <h3 className="text-[18px] font-semibold tracking-tight text-slate-950">
                        {t.gatewayAndNodes}
                      </h3>
                    </div>
                  </div>

                  <span className="rounded-full border border-white/70 bg-white/70 px-3 py-1 text-[10px] font-semibold text-slate-700 shadow-sm">
                    {uptime}% {t.allSystemsOnline}
                  </span>
                </div>

                <div className="relative mt-4 rounded-[22px] border border-white/60 bg-[linear-gradient(135deg,rgba(234,243,255,0.95)_0%,rgba(255,255,255,0.86)_100%)] p-4 shadow-[0_12px_28px_rgba(15,23,42,0.04)]">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-[12px] font-medium text-slate-500">{t.onlineNodes}</p>
                      <div className="mt-2 flex items-end gap-2">
                        <span className="text-[52px] font-semibold leading-none tracking-[-0.06em] text-slate-950">
                          {gatewayStatus.activeNodes}
                        </span>
                        <span className="pb-1.5 text-[16px] font-medium text-slate-500">
                          / {gatewayStatus.totalNodes}
                        </span>
                      </div>
                    </div>

                    <div className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-white/88 text-blue-600 shadow-[0_10px_24px_rgba(59,130,246,0.12)]">
                      <RadioTower className="h-7 w-7" />
                    </div>
                  </div>

                  <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/90">
                    <div
                      className="h-2.5 rounded-full bg-gradient-to-r from-blue-500 via-sky-500 to-indigo-500 transition-all duration-700"
                      style={{ width: `${uptime}%` }}
                    />
                  </div>
                </div>

                <div className="relative mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-[18px] border border-white/65 bg-white/62 p-3 shadow-[0_8px_22px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                      <Wifi className="h-4 w-4" />
                      {t.wifiQuality}
                    </div>
                    <p className="mt-2 text-[18px] font-semibold tracking-tight text-slate-950">
                      {gatewayStatus.wifiQuality}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-500">RSSI {gatewayStatus.rssi} dBm</p>
                  </div>

                  <div className="rounded-[18px] border border-white/65 bg-white/62 p-3 shadow-[0_8px_22px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                      <CloudOff className="h-4 w-4" />
                      {t.networkStatus}
                    </div>
                    <p className="mt-2 text-[18px] font-semibold tracking-tight text-slate-950">
                      {gatewayStatus.wifiStatus}
                    </p>
                  </div>

                  <div className="rounded-[18px] border border-white/65 bg-white/62 p-3 shadow-[0_8px_22px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                      <Clock className="h-4 w-4" />
                      {t.uptime}
                    </div>
                    <p className="mt-2 text-[18px] font-semibold tracking-tight text-slate-950">
                      {gatewayStatus.uptime}
                    </p>
                  </div>

                  <div className="rounded-[18px] border border-white/65 bg-white/62 p-3 shadow-[0_8px_22px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                      <Cpu className="h-4 w-4" />
                      {t.updatedAt}
                    </div>
                    <p className="mt-2 text-[11px] font-semibold leading-5 text-slate-900">
                      {formatThaiDateTime(gatewayStatus.lastUpdate, language)}
                    </p>
                  </div>
                </div>
              </div>
            </SectionCard>

            <SectionCard className="h-full p-4">
              <div className="flex h-full min-h-[270px] flex-col">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-[0_12px_24px_rgba(139,92,246,0.20)]">
                    <Battery className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">{t.deviceEnergy}</p>
                    <h3 className="text-[18px] font-semibold tracking-tight text-slate-950">
                      {t.batteryTitle}
                    </h3>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2">
                  {gatewayData.map((node) => {
                    const tone = getBatteryTone(node.battery, language)

                    return (
                      <div
                        key={node.id}
                        className="rounded-[18px] border border-white/65 bg-white/62 px-3 py-3 shadow-[0_8px_22px_rgba(15,23,42,0.03)]"
                      >
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                              <Battery className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-slate-800">{node.name}</p>
                              <p className="text-[10px] text-slate-400">{tone.statusLabel}</p>
                            </div>
                          </div>

                          <span className={`shrink-0 text-[13px] font-semibold ${tone.text}`}>
                            {tone.valueLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className={`relative h-3.5 flex-1 overflow-hidden rounded-full ${tone.trackClass}`}>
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

            <SectionCard className="h-full p-4">
              <div className="flex h-full min-h-[270px] flex-col">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-pink-500 text-white shadow-[0_12px_24px_rgba(244,63,94,0.20)]">
                    <Bell className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">{t.alertCenter}</p>
                    <h3 className="text-[18px] font-semibold tracking-tight text-slate-950">
                      {t.alertTitle}
                    </h3>
                  </div>
                </div>

                {alerts.length === 0 ? (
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
                          <Sparkles className="h-3.5 w-3.5" />
                          + {alerts.length - 4} {t.additionalItems}
                        </span>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </SectionCard>
          </section>
        </div>
      </div>
    </div>
  )
}