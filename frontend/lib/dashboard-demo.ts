const round = (value: number) => Math.round(value * 10) / 10

// Use Bangkok time so the light curve follows the demo site's day/night cycle.
function sample(time: number) {
  const hour = (time / 3600000 + 7) % 24
  const daylight = Math.max(0, Math.sin((hour - 6) * Math.PI / 12))
  const heat = Math.cos((hour - 14) * Math.PI / 12)
  const ripple = Math.sin(time / 180000) + 0.4 * Math.cos(time / 18000)
  // Short fluctuations make individual samples visible in the live window.
  const breeze = Math.sin(time / 12500) + 0.45 * Math.cos(time / 6200)
  return {
    timestamp: new Date(time).toISOString(),
    temperature: round(28 + 4 * heat + 0.3 * ripple - 0.45 * breeze),
    humidity: round(71 - 12 * heat + ripple + 1.8 * breeze),
    light: round(2 + 0.6 * Math.sin(time / 8600) + daylight * (88 + 3 * ripple - 3 * breeze)),
    soil: round(60 - 6 * heat + 2 * Math.sin(time / 4200000) + 0.5 * ripple + 0.5 * Math.cos(time / 9500)),
    node: "เฉลี่ย 5 โหนด",
  }
}

const windows = {
  "5m": { count: 60, step: 5_000 },
  "1h": { count: 60, step: 60_000 },
  "24h": { count: 96, step: 900_000 },
  "7d": { count: 168, step: 3_600_000 },
}

export function demoSnapshot(now: number, range: keyof typeof windows) {
  const { count, step } = windows[range]
  // Keep past readings fixed. Each tick drops the oldest live sample and adds one.
  const tick = Math.floor(now / 5000) * 5000
  const end = Math.ceil(tick / step) * step
  const history = Array.from({ length: count + 1 }, (_, i) =>
    sample(i === count ? tick : end - (count - i) * step)
  )
  const latest = history[history.length - 1]
  const devices = [94, 82, 76, 63, 48].map((battery, i) => ({
    deviceId: "HW-0" + (i + 1),
    name: "Node " + String.fromCharCode(65 + i),
    mac: "02:00:00:00:00:0" + (i + 1),
    status: "online",
    battery,
    rssi: -46 - 5 * i,
    timestamp: latest.timestamp,
    temperature: round(latest.temperature + (i - 2) * 0.4),
    humidity: round(latest.humidity - (i - 2) * 1.2),
  }))
  return { latest, history, devices }
}
