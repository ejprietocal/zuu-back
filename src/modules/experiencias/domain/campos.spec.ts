import {
  emailValido,
  esUrlWeb,
  instagramValido,
  limpiar,
  limpiarOpcional,
  listaLimpia,
  normalizarInstagram,
  normalizarWhatsapp,
  numeroOpcional,
  telefonoValido,
  whatsappValido,
} from './campos.js';
import { esFechaDia, hoyEnBogota, promocionVencida } from './fechas.js';

describe('campos de texto', () => {
  it('limpiar recorta, quita NUL y trata lo que no es texto como cadena vacía', () => {
    expect(limpiar('  hola\u0000 ')).toBe('hola');
    expect(limpiar(null)).toBe('');
    expect(limpiar(12)).toBe('');
    expect(limpiarOpcional('   ')).toBeNull();
    expect(limpiarOpcional(' x ')).toBe('x');
  });

  it('numeroOpcional solo acepta números finitos', () => {
    expect(numeroOpcional(5)).toBe(5);
    expect(numeroOpcional(Number.NaN)).toBeNull();
    expect(numeroOpcional('5')).toBeNull();
    expect(numeroOpcional(undefined)).toBeNull();
  });

  it('listaLimpia quita vacíos y repetidos sin distinguir mayúsculas, conservando el orden', () => {
    expect(listaLimpia([' Wifi ', 'wifi', '', 'Parqueadero', 'PARQUEADERO', 'Baños'])).toEqual([
      'Wifi',
      'Parqueadero',
      'Baños',
    ]);
    expect(listaLimpia('no es lista')).toEqual([]);
  });
});

describe('URL, teléfono, WhatsApp, Instagram y correo', () => {
  it('esUrlWeb exige http(s) con host y respeta el tope (y solo https si se pide)', () => {
    expect(esUrlWeb('https://finca.co/foto.jpg')).toBe(true);
    expect(esUrlWeb('http://localhost:3000/a.png')).toBe(true);
    expect(esUrlWeb('ftp://finca.co/a')).toBe(false);
    expect(esUrlWeb('javascript:alert(1)')).toBe(false);
    expect(esUrlWeb('finca.co/foto.jpg')).toBe(false);
    expect(esUrlWeb('https://con espacio.co')).toBe(false);
    expect(esUrlWeb(`https://finca.co/${'a'.repeat(600)}`, 500)).toBe(false);
    expect(esUrlWeb('http://finca.co/video', 300, true)).toBe(false);
    expect(esUrlWeb('https://finca.co/video', 300, true)).toBe(true);
  });

  it('telefonoValido acepta formatos colombianos habituales y rechaza texto', () => {
    expect(telefonoValido('607 555 0100')).toBe(true);
    expect(telefonoValido('+57 300 123 4567')).toBe(true);
    expect(telefonoValido('(607) 555-0100')).toBe(true);
    expect(telefonoValido('12345')).toBe(false);
    expect(telefonoValido('llámame')).toBe(false);
    expect(telefonoValido('1'.repeat(16))).toBe(false);
  });

  it('normalizarWhatsapp deja solo dígitos y antepone 57 a un celular de 10 dígitos', () => {
    expect(normalizarWhatsapp('300 123 4567')).toBe('573001234567');
    expect(normalizarWhatsapp('+57 300-123-4567')).toBe('573001234567');
    expect(normalizarWhatsapp('573001234567')).toBe('573001234567');
    expect(normalizarWhatsapp('   ')).toBeNull();
    expect(normalizarWhatsapp(null)).toBeNull();
    expect(whatsappValido('573001234567')).toBe(true);
    expect(whatsappValido('5712345678')).toBe(false);
    expect(whatsappValido(normalizarWhatsapp('607 555 0100') ?? '')).toBe(false);
  });

  it('normalizarInstagram quita la arroba y valida el usuario', () => {
    expect(normalizarInstagram('@finca.laurora')).toBe('finca.laurora');
    expect(normalizarInstagram('  ')).toBeNull();
    expect(instagramValido('finca.laurora_1')).toBe(true);
    expect(instagramValido('con espacio')).toBe(false);
    expect(instagramValido('a'.repeat(31))).toBe(false);
  });

  it('emailValido', () => {
    expect(emailValido('a@b.co')).toBe(true);
    expect(emailValido('a@b')).toBe(false);
    expect(emailValido('a b@c.co')).toBe(false);
  });
});

describe('fechas de día', () => {
  it('esFechaDia rechaza fechas que no existen en el calendario', () => {
    expect(esFechaDia('2026-02-28')).toBe(true);
    expect(esFechaDia('2028-02-29')).toBe(true);
    expect(esFechaDia('2026-02-30')).toBe(false);
    expect(esFechaDia('2026-13-01')).toBe(false);
    expect(esFechaDia('26-01-01')).toBe(false);
    expect(esFechaDia('2026-1-1')).toBe(false);
  });

  it('hoyEnBogota usa el día calendario de Colombia (UTC-5)', () => {
    expect(hoyEnBogota(new Date('2026-12-31T04:59:00Z'))).toBe('2026-12-30');
    expect(hoyEnBogota(new Date('2026-12-31T05:00:00Z'))).toBe('2026-12-31');
    expect(hoyEnBogota(new Date('2026-01-01T03:00:00Z'))).toBe('2025-12-31');
  });

  it('una promoción vence cuando su último día es anterior a hoy; sin fecha nunca vence', () => {
    expect(promocionVencida('2026-11-12', '2026-11-12')).toBe(false);
    expect(promocionVencida('2026-11-11', '2026-11-12')).toBe(true);
    expect(promocionVencida(null, '2026-11-12')).toBe(false);
    expect(promocionVencida(undefined, '2026-11-12')).toBe(false);
  });
});
