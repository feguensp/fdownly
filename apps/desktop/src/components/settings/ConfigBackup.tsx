import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Save } from "@/components/ui/icons";
import { SettingRow } from "@/components/settings/SettingRow";
import { isTauri } from "@/lib/app-actions";
import { backupConfig, chooseConfig, resetConfig, restoreConfig } from "@/lib/config-actions";
import { useUIStore } from "@/stores/ui";

/** Back up the settings to a file, restore them, or go back to the defaults. */
export function ConfigBackup({ onReplaced }: { onReplaced: () => void }) {
  const { t } = useTranslation();
  const openConfirmDialog = useUIStore((s) => s.openConfirmDialog);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    if (!isTauri()) {
      toast.info(t("appMenu.desktopOnly"));
      return;
    }
    setBusy(true);
    try {
      await action();
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      if (reason === "invalid" || reason === "newer") toast.error(t(`settings.config.${reason}`));
      else toast.error(t("settings.config.failed"), { description: reason });
    } finally {
      setBusy(false);
    }
  };

  const backup = () =>
    run(async () => {
      if (await backupConfig()) toast.success(t("settings.config.saved"));
    });

  const restore = () =>
    run(async () => {
      const config = await chooseConfig();
      if (!config) return;
      openConfirmDialog({
        title: t("settings.config.confirmRestoreTitle"),
        description: t("settings.config.confirmRestoreText"),
        confirmLabel: t("settings.config.restoreButton"),
        onConfirm: () =>
          run(async () => {
            await restoreConfig(config);
            toast.success(t("settings.config.restored"));
            onReplaced();
          }),
      });
    });

  const reset = () =>
    openConfirmDialog({
      title: t("settings.config.confirmResetTitle"),
      description: t("settings.config.confirmResetText"),
      confirmLabel: t("settings.config.resetButton"),
      variant: "destructive",
      onConfirm: () =>
        run(async () => {
          await resetConfig();
          toast.success(t("settings.config.resetDone"));
          onReplaced();
        }),
    });

  return (
    <div className="space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Save className="h-4 w-4" />
        {t("settings.config.title")}
      </h3>
      <div className="space-y-4 ps-6">
        <SettingRow label={t("settings.config.backup")} hint={t("settings.config.backupHint")}>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void backup()}>
            {t("settings.config.backupButton")}
          </Button>
        </SettingRow>
        <SettingRow label={t("settings.config.restore")} hint={t("settings.config.restoreHint")}>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void restore()}>
            {t("settings.config.restoreButton")}
          </Button>
        </SettingRow>
        <SettingRow label={t("settings.config.reset")} hint={t("settings.config.resetHint")}>
          <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={reset}>
            {t("settings.config.resetButton")}
          </Button>
        </SettingRow>
      </div>
    </div>
  );
}
