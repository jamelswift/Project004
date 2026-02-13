"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { registerUser, setCurrentUser } from "@/lib/auth"
import { UserPlus, Loader2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"

export default function SignupPage() {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const validatePassword = () => {
    const hasLetter = /[a-zA-Z]/.test(password)
    const hasNumber = /[0-9]/.test(password)

    if (password.length < 6) {
      return "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"
    }
    if (!hasLetter || !hasNumber) {
      return "รหัสผ่านต้องประกอบด้วยตัวอักษรและตัวเลข"
    }
    if (password !== confirmPassword) {
      return "รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน"
    }
    return ""
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    if (!name.trim()) {
      setError("กรุณากรอกชื่อ-นามสกุล")
      return
    }

    if (!email.trim()) {
      setError("กรุณากรอกอีเมล")
      return
    }

    const validationError = validatePassword()
    if (validationError) {
      setError(validationError)
      return
    }

    setLoading(true)

    try {
      const result = await registerUser(email, password, name)
      
      if (result?.user) {
        setCurrentUser(result.user)
        router.push("/dashboard")
      }
    } catch (err: any) {
      setError(err?.message || "เกิดข้อผิดพลาดในการสมัครสมาชิก")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-cyan-500 via-blue-500 to-purple-600 flex items-center justify-center px-4">
      <div className="w-full max-w-6xl grid lg:grid-cols-2 gap-12 items-center">
        {/* LEFT CONTENT */}
        <section className="max-w-xl space-y-8">
          <div className="space-y-3">
            <h1 className="text-5xl md:text-6xl font-black tracking-tight text-white">
              เริ่มต้นใช้งาน
              <span className="block text-yellow-300 mt-2">WSN IoT Platform</span>
            </h1>
            <p className="text-xl text-white/90 font-medium">สมัครสมาชิกฟรี เพื่อเริ่มจัดการระบบ IoT ของคุณ</p>
          </div>

          <p className="text-white/90 text-lg">
            สร้างบัญชีผู้ใช้งานและเริ่มต้นจัดการระบบเซ็นเซอร์และอุปกรณ์ควบคุมแบบไร้สายบนคลาวด์
          </p>

          <ul className="space-y-3 text-white">
            <li className="flex items-start gap-3">
              <span className="mt-1 h-2 w-2 rounded-full bg-yellow-300 shadow-lg" />
              เข้าถึงแดชบอร์ดข้อมูลแบบเรียลไทม์
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-2 w-2 rounded-full bg-blue-500" />
              ควบคุมอุปกรณ์ได้จากทุกที่ทุกเวลา
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-2 w-2 rounded-full bg-yellow-300 shadow-lg" />
              รับการแจ้งเตือนอัตโนมัติผ่านอีเมล
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-2 w-2 rounded-full bg-yellow-300 shadow-lg" />
              รองรับ AWS IoT Core และ Weather API
            </li>
          </ul>

          <div className="rounded-2xl bg-yellow-400/20 backdrop-blur-sm px-5 py-4 text-base text-white border-2 border-yellow-300/30 shadow-lg">
            <span className="font-bold text-yellow-200">💡 Tip:</span> ฟอร์มจะปรับเป็นแนวตั้งอัตโนมัติเมื่อเปิดบนมือถือ
          </div>
        </section>

        {/* RIGHT CARD */}
        <section className="flex justify-center lg:justify-end">
          <div className="relative w-full max-w-md lg:max-w-lg">
            <div className="absolute -inset-2 rounded-3xl bg-gradient-to-br from-cyan-300/30 to-purple-300/30 blur-2xl -z-10 animate-pulse" />

            <div className="rounded-3xl bg-white backdrop-blur-sm border-4 border-white/50 shadow-2xl p-8">
              <div className="text-center space-y-3 pb-6">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-lg">
                  <UserPlus className="h-8 w-8" />
                </div>

                <h2 className="text-3xl lg:text-4xl font-black bg-gradient-to-r from-cyan-600 to-blue-600 bg-clip-text text-transparent">สมัครสมาชิก</h2>

                <p className="text-sm lg:text-base text-muted-foreground">
                  WSN IoT Platform – ระบบจัดการเซ็นเซอร์บนคลาวด์
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>ชื่อ–นามสกุล</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="กรอกชื่อ–นามสกุล"
                    className="h-11 bg-blue-50/60"
                  />
                </div>

                <div className="space-y-2">
                  <Label>อีเมล</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@wsn.com"
                    className="h-11 bg-blue-50/60"
                  />
                </div>

                <div className="space-y-2">
                  <Label>รหัสผ่าน</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-11 bg-blue-50/60"
                  />
                  <p className="text-xs text-muted-foreground">
                    รหัสผ่านอย่างน้อย 6 ตัวอักษร และต้องมีตัวอักษรกับตัวเลข
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>ยืนยันรหัสผ่าน</Label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-11 bg-blue-50/60"
                  />
                </div>

                {error && (
                  <div className="rounded-lg bg-red-50 px-3 py-3 text-sm text-red-600 border border-red-200">
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-gradient-to-r from-cyan-600 via-blue-600 to-purple-600 hover:from-cyan-700 hover:via-blue-700 hover:to-purple-700 text-white font-bold shadow-lg hover:shadow-xl transition-all hover:scale-105"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      กำลังสมัครสมาชิก...
                    </>
                  ) : (
                    "สมัครสมาชิก"
                  )}
                </Button>

                <p className="text-center text-sm text-gray-600">
                  มีบัญชีอยู่แล้ว?{" "}
                  <Link href="/" className="text-cyan-600 font-bold hover:underline">
                    เข้าสู่ระบบ
                  </Link>
                </p>
              </form>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
