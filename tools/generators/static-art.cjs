const { join } = require('node:path');
const sharp = require('sharp');

// The wallet is visible even while the farm bundle is still downloading.
async function exportIcons(art, out) {
    const cash = await sharp(join(art, 'farm/ui/farm-controls.webp'))
        .extract({ left: 204, top: 204, width: 192, height: 192 })
        .resize(160, 160).ensureAlpha().raw().toBuffer();
    const { data, info } = await sharp(join(art, 'shared/icons.png'))
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    if (width !== 640 || height !== 640 || channels !== 4) throw Error('Expected 4x4 icon grid');
    // Replace the blue gear with the cash sprite and clear the unused lightning bolt.
    const stride = 160 * channels;
    for (let y = 0; y < 160; ++y) {
        cash.copy(data, (y * width + 160) * channels, y * stride, (y + 1) * stride);
        const start = ((y + 320) * width + 160) * channels;
        data.fill(0, start, start + stride);
    }
    await sharp(data, { raw: { width, height, channels } })
        .png({ compressionLevel: 9 }).toFile(join(out, 'icons.png'));
}

module.exports = { exportIcons };
