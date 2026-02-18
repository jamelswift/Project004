"use client"

import React from "react"

interface ClientWrapperProps {
  children: React.ReactNode
}

/**
 * Wrapper component ที่ suppress hydration warning
 * ใช้สำหรับ components ที่มี dynamic attributes จาก form libraries
 */
export function ClientWrapper({ children }: ClientWrapperProps) {
  return (
    <div suppressHydrationWarning>
      {children}
    </div>
  )
}
