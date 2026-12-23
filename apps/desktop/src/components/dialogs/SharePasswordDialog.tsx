import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Eye, EyeOff, KeyRound } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useCredentialsStore } from "@/stores/credentials";

/**
 * The password of a file-sharing transfer (SwissTransfer), for the transfer
 * at `url`. The core keeps it for the session, and in the OS credential store
 * when `remember` is on; it never comes back to the UI. Calls `onDone` with the
 * number of downloads that started again once it is accepted.
 */
export function SharePasswordFields({
  url,
  wrong,
  onDone,
  onCancel,
}: {
  url: string;
  wrong: boolean;
  onDone: (retried: number) => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [sending, setSending] = useState(false);

  // A new request starts empty.
  useEffect(() => {
    setPassword("");
    setShow(false);
    setSending(false);
  }, [url, wrong]);

  const submit = async () => {
    if (!password || sending) return;
    setSending(true);
    try {
      const retried = await invoke<number>("set_share_password", { url, password, remember });
      onDone(retried);
    } catch (e) {
      toast.error(t("sharePassword.failed"), { description: String(e) });
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {wrong && (
        <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/5 px-3 py-2" role="alert">
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          <p className="text-xs text-warning">{t("sharePassword.wrong")}</p>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="sharePassword">{t("sharePassword.label")}</Label>
        <div className="relative">
          <Input
            id="sharePassword"
            type={show ? "text" : "password"}
            value={password}
            autoFocus
            autoComplete="off"
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void submit()}
            className="pe-9"
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            aria-label={t(show ? "sharePassword.hide" : "sharePassword.show")}
            title={t(show ? "sharePassword.hide" : "sharePassword.show")}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Switch id="shareRemember" checked={remember} onCheckedChange={setRemember} />
        <Label htmlFor="shareRemember" className="cursor-pointer text-sm font-normal">
          {t("sharePassword.remember")}
        </Label>
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="outline" onClick={onCancel} disabled={sending}>
            {t("common.cancel")}
          </Button>
        )}
        <Button onClick={() => void submit()} disabled={!password || sending}>
          {sending ? t("sharePassword.unlocking") : t("sharePassword.unlock")}
        </Button>
      </div>
    </div>
  );
}

/** Asks for a transfer's password when one of its downloads needs it. */
export function SharePasswordDialog() {
  const { t } = useTranslation();
  const request = useCredentialsStore((s) => s.pendingSharePassword);
  const close = () => useCredentialsStore.getState().setPendingSharePassword(null);

  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" />
            {t("sharePassword.title")}
          </DialogTitle>
          <DialogDescription>{t("sharePassword.desc", { site: request?.site ?? "" })}</DialogDescription>
        </DialogHeader>
        {request && (
          <SharePasswordFields
            url={request.url}
            wrong={request.wrong}
            onCancel={close}
            onDone={(retried) => {
              close();
              if (retried > 0) toast.success(t("sharePassword.restarted", { count: retried }));
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
