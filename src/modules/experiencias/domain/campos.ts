/*
 * Utilidades puras para normalizar y validar los campos de texto de Experiencias (sin Nest ni base de datos).
 */

const NUL = '\u0000';

/** Texto recortado y sin bytes NUL (PostgreSQL no los acepta). Un valor que no es texto se vuelve cadena vacía. */
export const limpiar = (valor: unknown): string => (typeof valor === 'string' ? valor.replaceAll(NUL, '').trim() : '');

/** Texto opcional: recortado; vacío, `undefined` o `null` → `null`. */
export const limpiarOpcional = (valor: unknown): string | null => limpiar(valor) || null;

/** Número finito o `null` (cualquier otra cosa, incluido un texto, es `null`). */
export const numeroOpcional = (valor: unknown): number | null =>
  typeof valor === 'number' && Number.isFinite(valor) ? valor : null;

/** Lista de textos recortados, sin vacíos ni repetidos (sin distinguir mayúsculas); conserva orden y primera aparición. */
export function listaLimpia(valores: unknown): string[] {
  if (!Array.isArray(valores)) return [];
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const v of valores) {
    const t = limpiar(v);
    const k = t.toLocaleLowerCase('es-CO');
    if (!t || vistos.has(k)) continue;
    vistos.add(k);
    salida.push(t);
  }
  return salida;
}

export const esEnteroEnRango = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

/** Dirección web `http://` o `https://` con host, sin espacios y de hasta `max` caracteres. */
export function esUrlWeb(valor: string, max = 500, soloHttps = false): boolean {
  if (valor.length > max || /\s/.test(valor)) return false;
  try {
    const url = new URL(valor);
    if (soloHttps ? url.protocol !== 'https:' : !['http:', 'https:'].includes(url.protocol)) return false;
    return url.hostname.includes('.') || url.hostname === 'localhost';
  } catch {
    return false;
  }
}

const TELEFONO = /^\+?[\d\s()-]{7,20}$/;

/** Teléfono: dígitos, espacios, paréntesis y guiones (con `+` opcional al inicio) y entre 7 y 15 dígitos. */
export function telefonoValido(telefono: string): boolean {
  const digitos = telefono.replace(/\D/g, '').length;
  return TELEFONO.test(telefono) && digitos >= 7 && digitos <= 15;
}

const WHATSAPP = /^573\d{9}$/;

/**
 * WhatsApp en su forma canónica: solo dígitos con indicativo (`573001234567`). Acepta lo que escribe una persona
 * (`+57 300 123 4567`, `300-123-4567`): quita lo que no es dígito y, si quedan 10 dígitos de celular (`3…`), antepone `57`.
 * Si no queda un celular colombiano devuelve lo limpiado (la validación lo rechaza).
 */
export function normalizarWhatsapp(valor: string | null | undefined): string | null {
  const digitos = limpiar(valor).replace(/\D/g, '');
  if (!digitos) return null;
  return digitos.length === 10 && digitos.startsWith('3') ? `57${digitos}` : digitos;
}

export const whatsappValido = (digitos: string): boolean => WHATSAPP.test(digitos);

/** Usuario de Instagram sin `@`. */
export const normalizarInstagram = (valor: string | null | undefined): string | null =>
  limpiar(valor).replace(/^@+/, '') || null;

export const instagramValido = (usuario: string): boolean => /^[A-Za-z0-9._]{1,30}$/.test(usuario);

/** Correo razonable (no pretende cubrir toda la RFC): algo@dominio.tld sin espacios. */
export const emailValido = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
