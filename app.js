"use strict";

(() => {
    const $ = id => document.getElementById(id);
    const form = $("settings");
    const canvas = $("canvas");
    const presets = [1, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096].map(n => [n, n]);
    presets.push([1280, 720], [1920, 1080], [3840, 2160], [1, 100], [100, 1]);
    $("preset").add(new Option("カスタム", ""));
    for (const [w, h] of presets) {
        $("preset").add(new Option(w + " × " + h + " px", w + "x" + h));
    }

    let ratio = 1;
    let revision = 0;
    let timer;
    let current;
    let saving = false;

    function toggle(id, visible) {
        $(id).hidden = !visible;
        $(id).querySelectorAll("input").forEach(input => input.disabled = !visible);
    }

    function syncFields() {
        const pattern = $("pattern").value;
        const format = form.elements.format.value;
        const colors = !["bars", "gray", "noise", "clear"].includes(pattern);
        toggle("colors", colors);
        toggle("second", colors && !["solid", "alpha"].includes(pattern));
        toggle("opacity", pattern !== "clear");
        toggle("spacing", ["check", "grid", "rings", "diagonal"].includes(pattern));
        toggle("random", pattern === "noise");
        toggle("compression", format !== "png");
        toggle("padding", format === "png");
        toggle("bytesLabel", format === "png" && $("exact").checked);
        $("matte").hidden = format !== "jpeg";
        for (const id of ["alpha", "quality"]) $(id).nextElementSibling.value = $(id).value + "%";
        $("preset").value = $("w").value + "x" + $("h").value;
        if ($("preset").selectedIndex < 0) $("preset").value = "";
    }

    function settings() {
        const values = {};
        for (const id of ["w", "h", "step", "seed", "alpha", "quality"]) values[id] = $(id).valueAsNumber;
        for (const id of ["pattern", "a", "b"]) values[id] = $(id).value;
        values.format = form.elements.format.value;
        values.bytes = $("bytes").disabled ? 0 : $("bytes").valueAsNumber;
        values.extension = values.format === "jpeg" ? "jpg" : values.format;
        values.base = $("name").value.trim().replace(/\.(png|jpe?g|webp)$/i, "")
            .replace(/[\\/:*?"<>|]/g, "_").replace(/[. ]+$/, "");
        return values;
    }

    function filename(s, batch = false) {
        const dimensions = s.w + "x" + s.h;
        const suffix = s.bytes ? "-" + s.bytes + "B" : "";
        const base = s.base && !batch ? s.base : (s.base || s.pattern) + "-" + dimensions + suffix;
        return base + "." + s.extension;
    }

    async function encode(source, s) {
        const type = "image/" + s.format;
        const blob = await new Promise(resolve => source.toBlob(resolve, type, s.quality / 100));
        if (!blob || blob.type !== type) throw new Error("画像を生成できません。寸法を小さくするか出力形式を変更してください。");
        return blob;
    }

    function buttons() {
        $("save").disabled = saving || !current;
        $("zip").disabled = saving || !current?.cases.length;
        form.inert = saving;
        document.querySelector(".tools").inert = saving;
        $("remember").disabled = !current;
    }

    /** 中心値と、片方の寸法または容量だけを変えた境界値を返す。 */
    function boundaries(s) {
        if (s.bytes) {
            return [-1, 0, 1].map(delta => ({ ...s, bytes: s.bytes + delta }));
        }
        return [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]
            .map(([x, y]) => ({ ...s, w: s.w + x, h: s.h + y }))
            .filter(item => Math.min(item.w, item.h) >= 1 && Math.max(item.w, item.h) <= 4096);
    }

    function message(id, text, failed = false) {
        $(id).textContent = text;
        $(id).classList.toggle("error", failed);
    }

    /** 設定変更前のエンコードが遅れて完了しても、現在の画像を置き換えない。 */
    async function render(version) {
        const s = settings();
        try {
            drawPattern(canvas, s);
            const raw = await encode(canvas, s);
            if (version !== revision) return;
            const blob = s.bytes ? binaryTools.padPng(raw, s.bytes) : raw;
            const cases = boundaries(s);
            let summary = "幅と高さをそれぞれ ±1 px 変えた画像と基準画像の計 " + cases.length + " 枚（範囲外は除外）。";
            if (s.bytes) {
                summary = "指定容量の前後 1 B と基準画像の計3枚。";
                if (s.bytes - 1 < raw.size + 12 || s.bytes >= Number($("bytes").max)) {
                    cases.length = 0;
                    summary = "容量の前後 1 B を生成できません。元の容量 + 13 B 以上、16 MiB 未満を指定してください。";
                }
            }
            $("summary").textContent = summary;
            current = { s, blob, raw, cases };
            $("size").textContent = s.w + " × " + s.h + " px ・ " + blob.size.toLocaleString("ja-JP") + " B";
            message("status", filename(s));
        } catch (error) {
            if (version === revision) message("status", error.message, true);
        } finally {
            buttons();
        }
    }

    function schedule() {
        message("notice", "");
        syncFields();
        clearTimeout(timer);
        revision++;
        current = null;
        buttons();
        $("size").textContent = "";
        $("summary").textContent = "";
        message("batchStatus", "");
        const invalid = form.querySelector(":invalid");
        canvas.hidden = Boolean(invalid);
        if (invalid) {
            message("status", invalid.id.startsWith("hex") ? "色は # と6桁の16進数で指定してください。" : invalid.validationMessage, true);
            return;
        }
        message("status", "生成中…");
        timer = setTimeout(render, 140, revision);
    }

    function setSize(w, h) {
        $("w").value = w;
        $("h").value = h;
        ratio = w / h;
        schedule();
    }

    function syncView() {
        $("stage").classList.toggle("fit", $("fit").checked);
        $("stage").classList.toggle("checker", $("checker").checked);
    }

    function download(blob, name) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = name;
        setTimeout(() => URL.revokeObjectURL(link.href), 3000);
        link.click();
    }

    async function save(batch) {
        if (saving || !current) return;
        const { s, blob, raw, cases } = current;
        const version = revision;
        const button = batch ? $("zip") : $("save");
        const label = button.textContent;
        saving = true;
        buttons();
        button.textContent = "準備中…";
        try {
            if (batch) {
                const temp = document.createElement("canvas");
                const files = [];
                for (const item of cases) {
                    if (revision !== version) return;
                    button.textContent = "生成中 " + (files.length + 1) + " / " + cases.length;
                    let image = blob;
                    if (s.bytes) image = binaryTools.padPng(raw, item.bytes);
                    else if (item.w !== s.w || item.h !== s.h) {
                        drawPattern(temp, item);
                        image = await encode(temp, item);
                    }
                    files.push({ name: filename(item, true), blob: image });
                }
                temp.width = 0;
                const archive = await binaryTools.zip(files);
                if (revision !== version) return;
                download(archive, (s.base || s.pattern) + "-boundary.zip");
            } else {
                download(blob, filename(s));
            }
            button.textContent = "ダウンロード要求済み";
            await new Promise(resolve => setTimeout(resolve, 600));
        } catch (error) {
            if (revision === version) message(batch ? "batchStatus" : "status", error.message, true);
        } finally {
            button.textContent = label;
            saving = false;
            buttons();
        }
    }

    form.addEventListener("submit", event => event.preventDefault());
    form.addEventListener("input", event => {
        const input = event.target;
        const id = input.id;
        if (id === "preset") {
            if (input.value) setSize(...input.value.split("x").map(Number));
            else $("w").focus();
            return;
        }
        if (id === "lock") {
            if (input.checked && $("w").validity.valid && $("h").validity.valid) {
                ratio = $("w").valueAsNumber / $("h").valueAsNumber;
            }
            return;
        }
        if (["w", "h"].includes(id) && $("lock").checked && input.validity.valid) {
            const value = id === "w" ? input.valueAsNumber / ratio : input.valueAsNumber * ratio;
            $(id === "w" ? "h" : "w").value = Math.max(1, Math.round(value));
        }
        if (id === "a" || id === "b") $("hex" + id.toUpperCase()).value = input.value.toUpperCase();
        if ((id === "hexA" || id === "hexB") && input.validity.valid) $(id.slice(-1).toLowerCase()).value = input.value;
        schedule();
    });
    $("swap").onclick = () => {
        if ($("w").reportValidity() && $("h").reportValidity()) setSize($("h").value, $("w").value);
    };
    for (const id of ["fit", "actual", "checker"]) $(id).onchange = syncView;
    $("save").onclick = () => save(false);
    $("zip").onclick = () => save(true);

    // 明示的に保存した1組だけを、このブラウザに保持する。
    const storageKey = "rutile3.test-image-generator.v1";
    const controls = document.querySelectorAll("input, #pattern");
    const isSwitch = input => ["checkbox", "radio"].includes(input.type);
    $("remember").onclick = () => {
        try {
            const snapshot = {};
            for (const control of controls) {
                snapshot[control.id] = isSwitch(control) ? control.checked : control.value;
            }
            localStorage.setItem(storageKey, JSON.stringify(snapshot));
            message("notice", "このブラウザに設定を保存しました。");
        } catch {
            message("notice", "このブラウザでは設定を保存できません。");
        }
    };
    $("restore").onclick = () => {
        try {
            const snapshot = JSON.parse(localStorage.getItem(storageKey));
            if (!snapshot) return message("notice", "保存した設定がありません。");
            for (const control of controls) {
                if (!Object.hasOwn(snapshot, control.id)) continue;
                if (isSwitch(control)) control.checked = snapshot[control.id];
                else control.value = snapshot[control.id];
            }
            ratio = $("w").valueAsNumber / $("h").valueAsNumber;
            syncView();
            schedule();
            message("notice", "保存した設定を読み込みました。");
        } catch {
            message("notice", "設定を読み込めませんでした。");
        }
    };
    $("reset").onclick = () => {
        form.reset();
        $("fit").checked = true;
        $("checker").checked = true;
        ratio = 1;
        syncView();
        schedule();
    };
    syncView();
    schedule();
})();
