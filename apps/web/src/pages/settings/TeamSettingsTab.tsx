import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Copy, KeyRound, Network, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AppSettings, NetworkStatus, PermissionLevel, TeamUser } from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import { loginWithPassword, type ApiClient, type AuthConfig } from "../../lib/api";

interface TeamSettingsTabProps {
  api: ApiClient;
  settings: AppSettings;
  setSettings: (next: AppSettings) => void;
  onSessionUpgraded?: (auth: AuthConfig) => Promise<void>;
}

const LEVELS: PermissionLevel[] = ["level_1", "level_2", "level_3", "level_4"];

export function TeamSettingsTab({
  api,
  settings,
  setSettings,
  onSessionUpgraded,
}: TeamSettingsTabProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [roleLabel, setRoleLabel] = useState("");
  const [permissionLevel, setPermissionLevel] = useState<PermissionLevel>("level_4");
  const [password, setPassword] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [userList, netStatus] = await Promise.all([
        typeof api.listUsers === "function" ? api.listUsers() : Promise.resolve([]),
        typeof api.getNetworkStatus === "function" ? api.getNetworkStatus() : Promise.resolve(null),
      ]);
      setUsers(userList);
      setNetwork(netStatus);
      if (userList.length > 0 && permissionLevel === "level_4" && !username) {
        setPermissionLevel("level_2");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api, permissionLevel, toast, username]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const wasSolo = users.length === 0;
      const cleanUsername = username.trim().toLowerCase();
      const rawPassword = password;
      await api.createUser({
        username: cleanUsername,
        displayName: displayName.trim(),
        roleLabel: roleLabel.trim() || undefined,
        permissionLevel,
        password: rawPassword,
      });
      setUsername("");
      setDisplayName("");
      setRoleLabel("");
      setPassword("");
      toast.success(t("team.userCreatedToast"));
      if (wasSolo && onSessionUpgraded) {
        const baseUrl =
          typeof api.getBaseUrl === "function" ? api.getBaseUrl() : window.location.origin;
        const loginRes = await loginWithPassword(baseUrl, cleanUsername, rawPassword);
        await onSessionUpgraded({ baseUrl, token: loginRes.token });
        return;
      }
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (user: TeamUser) => {
    try {
      await api.updateUser(user.id, { active: !user.active });
      toast.success(t("team.userUpdatedToast"));
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLevelChange = async (user: TeamUser, nextLevel: PermissionLevel) => {
    try {
      await api.updateUser(user.id, { permissionLevel: nextLevel });
      toast.success(t("team.userUpdatedToast"));
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRevoke = async (user: TeamUser) => {
    try {
      const res = await api.revokeUserSessions(user.id);
      toast.success(t("team.sessionsRevokedToast", { count: res.revokedSessions }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (user: TeamUser) => {
    try {
      await api.deleteUser(user.id);
      toast.success(t("team.userDeletedToast"));
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard?.writeText(url);
      toast.success(t("settings.extensionCopiedToast"));
    } catch {
      toast.info(url);
    }
  };

  return (
    <div className="space-y-5">
      {/* LAN & Session Policy */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Network className="h-5 w-5 text-brand-600 dark:text-brand-400" />
          <h2 className="text-lg font-semibold">{t("team.lanSection")}</h2>
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-800/40">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={settings.security.lanAccessEnabled === true}
            onChange={(e) =>
              setSettings({
                ...settings,
                security: {
                  ...settings.security,
                  lanAccessEnabled: e.target.checked,
                },
              })
            }
          />
          <span className="space-y-0.5">
            <span className="block font-medium text-slate-800 dark:text-slate-100">
              {t("team.lanToggleLabel")}
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              {t("team.lanToggleHint")}
            </span>
          </span>
        </label>

        {settings.security.lanAccessEnabled && network && !network.lanAccessEnabled && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            {t("team.lanSavePending")}
          </p>
        )}

        {network && network.lanUrls.length > 0 && (
          <div className="space-y-2 rounded-xl border border-brand-200/70 bg-brand-50/40 p-3.5 text-xs dark:border-brand-900/60 dark:bg-brand-950/20">
            <div className="font-semibold text-brand-800 dark:text-brand-200">
              {t("team.lanLinksTitle")}
            </div>
            <div className="space-y-1.5">
              {network.lanUrls.map((url) => (
                <div key={url} className="flex items-center gap-2">
                  <input
                    readOnly
                    value={url}
                    aria-label={t("team.lanLinksTitle")}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void copyUrl(url)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {t("team.copyLink")}
                  </button>
                </div>
              ))}
            </div>
            <p className="text-slate-600 dark:text-slate-400">{t("team.lanFirewallTip")}</p>
            <p className="rounded-lg border border-amber-300/70 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {t("team.lanHttpSecurityNote")}
            </p>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("team.sessionIdleLabel")}</span>
            <input
              type="number"
              min={5}
              max={720}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.security.sessionIdleMinutes ?? 30}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  security: {
                    ...settings.security,
                    sessionIdleMinutes: Math.max(5, Math.min(720, Number(e.target.value) || 30)),
                  },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("team.sessionCutoffLabel")}</span>
            <input
              type="number"
              min={0}
              max={23}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.security.sessionDailyCutoffHour ?? 4}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  security: {
                    ...settings.security,
                    sessionDailyCutoffHour: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                  },
                })
              }
            />
          </label>
        </div>
      </section>

      {/* Team Users */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-brand-600 dark:text-brand-400" />
            <div>
              <h2 className="text-lg font-semibold">{t("team.usersSection")}</h2>
              <p className="text-xs text-slate-500">{t("team.usersHint")}</p>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleCreateUser}
          className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 md:grid-cols-3 dark:border-slate-800 dark:bg-slate-800/30"
        >
          <input
            placeholder={t("team.usernamePlaceholder")}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <input
            placeholder={t("team.displayNamePlaceholder")}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
          />
          <input
            placeholder={t("team.roleLabelPlaceholder")}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={roleLabel}
            onChange={(e) => setRoleLabel(e.target.value)}
          />
          <select
            aria-label={t("team.permissionLevelLabel")}
            disabled={users.length === 0}
            title={users.length === 0 ? t("team.firstUserAdminHint") : undefined}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-70 dark:border-slate-700 dark:bg-slate-900"
            value={users.length === 0 ? "level_4" : permissionLevel}
            onChange={(e) => setPermissionLevel(e.target.value as PermissionLevel)}
          >
            {LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {t(`team.levels.${lvl}`)}
              </option>
            ))}
          </select>
          <input
            type="password"
            minLength={6}
            placeholder={t("team.passwordPlaceholder")}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            {t("team.addUser")}
          </button>
        </form>

        <div className="space-y-2">
          {loading ? (
            <p className="text-sm text-slate-500">{t("common.loading")}</p>
          ) : users.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500 dark:border-slate-700">
              {t("team.soloModeNotice")}
            </p>
          ) : (
            users.map((user) => (
              <div
                key={user.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-semibold">
                    <Shield className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                    <span>{user.displayName}</span>
                    <span className="font-mono text-xs text-slate-500">@{user.username}</span>
                    {user.roleLabel && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {user.roleLabel}
                      </span>
                    )}
                    {!user.active && (
                      <span className="rounded-md bg-red-100 px-2 py-0.5 text-xs text-red-700 dark:bg-red-950/60 dark:text-red-300">
                        {t("team.inactiveBadge")}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`${t("team.permissionLevelLabel")} ${user.displayName}`}
                    className="rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                    value={user.permissionLevel}
                    onChange={(e) =>
                      void handleLevelChange(user, e.target.value as PermissionLevel)
                    }
                  >
                    {LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {t(`team.levels.${lvl}`)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleRevoke(user)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {t("team.revokeSessions")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(user)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {user.active ? t("team.deactivate") : t("team.activate")}
                  </button>
                  <button
                    type="button"
                    aria-label={t("common.delete")}
                    onClick={() => void handleDelete(user)}
                    className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
