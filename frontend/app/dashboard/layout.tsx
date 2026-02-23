import { Header } from "@/components/header"
import { Sidebar } from "@/components/sidebar"
import { ClientWrapper } from "./client-wrapper"

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <ClientWrapper>
            <div suppressHydrationWarning className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 flex flex-col relative overflow-hidden">
                {/* Decorative background elements */}
                <div className="absolute inset-0 overflow-hidden pointer-events-none">
                    <div className="absolute top-0 -right-20 w-96 h-96 bg-gradient-to-br from-blue-200/30 to-indigo-200/30 rounded-full blur-3xl"></div>
                    <div className="absolute -bottom-20 -left-20 w-96 h-96 bg-gradient-to-br from-purple-200/30 to-pink-200/30 rounded-full blur-3xl"></div>
                    <div className="absolute top-1/2 left-1/3 w-80 h-80 bg-gradient-to-br from-cyan-200/20 to-blue-200/20 rounded-full blur-3xl"></div>
                </div>
                <Sidebar />
                <div className="flex-1 flex flex-col md:ml-64 relative z-10">
                    <Header />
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
