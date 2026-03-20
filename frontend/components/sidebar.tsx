"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Settings, FileText, User, LogOut } from "lucide-react"
import { getCurrentUser, logout } from "@/lib/auth"
import type { User as UserType } from "@/types"
import { Button } from "@/components/ui/button"
import { MobileNav } from "@/components/mobile-nav"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function Sidebar() {
    const pathname = usePathname()
    const router = useRouter()
    const [user, setUser] = useState<UserType | null>(null)

    useEffect(() => {
        setUser(getCurrentUser())
    }, [])

    const handleLogout = async () => {
        await logout()
        router.push("/")
    }

    const routes = [
        { label: "แดชบอร์ด", href: "/dashboard" },
        { label: "อุปกรณ์", href: "/dashboard/devices" },
        { label: "เกตเวย์", href: "/dashboard/gateway" },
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
            <div className="max-w-screen-2xl mx-auto h-16 px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
                <Link href="/dashboard" className="flex items-center gap-3">
                    <div className="w-8 h-8 flex items-center justify-center rounded-md border border-zinc-300 text-sm font-semibold text-zinc-900">
                        Z
                    </div>
                    <div className="leading-tight">
                        <div className="text-base font-semibold text-zinc-900 tracking-wide">
                            zentro
                        </div>
                        <div className="hidden lg:block text-xs text-zinc-500">
                            แพลตฟอร์ม IoT ที่รวมศูนย์และใช้บนคลาวด์
                        </div>
                    </div>
                </Link>

                <nav className="hidden xl:flex items-center gap-8 text-[15px] whitespace-nowrap">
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

                <div className="flex items-center gap-2 sm:gap-4 text-zinc-600">
                    <Link href="/docs" className="hidden sm:inline-flex hover:text-black transition">
                        <FileText className="w-5 h-5" />
                    </Link>
                    <Link href="/dashboard/settings" className="hidden sm:inline-flex hover:text-black transition">
                        <Settings className="w-5 h-5" />
                    </Link>

                    <MobileNav />

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="rounded-full border border-zinc-300 hover:bg-zinc-100">
                                <User className="w-5 h-5" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuLabel className="text-sm">
                                {user?.name || user?.email || "บัญชีผู้ใช้"}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild>
                                <Link href="/dashboard/profile">โปรไฟล์</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                                <Link href="/dashboard/settings">ตั้งค่า</Link>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={handleLogout} className="text-sm">
                                <LogOut className="w-4 h-4 mr-2" />
                                ออกจากระบบ
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
        </header>
    )
}
