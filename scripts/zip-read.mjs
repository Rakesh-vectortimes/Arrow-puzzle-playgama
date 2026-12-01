import fs from 'node:fs';

/** Minimal ZIP central-directory reader (stored path names only). */
export const ZipReader = {
    list(filePath) {
        const buf = fs.readFileSync(filePath);
        const names = [];
        let i = 0;
        while (i + 46 <= buf.length) {
            if (buf.readUInt32LE(i) !== 0x02014b50) {
                i += 1;
                continue;
            }
            const nameLen = buf.readUInt16LE(i + 28);
            const extraLen = buf.readUInt16LE(i + 30);
            const commentLen = buf.readUInt16LE(i + 32);
            const nameStart = i + 46;
            const nameEnd = nameStart + nameLen;
            if (nameEnd > buf.length) break;
            names.push(buf.toString('utf8', nameStart, nameEnd));
            i = nameEnd + extraLen + commentLen;
        }
        return names;
    },
};
