import { api, type Page } from "./api";
import { card, type Member } from "./shared";
import { createCache } from "./cache";

const ttl = 5 * 60_000;
export function catalog() {
  const grid = document.getElementById("collection")!;
  const search = document.querySelector<HTMLInputElement>("#lookup")!;
  const count = document.getElementById("result-count")!;
  const more = document.querySelector<HTMLButtonElement>("#more-members")!;
  const pages = createCache<Page<Member> & { expires: number }>(8, ttl);
  const members = new Map<string, Member>();
  const ko = () => document.documentElement.lang === "ko";
  let expires = 0,
    query = "",
    hasMore = false,
    requestId = 0,
    timer = 0,
    loaded = false,
    nextOffset = 0,
    failed = false;
  function labels() {
    if (failed) {
      count.textContent = ko()
        ? "목록을 불러오지 못했습니다."
        : "Unable to load members.";
      more.textContent = ko() ? "다시 시도" : "Retry";
      return;
    }
    if (more.disabled) {
      count.textContent = ko() ? "불러오는 중…" : "Loading…";
      return;
    }
    more.textContent = ko() ? "[ 더 보기 ]" : "[ More ]";
    count.textContent = grid.querySelector(".specimen:not([hidden])")
      ? ""
      : ko()
        ? "해당하는 멤버가 없습니다."
        : "No members found.";
  }
  function filter() {
    for (const el of Array.from(grid.children) as HTMLElement[])
      el.hidden = !el.dataset.serial?.includes(search.value.trim());
    labels();
  }
  async function fetchPage(term: string, append = false) {
    const id = ++requestId;
    const offset = append ? nextOffset : 0;
    const key = "list&offset=" + offset + "&search=" + encodeURIComponent(term);
    more.disabled = true;
    search.disabled = !loaded;
    failed = false;
    labels();
    try {
      const page = await pages.get(key, async () => ({
        expires: Date.now() + ttl,
        ...(await api(key)),
      }));
      if (id !== requestId) return;
      if (!append) {
        grid.replaceChildren();
        members.clear();
        query = term;
        expires = page.expires;
      }
      for (const member of page.rows) {
        if (members.has(member.serial_number)) continue;
        members.set(member.serial_number, member);
        grid.append(card(member));
      }
      nextOffset = offset + page.rows.length;
      loaded = true;
      hasMore = page.more;
      more.hidden = !hasMore;
    } catch {
      if (id === requestId) {
        failed = true;
        more.hidden = false;
      }
    } finally {
      if (id === requestId) {
        more.disabled = false;
        search.disabled = false;
        filter();
      }
    }
  }
  more.onclick = () =>
    void fetchPage(
      search.value.trim(),
      hasMore && query === search.value.trim(),
    );
  search.oninput = () => {
    clearTimeout(timer);
    requestId++;
    failed = false;
    more.disabled = false;
    const term = search.value.trim();
    filter();
    if (!/^\d{0,5}$/.test(term)) {
      more.hidden = true;
      return;
    }
    if (
      loaded &&
      Date.now() < expires &&
      ((!hasMore && term.includes(query)) || term === query)
    ) {
      more.hidden = !hasMore;
      return;
    }
    more.hidden = true;
    timer = window.setTimeout(() => void fetchPage(term), 300);
  };
  return {
    labels,
    find: (serial: string) =>
      Date.now() < expires ? members.get(serial) : undefined,
    async show() {
      if (!loaded || Date.now() >= expires) {
        clearTimeout(timer);
        if (loaded) pages.clear();
        const term = search.value.trim();
        await fetchPage(/^\d{0,5}$/.test(term) && hasMore ? term : query);
      }
    },
  };
}
