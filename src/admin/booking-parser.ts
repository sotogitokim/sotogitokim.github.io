import * as ko from "../everything-donut/i18n/ko/booking.ts";
import * as en from "../everything-donut/i18n/en/booking.ts";

function validDate(value: string) {
  const iso = value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
    Number.isFinite(Date.parse(iso)) &&
    new Date(iso).toISOString().slice(0, 10) === iso
  );
}

// Match labels only at the start of a line. Free text may contain colons and newlines.
export function parseBooking(text: string) {
  const lines = text
    .trim()
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((s) => s.trim());
  const prefix = (line: string, label: string) =>
    line.startsWith(label) && /^\s*[:：]/.test(line.slice(label.length));
  const language = [ko, en].find(
    ({ labels: t }) =>
      lines.some((line) => prefix(line, t.name)) &&
      lines.some((line) => prefix(line, t.birth)),
  );
  if (!language)
    throw Error("한글 또는 영문 예약 양식을 처음부터 붙여넣어 주세요.");
  const { labels: t, choices } = language;
  const read = (part: string[], label: string) => {
    const line = part.find((s) => prefix(s, label));
    return line?.slice(label.length).replace(/^\s*[:：]\s*/, "") ?? "";
  };
  const consentAt = lines.lastIndexOf("[" + t.consentHeading + "]");
  const consent = consentAt < 0 ? [] : lines.splice(consentAt);
  const notesAt = lines.lastIndexOf(t.notes);
  const notes =
    notesAt < 0 ? "" : lines.splice(notesAt).slice(1).join("\n").trim();
  const starts = lines.flatMap((line, i) =>
    line.startsWith("[" + t.tattoo + " ") &&
    /^\d+\]$/.test(line.slice(t.tattoo.length + 2))
      ? [i]
      : [],
  );
  const header = lines.slice(0, starts[0]);
  const name = read(header, t.name);
  const birth = read(header, t.birth);
  if (
    !name ||
    !/^\d{8}$/.test(birth) ||
    !validDate(birth) ||
    !starts.length ||
    starts.length > 50
  )
    throw Error("이름, 생년월일, 타투 항목을 확인해 주세요.");
  const warnings = new Set<string>();
  const yesNo = (value: string, options: typeof ko.choices.health) =>
    value === options.yes ? "true" : value === options.no ? "false" : "";
  const healthAt = header.findIndex((line) => prefix(line, t.health));
  const healthEnd = header.findIndex(
    (line) => prefix(line, t.experience) || line === t.dates,
  );
  const health =
    healthAt < 0
      ? ""
      : header
          .slice(healthAt, healthEnd < 0 ? undefined : healthEnd)
          .join("\n")
          .slice(t.health.length)
          .replace(/^\s*[:：]\s*/, "")
          .trim();
  const detail = health.match(/^(.+?)\s*\(([\s\S]*)\)$/);
  const health_status = yesNo(detail?.[1] ?? health, choices.health);
  if (!health_status) warnings.add("건강 상태를 확인해 주세요.");
  const requests: string[] = [];
  const present = (s: string) =>
    s && s !== t.none && s !== t.undecided ? s : "";
  const tattoos = starts.map((start, index) => {
    const part = lines.slice(start + 1, starts[index + 1]);
    const descAt = part.findIndex((s) => prefix(s, t.description));
    const fields = part.slice(0, descAt < 0 ? undefined : descAt);
    const type = present(read(fields, t.type));
    const key = (
      Object.keys(choices.type) as (keyof typeof choices.type)[]
    ).find((k) => choices.type[k] === type);
    const size = present(read(fields, t.size));
    const cm = size
      .replace(/^약\s*|^Approx\.?\s*/i, "")
      .replace(/\s*cm$/i, "")
      .trim()
      .replace(",", ".");
    const size_cm = /^\d+(\.\d{1,2})?$/.test(cm) && Number(cm) > 0 ? cm : "";
    if (
      (type && !key) ||
      (size && !size_cm) ||
      !fields.some((l) => prefix(l, t.placement))
    )
      warnings.add("타투 " + (index + 1) + "의 작업 정보를 확인해 주세요.");
    if (descAt >= 0) {
      const description = present(
        [read(part, t.description), ...part.slice(descAt + 1)]
          .join("\n")
          .trim(),
      );
      if (description)
        requests.push(
          "- 디자인 요청사항" +
            (starts.length > 1 ? " (타투 " + (index + 1) + ")" : "") +
            "\n" +
            description,
        );
    }
    return {
      style: key ? ko.choices.type[key] : "",
      body_part: present(read(fields, t.placement)),
      size_cm,
    };
  });
  if (present(notes)) requests.push("- 추가 요청사항\n" + notes);
  if (notesAt < 0)
    warnings.add("축약본일 수 있어요. 빠진 요청사항은 별도로 입력해 주세요.");
  const date = read(consent, t.consentDate).replaceAll(".", "-");
  const checks = {
    adult_confirmed: read(consent, t.adultRecord) === t.checked,
    personal_consent: read(consent, t.personalRecord) === t.agreed,
    health_consent: read(consent, t.healthRecord) === t.agreed,
    photo_consent: read(consent, t.photoTitle) === t.agreed,
    guide_confirmed: read(consent, t.guideRecord) === t.checked,
  };
  if (
    !checks.adult_confirmed ||
    !checks.personal_consent ||
    !checks.health_consent ||
    !checks.guide_confirmed ||
    !validDate(date) ||
    !read(consent, t.photoTitle) ||
    !read(consent, t.consentVersion)
  )
    warnings.add("누락되거나 미확인된 동의 내역을 확인해 주세요.");
  return {
    fields: {
      name,
      birth_date: birth,
      health_status,
      health_detail: detail?.[2] ?? "",
      tattoo_experience: yesNo(read(header, t.experience), choices.experience),
      customer_request: requests.join("\n\n"),
      consent_date: validDate(date) ? date : "",
      consent_version: read(consent, t.consentVersion),
    },
    checks,
    tattoos,
    warnings: [...warnings],
  };
}
