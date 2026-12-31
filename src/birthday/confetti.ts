const canvas = document.querySelector<HTMLCanvasElement>(".party canvas")!;
const ctx = canvas.getContext("2d")!;
const button = document.getElementById("candles")!;
const message = document.getElementById("wish-text")!;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const palette = ["#fff645", "#00ffd5", "#ff1062", "#7234fc", "#fff", "#92ff33"];
function piece(x: number, y: number, fall: boolean) {
  return {
    x,
    y,
    vx: (Math.random() - 0.5) * (fall ? 120 : 900),
    vy: fall ? 60 + Math.random() * 160 : -180 - Math.random() * 630,
    angle: Math.random() * 6,
    spin: Math.random() * 12 - 6,
    gravity: fall ? 65 : 820,
    color: palette[Math.floor(Math.random() * palette.length)],
  };
}
const pieces: ReturnType<typeof piece>[] = [];
let frame = 0,
  previous = 0;
function draw(now: number) {
  const dt = Math.min(0.04, (now - previous) / 1000);
  previous = now;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.angle += p.spin * dt;
    if (p.y > canvas.height + 15) {
      pieces.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.color;
    ctx.font = "bold 19px serif";
    ctx.fillText("☆", 0, 0);
    ctx.restore();
  }
  frame = pieces.length ? requestAnimationFrame(draw) : 0;
}
function shower(x?: number, y?: number) {
  if (reduce.matches) return;
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  for (let i = 0; i < 36; i++)
    pieces.push(
      piece(
        x ?? Math.random() * innerWidth,
        y ?? -Math.random() * innerHeight,
        x === undefined,
      ),
    );
  if (pieces.length > 360) pieces.splice(0, pieces.length - 360);
  if (!frame) frame = requestAnimationFrame(draw);
}
async function surprise() {
  const photo = new Image();
  photo.id = "surprise";
  photo.alt = "";
  photo.src = "/birthday/intro.webp";
  try {
    await photo.decode();
    canvas.before(photo);
    const frames = reduce.matches
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { transform: "scale(0.06)", opacity: 1 },
          { transform: "scale(1)", opacity: 1, offset: 0.76 },
          { transform: "scale(1.65)", opacity: 0 },
        ];
    await photo.animate(frames, { duration: 3000, easing: "ease-in" }).finished;
  } catch {
    // Keep the candle interaction usable if the photo is unavailable.
  } finally {
    photo.remove();
  }
}
button.addEventListener("click", surprise, { once: true });
button.onclick = () => {
  button.classList.add("blown");
  button.setAttribute("aria-label", "별 한 번 더 터뜨리기");
  message.textContent = "ㅊㅋ ㅊㅋ";
  const box = button.getBoundingClientRect();
  shower(box.left + box.width / 2, box.top + box.height / 3);
};
if (sessionStorage.getItem("birthday:solved") === "yes") shower();
