import { Sidebar } from "@/components/sidebar"
import { ClientWrapper } from "./client-wrapper"

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <ClientWrapper>
            <div suppressHydrationWarning className="has-[#overview]:bg-none has-[#overview]:bg-slate-50 dark:has-[#overview]:bg-slate-50 relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
                {/* Decorative background elements */}
                <div className="absolute inset-0 overflow-hidden pointer-events-none [body:has(#overview)_&]:hidden">
                    <div className="absolute top-0 -right-20 h-96 w-96 rounded-full bg-gradient-to-br from-blue-200/30 to-indigo-200/30 blur-3xl dark:from-sky-900/20 dark:to-indigo-900/20"></div>
                    <div className="absolute -bottom-20 -left-20 h-96 w-96 rounded-full bg-gradient-to-br from-purple-200/30 to-pink-200/30 blur-3xl dark:from-fuchsia-900/15 dark:to-rose-900/15"></div>
                    <div className="absolute left-1/3 top-1/2 h-80 w-80 rounded-full bg-gradient-to-br from-cyan-200/20 to-blue-200/20 blur-3xl dark:from-cyan-900/15 dark:to-blue-900/15"></div>
                </div>
                <Sidebar />
                <div className="flex-1 flex flex-col relative z-10 pt-16">
                    <main className="flex-1 overflow-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 max-w-full">
                        <div className="max-w-[1400px] w-full mx-auto">
                            {children}
                        </div>
                    </main>
                </div>
            </div>
        </ClientWrapper>
    )
}
