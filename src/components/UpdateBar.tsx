import { IconDownload, IconSparkles, IconX } from "@tabler/icons-react";
import { api, errText } from "../api";
import { t } from "../i18n";
import { dismissUpdate, type UpdateInfo } from "../updates";
import { Button, useToast } from "../ui";

/** One line at the top of the window when a newer version is out: "Versiary 0.1.4 is available · Download · ×". */
export function UpdateBar({ update, onHide }: { update: UpdateInfo; onHide: () => void }) {
  const toast = useToast();
  return (
    <div className="update-bar" role="status">
      <IconSparkles size={16} aria-hidden />
      <span>{t("Versiary {v} is available", { v: update.version })}</span>
      <Button size="sm" variant="primary" icon={<IconDownload size={14} />} onClick={() => api.openReleasePage(update.url).catch((e) => toast(errText(e), "error"))}>
        {t("Download")}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        iconOnly
        icon={<IconX size={14} />}
        aria-label={t("Hide")}
        title={t("Hide")}
        onClick={() => {
          dismissUpdate(update.version);
          onHide();
        }}
      />
    </div>
  );
}
