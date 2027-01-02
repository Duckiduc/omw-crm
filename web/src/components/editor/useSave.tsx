import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { refreshAll } from "@/hooks/useData";
import { api, ApiError } from "@/lib/api";
import type { Duplicate } from "@/lib/types";

/**
 * Saves a record. When it looks like one that already exists, `warning` holds a notice
 * showing the existing ones first, with a way to create it all the same.
 */
export function useSave(path: string, onClose: () => void) {
  const { t } = useTranslation();
  const [duplicates, setDuplicates] = useState<Duplicate[] | null>(null);
  const [retry, setRetry] = useState<(() => Promise<unknown>) | null>(null);

  async function save<T extends { id: number }>(id: number | undefined, body: object): Promise<T | undefined> {
    const attempt = async (extra: object = {}) => {
      const saved = id
        ? await api.put<T>(`${path}/${id}`, body)
        : await api.post<T>(path, { ...body, ...extra });
      toast.success(t("common.saved"));
      refreshAll();
      onClose();
      return saved;
    };
    setDuplicates(null);
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "possible_duplicate") throw error;
      setDuplicates(error.details.duplicates as Duplicate[]);
      setRetry(() => () => attempt({ allowDuplicate: true }));
      return undefined;
    }
  }

  const warning = duplicates && (
    <div role="alert" className="bg-accent grid gap-3 rounded-2xl p-4">
      <p className="text-sm font-medium">{t("duplicate.found")}</p>
      <ul className="grid gap-1 text-sm">
        {duplicates.map((duplicate) => (
          <li key={duplicate.id}>
            <Link
              to={`${path}/${duplicate.id}`}
              onClick={onClose}
              className="font-medium underline underline-offset-4"
            >
              {duplicate.name}
            </Link>
            <span className="text-muted-foreground">
              {" "}
              {[duplicate.detail, t(`duplicate.${duplicate.reason}`)].filter(Boolean).join(" · ")}
            </span>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" className="justify-self-start" onClick={() => void retry?.()}>
        {t("duplicate.createAnyway")}
      </Button>
    </div>
  );
  return { save, warning };
}
