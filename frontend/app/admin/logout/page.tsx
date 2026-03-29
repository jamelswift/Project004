"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { logout } from "@/lib/auth"

export default function AdminLogoutPage() {
  const router = useRouter()

  useEffect(() => {
    let isMounted = true

    const handleLogout = async () => {
      await logout()
      if (isMounted) {
        router.replace("/")
      }
    }

    void handleLogout()

    return () => {
      isMounted = false
    }
  }, [router])

  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm text-slate-600 shadow-sm">
        กำลังออกจากระบบ...
      </div>
    </div>
  )
}
