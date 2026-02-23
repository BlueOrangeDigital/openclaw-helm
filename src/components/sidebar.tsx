"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Users,
  CheckCircle,
  FileText,
  Settings,
  LayoutDashboard,
  Puzzle,
  GitBranch,
  DollarSign,
  UserCog,
} from "lucide-react";

const navItems = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/agents", label: "Agents", icon: Bot },
  { href: "/dashboard/personas", label: "Personas", icon: Users },
  { href: "/dashboard/skills", label: "Skills", icon: Puzzle },
  { href: "/dashboard/workflows", label: "Workflows", icon: GitBranch },
  { href: "/dashboard/approvals", label: "Approvals", icon: CheckCircle },
  { href: "/dashboard/costs", label: "Costs", icon: DollarSign },
  { href: "/dashboard/audit", label: "Audit Log", icon: FileText },
  { href: "/dashboard/integrations", label: "Integrations", icon: Settings },
  { href: "/dashboard/settings/profile", label: "Settings", icon: UserCog },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside
      className="flex h-screen w-64 flex-col transition-colors duration-300"
      style={{ background: "var(--bg-sidebar)" }}
    >
      {/* Logo */}
      <Link
        href="/"
        className="flex h-16 items-center gap-3 border-b px-6"
        style={{ borderColor: "rgba(255,255,255,0.06)" }}
      >
        <div
          className="flex h-8 w-8 items-center justify-center rounded-md text-sm font-extrabold text-white"
          style={{ background: "linear-gradient(135deg, #FF6B2C, #FF8F5C)" }}
        >
          H
        </div>
        <div>
          <h1
            className="text-[15px] font-bold tracking-tight text-white"
            style={{ fontFamily: "'Syne', sans-serif" }}
          >
            Helm
          </h1>
          <p className="text-[10px] font-medium tracking-wide uppercase" style={{ color: "#94A3B8" }}>
            Agent Platform
          </p>
        </div>
      </Link>

      {/* Nav */}
      <nav className="flex-1 space-y-0.5 px-3 py-4">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150"
              style={{
                color: isActive ? "#FF6B2C" : "#94A3B8",
                background: isActive ? "rgba(255,107,44,0.08)" : "transparent",
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.color = "#fff";
                  e.currentTarget.style.background = "rgba(255,255,255,0.04)";
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.color = "#94A3B8";
                  e.currentTarget.style.background = "transparent";
                }
              }}
            >
              <Icon className="mr-3 h-[18px] w-[18px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div
        className="border-t px-5 py-4"
        style={{ borderColor: "rgba(255,255,255,0.06)" }}
      >
        <p className="text-[11px]" style={{ color: "#4A5568" }}>
          Built by{" "}
          <span style={{ color: "#FF6B2C" }}>Blue Orange Digital</span>
        </p>
      </div>
    </aside>
  );
}
