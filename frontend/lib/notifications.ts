import type { SensorThreshold, NotificationAlert } from "@/types"

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"

export interface EmailNotificationResult {
  success: boolean
  skipped?: boolean
  transportMode?: "smtp" | "dev-log" | string
  message?: string
  error?: string
}

export async function sendEmailNotification(to: string, subject: string, message: string) {
  try {
    const response = await fetch(`${API_URL}/api/notifications/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, subject, message }),
    })

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
      return {
        success: false,
        error: data?.error || "Failed to send email",
      } as EmailNotificationResult
    }

    return {
      success: Boolean(data?.success ?? true),
      skipped: Boolean(data?.skipped),
      transportMode: data?.transportMode,
      message: data?.message,
    } as EmailNotificationResult
  } catch (error) {
    console.error("Email notification error:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Email notification error",
    } as EmailNotificationResult
  }
}

export interface NotificationPreferencesPayload {
  email: string
  emailEnabled: boolean
  pushEnabled: boolean
}

export async function getNotificationPreferences(email: string) {
  try {
    const response = await fetch(`${API_URL}/api/notifications/preferences/${encodeURIComponent(email)}`)
    const data = await response.json()
    return data.success ? data.data : null
  } catch (error) {
    console.error("Error fetching notification preferences:", error)
    return null
  }
}

export async function saveNotificationPreferences(payload: NotificationPreferencesPayload) {
  try {
    const response = await fetch(`${API_URL}/api/notifications/preferences`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    const data = await response.json()
    return data.success ? data.data : null
  } catch (error) {
    console.error("Error saving notification preferences:", error)
    return null
  }
}

export function checkTimeForLightControl() {
  const now = new Date()
  const hour = now.getHours()

  // เช้า (6:00-8:00) - ควรปิดไฟ
  if (hour >= 6 && hour < 8) {
    return { shouldChange: true, action: "off", reason: "เวลาเช้า" }
  }

  // มืด (18:00-20:00) - ควรเปิดไฟ
  if (hour >= 18 && hour < 20) {
    return { shouldChange: true, action: "on", reason: "เวลามืด" }
  }

  return { shouldChange: false, action: null, reason: null }
}

// ==================== THRESHOLD API ====================

export async function createThreshold(threshold: Omit<SensorThreshold, "id" | "createdAt" | "updatedAt">) {
  try {
    const response = await fetch(`${API_URL}/api/thresholds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(threshold),
    })
    const data = await response.json()
    return data.success ? data.data : null
  } catch (error) {
    console.error("Error creating threshold:", error)
    return null
  }
}

export async function getThresholdsByDevice(deviceId: string): Promise<SensorThreshold[]> {
  try {
    const response = await fetch(`${API_URL}/api/thresholds/device/${deviceId}`)
    const data = await response.json()
    return data.success ? data.data : []
  } catch (error) {
    console.error("Error fetching thresholds:", error)
    return []
  }
}

export async function updateThreshold(id: string, updates: Partial<SensorThreshold>) {
  try {
    const response = await fetch(`${API_URL}/api/thresholds/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    })
    const data = await response.json()
    return data.success ? data.data : null
  } catch (error) {
    console.error("Error updating threshold:", error)
    return null
  }
}

export async function deleteThreshold(id: string) {
  try {
    const response = await fetch(`${API_URL}/api/thresholds/${id}`, {
      method: "DELETE",
    })
    const data = await response.json()
    return data.success
  } catch (error) {
    console.error("Error deleting threshold:", error)
    return false
  }
}

// ==================== NOTIFICATION API ====================

export async function getNotificationsByDevice(deviceId: string, limit = 50): Promise<NotificationAlert[]> {
  try {
    const response = await fetch(`${API_URL}/api/alerts/device/${deviceId}?limit=${limit}`)
    const data = await response.json()
    return data.success ? data.data : []
  } catch (error) {
    console.error("Error fetching notifications:", error)
    return []
  }
}

export async function getUnreadNotifications(): Promise<NotificationAlert[]> {
  try {
    const response = await fetch(`${API_URL}/api/alerts/unread`)
    const data = await response.json()
    return data.success ? data.data : []
  } catch (error) {
    console.error("Error fetching unread notifications:", error)
    return []
  }
}

export async function markNotificationAsRead(id: string) {
  try {
    const response = await fetch(`${API_URL}/api/alerts/${id}/read`, {
      method: "PUT",
    })
    const data = await response.json()
    return data.success
  } catch (error) {
    console.error("Error marking notification as read:", error)
    return false
  }
}

export async function deleteNotification(id: string) {
  try {
    const response = await fetch(`${API_URL}/api/alerts/${id}`, {
      method: "DELETE",
    })
    const data = await response.json()
    return data.success
  } catch (error) {
    console.error("Error deleting notification:", error)
    return false
  }
}

export async function createTestAlert(input: {
  deviceId: string
  sensorType?: string
  value?: number
  message?: string
  level?: "info" | "warning" | "error" | "critical"
  userEmail?: string
  forceEmail?: boolean
}) {
  try {
    const response = await fetch(`${API_URL}/api/alerts/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    const data = await response.json()
    if (!response.ok || !data?.success) return null
    return data as {
      success: true
      notification: NotificationAlert
      email?: {
        recipient: string | null
        sent: boolean
        skippedReason: string | null
        transportMode?: string
      }
    }
  } catch (error) {
    console.error("Error creating test alert:", error)
    return null
  }
}

// ==================== BROWSER NOTIFICATION ====================

export async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    console.log("This browser does not support notifications")
    return false
  }

  if (Notification.permission === "granted") {
    return true
  }

  if (Notification.permission !== "denied") {
    const permission = await Notification.requestPermission()
    return permission === "granted"
  }

  return false
}

export function showBrowserNotification(title: string, options?: NotificationOptions) {
  if (Notification.permission === "granted") {
    // เล่นเสียงกระดิ่ง
    playNotificationSound()
    
    new Notification(title, {
      icon: "/icon-192x192.png",
      badge: "/icon-192x192.png",
      ...options,
    })
  }
}

export function playNotificationSound() {
  try {
    // สร้างเสียงกระดิ่งด้วย Web Audio API
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
    const oscillator = audioContext.createOscillator()
    const gainNode = audioContext.createGain()

    oscillator.connect(gainNode)
    gainNode.connect(audioContext.destination)

    // ตั้งค่าเสียง (ความถี่ 800Hz = เสียงกระดิ่ง)
    oscillator.frequency.value = 800
    oscillator.type = "sine"

    // ตั้งค่าระดับเสียง
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime)
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5)

    // เล่นเสียง
    oscillator.start(audioContext.currentTime)
    oscillator.stop(audioContext.currentTime + 0.5)

    console.log("🔔 Notification sound played")
  } catch (error) {
    console.error("Failed to play notification sound:", error)
  }
}

export function showThresholdAlert(alert: NotificationAlert) {
  const title = `⚠️ แจ้งเตือนค่าเซ็นเซอร์เกินขีดจำกัด`
  const options: NotificationOptions = {
    body: alert.message,
    icon: "/icon-192x192.png",
    badge: "/icon-192x192.png",
    tag: alert.id,
    requireInteraction: alert.severity === "critical" || alert.severity === "error",
    vibrate: alert.severity === "critical" ? [200, 100, 200] : [200],
  }

  showBrowserNotification(title, options)
}
