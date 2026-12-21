(() => {
  "use strict";

  const normalize = (value) => value.normalize("NFKC").toLocaleLowerCase();

  document.querySelectorAll("[data-technology-watch]").forEach((root) => {
    const controls = root.querySelector("[data-tw-controls]");
    const select = root.querySelector("[data-tw-select]");
    const status = root.querySelector("[data-tw-status-select]");
    const query = root.querySelector("[data-tw-query]");
    const reset = root.querySelector("[data-tw-reset]");
    const results = root.querySelector("[data-tw-results]");
    const empty = root.querySelector("[data-tw-empty]");
    if (!controls || !select || !status || !query || !reset || !results || !empty) return;

    const items = [...root.querySelectorAll("[data-tw-object]")].map((element) => ({
      element,
      track: element.dataset.twTrack,
      status: element.dataset.twStatus,
      text: normalize(element.dataset.twSearch || ""),
    }));
    const lanes = [...root.querySelectorAll("[data-tw-lane]")].map((element) => ({
      element,
      count: element.querySelector("[data-tw-lane-count]"),
      items: items.filter((item) => item.track === element.dataset.twLane),
    }));

    const update = () => {
      const terms = normalize(query.value.trim()).split(/\s+/u).filter(Boolean);
      const active = select.value !== "all" || status.value !== "all" || terms.length > 0;
      let visibleItems = 0;
      let visibleLanes = 0;
      items.forEach((item) => {
        const matches = (select.value === "all" || item.track === select.value)
          && (status.value === "all" || item.status === status.value)
          && terms.every((term) => item.text.includes(term));
        item.element.hidden = !matches;
        if (matches) visibleItems += 1;
      });
      lanes.forEach((lane) => {
        const visible = lane.items.filter((item) => !item.element.hidden).length;
        lane.element.hidden = visible === 0;
        if (visible > 0) visibleLanes += 1;
        if (lane.count) {
          lane.count.textContent = active
            ? `${visible} of ${lane.items.length} objects`
            : `${lane.items.length} ${lane.items.length === 1 ? "object" : "objects"}`;
        }
      });
      results.textContent = active
        ? `${visibleItems} of ${items.length} objects · ${visibleLanes} of ${lanes.length} tracks`
        : `${items.length} objects across ${lanes.length} tracks`;
      empty.hidden = visibleItems > 0;
      reset.disabled = !active;
    };

    const clear = () => {
      select.value = "all";
      status.value = "all";
      query.value = "";
      update();
    };

    const revealHash = () => {
      let id;
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (!id) return;
      const target = document.getElementById(id);
      if (!target || !root.contains(target)) return;
      const item = target.closest("[data-tw-object]");
      const lane = target.closest("[data-tw-lane]");
      if ((item && item.hidden) || (lane && lane.hidden)) clear();
      if (item) item.open = true;
    };

    controls.addEventListener("submit", (event) => event.preventDefault());
    controls.addEventListener("reset", (event) => {
      event.preventDefault();
      clear();
      query.focus();
    });
    select.addEventListener("change", update);
    status.addEventListener("change", update);
    query.addEventListener("input", update);
    window.addEventListener("hashchange", revealHash);
    update();
    controls.hidden = false;
    revealHash();
  });
})();
