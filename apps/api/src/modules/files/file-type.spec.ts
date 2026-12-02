import { cleanFileName, detectFileType } from './file-type.js';

const bytes = (...values: number[]) => Buffer.from(values);

describe('detectFileType (type réel)', () => {
  it('reconnaît JPEG, PNG, WebP, PDF et HEIC / HEIF par leur signature', () => {
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0, 0x00))).toBe(
      'image/jpeg',
    );
    expect(
      detectFileType(
        bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00),
      ),
    ).toBe('image/png');
    expect(
      detectFileType(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1')),
    ).toBe('image/webp');
    expect(detectFileType(Buffer.from('%PDF-1.7\n'))).toBe('application/pdf');
    expect(
      detectFileType(Buffer.from('\x00\x00\x00\x18ftypheic\x00\x00', 'latin1')),
    ).toBe('image/heic');
    expect(
      detectFileType(Buffer.from('\x00\x00\x00\x18ftypmif1\x00\x00', 'latin1')),
    ).toBe('image/heif');
  });

  it('refuse le reste, quel que soit le nom annoncé', () => {
    expect(
      detectFileType(Buffer.from('<html>pas une image</html>')),
    ).toBeNull();
    expect(detectFileType(Buffer.from('MZ\x90\x00', 'latin1'))).toBeNull();
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
    expect(
      detectFileType(Buffer.from('\x00\x00\x00\x18ftypisom', 'latin1')),
    ).toBeNull();
  });
});

describe('cleanFileName', () => {
  it('retire le chemin, les guillemets et les caractères de contrôle', () => {
    expect(cleanFileName('C:\\Users\\x\\facture "2024".pdf', 'pdf')).toBe(
      'facture 2024.pdf',
    );
    expect(cleanFileName('../../etc/passwd', 'pdf')).toBe('passwd');
    expect(cleanFileName('a\nb\u0000.jpg', 'jpg')).toBe('ab.jpg');
    expect(cleanFileName('  ', 'png')).toBe('fichier.png');
  });
});
