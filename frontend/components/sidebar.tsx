"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Settings, FileText, User, LogOut, ChevronDown } from "lucide-react"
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
    const [user, setUser] = useState<UserType | null>(null)

    useEffect(() => {
        setUser(getCurrentUser())
    }, [])

    const handleLogout = async () => {
        await logout()
        setUser(null)
        window.location.replace(`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/`)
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
            return pathname === "/" || pathname === "/dashboard" || pathname === "/dashboard/"
        }
        return pathname.startsWith(href)
    }

    return (
        <header className="fixed left-0 right-0 top-0 z-50 border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <div className="max-w-screen-2xl mx-auto h-16 px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
                <Link href="/dashboard" className="flex items-center gap-2 sm:gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-lg font-semibold text-white">
                        Z
                    </div>
                    <div className="hidden min-[355px]:block leading-tight">
                        <div className="text-base font-semibold tracking-wide text-zinc-900 dark:text-zinc-100">
                            zentro
                        </div>
                    </div>
                </Link>

                <nav className="hidden xl:flex items-center gap-4 2xl:gap-7 text-[15px] whitespace-nowrap">
                    {routes.slice(0, 4).map((route) => (
                        <Link
                            key={route.href}
                            href={route.href}
                            aria-current={isActive(route.href) ? "page" : undefined}
                            className={`rounded-lg px-3 py-2 transition-colors ${
                                isActive(route.href)
                                    ? "font-medium bg-blue-600/15 text-blue-700 dark:text-blue-300"
                                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                            }`}
                        >
                            {route.label}
                        </Link>
                    ))}
                    <DropdownMenu>
                        <DropdownMenuTrigger className="flex items-center gap-1 rounded-lg px-3 py-2 text-zinc-700 dark:text-zinc-200">
                            {routes.slice(4).find(route => isActive(route.href))?.label || "เพิ่มเติม"}
                            <ChevronDown size={16} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {routes.slice(4).map(route => (
                                <DropdownMenuItem key={route.href} asChild>
                                    <Link href={route.href}>{route.label}</Link>
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </nav>

                <div className="flex items-center shrink-0 gap-2 text-zinc-600 dark:text-zinc-300 sm:gap-4">
                    <Link href="/docs" aria-label="คู่มือ" className="hidden transition hover:text-zinc-900 dark:hover:text-zinc-100 sm:inline-flex">
                        <FileText className="w-5 h-5" />
                    </Link>
                    <Link href="/dashboard/settings" aria-label="ตั้งค่า" className="hidden transition hover:text-zinc-900 dark:hover:text-zinc-100 sm:inline-flex">
                        <Settings className="w-5 h-5" />
                    </Link>

                    <MobileNav />

                    {!user ? (
                        <div className="flex items-center gap-2 whitespace-nowrap text-sm sm:gap-4">
                            <Link href="/login" className="py-2 hover:text-blue-500 dark:hover:text-white">
                                เข้าสู่ระบบ
                            </Link>
                            <Button asChild size="sm" className="bg-blue-600 px-2 text-white hover:bg-blue-700 sm:px-4">
                                <Link href="/signup">สมัครสมาชิก</Link>
                            </Button>
                        </div>
                    ) : (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="rounded-full border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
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
                    )}
                </div>
            </div>
        </header>
    )
}
