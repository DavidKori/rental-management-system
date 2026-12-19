import { useState } from "react";
import Sidebar from "./Sidebar.jsx";
import DashboardHeader from "./DashboardHeader.jsx";

export default function DashboardShell({ title, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  return (
    <div className="dashboard-layout">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="dashboard-main">
        <DashboardHeader title={title} onMenu={() => setSidebarOpen(true)} />
        <main className="dashboard-content">{children}</main>
      </div>
    </div>
  );
}
