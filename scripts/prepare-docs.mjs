import pathUtil from 'node:path';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import {build as buildNitroBoltDocs} from '@nitro-bolt/docs/builder/builder.js';
import {build as buildTurboWarpDocs} from '@turbowarp/docs/builder/builder.js';

const mode = 'production';
const outputDirectory = pathUtil.join(import.meta.dirname, '../dist-docs/');
fs.rmSync(outputDirectory, {
  recursive: true,
  force: true,
});

const brotliCompress = promisify(zlib.brotliCompress);

const exportFile = async (site, relativePath, contents) => {
  const compressed = await brotliCompress(contents);

  const outputPath = pathUtil.join(outputDirectory, site, `${relativePath}.br`);
  await fsPromises.mkdir(pathUtil.dirname(outputPath), {
    recursive: true
  });
  await fsPromises.writeFile(outputPath, compressed);
};

const sites = [
  ['nitrobolt', buildNitroBoltDocs(mode)],
  ['turbowarp', buildTurboWarpDocs(mode)]
];

await Promise.all(sites.flatMap(([site, files]) => (
  Object.entries(files).map(([relativePath, contents]) => exportFile(site, relativePath, contents))
)));

for (const [site, files] of sites) {
  console.log(`Exported ${Object.keys(files).length} ${site} docs files to ${outputDirectory}`);
}
