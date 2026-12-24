// Générateur léger de QR Code SVG (ISO 18004, mode Byte, ECC Low, versions 1..8)
// Sans dépendance externe — utilisable côté navigateur et côté serveur Chromium.

const EC_CODEWORDS_L = [0, 7, 10, 15, 20, 26, 36, 40, 48];
const TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242];
const NUM_BLOCKS_L = [0, 1, 1, 1, 1, 1, 2, 2, 2];
const ALIGN_POS: number[][] = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
];

// Tables GF(256) polynôme 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: number[], ecLen: number): number[] {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array<number>(data.length + ecLen).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function encodeBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function pickVersion(byteLen: number): number {
  for (let v = 1; v <= 8; v++) {
    const dataCap = TOTAL_CODEWORDS[v] - EC_CODEWORDS_L[v];
    // 4 bits mode + 8 bits len + data + 4 bits terminator
    if (4 + 8 + byteLen * 8 <= dataCap * 8) return v;
  }
  return 8;
}

function buildCodewords(bytes: Uint8Array, version: number): number[] {
  const total = TOTAL_CODEWORDS[version];
  const ecTotal = EC_CODEWORDS_L[version];
  const blocks = NUM_BLOCKS_L[version];
  const dataCap = total - ecTotal;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  const maxBytes = Math.min(bytes.length, dataCap - 2);
  pushBits(maxBytes, 8);
  for (let i = 0; i < maxBytes; i++) pushBits(bytes[i], 8);
  pushBits(0, Math.min(4, dataCap * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dataBytes.push(b);
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (dataBytes.length < dataCap) {
    dataBytes.push(pads[p++ & 1]);
  }

  const ecPerBlock = Math.floor(ecTotal / blocks);
  const shortBlocks = blocks - (dataCap % blocks);
  const shortDataLen = Math.floor(dataCap / blocks);

  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (let b = 0; b < blocks; b++) {
    const len = shortDataLen + (b >= shortBlocks ? 1 : 0);
    const slice = dataBytes.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, ecPerBlock));
  }

  const out: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((d) => d.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const d of dataBlocks) if (i < d.length) out.push(d[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const e of ecBlocks) out.push(e[i]);
  }
  return out;
}

function buildMatrix(version: number, codewords: number[]): number[][] {
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => new Array<number>(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const setModule = (r: number, c: number, dark: boolean, isFunc = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = dark ? 1 : 0;
    if (isFunc) reserved[r][c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setModule(r, c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0);
    setModule(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const pos = ALIGN_POS[version];
  for (const r of pos) {
    for (const c of pos) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }
  setModule(size - 8, 8, true);

  // Version 7+ reserve version info
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        reserved[i][size - 11 + j] = true;
        reserved[size - 11 + j][i] = true;
      }
    }
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  const bitStream: number[] = [];
  for (const cw of codewords) {
    for (let b = 7; b >= 0; b--) bitStream.push((cw >> b) & 1);
  }
  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (!reserved[r][c]) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
          grid[r][c] = masked;
        }
      }
    }
    up = !up;
  }

  // Format bits for ECC L (01) + Mask 0 (000) -> BCH = 111011111000100
  const fmt = 0b111011111000100;
  for (let i = 0; i <= 5; i++) setModule(8, i, ((fmt >> (14 - i)) & 1) === 1);
  setModule(8, 7, ((fmt >> 8) & 1) === 1);
  setModule(8, 8, ((fmt >> 7) & 1) === 1);
  setModule(7, 8, ((fmt >> 6) & 1) === 1);
  for (let i = 0; i < 6; i++) setModule(5 - i, 8, ((fmt >> i) & 1) === 1);

  for (let i = 0; i < 8; i++) setModule(8, size - 1 - i, ((fmt >> i) & 1) === 1);
  for (let i = 0; i < 7; i++) setModule(size - 1 - i, 8, ((fmt >> (14 - i)) & 1) === 1);

  // Version 7/8 version info bits (Golay(18,6))
  if (version >= 7) {
    const vInfo = version === 7 ? 0x07c94 : 0x085bc;
    for (let i = 0; i < 18; i++) {
      const bit = ((vInfo >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setModule(r, c, bit);
      setModule(c, r, bit);
    }
  }

  return grid;
}

/** Génère un QR code SVG net avec marge calme (quiet zone) et couleur personnalisable. */
export function buildQrSvg(
  text: string,
  options: { size?: number; fg?: string; bg?: string } = {},
): string {
  const px = options.size ?? 140;
  const fg = options.fg ?? "#1a0a40";
  const bg = options.bg ?? "#ffffff";

  const bytes = encodeBytes(text);
  const version = pickVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const matrix = buildMatrix(version, codewords);
  const n = matrix.length;
  const quiet = 2;
  const total = n + quiet * 2;

  let pathD = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c] === 1) {
        pathD += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${pathD}" fill="${fg}"/></svg>`;
}
