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

          const mapped = result.data.map((device: DeviceAPIResponse, index: number) => {
            const key = device.mac || device.deviceId
            const old = prevByKey.get(key)

            return {
              id: index + 1,
              deviceId: device.deviceId,
              mac: device.mac,
              name: old?.editing ? old.name : device.name,
              online: device.status === "online",
              temperature: device.temperature,
              humidity: device.humidity,
              soil: device.soil,
              light: device.light,
              batteryVoltage: device.battery,
              updatedAt: device.timestamp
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
          
          console.log("[Fetch] Mapped nodes:", mapped.map(n => ({ id: n.id, mac: n.mac, online: n.online, temp: n.temperature })))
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
      console.log("[Feedback] Received:", event)
      const payload = event?.payload || {}
      const mac = payload.mac || payload.mac_address
      const pin = Number(payload.pin ?? RELAY_PIN)
      const stateRaw = payload.state

      console.log("[Feedback] Parsed - MAC:", mac, "PIN:", pin, "State:", stateRaw)

      if (!mac || Number.isNaN(pin)) {
        console.warn("[Feedback] Invalid MAC or PIN")
        return
      }

      let relayState: RelayState = null
      if (stateRaw === 1 || stateRaw === "1" || stateRaw === true) relayState = 0
      if (stateRaw === 0 || stateRaw === "0" || stateRaw === false) relayState = 1

      setNodes((prev) =>
        prev.map((node) => {
          if (node.mac !== mac || node.relayPin !== pin) return node
          return {
            ...node,
            relayState,
            waterStatus: relayState === null ? "idle" : "success",
            feedbackAt: new Date().toLocaleTimeString("en-GB"),
            statusMessage:
              relayState === 0
                ? `Relay GPIO ${pin}: ON`
                : relayState === 1
                ? `Relay GPIO ${pin}: OFF`
                : "Feedback received",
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
            ? { ...n, waterStatus: "error", statusMessage: "Node offline or MAC missing" }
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
              statusMessage: cmd === 99 ? "Publishing reboot command..." : "Publishing relay command...",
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
                  statusMessage: "Reboot command sent. Node may go offline briefly.",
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
                statusMessage: "Command published. Waiting for node feedback...",
              }
            : n
        )
      )

      setTimeout(() => {
        setNodes((prev) =>
          prev.map((n) => {
            if (n.id !== id || n.waterStatus !== "waiting-feedback") return n
            return {
              ...n,
              waterStatus: "error",
              statusMessage: "Feedback timeout. Please retry.",
            }
          })
        )
      }, 8000)
    } catch (error: any) {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                waterStatus: "error",
                statusMessage: error?.message || "Control command failed",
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
            <h1 className="text-2xl font-semibold">Node Control Center</h1>
            <p className="text-sm text-gray-500 mt-1">
              Online {onlineCount}/{nodes.length || 5} nodes, refresh every 5s
            </p>
          </div>
          <div className="text-sm">
            <span className={socketConnected ? "text-green-600" : "text-red-500"}>
              {socketConnected ? "Feedback: Connected" : "Feedback: Disconnected"}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
            <span className="ml-3 text-gray-500">Loading devices...</span>
          </div>
        ) : nodes.length === 0 ? (
          <div className="text-center py-20 text-gray-500">No nodes found</div>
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

function NodeCard({ node, onToggleView, onControl, onEdit, onNameChange }: NodeCardProps) {
  const batteryPercent =
    node.batteryVoltage !== null
      ? Math.min(100, Math.max(0, Math.round(((node.batteryVoltage - 3.6) / 0.6) * 100)))
      : 0

  const batteryColor =
    batteryPercent > 60
      ? "bg-green-500"
      : batteryPercent > 30
      ? "bg-yellow-500"
      : "bg-red-500"

  const relayLabel =
    node.relayState === 0 ? "ON" : node.relayState === 1 ? "OFF" : "UNKNOWN"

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
                  <span className="text-green-600">Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-4 w-4 text-red-500" />
                  <span className="text-red-500">Offline</span>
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
                <p className="text-sm">Node offline</p>
                <p className="text-xs mt-1">No live data</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <Metric
                    icon={<Thermometer className="h-4 w-4 text-orange-500" />}
                    label="Temperature"
                    value={node.temperature !== null ? `${node.temperature.toFixed(1)} C` : "-"}
                  />
                  <Metric
                    icon={<Droplets className="h-4 w-4 text-blue-500" />}
                    label="Air Humidity"
                    value={node.humidity !== null ? `${node.humidity.toFixed(0)} %` : "-"}
                  />
                  <Metric
                    icon={<Droplets className="h-4 w-4 text-green-600" />}
                    label="Soil Moisture"
                    value={node.soil !== null ? `${node.soil.toFixed(0)} %` : "-"}
                  />
                  <Metric
                    icon={<Sun className="h-4 w-4 text-yellow-500" />}
                    label="Light"
                    value={node.light !== null ? `${node.light.toFixed(0)} lux` : "-"}
                  />
                </div>

                {node.batteryVoltage !== null && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Battery className="h-4 w-4" />
                        Battery
                      </span>
                      <span>{batteryPercent}%</span>
                    </div>
                    <div className="h-2 bg-gray-200 rounded-full">
                      <div className={`h-2 rounded-full transition-all ${batteryColor}`} style={{ width: `${batteryPercent}%` }} />
                    </div>
                  </div>
                )}

                <Metric icon={<RefreshCw className="h-4 w-4 text-gray-500" />} label="Last Update" value={node.updatedAt} />
              </>
            )}
          </>
        )}

        {node.view === "control" && (
          <div className="space-y-4">
            {!node.online ? (
              <div className="flex flex-col items-center text-gray-400 py-8">
                <WifiOff className="h-12 w-12 mb-3" />
                <p className="text-sm">Control unavailable</p>
                <p className="text-xs mt-1">Node offline</p>
              </div>
            ) : (
              <>
                <div className="text-sm border rounded-lg p-3 bg-gray-50 space-y-1">
                  <div>Relay GPIO {node.relayPin}: <span className="font-semibold">{relayLabel}</span></div>
                  <div className="text-xs text-gray-600">{node.statusMessage || "Ready to publish command"}</div>
                  {node.feedbackAt && <div className="text-[11px] text-gray-500">Last feedback: {node.feedbackAt}</div>}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => onControl(node.id, 1)}
                    disabled={node.waterStatus === "publishing" || node.waterStatus === "waiting-feedback"}
                    className="h-11 rounded-lg bg-emerald-600 text-white text-sm font-medium disabled:opacity-60"
                  >
                    ON
                  </button>
                  <button
                    onClick={() => onControl(node.id, 0)}
                    disabled={node.waterStatus === "publishing" || node.waterStatus === "waiting-feedback"}
                    className="h-11 rounded-lg bg-slate-700 text-white text-sm font-medium disabled:opacity-60"
                  >
                    OFF
                  </button>
                  <button
                    onClick={() => onControl(node.id, 99)}
                    disabled={node.waterStatus === "publishing" || node.waterStatus === "waiting-feedback"}
                    className="h-11 rounded-lg bg-amber-500 text-white text-sm font-medium disabled:opacity-60"
                  >
                    REBOOT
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
