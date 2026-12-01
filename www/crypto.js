'use strict';
/* MD5, SHA-256, HMAC, RC4 and PDF AES-128 encryption (standard security handler, V4/R4). No dependencies. */
const Crypt = (() => {
  const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; a.forEach(x => { o.set(x, p); p += x.length; }); return o; };
  const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  const fromHex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
  const rotl = (x, n) => (x << n) | (x >>> (32 - n));

  const MD5K = new Uint32Array(64).map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));
  const MD5S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  function md5(data) {
    const n = data.length, len = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(len), dv = new DataView(m.buffer);
    m.set(data); m[n] = 0x80; dv.setUint32(len - 8, (n << 3) >>> 0, true); dv.setUint32(len - 4, n >>> 29, true);
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (let o = 0; o < len; o += 64) {
      let a = a0, b = b0, c = c0, d = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; } else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15; } else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) & 15; } else { f = c ^ (b | ~d); g = (7 * i) & 15; }
        const t = d; d = c; c = b;
        b = (b + rotl((a + f + MD5K[i] + dv.getUint32(o + g * 4, true)) | 0, MD5S[(i >> 4) * 4 + (i & 3)])) | 0; a = t;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
    }
    const out = new Uint8Array(16), ov = new DataView(out.buffer);
    [a0, b0, c0, d0].forEach((v, i) => ov.setUint32(i * 4, v >>> 0, true));
    return out;
  }

  const SHAK = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(data) {
    const n = data.length, len = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(len), dv = new DataView(m.buffer);
    m.set(data); m[n] = 0x80; dv.setUint32(len - 8, Math.floor(n / 536870912)); dv.setUint32(len - 4, (n << 3) >>> 0);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
    const ror = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < len; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + SHAK[i] + w[i]) | 0, t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => H[i] = (H[i] + v) | 0);
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    H.forEach((v, i) => ov.setUint32(i * 4, v >>> 0));
    return out;
  }
  function hmacSha256(key, msg) {
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    return sha256(concat(k.map(b => b ^ 0x5c), sha256(concat(k.map(b => b ^ 0x36), msg))));
  }
  function rc4(key, data) {
    const s = new Uint8Array(256).map((_, i) => i); let j = 0;
    for (let i = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
    const out = new Uint8Array(data.length); let a = 0, b = 0;
    for (let k = 0; k < data.length; k++) { a = (a + 1) & 255; b = (b + s[a]) & 255; [s[a], s[b]] = [s[b], s[a]]; out[k] = data[k] ^ s[(s[a] + s[b]) & 255]; }
    return out;
  }
  async function aesCbc(key, data) {
    if (!(globalThis.crypto && crypto.subtle)) throw new Error('Encryption needs a secure context (https, localhost or the installed app)');
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const k = await crypto.subtle.importKey('raw', key, 'AES-CBC', false, ['encrypt']);
    return concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, k, data)));
  }

  const PAD = new Uint8Array([0x28, 0xBF, 0x4E, 0x5E, 0x4E, 0x75, 0x8A, 0x41, 0x64, 0x00, 0x4E, 0x56, 0xFF, 0xFA, 0x01, 0x08, 0x2E, 0x2E, 0x00, 0xB6, 0xD0, 0x68, 0x3E, 0x80, 0x2F, 0x0C, 0xA9, 0xFE, 0x64, 0x53, 0x69, 0x7A]);
  const latin1 = s => Uint8Array.from([...s].map(c => c.charCodeAt(0) & 255));
  const padPw = s => { const b = latin1(s).slice(0, 32), r = new Uint8Array(32); r.set(b); r.set(PAD.subarray(0, 32 - b.length), b.length); return r; };

  /** Encrypt a pdf-lib document in place with AES-128. perms: {print, copy, edit}. Then save with useObjectStreams:false. */
  async function encryptPdf(doc, { user, owner, print = true, copy = true, edit = false }) {
    const PL = PDFLib; if (doc.flush) await doc.flush(); const ctx = doc.context;
    const id = crypto.getRandomValues(new Uint8Array(16));
    const P = (0xFFFFF0C0 | (print ? 4 | 2048 : 0) | (edit ? 8 | 32 | 256 | 1024 : 0) | (copy ? 16 | 512 : 0)) | 0;
    const ownerPw = owner || hex(crypto.getRandomValues(new Uint8Array(8)));
    let h = md5(padPw(ownerPw)); for (let i = 0; i < 50; i++) h = md5(h);
    const okey = h.slice(0, 16);
    let O = rc4(okey, padPw(user)); for (let i = 1; i <= 19; i++) O = rc4(okey.map(b => b ^ i), O);
    const pb = new Uint8Array(4); new DataView(pb.buffer).setInt32(0, P, true);
    h = md5(concat(padPw(user), O, pb, id)); for (let i = 0; i < 50; i++) h = md5(h.slice(0, 16));
    const key = h.slice(0, 16);
    let U = rc4(key, md5(concat(PAD, id))); for (let i = 1; i <= 19; i++) U = rc4(key.map(b => b ^ i), U);
    U = concat(U, new Uint8Array(16));
    const objKey = (n, g) => md5(concat(key, Uint8Array.of(n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255, 0x73, 0x41, 0x6C, 0x54))).slice(0, 16);
    const strs = async (node, k) => {
      const fix = async v => (v instanceof PL.PDFString || v instanceof PL.PDFHexString) ? PL.PDFHexString.of(hex(await aesCbc(k, v.asBytes()))) : null;
      if (node instanceof PL.PDFDict) { for (const [name, v] of node.entries()) { const r = await fix(v); if (r) node.set(name, r); else await strs(v, k); } } else if (node instanceof PL.PDFArray) { for (let i = 0; i < node.size(); i++) { const v = node.get(i), r = await fix(v); if (r) node.set(i, r); else await strs(v, k); } }
    };
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      const k = objKey(ref.objectNumber, ref.generationNumber);
      if (obj instanceof PL.PDFStream) {
        await strs(obj.dict, k);
        ctx.assign(ref, PL.PDFRawStream.of(obj.dict, await aesCbc(k, obj.getContents())));
      } else await strs(obj, k);
    }
    const enc = ctx.obj({ Filter: 'Standard', V: 4, R: 4, Length: 128, CF: { StdCF: { AuthEvent: 'DocOpen', CFM: 'AESV2', Length: 16 } }, StmF: 'StdCF', StrF: 'StdCF', P });
    enc.set(PL.PDFName.of('O'), PL.PDFHexString.of(hex(O))); enc.set(PL.PDFName.of('U'), PL.PDFHexString.of(hex(U)));
    ctx.trailerInfo.Encrypt = ctx.register(enc);
    ctx.trailerInfo.ID = ctx.obj([PL.PDFHexString.of(hex(id)), PL.PDFHexString.of(hex(id))]);
  }
  return { md5, sha256, hmacSha256, rc4, encryptPdf, hex, fromHex, concat };
})();
if (typeof module !== 'undefined') module.exports = Crypt;
