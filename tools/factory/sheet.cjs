// Pack Blender's numbered temporary cels using the same compositor as the game importer.
const path = require('node:path');
const sharp = require('sharp');

const [, , source, target, ...sizes] = process.argv;
const [columns, width, height, count] = sizes.map(Number);
const layers = Array.from({length: count}, (_, i) => ({
    input: path.join(source, i + '.png'),
    left: (i % columns) * width,
    top: Math.floor(i / columns) * height,
}));
const create = {
    width: width * columns, height: height * Math.ceil(count / columns),
    channels: 4, background: '#00000000',
};
sharp({create}).composite(layers).png({compressionLevel: 8, adaptiveFiltering: true})
    .toFile(target).catch(error => { console.error(error); process.exitCode = 1; });
