import AdminSidebar from "@/components/admin/AdminSidebar"

export const metadata = {
  title: "Admin Panel | Project004",
  description: "IoT Admin Dashboard",
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen overflow-x-hidden bg-gradient-to-br from-[#f8fafc] via-[#f1f5f9] to-[#e2e8f0]">
      <AdminSidebar />

      <main className="min-w-0 flex-1 flex flex-col">
        <header className="glass sticky top-0 z-50 border-b px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            className="w-full rounded-full bg-white/60 px-4 py-2 text-sm shadow-sm outline-none sm:w-64"
            placeholder="ค้นหาอุปกรณ์ / Logs..."
          />

          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-gray-700">ผู้ดูแลระบบ</span>

            <div className="w-9 h-9 bg-gradient-to-tr from-blue-500 to-indigo-500 text-white rounded-full flex items-center justify-center font-bold shadow-md">
              A
            </div>
          </div>
          </div>
        </header>

        <div className="min-w-0 flex-1 p-4 sm:p-6">{children}</div>
      </main>
    </div>
  )
}
