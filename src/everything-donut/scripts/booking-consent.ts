import { localDate } from "./booking-calendar";
import type { labels } from "../i18n/ko/booking";

const version = "v1.0";

export function setupConsent(form: HTMLFormElement, update: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>("#consent-guide")!;
  const details = dialog.querySelector<HTMLFormElement>("#consent-form")!;
  const adult = form.querySelector<HTMLInputElement>('[name="adult"]')!;
  const aggregate = form.querySelector<HTMLInputElement>('[name="consents"]')!;
  const guide = form.querySelector<HTMLInputElement>('[name="confirmed"]')!;
  const required = Array.from(
    details.querySelectorAll<HTMLInputElement>("input[required]"),
  );
  const photo = details.querySelector<HTMLInputElement>('[name="photo"]')!;
  const all = details.querySelector<HTMLInputElement>('[name="agreeAll"]')!;
  const choices = [...required, photo];
  all.addEventListener("change", () => {
    for (const box of choices) box.checked = all.checked;
  });
  let accepted: { date: string; photo: boolean } | undefined;
  let attempted = false;
  let submitted = false;

  function validateDialog() {
    all.checked = choices.every((box) => box.checked);
    for (const box of required) {
      const warning = box
        .closest("section")!
        .querySelector<HTMLElement>(".field-warning")!;
      warning.hidden = !submitted || box.checked;
      box.setAttribute("aria-invalid", String(!warning.hidden));
    }
    return required.find((box) => !box.checked);
  }

  function open() {
    submitted = false;
    for (const box of required) box.checked = !!accepted;
    photo.checked = accepted?.photo ?? false;
    validateDialog();
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  aggregate.onclick = (event) => {
    event.preventDefault();
    open();
  };
  form.querySelector("#view-consent")!.addEventListener("click", open);
  details.addEventListener("change", validateDialog);
  details.addEventListener("submit", (event) => {
    event.preventDefault();
    submitted = true;
    const missing = validateDialog();
    if (missing) {
      missing.focus();
      missing.scrollIntoView({ block: "center" });
      return;
    }
    accepted = { date: localDate(), photo: photo.checked };
    dialog.close();
    update();
  });

  return {
    attempt() {
      attempted = true;
    },
    review(t: typeof labels) {
      aggregate.checked = !!accepted;
      const missing = new Map<HTMLInputElement, string>();
      if (!adult.checked) missing.set(adult, t.adultWarning);
      if (!accepted) missing.set(aggregate, t.consentWarning);
      if (!guide.checked) missing.set(guide, t.check);
      const lines = [
        "",
        "[" + t.consentHeading + "]",
        t.adultRecord + ": " + (adult.checked ? t.checked : t.unchecked),
        t.personalRecord + ": " + (accepted ? t.agreed : t.unchecked),
        t.healthRecord + ": " + (accepted ? t.agreed : t.unchecked),
        t.photoTitle +
          ": " +
          (!accepted ? t.unchecked : accepted.photo ? t.agreed : t.declined),
        t.guideRecord + ": " + (guide.checked ? t.checked : t.unchecked),
        t.consentDate + ": " + (accepted?.date.replaceAll("-", ".") ?? "-"),
        t.consentVersion + ": " + version,
      ];
      return {
        lines,
        complete: !missing.size,
        warnings: attempted ? missing : [],
      };
    },
  };
}
