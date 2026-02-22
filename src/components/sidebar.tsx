"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Users,
  CheckCircle,
  FileText,
  Activity,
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
    <aside className="flex h-screen w-64 flex-col border-r border-gray-200 bg-white">
      <div className="flex h-16 items-center border-b border-gray-200 px-6">
        <Activity className="mr-2 h-6 w-6 text-blue-600" />
        <div>
          <h1 className="text-lg font-bold text-gray-900">Helm</h1>
          <p className="text-xs text-gray-500">Agent Platform</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-blue-50 text-blue-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              }`}
            >
              <Icon className="mr-3 h-5 w-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
