"use client"

import type React from "react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

import { login, setCurrentUser } from "@/lib/auth"
import { Eye, EyeOff, ShieldCheck } from "lucide-react"

export function LoginForm() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setLoading(true)

    try {
      const result = await login(email, password)

      if (result?.user) {
        setCurrentUser(result.user)

        // Redirect based on role
        if (result.user.role === "admin") {
          router.push("/admin")
        } else {
          router.push("/dashboard")
        }
      }
    } catch (err: any) {
      setError(err?.message || "เกิดข้อผิดพลาดในการเข้าสู่ระบบ")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative w-full max-w-md lg:max-w-lg">

      {/* glow */}
      <div className="absolute -inset-2 rounded-3xl bg-gradient-to-br from-blue-200/50 to-cyan-200/50 blur-xl -z-10" />

      <Card className="rounded-3xl bg-white/90 backdrop-blur border border-blue-100 shadow-xl">
        <CardHeader className="text-center space-y-3 pb-6">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600">
            <ShieldCheck className="h-6 w-6" />
          </div>

          <CardTitle className="text-2xl lg:text-3xl font-bold">
            เข้าสู่ระบบ
          </CardTitle>

          <CardDescription className="text-sm lg:text-base">
            WSN IoT Platform – ระบบจัดการเซ็นเซอร์บนคลาวด์
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleLogin} className="space-y-5">

            <div className="space-y-2">
              <Label>อีเมล</Label>
              <Input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@wsn.com"
                className="h-11 bg-blue-50/60"
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label>รหัสผ่าน</Label>
                <Link href="/forgot-password" className="text-xs text-blue-600 hover:underline font-medium">
                  ลืมรหัสผ่าน?
                </Link>
              </div>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-11 bg-blue-50/60 pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
                  aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="text-sm text-red-600 bg-red-50 rounded p-2 text-center">
                {error}
              </div>
            )}

            <Button className="w-full h-11 bg-blue-600 hover:bg-blue-700">
              {loading ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
            </Button>

            <div className="text-center text-sm text-muted-foreground">
              ยังไม่มีบัญชีผู้ใช้?{" "}
              <Link href="/signup" className="text-blue-600 font-medium">
                สมัครสมาชิก
              </Link>
            </div>

            <div className="rounded-xl bg-blue-50 p-3 text-sm text-slate-600">
              <p className="font-semibold text-slate-700">Demo Account</p>
              <p>user@wsn.com / admin@wsn.com</p>
              <p>password: password123</p>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
