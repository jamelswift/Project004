"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DashboardMap } from "@/components/system/dashboard-map"
import { NetworkTopology } from "@/components/system/network-topology"
import { TemperatureHumidityChart, LightSoilChart, BatteryChart } from "@/components/trends-charts"
import {
  Thermometer,
  Droplets,
  Sun,
  Leaf,
  Sparkles,
  Bell,
  ShieldCheck,
} from "lucide-react"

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
  avgBattery?: number
}

interface SystemOverview {
  totalDevices: number
  onlineDevices: number
  offlineDevices: number
  avgTemperature: number
  avgHumidity: number
  avgLight: number
  avgSoil: number
  avgBattery: number
  systemStatus: string
  statusMessage: string
}

interface SensorDevice {
  deviceId: string
  name: string
  location: string
  mac: string
  temperature?: number | null
  humidity?: number | null
  light?: number | null
  soil?: number | null
  battery?: number | null
  rssi?: number | null
  timestamp?: string | null
  status: 'online' | 'offline'
}

const chartLegend = [
  { label: "humidity", color: "bg-emerald-500" },
  { label: "temperature", color: "bg-red-500" },
]

const soilLegend = [
  { label: "lightIntensity", color: "bg-amber-500" },
  { label: "soilMoisture", color: "bg-emerald-500" },
]

const batteryLegend = [
  { label: "batteryLevel", color: "bg-emerald-500" },
]

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

export default function DashboardPage() {
  const [stats, setStats] = useState<AverageStats>({
    temperature: 0,
    humidity: 0,
    light: 0,
    soil: 0,
    activeNodes: 0,
    totalNodes: 5,
    avgBattery: 0,
  })
  const [overview, setOverview] = useState<SystemOverview>({
    totalDevices: 0,
    onlineDevices: 0,
    offlineDevices: 0,
    avgTemperature: 0,
    avgHumidity: 0,
    avgLight: 0,
    avgSoil: 0,
    avgBattery: 0,
    systemStatus: 'offline',
    statusMessage: 'รอข้อมูล',
  })
  const [devices, setDevices] = useState<SensorDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<string>("")

  // คำนวณค่าเฉลี่ยจากโหนดทั้งหมด
  const calculateAverages = (readings: SensorReading[]): AverageStats => {
    if (readings.length === 0) {
      return {
        temperature: 0,
        humidity: 0,
        light: 0,
        soil: 0,
        activeNodes: 0,
        totalNodes: 5,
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
      temperature: count.temperature > 0 ? sum.temperature / count.temperature : 0,
      humidity: count.humidity > 0 ? sum.humidity / count.humidity : 0,
      light: count.light > 0 ? sum.light / count.light : 0,
      soil: count.soil > 0 ? sum.soil / count.soil : 0,
      activeNodes,
      totalNodes: 5,
    }
  }

  // ดึงข้อมูลจาก API
  const fetchGatewayData = async () => {
    try {
      const [liveResponse, overviewResponse, devicesResponse] = await Promise.all([
        fetch(`${API_URL}/api/gateway/live?limit=100`),
        fetch(`${API_URL}/api/dashboard/overview`),
        fetch(`${API_URL}/api/gateway/devices`),
      ])

      if (!liveResponse.ok) {
        throw new Error(`Live API Error: ${liveResponse.status}`)
      }
      
      const payload = await liveResponse.json()
      const readings: SensorReading[] = Array.isArray(payload?.data)
        ? payload.data.map((item: any) => ({
            deviceId: item.deviceId || item.mac || "Unknown",
            mac: item.mac || null,
            temperature: item.temperature ?? null,
            humidity: item.humidity ?? null,
            light: item.light ?? null,
            soil: item.soil ?? null,
            battery: item.battery ?? null,
            rssi: item.rssi ?? null,
            timestamp: item.timestamp || item.createdAt || new Date().toISOString(),
          }))
        : []

      const averages = calculateAverages(readings)
      setStats(averages)

      // Fetch overview data
      if (overviewResponse.ok) {
        const overviewData = await overviewResponse.json()
        if (overviewData.data) {
          setOverview(overviewData.data)
        }
      }

      // Fetch devices data
      if (devicesResponse.ok) {
        const devicesData = await devicesResponse.json()
        if (devicesData.data) {
          setDevices(devicesData.data)
        }
      }

      setLastUpdated(new Date().toLocaleTimeString('th-TH'))
    } catch (error) {
      console.error("[Dashboard] Failed to fetch gateway data:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchGatewayData()
    
    // อัปเดตทุก 5 วินาที
    const interval = setInterval(fetchGatewayData, 5000)
    
    return () => clearInterval(interval)
  }, [])

  const statCards = [
    {
      title: "อุณหภูมิ",
      value: stats.temperature.toFixed(1),
      unit: "°C",
      icon: Thermometer,
      tone: "text-red-500",
      status: stats.activeNodes > 0 ? "ค่าเฉลี่ย" : "ไม่มีข้อมูล",
    },
    {
      title: "ความชื้น",
      value: stats.humidity.toFixed(1),
      unit: "%",
      icon: Droplets,
      tone: "text-blue-500",
      status: stats.activeNodes > 0 ? "ค่าเฉลี่ย" : "ไม่มีข้อมูล",
    },
    {
      title: "ความเข้มแสง",
      value: Math.round(stats.light).toString(),
      unit: "%",
      icon: Sun,
      tone: "text-amber-500",
      status: stats.activeNodes > 0 ? "ค่าเฉลี่ย" : "ไม่มีข้อมูล",
    },
    {
      title: "ความชื้นดิน",
      value: Math.round(stats.soil).toString(),
      unit: "%",
      icon: Leaf,
      tone: "text-emerald-500",
      status: stats.activeNodes > 0 ? "ค่าเฉลี่ย" : "ไม่มีข้อมูล",
    },
  ]

  const uptime = stats.activeNodes > 0 ? Math.round((stats.activeNodes / stats.totalNodes) * 100) : 0

  return (
    <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-500">
      <div className="grid gap-2 sm:gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon
          return (
            <Card key={card.title} className={`rounded-xl sm:rounded-2xl border-0 hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 hover:scale-105 ${
              card.tone === 'text-red-500' ? 'bg-gradient-to-br from-red-500 via-pink-500 to-rose-500' :
              card.tone === 'text-blue-500' ? 'bg-gradient-to-br from-blue-500 via-cyan-500 to-teal-500' :
              card.tone === 'text-amber-500' ? 'bg-gradient-to-br from-amber-500 via-orange-500 to-yellow-500' :
              'bg-gradient-to-br from-emerald-500 via-green-500 to-lime-500'
            } shadow-lg`}>
              <CardHeader className="pb-2 p-3 sm:p-4">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-xs sm:text-sm font-semibold text-white/90">
                    {card.title}
                  </CardTitle>
                  <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg sm:rounded-2xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30">
                    <Icon className="h-5 w-5 sm:h-6 sm:w-6 text-white" />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 pt-0">
                <div className="text-2xl sm:text-4xl font-black text-white">
                  {card.value}
                  <span className="text-xs sm:text-lg font-bold text-white/80 ml-1">
                    {card.unit}
                  </span>
                </div>
                <p className="text-xs text-white/70 mt-1 sm:mt-2 flex items-center gap-1.5 font-medium">
                  <span className={`inline-block w-2 h-2 rounded-full ${stats.activeNodes > 0 ? 'bg-green-400 animate-pulse' : 'bg-white/50'}`}></span>
                  {card.status}
                </p>
              </CardContent>
            </Card>
          )
        })}
      </div>

        <Card className="rounded-xl sm:rounded-2xl border-0 shadow-xl hover:shadow-2xl transition-all bg-gradient-to-br from-purple-500 via-violet-500 to-indigo-600">
          <CardHeader className="pb-2 sm:pb-3 p-3 sm:p-4">
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 sm:h-5 sm:w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                  <circle cx="12" cy="10" r="3"></circle>
                </svg>
              </div>
              <CardTitle className="text-base sm:text-xl font-black text-white break-words">แผนที่อุปกรณ์</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="pt-0 p-3 sm:p-4">
            <div className="rounded-lg sm:rounded-xl overflow-hidden border-2 sm:border-4 border-white/20 shadow-xl">
              <DashboardMap />
            </div>
          </CardContent>
        </Card>

      <NetworkTopology />

      <Card className="rounded-xl sm:rounded-2xl border-0 shadow-xl hover:shadow-2xl transition-all bg-gradient-to-br from-orange-500 via-amber-500 to-yellow-400">
        <CardHeader className="pb-2 sm:pb-3 p-3 sm:p-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
              <Sun className="h-4 w-4 sm:h-5 sm:w-5 text-white" />
            </div>
            <CardTitle className="text-base sm:text-xl font-black text-white break-words">
              แนวโน้มแสงและความชื้นในดิน
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">
          <LightSoilChart />
          <div className="mt-3 sm:mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-xs">
            {soilLegend.map((item) => (
              <div key={item.label} className="flex items-center gap-1.5 sm:gap-2.5 px-2 sm:px-4 py-1 sm:py-2 bg-white/20 backdrop-blur-sm rounded-lg sm:rounded-xl border border-white/30 shadow-lg">
                <span className={`h-2 w-2 sm:h-3 sm:w-3 rounded-full ${item.color} shadow-lg ring-2 ring-white/50`} />
                <span className="font-bold text-white text-xs sm:text-sm">{item.label}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-xl sm:rounded-2xl border-0 shadow-xl hover:shadow-2xl transition-all bg-gradient-to-br from-green-500 via-emerald-500 to-teal-500">
        <CardHeader className="pb-2 sm:pb-3 p-3 sm:p-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 sm:h-5 sm:w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="2" y="7" width="16" height="10" rx="2" ry="2"></rect>
                <line x1="22" y1="11" x2="22" y2="13"></line>
              </svg>
            </div>
            <CardTitle className="text-base sm:text-xl font-black text-white break-words">
              แนวโน้มระดับแบตเตอรี่
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">
          <BatteryChart />
          <div className="mt-3 sm:mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-xs">
            {batteryLegend.map((item) => (
              <div key={item.label} className="flex items-center gap-1.5 sm:gap-2.5 px-2 sm:px-4 py-1 sm:py-2 bg-white/20 backdrop-blur-sm rounded-lg sm:rounded-xl border border-white/30 shadow-lg">
                <span className={`h-2 w-2 sm:h-3 sm:w-3 rounded-full ${item.color} shadow-lg ring-2 ring-white/50`} />
                <span className="font-bold text-white text-xs sm:text-sm">{item.label}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-xl sm:rounded-2xl border-0 shadow-xl hover:shadow-2xl transition-all bg-gradient-to-br from-pink-500 via-rose-500 to-red-500">
        <CardHeader className="pb-2 sm:pb-3 p-3 sm:p-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
              <Thermometer className="h-4 w-4 sm:h-5 sm:w-5 text-white" />
            </div>
            <CardTitle className="text-base sm:text-xl font-black text-white break-words">
              แนวโน้มอุณหภูมิและความชื้น
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">
          <TemperatureHumidityChart />
          <div className="mt-3 sm:mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-xs">
            {chartLegend.map((item) => (
              <div key={item.label} className="flex items-center gap-1.5 sm:gap-2.5 px-2 sm:px-4 py-1 sm:py-2 bg-white/20 backdrop-blur-sm rounded-lg sm:rounded-xl border border-white/30 shadow-lg">
                <span className={`h-2 w-2 sm:h-3 sm:w-3 rounded-full ${item.color} shadow-lg ring-2 ring-white/50`} />
                <span className="font-bold text-white text-xs sm:text-sm">{item.label}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-2 sm:gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="rounded-xl sm:rounded-2xl border-0 hover:shadow-2xl transition-all duration-300 hover:scale-105 bg-gradient-to-br from-cyan-500 via-sky-500 to-blue-600 shadow-lg">
          <CardHeader className="pb-2 p-3 sm:p-4">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
                <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5 text-white" />
              </div>
              <CardTitle className="text-sm sm:text-base font-black text-white break-words">ภาพรวมระบบ</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-1.5 sm:space-y-2.5 text-xs p-3 sm:p-4 pt-0">
            <div className="flex items-center justify-between p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-white/20 backdrop-blur-sm border border-white/20">
              <span className="font-bold text-white/90 text-xs sm:text-sm">การทำงานระบบ</span>
              <span className={`rounded-full backdrop-blur-sm px-2 sm:px-3 py-1 sm:py-1.5 font-black shadow-lg text-xs sm:text-sm ${
                overview.systemStatus === 'working' ? 'bg-green-500/80 text-white' : 'bg-yellow-500/80 text-white'
              }`}>
                {overview.statusMessage}
              </span>
            </div>
            <div className="flex items-center justify-between p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-white/20 backdrop-blur-sm border border-white/20">
              <span className="font-bold text-white/90 text-xs sm:text-sm">อุปกรณ์ที่ทำงานอยู่</span>
              <span className="font-black text-white text-xs sm:text-sm">{overview.onlineDevices} / {overview.totalDevices} รายการ</span>
            </div>
            <div className="flex items-center justify-between p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-white/20 backdrop-blur-sm border border-white/20">
              <span className="font-bold text-white/90 text-xs sm:text-sm">ความเสถียร</span>
              <span className="font-black text-white text-xs sm:text-sm">{overview.totalDevices > 0 ? Math.round((overview.onlineDevices / overview.totalDevices) * 100) : 0}% ออนไลน์</span>
            </div>
            <div className="flex items-center justify-between p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-white/20 backdrop-blur-sm border border-white/20 text-xs">
              <span className="font-bold text-white/90">📡 อัปเดต:</span>
              <span className="font-black text-white">{lastUpdated}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl sm:rounded-2xl border-0 hover:shadow-2xl transition-all duration-300 hover:scale-105 bg-gradient-to-br from-fuchsia-500 via-purple-500 to-violet-600 shadow-lg">
          <CardHeader className="pb-2 p-3 sm:p-4">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
                <Sparkles className="h-4 w-4 sm:h-5 sm:w-5 text-white" />
              </div>
              <CardTitle className="text-sm sm:text-base font-black text-white break-words">สรุปการใช้พลังงาน</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="flex h-24 sm:h-32 items-center justify-center text-xs p-3 sm:p-4">
            <div className="text-center p-2 sm:p-4 rounded-lg sm:rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 shadow-lg">
              <Sparkles className="mx-auto h-8 w-8 sm:h-10 sm:w-10 text-white/90 mb-1 sm:mb-2 animate-pulse" />
              <p className="font-black text-white text-xs sm:text-sm">ระดับแบตเตอรี่เฉลี่ย</p>
              <p className="font-bold text-white/80 text-xs mt-1">{overview.avgBattery.toFixed(2)} V</p>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl sm:rounded-2xl border-0 hover:shadow-2xl transition-all duration-300 hover:scale-105 bg-gradient-to-br from-lime-500 via-green-500 to-emerald-600 shadow-lg">
          <CardHeader className="pb-2 p-3 sm:p-4">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
                <Bell className="h-4 w-4 sm:h-5 sm:w-5 text-white" />
              </div>
              <CardTitle className="text-sm sm:text-base font-black text-white break-words">การแจ้งเตือนที่ใช้งานอยู่</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="flex h-24 sm:h-32 items-center justify-center text-xs p-3 sm:p-4">
            <div className="text-center p-2 sm:p-4 rounded-lg sm:rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 shadow-lg">
              <Bell className="mx-auto h-8 w-8 sm:h-10 sm:w-10 text-white/90 mb-1 sm:mb-2 animate-bounce" />
              <p className="font-black text-white text-xs sm:text-sm">ทุกระบบปกติ</p>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl sm:rounded-2xl border-0 hover:shadow-2xl transition-all duration-300 hover:scale-105 bg-gradient-to-br from-indigo-500 via-blue-500 to-cyan-600 shadow-lg">
          <CardHeader className="pb-2 p-3 sm:p-4">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 sm:h-5 sm:w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                </svg>
              </div>
              <CardTitle className="text-sm sm:text-base font-black text-white break-words">สมุดระบบ</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="flex h-24 sm:h-32 items-center justify-center text-xs p-3 sm:p-4">
            <div className="text-center p-2 sm:p-4 rounded-lg sm:rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 shadow-lg">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 sm:h-10 sm:w-10 text-white/90 mx-auto mb-1 sm:mb-2 animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
              </svg>
              <p className="font-bold text-white text-xs sm:text-sm">ไม่มีเหตุการณ์</p>
            </div>
          </CardContent>
        </Card>
      </div>

    </div>
  )
}

