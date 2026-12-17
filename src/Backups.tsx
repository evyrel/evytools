import { useState, type ReactNode } from "react";
import { FileTree } from "./panels";
import { Row, Section, type T } from "./widgets";
import { copy } from "./locales";
import type { Manifest } from "./model";
import * as I from "./icons";
export type BackupAction =
  | { kind: "backup"; name?: string; comment?: string }
  | { kind: "snapshot" | "exportBackup" | "restore" | "verify"; id: string }
  | { kind: "compareBackups"; left: string; right: string };
export function Backups({
  t,
  ids,
  busy,
  run,
  open,
  reveal,
  imported,
  manifest,
  comparison,
}: {
  t: T;
  ids: string[];
  busy: boolean;
  run: (action: BackupAction) => Promise<boolean>;
  open: ReactNode;
  reveal: ReactNode;
  imported: boolean;
  manifest?: Manifest;
  comparison?: { left: string; right: string; files: Record<string, string> };
}) {
  const [name, rename] = useState(""),
    [comment, note] = useState(""),
    [query, filter] = useState("");
  const [target, choose] = useState(""),
    [confirm, ask] = useState<"restore" | "exportBackup">();
  const others = ids.filter((i) => i !== manifest?.id);
  const right = others.includes(target) ? target : others[0];
  const date = (id: string) =>
    new Date(Number(id.split("-")[0]) * 1000).toLocaleString();
  const confirmAction = async () => {
    if (confirm && manifest && (await run({ kind: confirm, id: manifest.id })))
      ask(undefined);
  };
  return (
    <>
      <Section title={t("New backup", "Новая копия")} tools={reveal}>
        {imported ? (
          <div className="buttons backup-form">
            <input
              maxLength={80}
              placeholder={t("Name", "Название")}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
            <input
              maxLength={512}
              placeholder={t("Comment", "Комментарий")}
              value={comment}
              onChange={(e) => note(e.target.value)}
            />
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                if (await run({ kind: "backup", name, comment })) {
                  rename("");
                  note("");
                }
              }}
            >
              <I.Archive />
              {t(...copy.backUpEfiDetail)}
            </button>
          </div>
        ) : (
          <>
            <p>
              {t(
                "Open an EFI folder or ZIP to create a verified backup.",
                "Откройте папку EFI или ZIP, чтобы создать проверенную копию.",
              )}
            </p>
            {open}
          </>
        )}
      </Section>
      <Section
        title={t("Saved copies", "Сохранённые копии") + " · " + ids.length}
        tools={<small>SHA-256</small>}
      >
        <p>{t(...copy.restoreVerifiesTheManifestAndWrites)}</p>
        {ids.map((id) => (
          <Row
            key={id}
            name={
              <div>
                {manifest?.id === id && manifest.name
                  ? manifest.name
                  : date(id)}
                <small>{id}</small>
              </div>
            }
          >
            <button
              disabled={busy}
              onClick={() => {
                ask(undefined);
                filter("");
                choose("");
                void run({ kind: "snapshot", id });
              }}
            >
              <I.ShieldCheck />
              {t("Verify and inspect", "Проверить и открыть")}
            </button>
          </Row>
        ))}
      </Section>
      {manifest && (
        <Section
          title={manifest.name || date(manifest.id)}
          tools={<small>{t(...copy.verified)} · SHA-256</small>}
        >
          <Row name={t("Created", "Создана")}>
            {new Date(manifest.stamp * 1000).toLocaleString()}
          </Row>
          {manifest.comment && (
            <Row name={t("Comment", "Комментарий")}>{manifest.comment}</Row>
          )}
          <Row name={t("Source ID", "ID источника")}>
            <code>{manifest.source}</code>
          </Row>
          <Row name="OpenCore">{manifest.version || t(...copy.notChecked)}</Row>
          <Row name={t("Purpose", "Назначение")}>
            {manifest.reason === "before edit"
              ? t("Before editing", "Перед правкой")
              : t("Manual backup", "Ручная копия")}
          </Row>
          <details>
            <summary>
              <I.FolderOpen />
              {t("Files", "Файлы")} · {Object.keys(manifest.files).length}
            </summary>
            <input
              type="search"
              placeholder={t(...copy.filter)}
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
            <FileTree files={manifest.files} term={query} />
          </details>
          {right && (
            <>
              <div className="buttons">
                <select
                  aria-label={t("Second backup", "Вторая копия")}
                  value={right}
                  onChange={(e) => choose(e.target.value)}
                >
                  {others.map((id) => (
                    <option key={id} value={id}>
                      {date(id)} · {id.slice(-6)}
                    </option>
                  ))}
                </select>
                <button
                  disabled={busy}
                  onClick={() =>
                    run({ kind: "compareBackups", left: manifest.id, right })
                  }
                >
                  <I.ArrowsLeftRight />
                  {t(...copy.compare)}
                </button>
              </div>
              {comparison?.left === manifest.id &&
                comparison.right === right && (
                  <div className="tree">
                    {Object.keys(comparison.files).length === 0 ? (
                      <p>{t(...copy.identicalFiles)}</p>
                    ) : (
                      Object.entries(comparison.files).map(([k, v]) => (
                        <Row key={k} name={<code>{k}</code>}>
                          {v === "+"
                            ? t("Added", "Добавлен")
                            : v === "-"
                              ? t("Removed", "Удалён")
                              : t("Changed", "Изменён")}
                        </Row>
                      ))
                    )}
                  </div>
                )}
            </>
          )}
          <div className="buttons">
            <button disabled={busy} onClick={() => ask("restore")}>
              <I.ClockCounterClockwise />
              {t(...copy.restoreCopy)}
            </button>
            <button disabled={busy} onClick={() => ask("exportBackup")}>
              <I.Archive />
              {t("Export ZIP", "Экспорт ZIP")}
            </button>
          </div>
          {confirm && (
            <div className="confirmation">
              <p>
                {confirm === "restore"
                  ? t(...copy.restoreVerifiesTheManifestAndWrites)
                  : t(
                      "The ZIP in reports will contain the entire EFI, including private SMBIOS values. Keep it private.",
                      "ZIP в папке reports будет содержать всю EFI, включая приватные значения SMBIOS. Не публикуйте архив.",
                    )}
              </p>
              <div className="buttons">
                <button disabled={busy} onClick={() => ask(undefined)}>
                  {t(...copy.cancel)}
                </button>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={confirmAction}
                >
                  {confirm === "restore"
                    ? t("Restore to staging", "Восстановить в staging")
                    : t("Save ZIP", "Сохранить ZIP")}
                </button>
              </div>
            </div>
          )}
        </Section>
      )}
    </>
  );
}
