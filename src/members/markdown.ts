import MarkdownIt from "markdown-it";
const md = new MarkdownIt({ html: false, breaks: true }).disable("image");
export function renderDescription(
  text: string,
  defaultAlign: "left" | "center" = "left",
) {
  return text
    .split(/^:::(center|left|right)?[ \t]*\r?$/m)
    .map((block, i, parts) => {
      if (i % 2 || !block.trim()) return "";
      const align = parts[i - 1] || defaultAlign;
      return (
        '<div style="text-align:' + align + '">' + md.render(block) + "</div>"
      );
    })
    .join("");
}
