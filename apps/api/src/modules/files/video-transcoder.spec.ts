import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  detectVideoContainer,
  InvalidVideoError,
  posterArgs,
  probe,
  readHead,
  run,
  transcodeArgs,
} from './video-transcoder.js';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('detectVideoContainer', () => {
  it('reconnaît ISO BMFF (MP4, MOV) et EBML (WebM), refuse le reste', () => {
    const mp4 = Buffer.concat([
      Buffer.from([0, 0, 0, 0x18]),
      Buffer.from('ftypisom0000'),
    ]);
    expect(detectVideoContainer(mp4)).toBe('mov');
    expect(
      detectVideoContainer(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01])),
    ).toBe('matroska');
    expect(detectVideoContainer(Buffer.from('#EXTM3U\n#EXT-X-VERSION'))).toBe(
      null,
    );
    expect(detectVideoContainer(Buffer.alloc(0))).toBe(null);
  });
});

describe('transcodeArgs', () => {
  const source = {
    durationS: 10,
    width: 3840,
    height: 2160,
    hdr: false,
    hasAudio: true,
  };

  it('impose le démultiplexeur, le fichier local, 45 s et retire les métadonnées', () => {
    const args = transcodeArgs('/tmp/in', 'mov', source, '/tmp/out.mp4');
    const joined = args.join(' ');
    expect(joined).toContain('-protocol_whitelist file -f mov -i /tmp/in');
    expect(joined).toContain('-t 45');
    expect(joined).toContain('-crf 18');
    expect(joined).toContain('-map_metadata -1');
    expect(joined).toContain('+faststart');
    expect(joined).not.toContain('tonemap');
  });

  it('convertit le HDR en SDR', () => {
    const args = transcodeArgs(
      '/tmp/in',
      'mov',
      { ...source, hdr: true },
      '/tmp/out.mp4',
    );
    expect(args.join(' ')).toContain('tonemap=tonemap=hable');
  });

  it('aperçu à 1 s, ou au milieu d’une vidéo plus courte', () => {
    expect(posterArgs('/v.mp4', 10, '/p.jpg')).toContain('1.00');
    expect(posterArgs('/v.mp4', 0.6, '/p.jpg')).toContain('0.30');
  });
});

/** Conversions réelles : ignorées si ffmpeg n'est pas installé (le job Cloud Run l'embarque). */
describe.skipIf(!hasFfmpeg)('conversion réelle (ffmpeg)', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'video-spec-'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** Vidéo de test générée par ffmpeg (mire), conteneur et options au choix. */
  function generate(name: string, args: string[]): string {
    const path = join(dir, name);
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, path]);
    return path;
  }

  async function convert(input: string) {
    const container = detectVideoContainer(await readHead(input));
    if (!container) throw new Error('conteneur non reconnu');
    const source = await probe(input, container);
    const output = `${input}.out.mp4`;
    await run(
      'ffmpeg',
      transcodeArgs(input, container, source, output),
      120_000,
    );
    const result = await probe(output, 'mov');
    const poster = `${input}.jpg`;
    await run('ffmpeg', posterArgs(output, result.durationS, poster), 60_000);
    return { source, result, poster };
  }

  it('portrait sans son, dimensions gardées si plus petites que 1080 × 1920', async () => {
    const input = generate('portrait.mov', [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=360x640:rate=30:duration=2',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-f',
      'mov',
    ]);
    const { source, result } = await convert(input);
    expect(source.hasAudio).toBe(false);
    expect(result).toMatchObject({ width: 360, height: 640, hasAudio: false });
    expect(result.durationS).toBeGreaterThan(1.5);
  }, 120_000);

  it('paysage plus grand que 1080p ramené à 1920 × 1080, son AAC gardé', async () => {
    const input = generate('wide.webm', [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=2560x1440:rate=30:duration=1',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-c:v',
      'libvpx-vp9',
      '-deadline',
      'realtime',
      '-cpu-used',
      '8',
      '-c:a',
      'libopus',
      '-f',
      'webm',
    ]);
    const { result } = await convert(input);
    expect(result).toMatchObject({ width: 1920, height: 1080, hasAudio: true });
  }, 180_000);

  it('coupe à 45 secondes', async () => {
    const input = generate('long.mp4', [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=128x72:rate=10:duration=50',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-f',
      'mp4',
    ]);
    const { source, result } = await convert(input);
    expect(source.durationS).toBeGreaterThan(49);
    expect(result.durationS).toBeLessThanOrEqual(45.1);
  }, 180_000);

  it('HDR (HLG) détecté et converti en SDR BT.709', async () => {
    const input = generate('hdr.mov', [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=320x180:rate=30:duration=1',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p10le',
      '-color_primaries',
      'bt2020',
      '-color_trc',
      'arib-std-b67',
      '-colorspace',
      'bt2020nc',
      '-f',
      'mov',
    ]);
    const { source, result } = await convert(input);
    expect(source.hdr).toBe(true);
    expect(result.hdr).toBe(false);
  }, 120_000);

  it('refuse une liste de lecture déguisée en vidéo', async () => {
    const path = join(dir, 'playlist.mp4');
    writeFileSync(path, '#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n');
    expect(detectVideoContainer(await readHead(path))).toBe(null);
    // Même en forçant le démultiplexeur, ffprobe n'y voit pas de vidéo
    await expect(probe(path, 'mov')).rejects.toBeInstanceOf(InvalidVideoError);
  });
});
