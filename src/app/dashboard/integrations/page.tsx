import { requireAuth } from "@/lib/auth";
import {
  MessageSquare,
  Search,
  BarChart3,
  Mail,
  CheckSquare,
  Code,
  Globe,
  Database,
} from "lucide-react";

const integrations = [
  { name: "Slack", icon: MessageSquare, status: "Not Configured" },
  { name: "Apollo", icon: Search, status: "Not Configured" },
  { name: "HubSpot", icon: Database, status: "Not Configured" },
  { name: "Google Workspace", icon: Mail, status: "Not Configured" },
  { name: "Google Analytics", icon: BarChart3, status: "Not Configured" },
  { name: "Asana", icon: CheckSquare, status: "Not Configured" },
  { name: "Claude Code", icon: Code, status: "Not Configured" },
  { name: "Web Research", icon: Globe, status: "Not Configured" },
];

export default async function IntegrationsPage() {
  await requireAuth();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Integrations</h1>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {integrations.map((integration) => {
          const Icon = integration.icon;
          return (
            <div
              key={integration.name}
              className="rounded-lg border border-gray-200 bg-white p-5"
            >
              <div className="mb-3 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100">
                  <Icon className="h-5 w-5 text-gray-600" />
                </div>
                <h3 className="font-semibold text-gray-900">
                  {integration.name}
                </h3>
              </div>
              <span className="inline-block rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
                {integration.status}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
