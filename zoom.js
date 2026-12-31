"use strict";
function makeZoom(scroll, map, changed) {
  const STEPS = [1, 1.6, 2.4, 3.4];
  let step = 0;
  const bar = document.createElement("div");
  bar.className = "zoom";
  const add = (text, move) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.onclick = () => set(step + move);
    bar.append(b);
    return b;
  };
  const minus = add("− 小さく", -1), plus = add("＋ 大きく", 1);
  scroll.before(bar);

  function apply() {
    map.style.setProperty("--z", STEPS[step]);
    minus.disabled = step === 0;
    plus.disabled = step === STEPS.length - 1;
    if (changed) changed();
  }
  function set(next) {
    next = Math.min(STEPS.length - 1, Math.max(0, next));
    const x = (scroll.scrollLeft + scroll.clientWidth / 2) / scroll.scrollWidth;
    const y = (scroll.scrollTop + scroll.clientHeight / 2) / scroll.scrollHeight;
    step = next;
    apply();
    center(x, y);
  }
  function center(x, y) {
    scroll.scrollLeft = x * scroll.scrollWidth - scroll.clientWidth / 2;
    scroll.scrollTop = y * scroll.scrollHeight - scroll.clientHeight / 2;
  }
  return {
    center,
    reset(on) {
      step = 0;
      apply();
      bar.hidden = !on;
      scroll.classList.toggle("zoomable", !!on);
    }
  };
}
