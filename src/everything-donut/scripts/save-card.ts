import { displayPhoto, waitForPhoto } from "./tattoo-photo";

async function createPng() {
  const { renderCard } = await import("./render-card");
  const template =
    document.querySelector<HTMLTemplateElement>("#card-template");
  if (!template) {
    await waitForPhoto(document.querySelector<HTMLElement>(".tattoo-card")!);
    return renderCard(document.querySelector<HTMLElement>(".membership-card")!);
  }

  // Welcome only needs the extra card, images and fonts during export.
  const host = document.importNode(template.content, true).firstElementChild!;
  document.body.append(host);
  try {
    await displayPhoto(host.querySelector<HTMLElement>(".tattoo-card")!);
    return await renderCard(
      host.querySelector<HTMLElement>(".membership-card")!,
    );
  } finally {
    host.remove();
  }
}

async function save(button: HTMLButtonElement) {
  const status = button.nextElementSibling!;
  const text = button.lastElementChild!;
  const label = text.textContent;
  if (button.disabled) return;
  button.disabled = true;
  text.textContent = "Preparing PNG…";
  status.textContent = "";
  try {
    const blob = await createPng();
    const link = document.createElement("a");
    link.download = "everything-club.png";
    link.href = URL.createObjectURL(blob);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch {
    status.textContent = "Could not save this card. Please try again.";
  } finally {
    button.disabled = false;
    text.textContent = label;
  }
}

// Language changes replace the Welcome page button.
document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>("#save-card");
  if (button) void save(button);
});
