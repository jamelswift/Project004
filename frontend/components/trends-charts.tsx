"use client"

import { useState, useEffect } from "react"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts"

interface TrendData {
  time: string
  timestamp: number
  temperature?: number
  humidity?: number
  lightIntensity?: number
  soilMoisture?: number
  batteryLevel?: number
  pointCount?: number
}

interface DateRange {
  startDate: string
  endDate: string
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

// Helper function to get date range from data
const getDateRangeFromData = (dataPoints: TrendData[]): DateRange => {
  if (dataPoints.length === 0) {
    return { startDate: '-', endDate: '-' }
  }
  
  const timestamps = dataPoints
    .map(d => d.timestamp)
    .filter(t => t)
    .sort((a, b) => a - b)
  
  if (timestamps.length === 0) {
    return { startDate: '-', endDate: '-' }
  }
  
  const startDate = new Date(timestamps[0]).toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
  
  const endDate = new Date(timestamps[timestamps.length - 1]).toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
  
  return { startDate, endDate }
}

// Temperature & Humidity Chart
export function TemperatureHumidityChart() {
  const [data, setData] = useState<TrendData[]>([])
  const [loading, setLoading] = useState(true)
  const [dateRange, setDateRange] = useState<DateRange>({ startDate: '-', endDate: '-' })

  useEffect(() => {
    const fetchTrends = async () => {
      try {
        const response = await fetch(`${API_URL}/api/trends/temperature-humidity?hours=24`)
        if (!response.ok) throw new Error('Failed to fetch data')
        const payload = await response.json()
        const chartData = payload.data || []
        setData(chartData)
        setDateRange(getDateRangeFromData(chartData))
      } catch (error) {
        console.error('Failed to fetch temperature trends:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchTrends()
    const interval = setInterval(fetchTrends, 5000)
    return () => clearInterval(interval)
  }, [])

  if (loading) {
    return (
      <div className="h-64 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm flex items-center justify-center shadow-lg">
        <div className="text-center">
          <div className="animate-spin inline-block w-8 h-8 border-4 border-white/30 border-t-white rounded-full"></div>
          <p className="text-white/70 text-sm mt-2">กำลังโหลดข้อมูล...</p>
        </div>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div>
        <div className="h-64 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm flex items-center justify-center shadow-lg">
          <div className="text-center">
            <p className="text-white/70 text-sm">ยังไม่มีข้อมูลกราฟ</p>
          </div>
        </div>
        <p className="text-white/60 text-xs mt-2 text-center">ไม่มีข้อมูล</p>
      </div>
    )
  }

  return (
    <div>
      <div className="h-64 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm shadow-lg overflow-hidden">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
            <XAxis 
              dataKey="time" 
              stroke="rgba(255,255,255,0.7)"
              style={{ fontSize: '12px' }}
            />
            <YAxis stroke="rgba(255,255,255,0.7)" style={{ fontSize: '12px' }} />
            <Tooltip 
              contentStyle={{
                backgroundColor: 'rgba(0, 0, 0, 0.8)',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: '8px',
                color: 'white',
              }}
              formatter={(value) => {
                if (typeof value === 'number') {
                  return value.toFixed(1)
                }
                return value
              }}
            />
            <Legend 
              wrapperStyle={{ color: 'white' }}
              iconType="line"
            />
            <Line
              type="natural"
              dataKey="temperature"
              stroke="#ef4444"
              dot={false}
              strokeWidth={3}
              isAnimationActive={false}
              name="อุณหภูมิ (°C)"
            />
            <Line
              type="natural"
              dataKey="humidity"
              stroke="#00bcd4"
              dot={false}
              strokeWidth={3}
              isAnimationActive={false}
              name="ความชื้น (%)"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-white/60 text-xs mt-2 text-center">
        📅 {dateRange.startDate} ถึง {dateRange.endDate}
      </p>
    </div>
  )
}

// Light Intensity & Soil Moisture Chart
export function LightSoilChart() {
  const [data, setData] = useState<TrendData[]>([])
  const [loading, setLoading] = useState(true)
  const [dateRange, setDateRange] = useState<DateRange>({ startDate: '-', endDate: '-' })

  useEffect(() => {
    const fetchTrends = async () => {
      try {
        const response = await fetch(`${API_URL}/api/trends/light-soil?hours=24`)
        if (!response.ok) throw new Error('Failed to fetch data')
        const payload = await response.json()
        const chartData = payload.data || []
        setData(chartData)
        setDateRange(getDateRangeFromData(chartData))
      } catch (error) {
        console.error('Failed to fetch light/soil trends:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchTrends()
    const interval = setInterval(fetchTrends, 5000)
    return () => clearInterval(interval)
  }, [])

  if (loading) {
    return (
      <div className="h-64 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm flex items-center justify-center shadow-lg">
        <div className="text-center">
          <div className="animate-spin inline-block w-8 h-8 border-4 border-white/30 border-t-white rounded-full"></div>
          <p className="text-white/70 text-sm mt-2">กำลังโหลดข้อมูล...</p>
        </div>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div>
        <div className="h-64 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm flex items-center justify-center shadow-lg">
          <div className="text-center">
            <p className="text-white/70 text-sm">ยังไม่มีข้อมูลกราฟ</p>
          </div>
        </div>
        <p className="text-white/60 text-xs mt-2 text-center">ไม่มีข้อมูล</p>
      </div>
    )
  }

  return (
    <div>
      <div className="h-64 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm shadow-lg overflow-hidden">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
            <XAxis 
              dataKey="time" 
              stroke="rgba(255,255,255,0.7)"
              style={{ fontSize: '12px' }}
            />
            <YAxis stroke="rgba(255,255,255,0.7)" style={{ fontSize: '12px' }} />
            <Tooltip 
              contentStyle={{
                backgroundColor: 'rgba(0, 0, 0, 0.8)',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: '8px',
                color: 'white',
              }}
              formatter={(value) => {
                if (typeof value === 'number') {
                  return value.toFixed(1)
                }
                return value
              }}
            />
            <Legend 
              wrapperStyle={{ color: 'white' }}
              iconType="line"
            />
            <Line
              type="natural"
              dataKey="lightIntensity"
              stroke="#fbbf24"
              dot={false}
              strokeWidth={3}
              isAnimationActive={false}
              name="ความเข้มแสง (%)"
            />
            <Line
              type="natural"
              dataKey="soilMoisture"
              stroke="#10b981"
              dot={false}
              strokeWidth={3}
              isAnimationActive={false}
              name="ความชื้นในดิน (%)"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-white/60 text-xs mt-2 text-center">
        📅 {dateRange.startDate} ถึง {dateRange.endDate}
      </p>
    </div>
  )
}

// Battery Level Chart
export function BatteryChart() {
  const [data, setData] = useState<TrendData[]>([])
  const [loading, setLoading] = useState(true)
  const [dateRange, setDateRange] = useState<DateRange>({ startDate: '-', endDate: '-' })

  useEffect(() => {
    const fetchTrends = async () => {
      try {
        const response = await fetch(`${API_URL}/api/trends/battery?hours=24`)
        if (!response.ok) throw new Error('Failed to fetch data')
        const payload = await response.json()
        const chartData = payload.data || []
        setData(chartData)
        setDateRange(getDateRangeFromData(chartData))
      } catch (error) {
        console.error('Failed to fetch battery trends:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchTrends()
    const interval = setInterval(fetchTrends, 5000)
    return () => clearInterval(interval)
  }, [])

  if (loading) {
    return (
      <div className="h-56 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm flex items-center justify-center shadow-lg">
        <div className="text-center">
          <div className="animate-spin inline-block w-8 h-8 border-4 border-white/30 border-t-white rounded-full"></div>
          <p className="text-white/70 text-sm mt-2">กำลังโหลดข้อมูล...</p>
        </div>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className="h-56 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm flex items-center justify-center shadow-lg">
        <div className="text-center">
          <p className="text-white/70 text-sm">ยังไม่มีข้อมูลกราฟ</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="h-56 rounded-lg sm:rounded-2xl border-2 sm:border-4 border-white/20 bg-white/10 backdrop-blur-sm shadow-lg overflow-hidden">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
            <XAxis 
              dataKey="time" 
              stroke="rgba(255,255,255,0.7)"
              style={{ fontSize: '12px' }}
            />
            <YAxis 
              stroke="rgba(255,255,255,0.7)" 
              style={{ fontSize: '12px' }}
              domain={[0, 4.2]}
            />
            <Tooltip 
              contentStyle={{
                backgroundColor: 'rgba(0, 0, 0, 0.8)',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: '8px',
                color: 'white',
              }}
              formatter={(value) => {
                if (typeof value === 'number') {
                  return value.toFixed(2) + ' V'
                }
                return value
              }}
            />
            <Legend wrapperStyle={{ color: 'white' }} />
            <Line
              type="natural"
              dataKey="batteryLevel"
              stroke="#10b981"
              dot={false}
              strokeWidth={3}
              isAnimationActive={false}
              name="ระดับแบตเตอรี่ (V)"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-white/60 text-xs mt-2 text-center">
        📅 {dateRange.startDate} ถึง {dateRange.endDate}
      </p>
    </div>
  )
}
