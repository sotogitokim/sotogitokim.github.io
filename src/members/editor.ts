import { renderDescription } from "./markdown";
export function bindPreviews(editor: HTMLFormElement) {
  const previews = Array.from(
    editor.querySelectorAll<HTMLElement>("[data-language]"),
    (section) => {
      const description = section.querySelector("textarea")!,
        details = section.querySelector("details")!;
      function updateBody() {
        if (details.open)
          section.querySelector(".prose")!.innerHTML = renderDescription(
            description.value,
            "center",
          );
      }
      details.ontoggle = description.oninput = updateBody;
      for (const control of section.querySelectorAll<HTMLButtonElement>(
        "[data-align]",
      )) {
        control.onclick = () => {
          const a = description.selectionStart,
            b = description.selectionEnd;
          const prefix = "\n:::" + control.dataset.align + "\n";
          let start = a,
            end = b;
          const marker = description.value
            .slice(0, a)
            .match(/\n:::(left|center|right)\n$/);
          if (marker && description.value.slice(b).startsWith("\n:::\n")) {
            start -= marker[0].length;
            end += 5;
          }
          description.setRangeText(
            prefix + description.value.slice(a, b) + "\n:::\n",
            start,
            end,
          );
          description.focus();
          description.setSelectionRange(
            start + prefix.length,
            start + prefix.length + b - a,
          );
          updateBody();
        };
      }
      return updateBody;
    },
  );
  return () => previews.forEach((update) => update());
}

export async function jpeg(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("이미지 변환 실패"))),
      "image/jpeg",
      0.9,
    ),
  );
}
