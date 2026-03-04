import type { Metadata } from "next"
import { Kanit } from "next/font/google"
import "./globals.css"
import "leaflet/dist/leaflet.css"

import { ThemeProvider } from "@/components/theme-provider"
import { LanguageProvider } from "@/contexts/language-context"
import { Toaster } from "@/components/ui/sonner"
import TopNavbar from "@/components/top-navbar"

const kanit = Kanit({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
})

export const metadata: Metadata = {
  title: {
    default: "IoT Manager",
    template: "%s | IoT Manager",
  },
  description: "Enterprise IoT Monitoring Dashboard",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body
        className={`
          ${kanit.className}
          min-h-screen
          bg-zinc-50
          text-zinc-800
          antialiased
        `}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <LanguageProvider>

            {/* ===================== */}
            {/* 🔹 Top Navigation */}
            {/* ===================== */}
            <TopNavbar />

            {/* ===================== */}
            {/* 🔹 Main Layout Wrapper */}
            {/* ===================== */}
            <div className="relative">

              {/* Page Content */}
              <main
                className="
                  pt-20
                  px-6
                  md:px-10
                  max-w-screen-2xl
                  mx-auto
                  pb-16
                "
              >
                {children}
              </main>

            </div>

            {/* Toast Notifications */}
            <Toaster richColors position="top-right" />

          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}