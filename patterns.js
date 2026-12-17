"use strict";

/** CSS の表示倍率に依存せず、指定寸法の画素を直接生成する。 */
function drawPattern(canvas, settings) {
    const { w, h, pattern, a, b, step, alpha, seed, format } = settings;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    const short = Math.min(w, h);
    function fill(color, x = 0, y = 0, width = w, height = h) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, width, height);
    }

    // 重なった図形にも均一な不透明度を適用するため、最後にまとめて合成する。
    if (["noise", "gray", "alpha", "check", "grid", "diagonal", "bars"].includes(pattern)) {
        const rgb = hex => hex.slice(1).match(/../g).map(pair => parseInt(pair, 16));
        const first = rgb(a);
        const second = rgb(b);
        const bars = ["#ffffff", "#ffff00", "#00ffff", "#00ff00", "#ff00ff", "#ff0000", "#0000ff", "#000000"].map(rgb);
        const pixels = ctx.createImageData(w, h);
        const data = pixels.data;
        let state = seed;
        for (let y = 0, i = 0; y < h; y++) {
            for (let x = 0; x < w; x++, i += 4) {
                let color = first;
                let value;
                data[i + 3] = 255;
                switch (pattern) {
                    case "noise":
                        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
                        value = state >>> 24;
                        break;
                    case "gray":
                        value = Math.round(x * 255 / Math.max(1, w - 1));
                        break;
                    case "alpha":
                        data[i + 3] = Math.round(x * 255 / Math.max(1, w - 1));
                        break;
                    case "check":
                        if ((Math.floor(x / step) + Math.floor(y / step)) % 2) color = second;
                        break;
                    case "grid":
                        if (x % step === 0 || y % step === 0) color = second;
                        break;
                    case "diagonal":
                        if ((x + y) % step === 0) color = second;
                        break;
                    case "bars":
                        color = bars[Math.floor(8 * x / w)];
                        break;
                }
                data[i] = value ?? color[0];
                data[i + 1] = value ?? color[1];
                data[i + 2] = value ?? color[2];
            }
        }
        ctx.putImageData(pixels, 0, 0);
    } else if (pattern === "gradient") {
        const gradient = ctx.createLinearGradient(0.5, 0, Math.max(1, w - 0.5), 0);
        gradient.addColorStop(0, a);
        gradient.addColorStop(1, b);
        fill(gradient);
    } else if (pattern !== "clear") {
        fill(a);
        if (pattern === "label") {
            const text = w + " × " + h;
            ctx.fillStyle = b;
            ctx.font = "bold " + Math.max(1, Math.floor(short / 5)) + "px system-ui";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(text, w / 2, h / 2, w * 0.85);
        } else if (pattern === "rings") {
            ctx.strokeStyle = b;
            for (let r = step; r <= Math.hypot(w, h) / 2; r += step) {
                ctx.beginPath();
                ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
                ctx.stroke();
            }
        } else if (pattern === "target") {
            const m = Math.max(1, Math.floor(short / 12));
            const cx = Math.floor(w / 2);
            const cy = Math.floor(h / 2);
            if (short >= 8) {
                fill(b, m, m, w - 2 * m, h - 2 * m);
                fill(a, m + Math.ceil(m / 3), m + Math.ceil(m / 3),
                    w - 2 * (m + Math.ceil(m / 3)), h - 2 * (m + Math.ceil(m / 3)));
                ctx.strokeStyle = b;
                for (const r of [short * 0.15, short * 0.28]) {
                    ctx.beginPath();
                    ctx.arc(cx + 0.5, cy + 0.5, r, 0, Math.PI * 2);
                    ctx.stroke();
                }
            }
            fill("#fff", cx, 0, 1, h);
            fill("#fff", 0, cy, w, 1);
            fill("#ffc34e", 0, 0, m, m);
            fill("#fff", w - m, 0, m, m);
            fill("#8299ff", 0, h - m, m, m);
            fill("#ff5774", w - m, h - m, m, m);
        }
    }
    if (alpha < 100) {
        ctx.globalCompositeOperation = "destination-in";
        ctx.globalAlpha = alpha / 100;
        fill("#fff");
        ctx.globalAlpha = 1;
    }
    if (format === "jpeg") {
        ctx.globalCompositeOperation = "destination-over";
        fill("#fff");
    }
    ctx.globalCompositeOperation = "source-over";
}
