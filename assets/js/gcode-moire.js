(() => {
const panel = document.getElementById("moire-demo");
const english = panel.lang === "en";
const pitch = panel.querySelector("input");
const canvas = panel.querySelector("canvas");
const ctx = canvas.getContext("2d");
const tau = 2 * Math.PI;

function draw() {
  const p = Number(pitch.value);
  const alias = Math.abs(3 / p - 1);
  panel.querySelector("output").textContent = p.toFixed(2) + " px";
  const period = panel.querySelector("[data-period]");
  if (alias < 1e-9) {
    period.textContent = english
      ? "Every sample hits the same phase of the third harmonic, giving a constant offset."
      : "第三次谐波采到同一相位，表现为恒定偏移。";
  } else {
    const spacing = Math.round(1 / alias);
    period.textContent = english
      ? "The third harmonic produces bands about " + spacing + " pixels apart."
      : "第三次谐波形成的宽纹周期约为 " + spacing + " 像素。";
  }
  // One sample per backing pixel, with identical phase in all three rows.
  const w = canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
  canvas.height = Math.round(150 * devicePixelRatio);
  for (let x = 0; x < w; x++) {
    const t = tau * x / p;
    const fundamental = 46 * Math.sin(t);
    const third = 22 * Math.cos(3 * t);
    [fundamental + third, third, fundamental].forEach((value, i) => {
      ctx.fillStyle = "rgb(0," + Math.round(123 + value) + ",63)";
      ctx.fillRect(x, Math.round(i * canvas.height / 3), 1, Math.round(canvas.height / 3) - 3);
    });
  }
}
pitch.addEventListener("input", draw);
window.addEventListener("resize", draw);
draw();

})();
