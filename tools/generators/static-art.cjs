const fs = require('node:fs');
const { basename, join } = require('node:path');

// Edit these textures in art/. Each bundle receives a byte-for-byte copy.
const sources = {
    resources: ['shared/icons.png'],
    board: ['board/shop/shopTiles.png'],
    production: ['board/shop/shop.jpg'],
    collection: ['board/collections/keepsakes.png', 'board/collections/materials.png'],
    workshop: ['shared/machines.png'],
    'farm-extra': ['farm/crops/strawberry.png'],
};

function copyTextures(bundle, art, out) {
    for (const file of sources[bundle]) {
        const data = fs.readFileSync(join(art, file));
        const target = join(out, basename(file));
        if (!fs.existsSync(target) || !fs.readFileSync(target).equals(data)) fs.writeFileSync(target, data);
    }
}

module.exports = { sources, copyTextures };
