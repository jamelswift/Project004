"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Settings, FileText } from "lucide-react"

export function Sidebar() {
    const pathname = usePathname()

    const routes = [
        { label: "แดชบอร์ด", href: "/dashboard" },
        { label: "อุปกรณ์", href: "/dashboard/devices" },
        { label: "เกตเวย์", href: "/dashboard/gateway" },
        { label: "ระบบควบคุม", href: "/dashboard/system" },
        { label: "การแจ้งเตือน", href: "/dashboard/alerts" },
        { label: "การตั้งเวลา", href: "/dashboard/schedule" },
        { label: "สภาพอากาศ", href: "/dashboard/weather" },
        { label: "จำลองระบบ", href: "/dashboard/simulator" },
        { label: "เชื่อมต่อคลาวด์", href: "/dashboard/aws-iot" },
    ]

    const isActive = (href: string) => {
        if (href === "/dashboard") {
            return pathname === "/dashboard" || pathname === "/dashboard/"
        }
        return pathname.startsWith(href)
    }

    return (
        <header className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-zinc-200">
            <div className="max-w-screen-2xl mx-auto h-16 px-8 flex items-center justify-between">
                <Link href="/dashboard" className="flex items-center gap-3">
                    <div className="w-8 h-8 flex items-center justify-center rounded-md border border-zinc-300 text-sm font-semibold text-zinc-900">
                        Z
                    </div>
                    <div className="leading-tight">
                        <div className="text-base font-semibold text-zinc-900 tracking-wide">
                            zentro
                        </div>
                        <div className="text-xs text-zinc-500">
                            แพลตฟอร์ม IoT ที่รวมศูนย์และใช้บนคลาวด์
                        </div>
                    </div>
                </Link>

                <nav className="flex items-center gap-8 text-[15px] whitespace-nowrap">
                    {routes.map((route) => (
                        <Link
                            key={route.href}
                            href={route.href}
                            className={`transition-all duration-200 ${
                                isActive(route.href)
                                    ? "text-black font-semibold"
                                    : "text-zinc-500 hover:text-black"
                            }`}
                        >
                            {route.label}
                        </Link>
                    ))}
                </nav>

                <div className="flex items-center gap-6 text-zinc-600">
                    <Link href="/docs" className="hover:text-black transition">
                        <FileText className="w-5 h-5" />
                    </Link>
                    <Link href="/dashboard/settings" className="hover:text-black transition">
                        <Settings className="w-5 h-5" />
                    </Link>
                </div>
            </div>
        </header>
    )
}
