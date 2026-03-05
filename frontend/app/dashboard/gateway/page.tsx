"use client"

import { useState, useEffect } from "react"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Wifi,
  WifiOff,
  Droplets,
  Loader2,
  Thermometer,
  Sun,
  Battery,
  RefreshCw,
  Sprout,
  Pencil,
  Check,
  ArrowLeft
} from "lucide-react"

/* ================= API CONFIG ================= */

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"

/* ================= TYPES ================= */

type WaterStatus = "idle" | "watering" | "success" | "error"

type NodeType = {
  id: number
  deviceId: string
  name: string
  online: boolean
  temperature: number | null
  humidity: number | null
  soil: number | null
  light: number | null
  batteryVoltage: number | null
  updatedAt: string
  view: "info" | "control"
  waterStatus: WaterStatus
  editing: boolean
  location?: string
}

type DeviceAPIResponse = {
  deviceId: string
  name: string
  location: string
  mac: string
  temperature: number | null
  humidity: number | null
  light: number | null
  soil: number | null
  battery: number | null
  rssi: number | null
  timestamp: string | null
  status: "online" | "offline"
}

/* ================= MAIN ================= */

export default function SmartFarmDashboard() {
  const [nodes, setNodes] = useState<NodeType[]>([])
  const [loading, setLoading] = useState(true)

  // ดึงข้อมูลจาก Backend API
  const fetchDevices = async () => {
    try {
      console.log('Fetching devices from:', `${API_URL}/api/gateway/devices`)
      
      const response = await fetch(`${API_URL}/api/gateway/devices`, {
        cache: 'no-store',
      })
      
      console.log('Response status:', response.status)
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const result = await response.json()
      console.log('API result:', result)
      
      if (result.success && result.data) {
        const mappedNodes: NodeType[] = result.data.map((device: DeviceAPIResponse, index: number) => ({
          id: index + 1,
          deviceId: device.deviceId,
          name: device.name,
          location: device.location,
          online: device.status === 'online',
          temperature: device.temperature,
          humidity: device.humidity,
          soil: device.soil,
          light: device.light,
          batteryVoltage: device.battery,
          updatedAt: device.timestamp 
            ? new Date(device.timestamp).toLocaleTimeString("th-TH")
            : '-',
          view: "info",
          waterStatus: "idle",
          editing: false
        }))
        
        console.log('Mapped nodes:', mappedNodes)
        setNodes(mappedNodes)
      } else {
        console.error('Invalid API response:', result)
      }
    } catch (error) {
      console.error('Error fetching devices:', error)
    } finally {
      setLoading(false)
    }
  }

  // ดึงข้อมูลครั้งแรกและอัพเดทอัตโนมัติทุก 5 วินาที
  useEffect(() => {
    fetchDevices()
    const interval = setInterval(fetchDevices, 5000)
    return () => clearInterval(interval)
  }, [])

  const toggleView = (id: number) => {
    setNodes(prev =>
      prev.map(n =>
        n.id === id
          ? { ...n, view: n.view === "info" ? "control" : "info" }
          : n
      )
    )
  }

  const toggleEdit = (id: number) => {
    setNodes(prev =>
      prev.map(n =>
        n.id === id ? { ...n, editing: !n.editing } : n
      )
    )
  }

  const updateName = (id: number, name: string) => {
    setNodes(prev =>
      prev.map(n =>
        n.id === id ? { ...n, name } : n
      )
    )
  }

  const startWatering = async (id: number) => {
    setNodes(prev =>
      prev.map(n =>
        n.id === id ? { ...n, waterStatus: "watering" } : n
      )
    )

    await new Promise(res => setTimeout(res, 2000))
    const success = Math.random() > 0.2

    setNodes(prev =>
      prev.map(n =>
        n.id === id
          ? { ...n, waterStatus: success ? "success" : "error" }
          : n
      )
    )

    setTimeout(() => {
      setNodes(prev =>
        prev.map(n =>
          n.id === id ? { ...n, waterStatus: "idle" } : n
        )
      )
    }, 3000)
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-6xl mx-auto px-6 py-16 space-y-10">

        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-semibold">ศูนย์ควบคุมโหนด</h1>
          {!loading && (
            <p className="text-sm text-gray-500">
              อัพเดทอัตโนมัติทุก 5 วินาที
            </p>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
            <span className="ml-3 text-gray-500">กำลังโหลดข้อมูล...</span>
          </div>
        ) : nodes.length === 0 ? (
          <div className="text-center py-20 text-gray-500">
            ไม่พบข้อมูลโหนด
          </div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
            {nodes.map(node => (
              <NodeCard
                key={node.id}
                node={node}
                onToggleView={toggleView}
                onWater={startWatering}
                onEdit={toggleEdit}
                onNameChange={updateName}
              />
            ))}
          </div>
        )}

      </div>
    </div>
  )
}

/* ================= NODE CARD ================= */

function NodeCard({
  node,
  onToggleView,
  onWater,
  onEdit,
  onNameChange
}: any) {

  const batteryPercent = node.batteryVoltage 
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(((node.batteryVoltage - 3.6) / 0.6) * 100)
        )
      )
    : 0

  const batteryColor =
    batteryPercent > 60
      ? "bg-green-500"
      : batteryPercent > 30
      ? "bg-yellow-500"
      : "bg-red-500"

  return (
    <Card className="rounded-2xl border shadow-sm transition-all">

      <CardHeader>
        <CardTitle className="flex justify-between items-center text-base">

          <div>
            {node.editing ? (
              <div className="flex items-center gap-2">
                <Input
                  value={node.name}
                  onChange={(e) => onNameChange(node.id, e.target.value)}
                  className="h-8 text-sm"
                />
                <button
                  onClick={() => onEdit(node.id)}
                  className="p-1 rounded-md bg-green-500 text-white hover:scale-105 transition"
                >
                  <Check className="h-4 w-4" />
                </button>
              </div>
            ) : (
              node.name
            )}

            <div className="flex items-center gap-1 text-xs mt-1">
              {node.online ? (
                <>
                  <Wifi className="h-4 w-4 text-green-600" />
                  <span className="text-green-600">ออนไลน์</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-4 w-4 text-red-500" />
                  <span className="text-red-500">ออฟไลน์</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!node.editing && (
              <button
                onClick={() => onEdit(node.id)}
                className="p-2 rounded-lg hover:bg-gray-100 transition"
              >
                <Pencil className="h-4 w-4 text-gray-500" />
              </button>
            )}

            <button
              onClick={() => onToggleView(node.id)}
              className="p-2 rounded-lg hover:bg-gray-100 transition"
            >
              {node.view === "info" ? (
                <Sprout className="h-4 w-4 text-gray-600" />
              ) : (
                <ArrowLeft className="h-4 w-4 text-gray-600" />
              )}
            </button>
          </div>

        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-5">

        {node.view === "info" && (
          <>
            {!node.online ? (
              <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                <WifiOff className="h-12 w-12 mb-3" />
                <p className="text-sm">โหนดออฟไลน์</p>
                <p className="text-xs mt-1">ไม่มีข้อมูล</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <Metric 
                    icon={<Thermometer className="h-4 w-4 text-orange-500" />} 
                    label="อุณหภูมิ" 
                    value={node.temperature !== null ? `${node.temperature.toFixed(1)} °C` : '-'} 
                  />
                  <Metric 
                    icon={<Droplets className="h-4 w-4 text-blue-500" />} 
                    label="ความชื้นอากาศ" 
                    value={node.humidity !== null ? `${node.humidity.toFixed(0)} %` : '-'} 
                  />
                  <Metric 
                    icon={<Droplets className="h-4 w-4 text-green-600" />} 
                    label="ความชื้นดิน" 
                    value={node.soil !== null ? `${node.soil.toFixed(0)} %` : '-'} 
                  />
                  <Metric 
                    icon={<Sun className="h-4 w-4 text-yellow-500" />} 
                    label="แสง" 
                    value={node.light !== null ? `${node.light.toFixed(0)} lux` : '-'} 
                  />
                </div>

                {node.batteryVoltage !== null && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Battery className="h-4 w-4" />
                        แบตเตอรี่
                      </span>
                      <span>{batteryPercent}%</span>
                    </div>
                    <div className="h-2 bg-gray-200 rounded-full">
                      <div
                        className={`h-2 rounded-full transition-all ${batteryColor}`}
                        style={{ width: `${batteryPercent}%` }}
                      />
                    </div>
                  </div>
                )}

                <Metric 
                  icon={<RefreshCw className="h-4 w-4 text-gray-500" />} 
                  label="อัปเดตล่าสุด" 
                  value={node.updatedAt} 
                />
              </>
            )}
          </>
        )}

        {node.view === "control" && (
          <div className="flex flex-col items-center justify-center py-8">

            {!node.online ? (
              <div className="flex flex-col items-center text-gray-400">
                <WifiOff className="h-12 w-12 mb-3" />
                <p className="text-sm">ไม่สามารถควบคุมได้</p>
                <p className="text-xs mt-1">โหนดออฟไลน์</p>
              </div>
            ) : (
              <button
                onClick={() => onWater(node.id)}
                disabled={node.waterStatus === "watering"}
                className={`
                  w-44 h-44 rounded-full flex flex-col items-center justify-center
                  text-white text-lg font-semibold transition-all duration-300
                  shadow-xl backdrop-blur-md
                  ${
                    node.waterStatus === "watering"
                      ? "bg-gradient-to-br from-yellow-400 to-yellow-600 animate-pulse"
                      : node.waterStatus === "success"
                      ? "bg-gradient-to-br from-green-400 to-green-600"
                      : node.waterStatus === "error"
                      ? "bg-gradient-to-br from-red-400 to-red-600"
                      : "bg-gradient-to-br from-blue-500 to-indigo-600 hover:scale-105"
                  }
                `}
              >
                {node.waterStatus === "watering" ? (
                  <Loader2 className="animate-spin mb-2" />
                ) : (
                  <Sprout className="mb-2" />
                )}

                {node.waterStatus === "watering"
                  ? "กำลังรดน้ำ..."
                  : node.waterStatus === "success"
                  ? "รดน้ำแล้ว"
                  : node.waterStatus === "error"
                  ? "ผิดพลาด"
                  : "รดน้ำต้นไม้"}
              </button>
            )}

          </div>
        )}

      </CardContent>
    </Card>
  )
}

/* ================= METRIC ================= */

function Metric({ icon, label, value }: any) {
  return (
    <div className="flex items-start gap-2">
      {icon}
      <div>
        <div className="text-xs text-muted-foreground">
          {label}
        </div>
        <div className="font-semibold">{value}</div>
      </div>
    </div>
  )
}