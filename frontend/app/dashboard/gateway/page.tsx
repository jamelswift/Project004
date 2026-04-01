"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { io, type Socket } from "socket.io-client"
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
  ArrowLeft,
  Power,
  RotateCcw,
} from "lucide-react"

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
const RELAY_PIN = 5

type WaterStatus = "idle" | "publishing" | "waiting-feedback" | "success" | "error"
type RelayState = 0 | 1 | null

type NodeType = {
  id: number
  deviceId: string
  mac: string | null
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
  relayPin: number
  relayState: RelayState
  feedbackAt: string | null
  statusMessage: string
}

type DeviceAPIResponse = {
  deviceId: string
  name: string
  location: string
  mac: string | null
  temperature: number | null
  humidity: number | null
  light: number | null
  soil: number | null
  battery: number | null
  rssi: number | null
  timestamp: string | null
  status: "online" | "offline"
}

type NodeFeedbackPayload = {
  mac?: string
  mac_address?: string
  pin?: number
  state?: number | boolean | string
}

type NodeFeedbackEvent = {
  topic?: string
  payload?: NodeFeedbackPayload
}

export default function SmartFarmDashboard() {
  const [nodes, setNodes] = useState<NodeType[]>([])
  const [loading, setLoading] = useState(true)
  const [socketConnected, setSocketConnected] = useState(false)

  const fetchDevices = async () => {
    try {
      const response = await fetch(`${API_URL}/api/gateway/devices`, {
        cache: "no-store",
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const result = await response.json()
      console.log("[Fetch] Raw API response:", result)

      if (result.success && Array.isArray(result.data)) {
        console.log("[Fetch] Devices count:", result.data.length)
        setNodes((prev) => {
          const prevByKey = new Map(prev.map((n) => [n.mac || n.deviceId, n]))

          const mapped = Array.from({ length: 5 }, (_, index) => {
            const device = result.data[index] as DeviceAPIResponse | undefined
            const defaultDeviceId = `esp32-${String(index + 1).padStart(2, "0")}`
            const key = device?.mac || device?.deviceId || defaultDeviceId
            const old = prevByKey.get(key)

            return {
              id: index + 1,
              deviceId: device?.deviceId || old?.deviceId || defaultDeviceId,
              mac: device?.mac ?? old?.mac ?? null,
              name: old?.editing ? old.name : (device?.name || `โหนด ${index + 1}`),
              online: device?.status === "online",
              temperature: device?.temperature ?? null,
              humidity: device?.humidity ?? null,
              soil: device?.soil ?? null,
              light: device?.light ?? null,
              batteryVoltage: device?.battery ?? null,
              updatedAt: device?.timestamp
                ? new Date(device.timestamp).toLocaleTimeString("en-GB")
                : "-",
              view: old?.view || "info",
              waterStatus: old?.waterStatus || "idle",
              editing: old?.editing || false,
              relayPin: old?.relayPin || RELAY_PIN,
              relayState: old?.relayState ?? null,
              feedbackAt: old?.feedbackAt || null,
              statusMessage: old?.statusMessage || "",
            }
          })
          
          console.log("[Fetch] Mapped nodes:", mapped.map((n: NodeType) => ({ id: n.id, mac: n.mac, online: n.online, temp: n.temperature })))
          return mapped
        })
      }
    } catch (error) {
      console.error("Error fetching devices:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchDevices()
    const interval = setInterval(fetchDevices, 5000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const socket: Socket = io(API_URL, {
      transports: ["websocket", "polling"],
    })

    socket.on("connect", () => setSocketConnected(true))
    socket.on("disconnect", () => setSocketConnected(false))

    socket.on("node-feedback", (event: NodeFeedbackEvent) => {
      console.log("[Feedback] Received full event:", JSON.stringify(event))
      const payload = event?.payload || {}
      const mac = payload.mac || payload.mac_address
      const pin = Number(payload.pin ?? RELAY_PIN)
      const stateRaw = payload.state

      console.log("[Feedback] Parsed - MAC:", mac, "PIN:", pin, "State:", stateRaw, "Type:", typeof stateRaw)

      if (!mac || Number.isNaN(pin)) {
        console.warn("[Feedback] Invalid MAC or PIN - skipping")
        return
      }

      // ตรวจสอบว่า state ตรงกับ node ไหน
      console.log("[Feedback] Finding node with MAC:", mac)
      
      let relayState: RelayState = null
      // State: 1 = Relay เปิด (ON), 0 = Relay ปิด (OFF)
      if (stateRaw === 1 || stateRaw === "1") relayState = 1
      if (stateRaw === 0 || stateRaw === "0") relayState = 0

      setNodes((prev) =>
        prev.map((node) => {
          if (node.mac !== mac || node.relayPin !== pin) return node
          console.log("[Feedback] Matched node:", node.mac, "Setting relayState to:", relayState)
          return {
            ...node,
            relayState,
            waterStatus: "success",
            feedbackAt: new Date().toLocaleTimeString("en-GB"),
            statusMessage:
              relayState === 1
                ? `ผ่านสัญญาณ GPIO ${pin}: เปิด`
                : relayState === 0
                ? `ผ่านสัญญาณ GPIO ${pin}: ปิด`
                : `ผ่านสัญญาณ GPIO ${pin}: ไม่ทราบ`,
          }
        })
      )
    })

    return () => {
      socket.disconnect()
    }
  }, [])

  const toggleView = (id: number) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === id
          ? { ...n, view: n.view === "info" ? "control" : "info" }
          : n
      )
    )
  }

  const toggleEdit = (id: number) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, editing: !n.editing } : n)))
  }

  const updateName = (id: number, name: string) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, name } : n)))
  }

  const sendControlCommand = async (id: number, cmd: 0 | 1 | 99) => {
    const node = nodes.find((n) => n.id === id)

    if (!node || !node.mac || !node.online) {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === id
            ? { ...n, waterStatus: "error", statusMessage: "โหนดออฟไลน์หรือ MAC ขาด" }
            : n
        )
      )
      return
    }

    setNodes((prev) =>
      prev.map((n) =>
        n.id === id
          ? {
              ...n,
              waterStatus: "publishing",
              statusMessage: cmd === 99 ? "กำลังส่งคำสั่งรีบูต..." : "กำลังส่งคำสั่งควบคุม...",
            }
          : n
      )
    )

    try {
      const payload = {
        mac: node.mac,
        cmd,
        pin: cmd === 99 ? 0 : node.relayPin,
      }

      console.log("[Control] Sending command:", payload)

      const response = await fetch(`${API_URL}/api/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      const result = await response.json()
      console.log("[Control] API response:", result)
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "Publish command failed")
      }

      if (cmd === 99) {
        setNodes((prev) =>
          prev.map((n) =>
            n.id === id
              ? {
                  ...n,
                  waterStatus: "success",
                  statusMessage: "ส่งคำสั่งรีบูตแล้ว โหนดอาจออฟไลน์ชั่วขณะ",
                }
              : n
          )
        )
        return
      }

      setNodes((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                waterStatus: "waiting-feedback",
                statusMessage: "ส่งคำสั่งแล้ว รอปะจำหมายจากโหนด...",
              }
            : n
        )
      )

      setTimeout(() => {
        setNodes((prev) =>
          prev.map((n) => {
            if (n.id !== id || n.waterStatus !== "waiting-feedback") return n
            console.warn("[Timeout] Node", id, "did not receive feedback after 10s")
            return {
              ...n,
              waterStatus: "error",
              statusMessage: "หมดเวลาปะจำหมาย โปรดตรวจสอบว่าโหนดออนไลน์หรือไม่",
            }
          })
        )
      }, 10000) // 10 วินาที - เวลากำหนดรอ feedback จากโหนด
    } catch (error: any) {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                waterStatus: "error",
                statusMessage: error?.message || "การควบคุมล้มเหลว",
              }
            : n
        )
      )
    }
  }

  const onlineCount = useMemo(() => nodes.filter((n) => n.online).length, [nodes])

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-6xl mx-auto px-6 py-16 space-y-10">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-semibold">ศูนย์ควบคุมโหนด</h1>
            <p className="text-sm text-gray-500 mt-1">
              ออนไลน์ {onlineCount}/{nodes.length || 5} โหนด, อัปเดตทุก 5 วินาที
            </p>
          </div>
          <div className="text-sm">
            <span className={socketConnected ? "text-green-600" : "text-red-500"}>
              {socketConnected ? "ปะจำหมาย: เชื่อมต่อแล้ว" : "ปะจำหมาย: ไม่เชื่อมต่อ"}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
            <span className="ml-3 text-gray-500">กำลังโหลดอุปกรณ์...</span>
          </div>
        ) : nodes.length === 0 ? (
          <div className="min-h-[420px] flex items-center justify-center">
            <div className="text-center">
              <p className="text-4xl font-semibold text-gray-800">ไม่พบโหนด</p>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
            {nodes.map((node) => (
              <NodeCard
                key={node.id}
                node={node}
                onToggleView={toggleView}
                onControl={sendControlCommand}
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

type NodeCardProps = {
  node: NodeType
  onToggleView: (id: number) => void
  onControl: (id: number, cmd: 0 | 1 | 99) => void
  onEdit: (id: number) => void
  onNameChange: (id: number, name: string) => void
}

function calculateBatteryPercentage(voltageAtPinMv: number) {
  if (!Number.isFinite(voltageAtPinMv)) return 0

  // รองรับข้อมูลแบตจากซอฟต์แวร์ได้ 3 รูปแบบ: %, V, หรือ mV ที่ขา ADC
  const raw = voltageAtPinMv
  let percentage: number

  if (raw >= 0 && raw <= 5) {
    // กรณี API ส่งเป็นแรงดันแบตจริงหน่วยโวลต์ (เช่น 3.78V)
    percentage = ((raw - 3.0) * 100) / (4.2 - 3.0)
  } else if (raw > 5 && raw <= 100) {
    // กรณี API ส่งค่าเปอร์เซ็นต์มาแล้ว
    percentage = raw
  } else if (raw > 100 && raw < 10000) {
    // กรณี API ส่งเป็น mV ที่ขา ADC (ต้องคูณ divider ratio ก่อน)
    const batteryVoltageMv = raw * 2.133
    percentage = ((batteryVoltageMv - 3000) * 100) / (4200 - 3000)
  } else {
    percentage = 0
  }

  if (percentage > 100) percentage = 100
  if (percentage < 0) percentage = 0

  return Math.round(percentage)
}

function NodeCard({ node, onToggleView, onControl, onEdit, onNameChange }: NodeCardProps) {
  const batteryPercent =
    node.batteryVoltage !== null
      ? calculateBatteryPercentage(node.batteryVoltage)
      : 0

  const batteryColor = "bg-green-500"

  const relayLabel =
    node.relayState === 0 ? "ปิด" : node.relayState === 1 ? "เปิด" : "ไม่ทราบ"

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
            <div className="text-[11px] text-gray-500 mt-1">MAC: {node.mac || "-"}</div>
          </div>

          <div className="flex items-center gap-2">
            {!node.editing && (
              <button onClick={() => onEdit(node.id)} className="p-2 rounded-lg hover:bg-gray-100 transition">
                <Pencil className="h-4 w-4 text-gray-500" />
              </button>
            )}

            <button onClick={() => onToggleView(node.id)} className="p-2 rounded-lg hover:bg-gray-100 transition">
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
                <p className="text-xs mt-1">ไม่มีข้อมูลสด</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <Metric
                    icon={<Thermometer className="h-4 w-4 text-orange-500" />}
                    label="อุณหภูมิ"
                    value={node.temperature !== null ? `${node.temperature.toFixed(1)} °C` : "-"}
                  />
                  <Metric
                    icon={<Droplets className="h-4 w-4 text-blue-500" />}
                    label="ความชื้นในอากาศ"
                    value={node.humidity !== null ? `${node.humidity.toFixed(0)} %` : "-"}
                  />
                  <Metric
                    icon={<Droplets className="h-4 w-4 text-green-600" />}
                    label="ความชื้นในดิน"
                    value={node.soil !== null ? `${node.soil.toFixed(0)} %` : "-"}
                  />
                  <Metric
                    icon={<Sun className="h-4 w-4 text-yellow-500" />}
                    label="ความเข้มแสง"
                    value={node.light !== null ? `${node.light.toFixed(0)} lux` : "-"}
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
                      <div className={`h-2 rounded-full transition-all ${batteryColor}`} style={{ width: `${batteryPercent}%` }} />
                    </div>
                  </div>
                )}

                <Metric icon={<RefreshCw className="h-4 w-4 text-gray-500" />} label="อัปเดตล่าสุด" value={node.updatedAt} />
              </>
            )}
          </>
        )}

        {node.view === "control" && (
          <div className="space-y-4">
            {!node.online ? (
              <div className="flex flex-col items-center text-gray-400 py-8">
                <WifiOff className="h-12 w-12 mb-3" />
                <p className="text-sm">ไม่สามารถควบคุมได้</p>
                <p className="text-xs mt-1">โหนดออฟไลน์</p>
              </div>
            ) : (
              <>
                <div className="text-sm border rounded-lg p-3 bg-gray-50 space-y-1">
                  <div className="text-xs text-gray-600">{(node.statusMessage || "พร้อมที่จะส่งคำสั่ง").replace(/ผ่านสัญญาณ GPIO\s*\d+\s*:\s*/g, "")}</div>
                  {node.feedbackAt && <div className="text-[11px] text-gray-500">ปะจำหมายล่าสุด: {node.feedbackAt}</div>}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => onControl(node.id, 1)}
                    disabled={node.waterStatus === "publishing" || node.waterStatus === "waiting-feedback"}
                    className="h-11 rounded-lg bg-emerald-600 text-white text-sm font-medium disabled:opacity-60"
                  >
                    เปิด
                  </button>
                  <button
                    onClick={() => onControl(node.id, 0)}
                    disabled={node.waterStatus === "publishing" || node.waterStatus === "waiting-feedback"}
                    className="h-11 rounded-lg bg-red-600 text-white text-sm font-medium disabled:opacity-60"
                  >
                    ปิด
                  </button>
                  <button
                    onClick={() => onControl(node.id, 99)}
                    disabled={node.waterStatus === "publishing" || node.waterStatus === "waiting-feedback"}
                    className="h-11 rounded-lg bg-amber-500 text-white text-sm font-medium disabled:opacity-60"
                  >
                    รีบูต
                  </button>
                </div>

                <div className="flex justify-center pt-2">
                  {node.waterStatus === "publishing" || node.waterStatus === "waiting-feedback" ? (
                    <Loader2 className="h-5 w-5 animate-spin text-yellow-600" />
                  ) : node.waterStatus === "success" ? (
                    <Power className="h-5 w-5 text-green-600" />
                  ) : node.waterStatus === "error" ? (
                    <RotateCcw className="h-5 w-5 text-red-500" />
                  ) : (
                    <Sprout className="h-5 w-5 text-gray-500" />
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

type MetricProps = {
  icon: ReactNode
  label: string
  value: string
}

function Metric({ icon, label, value }: MetricProps) {
  return (
    <div className="flex items-start gap-2">
      {icon}
      <div>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="font-semibold">{value}</div>
      </div>
    </div>
  )
}
