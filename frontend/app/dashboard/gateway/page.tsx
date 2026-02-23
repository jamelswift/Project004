"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ensureCurrentUser } from "@/lib/auth"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DashboardMap } from "@/components/system/dashboard-map"
import { NetworkTopology } from "@/components/system/network-topology"
import { Battery, Droplets, Leaf, RefreshCw, Sun, Thermometer, Radio } from "lucide-react"

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"

type GatewayReading = {
  deviceId?: string
  mac?: string
  temperature?: number
  humidity?: number
  light?: number
  soil?: number
  battery?: number
  rssi?: number
  wifiStrength?: number
  timestamp?: number | string
}

function toTimestamp(value?: number | string) {
  if (typeof value === "number") return value
  if (typeof value === "string") {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? 0 : parsed
  }
  return 0
}

function formatNumber(value?: number, digits = 1) {
  if (value === undefined || value === null || Number.isNaN(value)) return "-"
  return value.toFixed(digits)
}

export default function SensorGatewayPage() {
  const router = useRouter()
  const [isAuthorized, setIsAuthorized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [readings, setReadings] = useState<GatewayReading[]>([])

  useEffect(() => {
    const verify = async () => {
      const user = await ensureCurrentUser()
      if (!user) {
        router.push("/login")
        return
      }
      setIsAuthorized(true)
    }

    verify()
  }, [router])

  const fetchGatewayData = useCallback(async () => {
    setLoading(true)
    try {
      console.log("[Gateway] Fetching sensor logs...")
      const response = await fetch(`${API_URL}/api/gateway/live?limit=50`)
      if (!response.ok) {
        throw new Error(`API Error: ${response.status}`)
      }
      
      const payload = await response.json()
      console.log("[Gateway] Response:", payload)
      
      // Map DynamoDB sensor_log schema to GatewayReading
      const data: GatewayReading[] = Array.isArray(payload?.data)
        ? payload.data.map((item: any) => ({
            deviceId: item.deviceId || item.mac || "Gateway",
            mac: item.mac || null,
            temperature: item.temperature,
            humidity: item.humidity,
            light: item.light,
            soil: item.soil,
            battery: item.battery,
            rssi: item.rssi,
            timestamp: item.timestamp || item.createdAt,
          }))
        : []

      console.log("[Gateway] Mapped data:", data)
      const sorted = [...data].sort((a, b) => toTimestamp(b.timestamp) - toTimestamp(a.timestamp))
      setReadings(sorted)
    } catch (error) {
      console.error("[Gateway] Failed to fetch gateway data:", error)
      setReadings([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isAuthorized) return

    // Fetch data immediately on load
    fetchGatewayData()
    
    // Poll every 5 seconds for real-time updates (changed from 1 second)
    const interval = setInterval(() => {
      console.log("[Gateway] 🔄 Polling for updates...")
      fetchGatewayData()
    }, 5000)
    
    return () => clearInterval(interval)
  }, [isAuthorized, fetchGatewayData])

  const latest = useMemo(() => readings[0], [readings])
  const lastSeen = latest?.timestamp ? new Date(toTimestamp(latest.timestamp)) : null
  const isOnline = lastSeen ? Date.now() - lastSeen.getTime() <= 2 * 60 * 1000 : false

  if (!isAuthorized) return <div />

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Sensor Gateway</h1>
          <p className="text-muted-foreground">Live gateway readings from AWS IoT Core</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge className={isOnline ? "bg-emerald-600" : "bg-gray-500"}>
            {isOnline ? "Online" : "Offline"}
          </Badge>
          <Button onClick={fetchGatewayData} disabled={loading} className="gap-2">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <Card className="rounded-2xl border-0 shadow-xl bg-gradient-to-br from-sky-500 via-blue-500 to-indigo-600">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-white/25 backdrop-blur-sm flex items-center justify-center shadow-lg border border-white/30">
              <Radio className="h-5 w-5 text-white" />
            </div>
            <div>
              <CardTitle className="text-xl font-black text-white">Gateway Snapshot</CardTitle>
              <CardDescription className="text-white/80">
                {lastSeen ? `Last update ${lastSeen.toLocaleString("th-TH")}` : "No data"}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-4 text-white">
            <div className="flex items-center gap-2 text-sm">
              <Thermometer className="h-4 w-4" />
              Temperature
            </div>
            <div className="text-3xl font-bold">{formatNumber(latest?.temperature)}°C</div>
          </div>
          <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-4 text-white">
            <div className="flex items-center gap-2 text-sm">
              <Droplets className="h-4 w-4" />
              Humidity
            </div>
            <div className="text-3xl font-bold">{formatNumber(latest?.humidity)}%</div>
          </div>
          <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-4 text-white">
            <div className="flex items-center gap-2 text-sm">
              <Sun className="h-4 w-4" />
              Light
            </div>
            <div className="text-3xl font-bold">{formatNumber(latest?.light, 0)}%</div>
          </div>
          <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-4 text-white">
            <div className="flex items-center gap-2 text-sm">
              <Leaf className="h-4 w-4" />
              Soil
            </div>
            <div className="text-3xl font-bold">{formatNumber(latest?.soil, 0)}%</div>
          </div>
          <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-4 text-white md:col-span-2">
            <div className="flex items-center gap-2 text-sm">
              <Battery className="h-4 w-4" />
              Battery (V)
            </div>
            <div className="text-3xl font-bold">{formatNumber(latest?.battery, 2)}V</div>
          </div>
          <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-4 text-white md:col-span-2">
            <div className="text-sm">Device</div>
            <div className="text-lg font-semibold">
              {latest?.deviceId || "Unknown device"}
            </div>
            <div className="text-xs text-white/80">{latest?.mac || "No MAC"}</div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-2xl border-0 shadow-xl">
          <CardHeader>
            <CardTitle>Device Map</CardTitle>
            <CardDescription>Gateway map with live nodes</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl overflow-hidden border border-gray-200">
              <DashboardMap />
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-0 shadow-xl">
          <CardHeader>
            <CardTitle>Dynamic Network Topology</CardTitle>
            <CardDescription>Gateway and node connectivity</CardDescription>
          </CardHeader>
          <CardContent>
            <NetworkTopology />
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-2xl border-0 shadow-xl">
        <CardHeader>
          <CardTitle>Latest Gateway Readings</CardTitle>
          <CardDescription>Most recent sensor packets from AWS IoT</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-2">Time</th>
                  <th className="py-2">Device</th>
                  <th className="py-2">Temp</th>
                  <th className="py-2">Humidity</th>
                  <th className="py-2">Light</th>
                  <th className="py-2">Soil</th>
                  <th className="py-2">Battery (V)</th>
                </tr>
              </thead>
              <tbody className="text-gray-800">
                {readings.slice(0, 10).map((item, index) => (
                  <tr key={`${item.deviceId || item.mac || index}`} className="border-t border-gray-100">
                    <td className="py-2">
                      {item.timestamp ? new Date(toTimestamp(item.timestamp)).toLocaleTimeString("th-TH") : "-"}
                    </td>
                    <td className="py-2">
                      <div className="font-semibold">{item.deviceId || "Unknown"}</div>
                      <div className="text-xs text-gray-500">{item.mac || "-"}</div>
                    </td>
                    <td className="py-2">{formatNumber(item.temperature)}°C</td>
                    <td className="py-2">{formatNumber(item.humidity)}%</td>
                    <td className="py-2">{formatNumber(item.light, 0)}%</td>
                    <td className="py-2">{formatNumber(item.soil, 0)}%</td>
                    <td className="py-2">{formatNumber(item.battery, 2)}V</td>
                  </tr>
                ))}
                {!loading && readings.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-gray-500">
                      No gateway data available
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
