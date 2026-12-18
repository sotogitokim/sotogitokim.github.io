export const languages = ["en", "ko"] as const;
export type Language = (typeof languages)[number];

export function languagePaths() {
  return languages.map((lang) => ({
    params: { lang: lang === "en" ? undefined : lang },
    props: { lang },
  }));
}
