import { z } from "zod";
import { issues } from "./model";
import { Row, Section, type T } from "./widgets";
import type { ReactNode } from "react";
import pins from "../resources/kexts.txt?raw";

export const updatePlan = z.object({
  changes: z.array(z.tuple([z.string(), z.string(), z.string()])),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  archive: z.string().regex(/^[0-9a-f]{64}$/),
  paths: z.record(z.string(), z.enum(["+", "-", "~"])),
  issues,
  saved: z.tuple([z.string(), z.string()]).nullable(),
});
const archives = [
  ...new Set(
    pins
      .trim()
      .split("\n")
      .map((line) => line.split(" ").at(-1)!),
  ),
];

export function KextUpdate({
  plan,
  t,
  busy,
  request,
  findings,
  reveal,
}: {
  plan?: z.infer<typeof updatePlan>;
  t: T;
  busy: boolean;
  request: (digest?: string) => void;
  findings: (items: z.infer<typeof issues>) => ReactNode;
  reveal: ReactNode;
}) {
  return (
    <Section
      title={t("Prepare a kext update", "Подготовка обновления kext")}
      tools={
        <button disabled={busy} onClick={() => request()}>
          {t("Check release ZIP", "Проверить ZIP релиза")}
        </button>
      }
    >
      <p>
        {t(
          "Choose an official RELEASE archive. The original EFI stays read-only. Verify the staged copy with ocvalidate and review hardware requirements before testing.",
          "Выберите официальный архив RELEASE. Исходная EFI доступна только для чтения. Проверьте подготовленную копию через ocvalidate и сверьте требования к оборудованию.",
        )}
      </p>
      <details>
        <summary>{t("Supported archives", "Поддерживаемые архивы")}</summary>
        {archives.map((url) => (
          <p key={url}>
            <code>{url}</code>
          </p>
        ))}
      </details>
      {plan && (
        <>
          {plan.changes.map(([name, before, after]) => (
            <Row key={name} name={name}>
              {before} → {after}
            </Row>
          ))}
          <Row name="SHA-256 · ZIP">
            <code>{plan.archive}</code>
          </Row>
          <details>
            <summary>
              {t("File changes", "Изменения файлов")} ·{" "}
              {Object.keys(plan.paths).length}
            </summary>
            {Object.entries(plan.paths).map(([path, kind]) => (
              <Row key={path} name={path}>
                {kind}
              </Row>
            ))}
          </details>
          {plan.issues.length ? (
            findings(plan.issues)
          ) : plan.saved ? (
            <>
              <Row name={t("Verified backup", "Проверенная копия")}>
                {plan.saved[0]}
              </Row>
              <Row name="staging">{plan.saved[1]}</Row>
              {reveal}
            </>
          ) : (
            <button disabled={busy} onClick={() => request(plan.digest)}>
              {t("Back up and stage", "Создать копию и подготовить обновление")}
            </button>
          )}
        </>
      )}
    </Section>
  );
}
