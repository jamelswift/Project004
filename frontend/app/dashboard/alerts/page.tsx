"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { getCurrentUser } from "@/lib/auth"
import ThresholdSettings from "@/components/threshold-settings"
import NotificationCenter from "@/components/notification-center"
import { createTestAlert, getNotificationsByDevice } from "@/lib/notifications"
import { Bell, Settings, TrendingUp, RefreshCw } from "lucide-react"

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"

interface Device {
  deviceId: string
  name: string
  type: string
  status: string
  source: "real" | "simulated"
}

const SIMULATED_DEVICES: Device[] = [
  { deviceId: "SIM_TEMP_001", name: "Simulator Temp #1", type: "sensor", status: "online", source: "simulated" },
  { deviceId: "SIM_HUM_001", name: "Simulator Humidity #1", type: "sensor", status: "online", source: "simulated" },
  { deviceId: "SIM_GATEWAY_001", name: "Simulator Gateway #1", type: "gateway", status: "online", source: "simulated" },
]

export default function AlertsPage() {
  const currentUser = getCurrentUser()
  const [selectedDeviceId, setSelectedDeviceId] = useState("")
  const [devices, setDevices] = useState<Device[]>([])
  const [deviceMode, setDeviceMode] = useState<"all" | "real" | "simulated">("all")
  const [loading, setLoading] = useState(false)
  const [e2eTesting, setE2eTesting] = useState(false)
  const [e2eStatus, setE2eStatus] = useState<string | null>(null)
  const [notificationRefreshToken, setNotificationRefreshToken] = useState(0)

  // ดึง Device List จาก Backend
  useEffect(() => {
    loadDevices()
  }, [])

  const loadDevices = async () => {
    setLoading(true)
    try {
      const response = await fetch(`${API_URL}/api/devices`)
      const data = await response.json()

      const realDevices: Device[] = (Array.isArray(data?.data) ? data.data : [])
        .map((device: any) => ({
          deviceId: String(device.deviceId || ""),
          name: String(device.name || device.deviceId || "Unknown Device"),
          type: String(device.type || "sensor"),
          status: String(device.status || "unknown"),
          source: "real" as const,
        }))
        .filter((device: Device) => Boolean(device.deviceId))

      const mergedDevices = [...realDevices, ...SIMULATED_DEVICES]
      setDevices(mergedDevices)

      if (mergedDevices.length > 0) {
        setSelectedDeviceId(mergedDevices[0].deviceId)
      }
    } catch (error) {
      console.error("Error loading devices:", error)
      setDevices([...SIMULATED_DEVICES])
      setSelectedDeviceId(SIMULATED_DEVICES[0].deviceId)
    }
    setLoading(false)
  }

  const realDevices = devices.filter((device) => device.source === "real")
  const simulatedDevices = devices.filter((device) => device.source === "simulated")
  const filteredDevices =
    deviceMode === "real"
      ? realDevices
      : deviceMode === "simulated"
      ? simulatedDevices
      : devices

  useEffect(() => {
    if (!selectedDeviceId || filteredDevices.some((device) => device.deviceId === selectedDeviceId)) {
      return
    }

    setSelectedDeviceId(filteredDevices[0]?.deviceId || "")
  }, [deviceMode, selectedDeviceId, filteredDevices])

  const handleEndToEndTest = async () => {
    if (!selectedDeviceId) return

    setE2eTesting(true)
    setE2eStatus("กำลังสร้าง test alert...")

    const created = await createTestAlert({
      deviceId: selectedDeviceId,
      sensorType: "temperature",
      value: Number((Math.random() * 20 + 60).toFixed(1)),
      level: "critical",
      message: `E2E Test Alert ${new Date().toLocaleTimeString("th-TH")}`,
      userEmail: currentUser?.email,
      forceEmail: true,
    })

    if (!created?.notification?.id) {
      setE2eStatus("สร้าง test alert ไม่สำเร็จ")
      setE2eTesting(false)
      return
    }

    setE2eStatus("กำลังตรวจสอบว่าเข้า Notification Center...")

    let found = false
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const notifications = await getNotificationsByDevice(selectedDeviceId, 20)
      if (notifications.some((n) => n.id === created.notification.id)) {
        found = true
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 600))
    }

    setNotificationRefreshToken((prev) => prev + 1)

    const emailInfo = created.email
    const emailMessage = emailInfo?.sent
      ? `ส่งเมลสำเร็จไป ${emailInfo.recipient} (${emailInfo.transportMode || "unknown"})`
      : `ไม่ได้ส่งเมล: ${emailInfo?.skippedReason || "unknown"}`

    if (found) {
      setE2eStatus(`สำเร็จ: Alert เข้า Notification Center แล้ว | ${emailMessage}`)
    } else {
      setE2eStatus(`ยังไม่พบใน Notification Center กรุณากดรีเฟรชอีกครั้ง | ${emailMessage}`)
    }

    setE2eTesting(false)
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-black bg-gradient-to-r from-orange-600 via-red-600 to-pink-600 bg-clip-text text-transparent">ระบบแจ้งเตือน</h1>
          <p className="text-lg text-gray-600 mt-2 font-medium">
            ตั้งค่าและจัดการการแจ้งเตือนเมื่อค่าเซ็นเซอร์เกินขีดจำกัด
          </p>
        </div>
      </div>

      {/* Device Selector */}
      <Card className="border-0 shadow-xl bg-gradient-to-br from-orange-500 via-red-500 to-pink-600">
        <CardHeader>
          <CardTitle className="text-2xl font-black text-white">เลือกอุปกรณ์</CardTitle>
          <CardDescription className="text-white/80 text-base font-medium">แยกอุปกรณ์จริงและอุปกรณ์จำลองอย่างชัดเจน</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={deviceMode === "all" ? "secondary" : "outline"} onClick={() => setDeviceMode("all")}>
                ทั้งหมด ({devices.length})
              </Button>
              <Button type="button" size="sm" variant={deviceMode === "real" ? "secondary" : "outline"} onClick={() => setDeviceMode("real")}>
                อุปกรณ์จริง ({realDevices.length})
              </Button>
              <Button type="button" size="sm" variant={deviceMode === "simulated" ? "secondary" : "outline"} onClick={() => setDeviceMode("simulated")}>
                อุปกรณ์จำลอง ({simulatedDevices.length})
              </Button>
            </div>

            <div className="flex gap-2">
              <div className="flex-1">
                <Label htmlFor="deviceSelect" className="block mb-2">อุปกรณ์</Label>
                <select
                  id="deviceSelect"
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="w-full px-4 py-2 border rounded-md bg-background"
                  disabled={loading}
                >
                  <option value="">-- เลือกอุปกรณ์ --</option>
                  {(deviceMode === "all" || deviceMode === "real") && realDevices.length > 0 && (
                    <optgroup label="อุปกรณ์จริง">
                      {realDevices.map((device) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.name} ({device.deviceId}) - {device.status === "online" ? "🟢 ออนไลน์" : "🔴 ออฟไลน์"}
                        </option>
                      ))}
                    </optgroup>
                  )}

                  {(deviceMode === "all" || deviceMode === "simulated") && simulatedDevices.length > 0 && (
                    <optgroup label="อุปกรณ์จำลอง">
                      {simulatedDevices.map((device) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.name} ({device.deviceId}) - 🧪 จำลอง
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div className="flex items-end">
                <Button 
                  variant="outline" 
                  size="icon"
                  onClick={loadDevices}
                  disabled={loading}
                  title="รีเฟรชรายชื่ออุปกรณ์"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                </Button>
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleEndToEndTest}
                  disabled={!selectedDeviceId || e2eTesting}
                >
                  {e2eTesting ? "กำลังทดสอบครบวงจร..." : "ทดสอบครบวงจร + อีเมล"}
                </Button>
              </div>
            </div>

            {e2eStatus && (
              <div className="text-sm bg-white/90 text-black rounded-md px-3 py-2">
                {e2eStatus}
              </div>
            )}
            
            {filteredDevices.length === 0 && !loading && (
              <div className="text-sm text-muted-foreground bg-yellow-50 dark:bg-yellow-950/20 p-3 rounded-md">
                ⚠️ ไม่พบอุปกรณ์ในหมวดที่เลือก
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {selectedDeviceId && (
        <>
          <Tabs defaultValue="notifications" className="space-y-4">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="notifications" className="flex items-center gap-2">
                <Bell className="w-4 h-4" />
                การแจ้งเตือน
              </TabsTrigger>
              <TabsTrigger value="settings" className="flex items-center gap-2">
                <Settings className="w-4 h-4" />
                ตั้งค่าขีดจำกัด
              </TabsTrigger>
            </TabsList>

            <TabsContent value="notifications" className="space-y-4">
              <NotificationCenter deviceId={selectedDeviceId} refreshToken={notificationRefreshToken} />
            </TabsContent>

            <TabsContent value="settings" className="space-y-4">
              <ThresholdSettings deviceId={selectedDeviceId} />
            </TabsContent>
          </Tabs>

          {/* คำแนะนำ */}
          <Card className="border-0 shadow-xl bg-gradient-to-br from-cyan-500 via-blue-500 to-indigo-600">
            <CardHeader>
              <CardTitle className="flex items-center gap-3 text-white">
                <div className="h-10 w-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <span className="text-2xl font-black">คำแนะนำการใช้งาน</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-base text-white font-medium">
              <p>
                <strong>1. ตั้งค่าขีดจำกัด:</strong> กำหนดค่าต่ำสุด (Min) หรือค่าสูงสุด (Max)
                สำหรับแต่ละประเภทเซ็นเซอร์
              </p>
              <p>
                <strong>2. เปิดการแจ้งเตือน:</strong> เลือกช่องทางการแจ้งเตือนผ่าน Email หรือ
                Browser Notification
              </p>
              <p>
                <strong>3. ตรวจสอบการแจ้งเตือน:</strong> ดูประวัติการแจ้งเตือนทั้งหมดในแท็บ
                "การแจ้งเตือน"
              </p>
              <p>
                <strong>4. Browser Notification:</strong> อย่าลืมอนุญาตการแจ้งเตือนบน Browser
                เพื่อรับการแจ้งเตือนแบบ Real-time
              </p>
              <p className="mt-4">
                <strong>ตัวอย่างค่าแนะนำ:</strong>
                <br />• อุณหภูมิ: 15-35°C
                <br />• ความชื้น: 30-80%
                <br />• PM2.5: 0-50 µg/m³
              </p>
            </CardContent>
          </Card>
        </>
      )}

      {!selectedDeviceId && devices.length > 0 && (
        <Card className="border-yellow-500/50 bg-yellow-50 dark:bg-yellow-950/20">
          <CardContent className="pt-6">
            <p className="text-yellow-800 dark:text-yellow-300">
              👆 กรุณาเลือกอุปกรณ์ด้านบนเพื่อเริ่มต้นใช้งาน
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
