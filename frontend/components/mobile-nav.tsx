"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  LayoutDashboard,
  Radio,
  Settings,
  FileText,
  Cloud,
  Thermometer,
  Clock,
  Book,
  Bell,
  Cpu,
  Menu,
  X,
} from "lucide-react"

interface MobileNavProps extends React.HTMLAttributes<HTMLDivElement> { }

export function MobileNav({ className }: MobileNavProps) {
  const pathname = usePathname()
  const [isOpen, setIsOpen] = useState(false)

  const routes = [
    {
      label: "แดชบอร์ด",
      icon: LayoutDashboard,
      href: "/dashboard",
      active: pathname === "/dashboard" || pathname === "/dashboard/",
    },
    {
      label: "อุปกรณ์",
      icon: Radio,
      href: "/dashboard/devices",
      active: pathname.startsWith("/dashboard/devices"),
    },
    {
      label: "ระบบควบคุม",
      icon: Cpu,
      href: "/dashboard/system",
      active: pathname.startsWith("/dashboard/system") || pathname.startsWith("/dashboard/control"),
    },
    {
      label: "Gateway",
      icon: Radio,
      href: "/dashboard/gateway",
      active: pathname.startsWith("/dashboard/gateway"),
    },
    {
      label: "การแจ้งเตือน",
      icon: Bell,
      href: "/dashboard/alerts",
      active: pathname.startsWith("/dashboard/alerts"),
    },
    {
      label: "การตั้งเวลา",
      icon: Clock,
      href: "/dashboard/schedule",
      active: pathname.startsWith("/dashboard/schedule"),
    },
    {
      label: "สภาพอากาศ",
      icon: Cloud,
      href: "/dashboard/weather",
      active: pathname.startsWith("/dashboard/weather"),
    },
    {
      label: "จำลองระบบ",
      icon: Book,
      href: "/dashboard/simulator",
      active: pathname.startsWith("/dashboard/simulator"),
    },
    {
      label: "AWS IoT",
      icon: Cloud,
      href: "/dashboard/aws-iot",
      active: pathname === "/dashboard/aws-iot",
    },
  ]

  return (
    <>
      {/* Mobile Menu Button */}
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden rounded-lg"
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </Button>

      {/* Mobile Navigation Drawer */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/30 z-40 md:hidden"
            onClick={() => setIsOpen(false)}
          />
          {/* Drawer */}
          <div className="fixed left-0 top-0 h-screen w-64 bg-gradient-to-b from-blue-600 via-blue-700 to-blue-800 shadow-xl z-50 md:hidden overflow-y-auto">
            <div className="flex flex-col space-y-4 py-6">
              <div className="px-4">
                <div className="flex items-center gap-3 mb-8 px-2">
                  <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-lg">
                    <span className="text-lg font-bold bg-gradient-to-br from-blue-500 to-blue-700 bg-clip-text text-transparent">
                      I
                    </span>
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-white">IoT Manager</h2>
                    <p className="text-xs text-blue-200">ระบบจัดการ IoT</p>
                  </div>
                </div>
                <div className="space-y-1 px-2">
                  {routes.map((route) => (
                    <Link
                      key={route.href}
                      href={route.href}
                      onClick={() => setIsOpen(false)}
                    >
                      <div
                        className={cn(
                          "flex items-center gap-3 px-3 py-2.5 transition-all duration-300 ease-in-out rounded-lg text-sm",
                          route.active
                            ? "bg-white/95 text-blue-700 font-bold shadow-md"
                            : "text-blue-50 hover:bg-white/10 hover:text-white font-medium"
                        )}
                      >
                        <route.icon
                          className={cn(
                            "h-4 w-4 flex-shrink-0",
                            route.active ? "text-blue-700" : "text-blue-200"
                          )}
                        />
                        <span>{route.label}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
              <div className="px-4 mt-auto pt-4">
                <div className="h-px bg-white/20 mb-4"></div>
                <div className="space-y-1 px-2">
                  <Link href="/dashboard/settings" onClick={() => setIsOpen(false)}>
                    <div className="flex items-center gap-3 px-3 py-2.5 text-blue-50 hover:bg-white/10 hover:text-white rounded-lg transition-all duration-300 font-medium text-sm">
                      <Settings className="h-4 w-4 text-blue-200 flex-shrink-0" />
                      <span>ตั้งค่า</span>
                    </div>
                  </Link>
                  <Link href="/docs" onClick={() => setIsOpen(false)}>
                    <div className="flex items-center gap-3 px-3 py-2.5 text-blue-50 hover:bg-white/10 hover:text-white rounded-lg transition-all duration-300 font-medium text-sm">
                      <FileText className="h-4 w-4 text-blue-200 flex-shrink-0" />
                      <span>เอกสาร</span>
                    </div>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  )
}
