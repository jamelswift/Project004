"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { Bell, Moon, Sun, Shield, Key, Globe, Smartphone, Monitor } from "lucide-react"
import { useTheme } from "next-themes"
import { useLanguage } from "@/contexts/language-context"
import { useEffect, useState } from "react"
import { getCurrentUser } from "@/lib/auth"
import {
    getNotificationPreferences,
    requestNotificationPermission,
    saveNotificationPreferences,
    sendEmailNotification,
    showBrowserNotification,
} from "@/lib/notifications"

export default function SettingsPage() {
    const { setTheme, theme } = useTheme()
    const { language, setLanguage, t } = useLanguage()
    const [emailNotifications, setEmailNotifications] = useState(true)
    const [pushNotifications, setPushNotifications] = useState(false)
    const [savingPrefs, setSavingPrefs] = useState(false)
    const [sendingTest, setSendingTest] = useState(false)
    const [testEmailStatus, setTestEmailStatus] = useState<{
        tone: "success" | "warning" | "error"
        text: string
    } | null>(null)
    const currentUser = getCurrentUser()

    useEffect(() => {
        let mounted = true

        const loadPreferences = async () => {
            if (!currentUser?.email) return
            const prefs = await getNotificationPreferences(currentUser.email)
            if (!mounted) return

            if (prefs) {
                setEmailNotifications(Boolean(prefs.emailEnabled))
                setPushNotifications(Boolean(prefs.pushEnabled))
                return
            }

            if (typeof window !== "undefined" && "Notification" in window) {
                setPushNotifications(Notification.permission === "granted")
            }
        }

        loadPreferences()
        return () => {
            mounted = false
        }
    }, [currentUser?.email])

    const persistPreferences = async (nextEmail: boolean, nextPush: boolean) => {
        if (!currentUser?.email) return
        setSavingPrefs(true)
        await saveNotificationPreferences({
            email: currentUser.email,
            emailEnabled: nextEmail,
            pushEnabled: nextPush,
        })
        setSavingPrefs(false)
    }

    const handleToggleEmail = async (checked: boolean) => {
        setEmailNotifications(checked)
        await persistPreferences(checked, pushNotifications)
    }

    const handleTogglePush = async (checked: boolean) => {
        let enabled = checked

        if (checked) {
            enabled = await requestNotificationPermission()
        }

        setPushNotifications(enabled)
        await persistPreferences(emailNotifications, enabled)
    }

    const handleTestEmail = async () => {
        if (!currentUser?.email) {
            setTestEmailStatus({
                tone: "error",
                text: "ไม่พบอีเมลผู้ใช้สำหรับทดสอบ",
            })
            return
        }

        setTestEmailStatus(null)
        setSendingTest(true)
        const result = await sendEmailNotification(
            currentUser.email,
            "[ทดสอบ] ระบบแจ้งเตือน IoT",
            "อีเมลนี้คือการทดสอบการแจ้งเตือนจากหน้าตั้งค่า",
        )

        if (!result.success) {
            setTestEmailStatus({
                tone: "error",
                text: `ส่งอีเมลไม่สำเร็จ: ${result.error || "Unknown error"}`,
            })
        } else if (result.skipped) {
            setTestEmailStatus({
                tone: "warning",
                text: "ข้ามการส่งอีเมล เพราะปิด email notifications อยู่",
            })
        } else {
            setTestEmailStatus({
                tone: "success",
                text: `ส่งอีเมลทดสอบสำเร็จ (${result.transportMode || "unknown"})`,
            })
        }

        setSendingTest(false)
    }

    const handleTestPush = () => {
        showBrowserNotification("[ทดสอบ] Push Notification", {
            body: "ถ้าเห็นข้อความนี้ แปลว่าการแจ้งเตือนบนเบราว์เซอร์ทำงานแล้ว",
        })
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div>
                <h1 className="text-4xl font-black bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">{t("settings")}</h1>
                <p className="text-lg text-gray-600 dark:text-gray-300 font-medium mt-2">{t("general")}</p>
            </div>

            <Tabs defaultValue="general" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="general">{t("general")}</TabsTrigger>
                    <TabsTrigger value="notifications">{t("notifications")}</TabsTrigger>
                    <TabsTrigger value="security">{t("security")}</TabsTrigger>
                </TabsList>

                {/* General Settings */}
                <TabsContent value="general">
                    <Card className="border-0 shadow-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-600">
                        <CardHeader>
                            <CardTitle className="text-2xl font-black text-white">{t("general")}</CardTitle>
                            <CardDescription className="text-white/90 text-base font-medium">ปรับแต่งการแสดงผลและภาษา</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="flex items-center justify-between p-4 rounded-xl bg-white/20 backdrop-blur-sm border border-white/20">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-bold text-white">ธีม</Label>
                                    <p className="text-sm text-white/80 font-medium">
                                        ปรับเปลี่ยนธีมของแอปพลิเคชัน
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 border rounded-lg p-1">
                                    <Button
                                        variant={theme === "light" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-8 w-8 p-0"
                                        onClick={() => setTheme("light")}
                                    >
                                        <Sun className="h-4 w-4" />
                                        <span className="sr-only">{t("theme_light")}</span>
                                    </Button>
                                    <Button
                                        variant={theme === "dark" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-8 w-8 p-0"
                                        onClick={() => setTheme("dark")}
                                    >
                                        <Moon className="h-4 w-4" />
                                        <span className="sr-only">{t("theme_dark")}</span>
                                    </Button>
                                    <Button
                                        variant={theme === "system" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-8 w-8 p-0"
                                        onClick={() => setTheme("system")}
                                    >
                                        <Monitor className="h-4 w-4" />
                                        <span className="sr-only">{t("theme_system")}</span>
                                    </Button>
                                </div>
                            </div>

                            <div className="flex items-center justify-between p-4 rounded-xl bg-white/20 backdrop-blur-sm border border-white/20">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-bold text-white">{t("language")}</Label>
                                    <p className="text-sm text-white/80 font-medium">
                                        เลือกภาษาที่ต้องการใช้งาน
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Globe className="h-4 w-4 text-muted-foreground" />
                                    <select
                                        className="h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                        value={language}
                                        onChange={(e) => setLanguage(e.target.value as "th" | "en")}
                                    >
                                        <option value="th">ไทย (Thai)</option>
                                        <option value="en">English</option>
                                    </select>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Notification Settings */}
                <TabsContent value="notifications">
                    <Card className="border-0 shadow-xl bg-gradient-to-br from-orange-500 via-amber-500 to-yellow-500">
                        <CardHeader>
                            <CardTitle className="text-2xl font-black text-white">{t("notifications")}</CardTitle>
                            <CardDescription className="text-white/90 text-base font-medium">จัดการช่องทางและประเภทการแจ้งเตือน</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="flex items-center justify-between p-4 rounded-xl bg-white/20 backdrop-blur-sm border border-white/20">
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-white/30 backdrop-blur-sm rounded-full shadow-lg">
                                        <Bell className="h-6 w-6 text-white" />
                                    </div>
                                    <div className="space-y-0.5">
                                        <Label className="text-base font-bold text-white">การแจ้งเตือนผ่านอีเมล</Label>
                                        <p className="text-sm text-white/80 font-medium">
                                            รับข่าวสารและรายงานสรุปทางอีเมล
                                        </p>
                                    </div>
                                </div>
                                <Switch checked={emailNotifications} onCheckedChange={handleToggleEmail} />
                            </div>

                            <div className="flex items-center justify-between p-4 rounded-xl bg-white/20 backdrop-blur-sm border border-white/20">
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-white/30 backdrop-blur-sm rounded-full shadow-lg">
                                        <Smartphone className="h-6 w-6 text-white" />
                                    </div>
                                    <div className="space-y-0.5">
                                        <Label className="text-base font-bold text-white">Push Notifications</Label>
                                        <p className="text-sm text-white/80 font-medium">
                                            แจ้งเตือนทันทีบนหน้าจอ
                                        </p>
                                    </div>
                                </div>
                                <Switch checked={pushNotifications} onCheckedChange={handleTogglePush} />
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3">
                                <Button type="button" variant="secondary" onClick={handleTestEmail} disabled={!currentUser?.email || sendingTest}>
                                    {sendingTest ? "กำลังส่งอีเมลทดสอบ..." : "ทดสอบอีเมล"}
                                </Button>
                                <Button type="button" variant="secondary" onClick={handleTestPush} disabled={!pushNotifications}>
                                    ทดสอบ Push
                                </Button>
                            </div>

                            {testEmailStatus && (
                                <div
                                    className={`rounded-md px-3 py-2 text-sm font-medium ${
                                        testEmailStatus.tone === "success"
                                            ? "bg-green-50 text-green-700"
                                            : testEmailStatus.tone === "warning"
                                            ? "bg-yellow-50 text-yellow-700"
                                            : "bg-red-50 text-red-700"
                                    }`}
                                >
                                    {testEmailStatus.text}
                                </div>
                            )}

                            <p className="text-xs text-white/85">
                                {savingPrefs ? "กำลังบันทึกการตั้งค่า..." : "บันทึกการตั้งค่าแล้ว"}
                            </p>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Security Settings */}
                <TabsContent value="security">
                    <Card className="border-0 shadow-xl bg-gradient-to-br from-red-500 via-rose-500 to-pink-600">
                        <CardHeader>
                            <CardTitle className="text-2xl font-black text-white">{t("security")}</CardTitle>
                            <CardDescription className="text-white/90 text-base font-medium">จัดการรหัสผ่านและความปลอดภัยของบัญชี</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-4">
                                <div className="space-y-2">
                                    <Label>รหัสผ่านปัจจุบัน</Label>
                                    <Input type="password" />
                                </div>
                                <div className="grid gap-4 md:grid-cols-2">
                                    <div className="space-y-2">
                                        <Label>รหัสผ่านใหม่</Label>
                                        <Input type="password" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>ยืนยันรหัสผ่านใหม่</Label>
                                        <Input type="password" />
                                    </div>
                                </div>
                                <Button>{t("save")}</Button>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    )
}
