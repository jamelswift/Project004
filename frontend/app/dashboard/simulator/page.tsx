"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { getCurrentUser } from "@/lib/auth"

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

import {
  Thermometer,
  Droplets,
  Sun,
  CloudRain,
  Wind,
  Lightbulb,
  Power,
  Fan,
  Sprout,
  Play,
  Pause,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Cpu,
} from "lucide-react"

import { SensorSimulator, ActuatorSimulator, analyzePlantCondition } from "@/lib/simulator"
import type { SimulatorData, ActuatorState, PlantCondition } from "@/types"

/* ============================= */
/* Sensor Metric Card            */
/* ============================= */
function SensorMetricCard({
  icon,
  label,
  value,
  unit,
  gradient,
}: {
  icon: React.ReactNode
  label: string
  value: string
  unit: string
  gradient: string
}) {
  return (
    <Card className={`h-full ${gradient} text-white border-none shadow-xl hover:scale-105 hover:shadow-2xl transition-all duration-300 backdrop-blur-sm`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2 text-white/90">
          {icon}
          {label}
        </CardTitle>
      </CardHeader>

      <CardContent className="pt-2 pb-6">
        <div className="text-4xl font-bold text-white">
          {value}
          <span className="text-base ml-1">{unit}</span>
        </div>
      </CardContent>
    </Card>
  )
}

/* ============================= */
/* Main Page                     */
/* ============================= */
export default function SimulatorPage() {
  const router = useRouter()

  const [sensorData, setSensorData] = useState<SimulatorData>({
    temperature: 28,
    humidity: 65,
    light: 5000,
    rain: 0,
    pm25: 35,
    timestamp: new Date().toISOString(),
  })

  const [manual, setManual] = useState({
    temperature: "28",
    humidity: "65",
    light: "5000",
    rain: "0",
    pm25: "35",
  })

  const [isRunning, setIsRunning] = useState(false)
  const [isManualMode, setIsManualMode] = useState(false)

  const [actuatorState, setActuatorState] = useState<ActuatorState>({
    led: "off",
    relay: "off",
    fan: 0,
    sprinkler: "off",
  })

  const [plantCondition, setPlantCondition] = useState<PlantCondition | null>(null)

  const [simulator] = useState(() => new SensorSimulator())
  const [actuatorSim] = useState(() => new ActuatorSimulator())

  useEffect(() => {
    const user = getCurrentUser()
    if (!user) router.push("/")
    return () => simulator.stop()
  }, [router, simulator])

  /* ============================= */
  /* Control Functions             */
  /* ============================= */
  const startSimulation = () => {
    setIsRunning(true)
    setIsManualMode(false)

    simulator.start((data) => {
      setSensorData(data)
      setPlantCondition(analyzePlantCondition(data))
      setActuatorState(actuatorSim.autoControl(data))
    })
  }

  const stopSimulation = () => {
    setIsRunning(false)
    simulator.stop()
  }

  const applyManualValues = () => {
    const data: SimulatorData = {
      temperature: Number(manual.temperature),
      humidity: Number(manual.humidity),
      light: Number(manual.light),
      rain: Number(manual.rain),
      pm25: Number(manual.pm25),
      timestamp: new Date().toISOString(),
    }

    setSensorData(data)
    setPlantCondition(analyzePlantCondition(data))
    setActuatorState(actuatorSim.autoControl(data))
    setIsManualMode(true)
  }

  const resetSimulation = () => {
    stopSimulation()
    setPlantCondition(null)
    setIsManualMode(false)
  }

  /* ============================= */
  /* Render                        */
  /* ============================= */
  return (
    <div className="min-h-screen bg-muted/30">
      <main className="max-w-[1400px] mx-auto px-8 py-12 space-y-12">

        {/* ===== Header ===== */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-4xl font-bold tracking-tight">
              จำลองเซ็นเซอร์เสมือนจริง
            </h1>
            <p className="text-sm text-muted-foreground mt-2 max-w-xl">
              สภาพแวดล้อมการจำลองเพื่อทดสอบเซ็นเซอร์ IoT และตรรมวิธีควบคุมอัตโนมัติ
            </p>
          </div>
          <Badge variant="outline" className="border-blue-400 text-blue-600">
            🧪 โหมดการจำลอง
          </Badge>
        </div>

        {/* ===== Simulation Control ===== */}
        <Card className="bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 text-white border-none shadow-xl backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Cpu className="h-5 w-5 text-white" />
              การควบคุมการจำลอง
            </CardTitle>
            <CardDescription className="text-white/80">
              ควบคุมการเริ่ม หยุด และรีเซ็ตการจำลองระบบ
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-4">
            {!isRunning ? (
              <Button onClick={startSimulation} size="lg" className="bg-white text-blue-600 hover:bg-white/90">
                <Play className="h-4 w-4 mr-2" />
                เริ่มการจำลอง
              </Button>
            ) : (
              <Button variant="destructive" onClick={stopSimulation} size="lg" className="bg-red-500 hover:bg-red-600">
                <Pause className="h-4 w-4 mr-2" />
                หยุดการจำลอง
              </Button>
            )}
            <Button onClick={resetSimulation} size="lg" className="bg-white/20 border-white/30 text-white hover:bg-white/30">
              <RefreshCw className="h-4 w-4 mr-2" />
              รีเซ็ต
            </Button>
          </CardContent>
        </Card>

        {/* ===== Manual Input ===== */}
        <Card className="bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 text-white border-none shadow-xl backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Sliders className="h-5 w-5 text-white" />
              ป้อนเซ็นเซอร์ด้วยตนเอง
            </CardTitle>
            <CardDescription className="text-white/80">
              ป้อนค่าเซ็นเซอร์ด้วยตนเองเพื่อทดสอบสถานการณ์
            </CardDescription>
          </CardHeader>
          <CardContent className="grid md:grid-cols-5 gap-6">
            {[
              { key: "temperature", label: "อุณหภูมิ (°C)" },
              { key: "humidity", label: "ความชื้น (%)" },
              { key: "light", label: "แสง (Lux)" },
              { key: "rain", label: "ฝน (มม./ชม.)" },
              { key: "pm25", label: "PM2.5 (µg/m³)" },
            ].map((item) => (
              <div key={item.key} className="space-y-1">
                <Label className="text-white">{item.label}</Label>
                <Input
                  type="number"
                  value={manual[item.key as keyof typeof manual] ?? ""}
                  onChange={(e) =>
                    setManual((prev) => ({ ...prev, [item.key]: e.target.value }))
                  }
                  disabled={isRunning}
                  className="bg-white border-white/60 text-black placeholder:text-slate-500 font-medium"
                />
              </div>
            ))}
            <div className="md:col-span-5">
              <Button onClick={applyManualValues} disabled={isRunning} className="bg-white text-emerald-600 hover:bg-white/90">
                <CheckCircle2 className="h-4 w-4 mr-2" />
                ปรับใช้ค่าด้วยตนเอง
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* ===== Sensor Data ===== */}
        <section>
          <h2 className="text-3xl font-semibold mb-2 flex items-center gap-3">
            <Thermometer className="h-7 w-7 text-red-500" />
            ข้อมูลเซ็นเซอร์
            {isManualMode && <Badge className="bg-green-600">ด้วยตนเอง</Badge>}
          </h2>

          <p className="text-sm text-muted-foreground mb-6">
            อัพเดทล่าสุด: {new Date(sensorData.timestamp).toLocaleString("th-TH")}
          </p>

          <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-6">
            <SensorMetricCard icon={<Thermometer className="h-4 w-4 text-white" />} label="อุณหภูมิ" value={sensorData.temperature.toFixed(1)} unit="°C" gradient="bg-gradient-to-br from-red-500 via-pink-500 to-rose-600" />
            <SensorMetricCard icon={<Droplets className="h-4 w-4 text-white" />} label="ความชื้น" value={sensorData.humidity.toFixed(1)} unit="%" gradient="bg-gradient-to-br from-blue-500 via-cyan-500 to-teal-600" />
            <SensorMetricCard icon={<Sun className="h-4 w-4 text-white" />} label="แสง" value={sensorData.light.toFixed(0)} unit="Lux" gradient="bg-gradient-to-br from-amber-500 via-orange-500 to-yellow-600" />
            <SensorMetricCard icon={<CloudRain className="h-4 w-4 text-white" />} label="ฝน" value={sensorData.rain.toFixed(1)} unit="มม./ชม." gradient="bg-gradient-to-br from-cyan-500 via-sky-500 to-blue-600" />
            <SensorMetricCard icon={<Wind className="h-4 w-4 text-white" />} label="PM2.5" value={(sensorData.pm25 ?? 0).toFixed(0)} unit="µg/m³" gradient="bg-gradient-to-br from-slate-500 via-gray-500 to-zinc-600" />
          </div>
        </section>

        {/* ===== Actuator Status ===== */}
        <section>
          <h2 className="text-2xl font-semibold mb-4 flex items-center gap-2">
            <Power className="h-6 w-6 text-blue-600" />
            สถานะตัวกระตุ้น
            <Badge variant="secondary">การควบคุมอัตโนมัติ</Badge>
          </h2>

          <div className="grid md:grid-cols-4 gap-6">
            {[
              { label: "LED", value: actuatorState.led, icon: <Lightbulb className="h-4 w-4" />, gradient: "bg-gradient-to-br from-yellow-500 via-amber-500 to-orange-600" },
              { label: "รีเลย์", value: actuatorState.relay, icon: <Power className="h-4 w-4" />, gradient: "bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-600" },
              { label: "พัดลม", value: `${actuatorState.fan}%`, icon: <Fan className="h-4 w-4" />, gradient: "bg-gradient-to-br from-sky-500 via-blue-500 to-indigo-600" },
              { label: "สปริงเกอร์", value: actuatorState.sprinkler, icon: <Droplets className="h-4 w-4" />, gradient: "bg-gradient-to-br from-teal-500 via-emerald-500 to-green-600" },
            ].map((act) => (
              <Card key={act.label} className={`h-full ${act.gradient} text-white border-none shadow-xl hover:scale-105 hover:shadow-2xl transition-all duration-300 backdrop-blur-sm`}>
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2 text-white">
                    {act.icon}
                    {act.label}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Badge className="bg-white/20 text-white border-none">{act.value}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* ===== Plant Condition Analysis ===== */}
        {plantCondition && (
          <Card className="bg-gradient-to-br from-lime-500 via-green-500 to-emerald-600 text-white border-none shadow-xl backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-white">
                <Sprout className="h-5 w-5 text-white" />
              การวิเคราะห์สภาพต้นไม้
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-white/90">
              <div>
                สถานะ: <strong className="text-white">{plantCondition.status}</strong>
              </div>
              {plantCondition.alerts.length > 0 && (
                <div className="flex items-center gap-2 bg-red-500/30 p-2 rounded-lg">
                  <AlertTriangle className="h-4 w-4" />
                  {plantCondition.alerts.join(", ")}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ===== Simulator Overview ===== */}
        <Card className="bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-600 text-white border-none shadow-xl backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Cpu className="h-5 w-5 text-white" />
              เกี่ยวกับ Simulator
            </CardTitle>
            <CardDescription className="text-white/80">
              ภาพรวมโครงสร้างและแนวคิดการทำงานของระบบจำลอง
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-white/90">
            <div className="flex items-start gap-3">
              <Thermometer className="h-5 w-5 text-white mt-0.5" />
              <span>
                <strong className="text-white">Sensor Engine:</strong> จำลองข้อมูลจากเซ็นเซอร์ทั้งหมด (อุณหภูมิ ความชื้น แสง ฝน PM2.5)
              </span>
            </div>
            <div className="flex items-start gap-3">
              <Sliders className="h-5 w-5 text-white mt-0.5" />
              <span>
                <strong className="text-white">Manual Mode:</strong> ป้อนค่าเซ็นเซอร์ด้วยตนเองเพื่อทดสอบสถานการณ์
              </span>
            </div>
            <div className="flex items-start gap-3">
              <Power className="h-5 w-5 text-white mt-0.5" />
              <span>
                <strong className="text-white">Engine ตัวกระตุ้น:</strong> ควบคุมอุปกรณ์อัตโนมัติ (LED, รีเลย์, พัดลม, สปริงเกอร์)
              </span>
            </div>
            <div className="flex items-start gap-3">
              <Sprout className="h-5 w-5 text-white mt-0.5" />
              <span>
                <strong className="text-white">Plant Analysis:</strong> วิเคราะห์สภาพสวน/ต้นไม้และให้คำแนะนำการดูแล
              </span>
            </div>
          </CardContent>
        </Card>

      </main>
    </div>
  )
}
