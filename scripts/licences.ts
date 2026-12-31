import { existsSync, readdirSync, readFileSync } from 'node:fs';

/** What of other people's work goes out with the game (the tools that only build and test it don't). */
const SHIPPED: [name: string, what: string][] = [
  ['three', 'the picture'], ['three-mesh-bvh', 'keeping players out of walls'], ['@noble/secp256k1', 'finding friends’ phones'], ['qrcode-generator', 'the join code as a picture'],
  ['meshoptimizer', 'reading the packed models'], ['workbox-core', 'playing without internet'],
];
const MIT = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

/** The licences those works ask to be passed on, as one text: Settings, Interface shows it (vite.config.ts writes it into the build). */
export function licences(): string {
  const parts = SHIPPED.map(([name, what]) => {
    const dir = `node_modules/${name}/`, p = JSON.parse(readFileSync(dir + 'package.json', 'utf8')), file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    const by = typeof p.author === 'string' ? p.author.replace(/\s*[<(].*/, '') : p.author?.name ?? name;
    if (!file && p.license !== 'MIT') throw new Error(`${name} has no licence text`);
    return `${name} ${p.version}: ${what}\n\n${file ? readFileSync(dir + file, 'utf8').trim() : `MIT License\n\nCopyright (c) ${by}\n\n${MIT}`}`;
  });
  const font = 'public/fonts/OFL-ChakraPetch.txt'; if (!existsSync(font)) throw new Error('the font came without its licence');
  return ['AURAL\n\nAn original game. Its towns, guns, agents and sounds are made in code for it. These parts are other people’s work, with thanks.',
    'Universal Base Characters and Universal Animation Library by Quaternius (quaternius.com): how the agents’ bodies bend and move. CC0 1.0, public domain.',
    ...parts, `Chakra Petch: the lettering\n\n${readFileSync(font, 'utf8').trim()}`].join(`\n\n${'-'.repeat(48)}\n\n`) + '\n';
}
