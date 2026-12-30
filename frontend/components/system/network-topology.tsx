"use client"

import { useState } from "react"
import { Battery, Radio, Router, Signal, WifiOff } from "lucide-react"
import styles from "./network-topology.module.css"

export interface GatewayNode {
  id: number
  name: string
  battery: number | null
  online?: boolean
  rssi?: number | null
}

export function NetworkTopology({ nodes }: { nodes: GatewayNode[] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const active = nodes.find(node => node.id === selected)
  const onlineCount = nodes.filter(node => node.online).length
  const split = Math.ceil(nodes.length / 2)
  const points = nodes.map((node, i) => {
    const top = i < split
    const count = top ? split : nodes.length - split
    const x = 50 + ((top ? i : i - split) - (count - 1) / 2) * (100 / split)
    const y = top ? 15 : 85
    return { node, x, y }
  })

  return (
    <div className={styles.panel} role="group" aria-label="แผนผังการเชื่อมต่อกับเกตเวย์">
      <div className={styles.diagram}>
        <svg className={styles.links} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {points.map(({ node, x, y }) => {
            const line = `M ${x} ${y} C ${x} 50 50 ${y} 50 50`
            return (
              <g key={node.id} opacity={active && active.id !== node.id ? 0.32 : 1}>
                <path d={line} stroke={node.online ? "#328baa" : "#64748b"} strokeDasharray={node.online ? undefined : "4 5"} />
                {node.online && <path className={styles.flow} d={line} stroke="#75f9e6" />}
              </g>
            )
          })}
        </svg>
        <div className={styles.gateway}>
          <Router size={24} aria-hidden="true" />
          <strong>Gateway</strong>
          <span>{onlineCount}/{nodes.length} ออนไลน์</span>
        </div>
        {points.map(({ node, x, y }) => (
          <button key={node.id} type="button" className={styles.node}
            style={{ left: x + "%", top: y + "%", width: `min(132px, ${92 / split}%)` }}
            aria-pressed={selected === node.id}
            onClick={() => setSelected(selected === node.id ? null : node.id)}>
            {node.online ? <Radio size={19} /> : <WifiOff size={18} />}
            <span>
              <strong>{node.name}</strong>
              <small data-online={!!node.online}>{node.online ? "ออนไลน์" : "ออฟไลน์"}</small>
            </span>
          </button>
        ))}
      </div>
      <div className={styles.details} aria-live="polite">
        {active ? <>
          <strong>{active.name}</strong>
          <span><Battery size={16} aria-label="แบตเตอรี่" />{active.battery == null ? "—" : active.battery + "%"}</span>
          <span><Signal size={16} aria-label="สัญญาณ" />{active.rssi == null || active.rssi === -999 ? "—" : active.rssi + " dBm"}</span>
        </> : "เลือกจุดเพื่อดูแบตเตอรี่และสัญญาณ"}
      </div>
    </div>
  )
}
