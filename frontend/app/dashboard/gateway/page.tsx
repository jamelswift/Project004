"use client"

import { useState } from "react"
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

/* ================= TYPES ================= */

type WaterStatus = "idle" | "watering" | "success" | "error"

type NodeType = {
  id: number
  name: string
  online: boolean
  temperature: number
  humidity: number
  soil: number
  light: number
  batteryVoltage: number
  updatedAt: string
  view: "info" | "control"
  waterStatus: WaterStatus
  editing: boolean
}

/* ================= MOCK DATA ================= */

function generateNodes(): NodeType[] {
  return Array.from({ length: 5 }).map((_, i) => ({
    id: i + 1,
    name: `โหนด ${i + 1}`,
    online: Math.random() > 0.1,
    temperature: 27 + Math.random() * 6,
    humidity: 55 + Math.random() * 25,
    soil: 45 + Math.random() * 35,
    light: 600 + Math.random() * 400,
    batteryVoltage: 3.6 + Math.random() * 0.6,
    updatedAt: new Date().toLocaleTimeString("th-TH"),
    view: "info",
    waterStatus: "idle",
    editing: false
  }))
}

/* ================= MAIN ================= */

export default function SmartFarmDashboard() {
  const [nodes, setNodes] = useState<NodeType[]>(generateNodes())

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

        <div>
          <h1 className="text-2xl font-semibold">ศูนย์ควบคุมโหนด</h1>
        </div>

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

  const batteryPercent = Math.min(
    100,
    Math.max(
      0,
      Math.round(((node.batteryVoltage - 3.6) / 0.6) * 100)
    )
  )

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
            <div className="grid grid-cols-2 gap-4 text-sm">
              <Metric icon={<Thermometer className="h-4 w-4 text-orange-500" />} label="อุณหภูมิ" value={`${node.temperature.toFixed(1)} °C`} />
              <Metric icon={<Droplets className="h-4 w-4 text-blue-500" />} label="ความชื้นอากาศ" value={`${node.humidity.toFixed(0)} %`} />
              <Metric icon={<Droplets className="h-4 w-4 text-green-600" />} label="ความชื้นดิน" value={`${node.soil.toFixed(0)} %`} />
              <Metric icon={<Sun className="h-4 w-4 text-yellow-500" />} label="แสง" value={`${node.light.toFixed(0)} lux`} />
            </div>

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

            <Metric icon={<RefreshCw className="h-4 w-4 text-gray-500" />} label="อัปเดตล่าสุด" value={node.updatedAt} />
          </>
        )}

        {node.view === "control" && (
          <div className="flex flex-col items-center justify-center py-8">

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