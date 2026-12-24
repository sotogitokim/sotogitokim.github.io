import english from "./en/everything-club-rules.md?raw";
import korean from "./ko/everything-club-rules.md?raw";

function readRules(text: string) {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.replace(/^\d+\.\s*/, ""));
}

export const englishRules = readRules(english);
export const koreanRules = readRules(korean);
// The English-only card omits the original spelling from the Dajeong gloss.
export const cardRules = englishRules.map((rule) =>
  rule.replace("다정, 多情: ", ""),
);
