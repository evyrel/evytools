import type { Review, Machine } from "./model";
import { Row, Section, type T } from "./widgets";

export function compareVersions(a?: string, b?: string) {
  const parse = (v?: string) =>
    v && /^v?\d{1,8}(\.\d{1,8}){0,3}$/.test(v)
      ? v.replace(/^v/, "").split(".").map(Number)
      : null;
  const left = parse(a),
    right = parse(b);
  if (!left || !right) return null;
  for (let i = 0; i < 4; i++) {
    const delta = (left[i] ?? 0) - (right[i] ?? 0);
    if (delta) return Math.sign(delta);
  }
  return 0;
}

export function sectionChecks(review: Review) {
  const roots = new Map(
    [...review.containers, ...review.entries]
      .filter(([path]) => path.length === 1)
      .map(([path, type]) => [path[0], type]),
  );
  return [
    "ACPI",
    "Booter",
    "DeviceProperties",
    "Kernel",
    "Misc",
    "NVRAM",
    "PlatformInfo",
    "UEFI",
  ].map((name) => ({
    name,
    valid: roots.has(name)
      ? roots.get(name) === "dictionary"
      : review.truncated || !review.containers.length
        ? undefined
        : false,
    count: review.entries.filter(([path]) => path[0] === name).length,
  }));
}

export function OpenCore({
  review,
  machine,
  t,
  go,
  edit,
}: {
  review?: Review;
  machine?: Machine;
  t: T;
  go: (n: number) => void;
  edit: () => void;
}) {
  const args =
    machine?.nvram?.["boot-args"]?.split(/\s+/).filter(Boolean) ?? [];
  const config = review?.entries.find(
    ([path]) =>
      path.length === 4 &&
      path[0] === "NVRAM" &&
      path[1] === "Add" &&
      path[2].toUpperCase() === "7C436110-AB2A-4BBB-A880-FE41995C9F82" &&
      path[3] === "boot-args",
  );
  const absent = t("Not available", "Нет данных");
  return (
    <Section
      title="OpenCore"
      tools={
        <button onClick={() => go(2)}>
          {t("Boot logs", "Журналы загрузки")}
        </button>
      }
    >
      <Row name="NVRAM · opencore-version">
        {machine?.nvram?.["opencore-version"] || absent}
      </Row>
      <Row name="OC/OpenCore.efi">{review?.version || absent}</Row>
      <Row name="macOS">
        {[machine?.os, machine?.arch].filter(Boolean).join(" · ") || absent}
      </Row>
      <Row name="NVRAM · boot-args">{args.join(" ") || absent}</Row>
      <p>
        {t(
          "Only recognized boot flags are shown. An imported configuration may differ from this boot.",
          "Показаны только распознанные параметры загрузки. Импортированный файл может отличаться от текущей конфигурации.",
        )}
      </p>
      {config && config[1] === "string" && args.length > 0 && (
        <Row name="config.plist · boot-args">
          {args.filter((a) => config[2].split(/\s+/).includes(a)).length} /{" "}
          {args.length} {t("observed flags matched", "совпадений")}
        </Row>
      )}
      {review && (
        <>
          <div className="buttons">
            <button onClick={edit}>
              {t("Inspect config.plist", "Открыть config.plist")}
            </button>
            <button onClick={() => go(3)}>OC/Kexts</button>
          </div>
          {sectionChecks(review).map(({ name, valid, count }) => (
            <Row key={name} name={name}>
              {valid === undefined
                ? absent
                : valid
                  ? t("Dictionary", "Словарь") + " · " + count
                  : t("Missing or wrong type", "Нет раздела или неверный тип")}
            </Row>
          ))}
          <p>
            {review.truncated
              ? t(
                  "Partial index. Counts include visible entries only.",
                  "Индекс неполный. Учтены только видимые записи.",
                )
              : t(
                  "Counts cover indexed values. Run the matching ocvalidate to check the schema.",
                  "Указано число проиндексированных значений. Проверьте схему подходящей версией ocvalidate.",
                )}
          </p>
        </>
      )}
    </Section>
  );
}
