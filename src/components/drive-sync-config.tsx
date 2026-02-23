"use client";

import { useState } from "react";

interface SyncConfig {
  id: string;
  driveFolderId: string;
  driveFolderName: string | null;
  syncIntervalMin: number;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface DriveSyncConfigProps {
  personaId: string;
  initialConfigs: SyncConfig[];
}

function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const ERROR_LABELS: Record<string, string> = {
  TOKEN_EXPIRED: "Re-connect Google account",
  PERMISSION_DENIED: "No access to folder",
  RATE_LIMITED: "Rate limited — will retry",
  SYNC_ERROR: "Sync failed",
  DOWNLOAD_FAILED: "Download failed",
};

export function DriveSyncConfig({
  personaId,
  initialConfigs,
}: DriveSyncConfigProps) {
  const [configs, setConfigs] = useState(initialConfigs);
  const [showAdd, setShowAdd] = useState(false);
  const [folderId, setFolderId] = useState("");
  const [folderName, setFolderName] = useState("");
  const [interval, setInterval] = useState(360);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addConfig = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/drive-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personaId,
          driveFolderId: folderId,
          driveFolderName: folderName || undefined,
          syncIntervalMin: interval,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Failed to add folder");
        return;
      }
      const config = await res.json();
      setConfigs((prev) => [config, ...prev]);
      setShowAdd(false);
      setFolderId("");
      setFolderName("");
      setInterval(360);
    } catch {
      setError("Failed to add folder");
    } finally {
      setSaving(false);
    }
  };

  const triggerSync = async (configId: string) => {
    setSyncing(configId);
    try {
      await fetch(`/api/drive-sync/${configId}/trigger`, { method: "POST" });
    } catch {
      // Silently fail — user can check status
    } finally {
      setSyncing(null);
    }
  };

  const toggleEnabled = async (configId: string, enabled: boolean) => {
    try {
      const res = await fetch(`/api/drive-sync/${configId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        const updated = await res.json();
        setConfigs((prev) =>
          prev.map((c) => (c.id === configId ? updated : c)),
        );
      }
    } catch {
      // Silently fail
    }
  };

  const deleteConfig = async (configId: string) => {
    try {
      const res = await fetch(`/api/drive-sync/${configId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfigs((prev) => prev.filter((c) => c.id !== configId));
      }
    } catch {
      // Silently fail
    }
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Drive Sync</h2>
        <button
          onClick={() => setShowAdd(true)}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          Add Folder
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showAdd && (
        <div className="mb-4 rounded-md border border-gray-200 bg-gray-50 p-4">
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Drive Folder ID
              </label>
              <input
                type="text"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                placeholder="e.g. 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Folder Name (optional)
              </label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="e.g. Campaign Docs"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Sync Interval
              </label>
              <select
                value={interval}
                onChange={(e) => setInterval(Number(e.target.value))}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              >
                <option value={60}>Every hour</option>
                <option value={180}>Every 3 hours</option>
                <option value={360}>Every 6 hours</option>
                <option value={720}>Every 12 hours</option>
                <option value={1440}>Daily</option>
                <option value={10080}>Weekly</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                onClick={addConfig}
                disabled={!folderId || saving}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "Adding..." : "Add"}
              </button>
              <button
                onClick={() => setShowAdd(false)}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {configs.length === 0 ? (
        <p className="text-sm text-gray-500">
          No Drive folders configured. Add a folder to sync documents
          automatically.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-3 py-2 font-medium text-gray-500">Folder</th>
                <th className="px-3 py-2 font-medium text-gray-500">
                  Interval
                </th>
                <th className="px-3 py-2 font-medium text-gray-500">
                  Last Synced
                </th>
                <th className="px-3 py-2 font-medium text-gray-500">Status</th>
                <th className="px-3 py-2 font-medium text-gray-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {configs.map((c) => (
                <tr key={c.id} className="border-b border-gray-50">
                  <td className="px-3 py-2 text-gray-700">
                    {c.driveFolderName ?? c.driveFolderId}
                  </td>
                  <td className="px-3 py-2 text-gray-700">
                    {c.syncIntervalMin < 60
                      ? `${c.syncIntervalMin}m`
                      : `${c.syncIntervalMin / 60}h`}
                  </td>
                  <td className="px-3 py-2 text-gray-500">
                    {c.lastSyncedAt ? formatTimeAgo(c.lastSyncedAt) : "Never"}
                  </td>
                  <td className="px-3 py-2">
                    {c.lastError ? (
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
                        {ERROR_LABELS[c.lastError] ?? c.lastError}
                      </span>
                    ) : c.enabled ? (
                      <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                        Disabled
                      </span>
                    )}
                  </td>
                  <td className="flex gap-2 px-3 py-2">
                    <button
                      onClick={() => triggerSync(c.id)}
                      disabled={syncing === c.id}
                      className="text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
                    >
                      {syncing === c.id ? "Syncing..." : "Sync Now"}
                    </button>
                    <button
                      onClick={() => toggleEnabled(c.id, !c.enabled)}
                      className="text-sm font-medium text-gray-600 hover:underline"
                    >
                      {c.enabled ? "Disable" : "Enable"}
                    </button>
                    <button
                      onClick={() => deleteConfig(c.id)}
                      className="text-sm font-medium text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
