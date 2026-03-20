"use client"

import { useState, useEffect, useCallback } from "react"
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
} from "lucide-react"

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

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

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

      // สร้างข้อมูล gateway nodes จากข้อมูลจริง (ทั้ง 5 nodes)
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

  useEffect(() => {
    fetchGatewayData()
    fetchGatewayStatus()
    
    // อัปเดตทุก 5 วินาที
    const interval = setInterval(() => {
      fetchGatewayData()
      fetchGatewayStatus()
    }, 5000)
    
    return () => clearInterval(interval)
  }, [fetchGatewayData, fetchGatewayStatus])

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

