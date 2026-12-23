import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { open as openUrl } from "@tauri-apps/plugin-shell";
import { ExternalLink, Lock, Trash2 } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { useCredentialsStore } from "@/stores/credentials";
import type { RememberedSharePassword } from "@/types";

/**
 * Settings → Saved logins: transfers (SwissTransfer) whose password is
 * remembered in the OS credential store. The passwords never reach the UI,
 * so they can only be forgotten here; FDownly asks again when one is needed.
 */
export function TransferPasswords() {
  const { t } = useTranslation();
  const entries = useCredentialsStore((s) => s.rememberedTransfers);

  useEffect(() => {
    void useCredentialsStore.getState().loadRememberedTransfers();
  }, []);

  const label = (entry: RememberedSharePassword) => entry.name || t("transferPasswords.unnamed", { site: entry.site });

  const forget = async (entry: RememberedSharePassword) => {
    try {
      await useCredentialsStore.getState().forgetTransferPassword(entry.key);
      toast.success(t("transferPasswords.forgotten"));
    } catch (err) {
      toast.error(t("transferPasswords.forgetFailed"), { description: String(err) });
    }
  };

  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Lock className="h-4 w-4" />
        {t("transferPasswords.title")}
      </h3>
      <p className="text-xs text-muted-foreground">{t("transferPasswords.hint")}</p>

      {entries.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("transferPasswords.empty")}</p>
      ) : (
        <ul className="space-y-1.5">
          {entries.map((entry) => (
            <li key={entry.key} className="flex items-center gap-1 rounded-md border px-3 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm" title={entry.url}>
                  <bdi>{label(entry)}</bdi>
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("transferPasswords.saved", { site: entry.site, date: new Date(entry.created_at).toLocaleDateString() })}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`${t("transferPasswords.open")}: ${label(entry)}`}
                title={t("transferPasswords.open")}
                onClick={() => void openUrl(entry.url).catch(() => toast.error(t("transferPasswords.openFailed")))}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:text-destructive"
                aria-label={`${t("transferPasswords.forget")}: ${label(entry)}`}
                title={t("transferPasswords.forget")}
                onClick={() => void forget(entry)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
