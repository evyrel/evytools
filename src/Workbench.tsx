import { useState, type ReactNode } from "react";
import { z } from "zod";
import { Row, Section, type T } from "./widgets";
import { issues, size, type Review } from "./model";

const port = z.object({
  location: z.string(),
  number: z.number(),
  connector: z.number().nullable(),
  hub: z.boolean(),
  connected: z.boolean().nullable(),
  label: z.string(),
});
export const ports = z.array(port);
export const header = z.object({
  signature: z.string(),
  bytes: z.number(),
  declared: z.number().nullable(),
  revision: z.number().nullable(),
  oem: z.string(),
  table: z.string(),
  compiler: z.string(),
  sum: z.number(),
  valid: z.boolean(),
  digest: z.string(),
});
export const assembly = z.tuple([
  z.object({
    added: z.record(z.string(), z.string()),
    issues,
    digest: z.string(),
    valid: z.boolean(),
    output: z.string(),
  }),
  z.tuple([z.string(), z.string()]).nullable(),
]);
type Port = z.infer<typeof port>;
type Labels = Record<string, string>;
export type WorkAction =
  | { kind: "usbScan" }
  | { kind: "usbMap"; labels: Labels; export: boolean }
  | { kind: "acpi"; path: string | null }
  | { kind: "assemble"; version: string; digest: string | null };
type Controls = {
  t: T;
  run: (a: WorkAction) => Promise<boolean>;
  busy: boolean;
};
export function useWorkbench() {
  const [current, setCurrent] = useState<Port[]>([]);
  const [previous, setPrevious] = useState<Port[]>([]);
  const [labels, setLabels] = useState<Labels>({});
  const [tables, setTables] = useState<z.infer<typeof header>[]>([]);
  const [version, setVersion] = useState("1.0.8");
  const [plan, setPlan] = useState<z.infer<typeof assembly>>();
  function reset() {
    setCurrent([]);
    setPrevious([]);
    setLabels({});
    setTables([]);
    setPlan(undefined);
  }
  function scan(value: unknown) {
    const next = ports.parse(value);
    setPrevious(current);
    setCurrent(next);
    setLabels((old) =>
      Object.fromEntries(
        next.map((p) => [p.location, old[p.location] ?? p.label]),
      ),
    );
  }
  return {
    version,
    setVersion,
    current,
    previous,
    labels,
    setLabels,
    tables,
    setTables,
    plan,
    setPlan,
    reset,
    scan,
  };
}
type Props = Controls & { work: ReturnType<typeof useWorkbench> };

export function Mapper({
  t,
  run,
  busy,
  work,
  reveal,
}: { reveal: ReactNode } & Props) {
  const { current, previous, labels, setLabels } = work;
  const [only, filter] = useState(false);
  const before = new Map(previous.map((p) => [p.location, p]));
  const missing = previous.filter(
    (p) => !current.some((c) => p.location === c.location),
  );
  const changed = (p: Port) =>
    previous.length > 0 && before.get(p.location)?.connected !== p.connected;
  return (
    <Section
      title={t("USB port map", "Карта портов USB")}
      tools={
        <button disabled={busy} onClick={() => run({ kind: "usbScan" })}>
          {current.length
            ? t("Rescan ports", "Обновить карту")
            : t("Scan ports", "Найти порты")}
        </button>
      }
    >
      <p>
        {t(
          "Scan, connect one device and rescan. Label the port that changed. Hub ports are listed separately from direct ports.",
          "Запустите поиск, подключите одно устройство и обновите карту. Подпишите изменившийся порт. Порты концентраторов отмечены отдельно.",
        )}
      </p>
      {!!current.length && (
        <>
          <div className="buttons">
            <button
              disabled={busy}
              onClick={() => run({ kind: "usbMap", labels, export: false })}
            >
              {t("Save labels", "Сохранить подписи")}
            </button>
            <button
              disabled={busy}
              onClick={() => run({ kind: "usbMap", labels, export: true })}
            >
              {t("Export plist", "Экспорт plist")}
            </button>
            {reveal}
            {!!previous.length && (
              <button aria-pressed={only} onClick={() => filter(!only)}>
                {only ? t("All ports", "Все порты") : t("Changes", "Изменения")}{" "}
                · {current.filter(changed).length + missing.length}
              </button>
            )}
          </div>
          <p>
            {t(
              "The private report includes location IDs and labels. It cannot be installed as a kext.",
              "В личный отчёт попадут location ID и подписи. Устанавливать его как kext нельзя.",
            )}
          </p>
          {missing.map((p) => (
            <Row key={p.location} name={p.location}>
              {t("No longer listed", "Больше не виден")}
            </Row>
          ))}
          <div className="usb-grid">
            {current
              .filter((p) => !only || changed(p))
              .map((p) => (
                <div
                  key={p.location}
                  className={changed(p) ? "panel detected" : "panel"}
                >
                  <b>
                    {p.hub ? t("Hub", "Концентратор") : t("Port", "Порт")}{" "}
                    {p.number}
                  </b>
                  <small>
                    {p.location} | UsbConnector {p.connector ?? "-"}
                  </small>
                  <span>
                    {changed(p) ? "● " : ""}
                    {p.connected === null
                      ? t("Unknown", "Нет данных")
                      : p.connected
                        ? t("Connected", "Подключено")
                        : t("Empty", "Свободен")}
                  </span>
                  <input
                    aria-label={p.location}
                    disabled={busy}
                    maxLength={48}
                    placeholder={t("Physical label", "Расположение")}
                    value={labels[p.location] ?? ""}
                    onChange={(e) =>
                      setLabels({ ...labels, [p.location]: e.target.value })
                    }
                  />
                </div>
              ))}
          </div>
        </>
      )}
    </Section>
  );
}

export function Tables({
  t,
  run,
  busy,
  work,
  review,
}: { review?: Review } & Props) {
  const [a, b] = work.tables;
  return (
    <>
      <Section
        title={t("ACPI tables", "Таблицы ACPI")}
        tools={
          <button
            disabled={busy}
            onClick={() => run({ kind: "acpi", path: null })}
          >
            {t("Open AML", "Открыть AML")}
          </button>
        }
      >
        <p>
          {t(
            "Open an AML or DAT file, or select a table from the imported EFI. Compare the last two headers. The checksum covers the entire file.",
            "Откройте AML или DAT либо выберите таблицу из импортированной EFI. Здесь можно сравнить два последних заголовка. Контрольная сумма учитывает весь файл.",
          )}
        </p>
        {a && (
          <>
            {b && (
              <b>
                {a.digest === b.digest
                  ? t("Identical files", "Файлы совпадают")
                  : t("Files differ", "Файлы различаются")}
              </b>
            )}
            <div className="table-pair">
              {work.tables.map((item, i) => (
                <article key={i}>
                  <h3>
                    {item.signature || "?"} ·{" "}
                    {item.valid
                      ? t("Header OK", "Заголовок в норме")
                      : t("Check failed", "Ошибка проверки")}
                  </h3>
                  {(
                    [
                      ["bytes", t("File size", "Размер файла")],
                      ["declared", t("Declared length", "Длина в заголовке")],
                      ["revision", t("Revision", "Ревизия")],
                      ["oem", "OEM ID"],
                      ["table", "OEM Table ID"],
                      ["compiler", "Compiler ID"],
                      ["sum", "Σ mod 256"],
                    ] as const
                  ).map(([k, title]) => (
                    <Row key={k} name={title}>
                      <span className={b && a[k] !== b[k] ? "delta" : ""}>
                        {item[k] ?? "-"}
                      </span>
                    </Row>
                  ))}
                  <small>SHA-256</small>
                  <code>{item.digest}</code>
                </article>
              ))}
            </div>
          </>
        )}
      </Section>
      {review && (
        <Section title="OC/ACPI">
          {review.acpi.length ? (
            review.acpi.map(([path, s, n, ok]) => (
              <Row key={path} name={path}>
                {s} · {size(n)} ·{" "}
                {ok ? t("Valid", "В норме") : t("Invalid", "Ошибка")}
                <button
                  disabled={busy}
                  onClick={() => run({ kind: "acpi", path })}
                >
                  {t("Inspect", "Изучить")}
                </button>
              </Row>
            ))
          ) : (
            <p>{t("No AML tables", "Нет таблиц AML")}</p>
          )}
        </Section>
      )}
    </>
  );
}

export function Builder({
  work,
  run,
  busy,
  t,
  review,
  reveal,
  findings,
}: Props & {
  review: Review;
  reveal: ReactNode;
  findings: (items: [string, string][]) => ReactNode;
}) {
  const { version, setVersion } = work;
  const [plan, saved] = work.plan ?? [];
  const unknown = !review.version && !!review.files["OC/OpenCore.efi"];
  return (
    <Section title={t("EFI builder", "Конструктор EFI")}>
      <p>
        {t(
          "Add missing boot files and enabled OpenCore drivers or tools from the verified local archive. Uses the imported configuration. Existing files stay untouched.",
          "Добавляет отсутствующие загрузочные файлы, включённые драйверы и утилиты из проверенного локального архива OpenCore. Используется импортированная конфигурация. Существующие файлы сохраняются.",
        )}
      </p>
      {unknown ? (
        <p>
          {t(
            "Cannot match this loader to an official release.",
            "Не удалось сопоставить загрузчик с официальным релизом.",
          )}
        </p>
      ) : (
        <>
          <div className="buttons">
            <select
              aria-label="OpenCore"
              disabled={busy || !!review.version}
              value={review.version ?? version}
              onChange={(e) => {
                setVersion(e.target.value);
                work.setPlan(undefined);
              }}
            >
              {["1.0.8", "1.0.7", "1.0.6", "1.0.5"].map((v) => (
                <option key={v} value={v}>
                  OpenCore {v}
                </option>
              ))}
            </select>
            <button
              disabled={busy}
              onClick={() =>
                run({
                  kind: "assemble",
                  version: review.version ?? version,
                  digest: null,
                })
              }
            >
              {t("Preview build", "Проверить состав")}
            </button>
          </div>
          {plan && (
            <>
              {Object.entries(plan.added).map(([path, hash]) => (
                <Row key={path} name={"+ " + path}>
                  <code>{hash}</code>
                </Row>
              ))}
              <details>
                <summary>
                  ocvalidate ·{" "}
                  {plan.valid ? t("Passed", "Пройдено") : t("Failed", "Ошибка")}
                </summary>
                <pre>{plan.output}</pre>
              </details>
              {findings(plan.issues)}
              {saved ? (
                <>
                  <Row name={t("Backup", "Резервная копия")}>{saved[0]}</Row>
                  <Row name="staging">{saved[1]}</Row>
                  {reveal}
                </>
              ) : (
                plan.valid && (
                  <>
                    <p>
                      {t(
                        "Confirm to create a verified backup and a separate candidate. Review all findings before use. Bootability is untested.",
                        "Подтвердите создание проверенной резервной копии и отдельного кандидата. Изучите замечания перед использованием. Загрузка не проверена.",
                      )}
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run({
                          kind: "assemble",
                          version: review.version ?? version,
                          digest: plan.digest,
                        })
                      }
                    >
                      {t("Back up and build", "Создать копию и собрать")}
                    </button>
                  </>
                )
              )}
            </>
          )}
        </>
      )}
    </Section>
  );
}
