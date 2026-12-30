export type Place = { country: string | null; city: string | null };
export type Locations = [string, string][];
const regions = new Intl.DisplayNames(["ko"], { type: "region" });
export function countryName(code: string | null) {
  if (code === "HK") return "홍콩";
  return code ? (regions.of(code) ?? code) : "미입력";
}
export function placeName({ country, city }: Place) {
  return country
    ? [countryName(country), city].filter(Boolean).join(" · ")
    : "";
}
const cities: Record<string, string[]> = {
  KR: ["서울", "부산", "인천", "대구", "대전", "광주", "제주"],
  US: [
    "뉴욕",
    "로스앤젤레스",
    "샌프란시스코",
    "시카고",
    "시애틀",
    "워싱턴 D.C.",
  ],
  CA: ["토론토", "밴쿠버", "몬트리올", "오타와", "캘거리"],
  AU: [
    "캔버라",
    "시드니",
    "멜버른",
    "골드코스트",
    "브리즈번",
    "퍼스",
    "애들레이드",
  ],
  GB: ["런던", "맨체스터", "버밍엄", "에든버러", "글래스고"],
  JP: ["도쿄", "오사카", "교토", "후쿠오카", "삿포로", "나고야"],
  CN: ["베이징", "상하이", "광저우", "선전", "청두"],
  TW: ["타이베이", "타이중", "가오슝", "타이난"],
  HK: ["홍콩"],
};

export function initPlace(prefix = "") {
  const country = document.querySelector<HTMLSelectElement>(
    "#" + prefix + "country",
  )!;
  const city = document.querySelector<HTMLInputElement>("#" + prefix + "city")!;
  const list = document.querySelector<HTMLDataListElement>(
    "#" + prefix + "cities",
  )!;
  for (const code of Object.keys(cities))
    country.add(new Option(countryName(code), code));
  function update() {
    city.disabled = !country.value;
    list.replaceChildren(
      ...(cities[country.value] ?? []).map((name) => new Option(name, name)),
    );
  }
  country.onchange = () => {
    city.value = "";
    update();
  };
  return {
    show(place: Place) {
      // Keep a previously saved country intact when editing an older booking.
      country.querySelector("option[hidden]")?.remove();
      if (place.country && !cities[place.country]) {
        const saved = new Option(countryName(place.country), place.country);
        saved.hidden = true;
        country.add(saved);
      }
      country.value = place.country ?? "";
      city.value = place.city ?? "";
      update();
    },
  };
}
