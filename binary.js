"use strict";

const binaryTools = (() => {
    const table = Uint32Array.from({ length: 256 }, (_, n) => {
        for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
        return n;
    });

    function crc32(bytes) {
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
        return (crc ^ 0xffffffff) >>> 0;
    }

    /** IEND の直前に非公開の補助チャンクを追加する。長さ・種別・CRC に計12バイト必要。 */
    function padPng(blob, target) {
        const extra = target - blob.size;
        if (extra === 0) return blob;
        if (extra < 12) {
            throw new Error("元の PNG は " + blob.size + " B です。同じ値か " + (blob.size + 12) + " B 以上を指定してください。");
        }
        const chunk = new Uint8Array(extra);
        const view = new DataView(chunk.buffer);
        view.setUint32(0, extra - 12);
        chunk.set(new TextEncoder().encode("paDd"), 4);
        view.setUint32(extra - 4, crc32(chunk.subarray(4, -4)));
        return new Blob([blob.slice(0, -12), chunk, blob.slice(-12)], { type: blob.type });
    }

    /** 少数の画像を無圧縮 ZIP にまとめる。ファイル名は UTF-8、日時は固定。 */
    async function zip(files) {
        const parts = [];
        const directory = [];
        let offset = 0;
        let length = 0;
        for (const { name, blob } of files) {
            const filename = new TextEncoder().encode(name);
            const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
            function header(central) {
                const start = central ? 46 : 30;
                const bytes = new Uint8Array(start + filename.length);
                const view = new DataView(bytes.buffer);
                view.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
                if (central) {
                    view.setUint16(4, 20, true);
                    view.setUint32(42, offset, true);
                }
                const base = central ? 6 : 4;
                view.setUint16(base, 20, true);
                view.setUint16(base + 2, 0x800, true);
                view.setUint16(base + 8, 33, true);
                view.setUint32(base + 10, crc, true);
                view.setUint32(base + 14, blob.size, true);
                view.setUint32(base + 18, blob.size, true);
                view.setUint16(base + 22, filename.length, true);
                bytes.set(filename, start);
                return bytes;
            }
            const local = header(false);
            const central = header(true);
            parts.push(local, blob);
            directory.push(central);
            length += central.length;
            offset += local.length + blob.size;
        }
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, files.length, true);
        end.setUint16(10, files.length, true);
        end.setUint32(12, length, true);
        end.setUint32(16, offset, true);
        return new Blob([...parts, ...directory, end], { type: "application/zip" });
    }

    return { padPng, zip };
})();
