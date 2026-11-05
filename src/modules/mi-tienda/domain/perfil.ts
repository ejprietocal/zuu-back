import type { MetodoPago } from '../../../common/types/dominio.js';

/**
 * Validación del perfil de la tienda: la misma que hace el formulario del front
 * (`zuu-front/.../vendedor/utils/perfil.ts`) más la del logo, que el front arma en el navegador.
 */

export const TELEFONO_VALIDO = /^\+?[\d\s()-]{7,20}$/;
export const DIAS_ENTREGA_MAX = 30;

/**
 * Tamaño máximo del logo guardado (texto). La API acepta cuerpos JSON de hasta 100 KB; el front reduce el logo a 256 px,
 * lo que cabe holgado en ~80 000 caracteres de `data:` URL (≈ 60 KB de imagen).
 */
export const LOGO_MAX_CARACTERES = 80_000;

const LOGO_RUTA = /^\/[\w./-]+$/;
const LOGO_URL = /^https?:\/\/[^\s]+$/i;
const LOGO_DATA = /^data:image\/(png|jpeg|webp|svg\+xml)(;[a-z0-9=.+-]+)*,[^\s]+$/i;

/** Logo válido: ruta del sitio (`/logos/aliado-nuevo.svg`), URL `http(s)` o `data:` URL de una imagen PNG/JPG/WebP/SVG. */
export function validarLogo(logo: string): string | undefined {
  if (!logo.trim()) return 'Sube un logo o usa el predeterminado.';
  if (logo.length > LOGO_MAX_CARACTERES)
    return 'El logo es demasiado pesado. Usa una imagen más pequeña (máximo ~60 KB).';
  if (LOGO_RUTA.test(logo) && !logo.includes('..')) return undefined;
  if (LOGO_URL.test(logo) || LOGO_DATA.test(logo)) return undefined;
  return 'El logo debe ser una imagen PNG, JPG, WebP o SVG, o una URL válida.';
}

export interface FilaCobertura {
  municipioId: string;
  costoEnvio: number | null;
  diasEntrega: number | null;
}

/** Valida la cobertura (municipios, costo de envío y días de entrega). Devuelve `cobertura.i[.campo] → mensaje`. */
export function validarCobertura(cobertura: readonly FilaCobertura[]): Record<string, string> {
  const e: Record<string, string> = {};
  const vistos = new Set<string>();
  cobertura.forEach((c, i) => {
    if (vistos.has(c.municipioId)) e[`cobertura.${i}`] = 'Ese municipio está repetido.';
    vistos.add(c.municipioId);
    if (c.costoEnvio === null || !Number.isInteger(c.costoEnvio) || c.costoEnvio < 0) {
      e[`cobertura.${i}.costoEnvio`] = 'El envío debe ser un valor en pesos, desde 0.';
    }
    if (
      c.diasEntrega === null ||
      !Number.isInteger(c.diasEntrega) ||
      c.diasEntrega < 1 ||
      c.diasEntrega > DIAS_ENTREGA_MAX
    ) {
      e[`cobertura.${i}.diasEntrega`] = `Los días de entrega van de 1 a ${DIAS_ENTREGA_MAX}.`;
    }
  });
  return e;
}

export interface PerfilEntrada {
  nombre: string;
  logo: string;
  descripcion: string;
  direccion: string;
  telefono: string;
  horario: string;
  metodosPago: MetodoPago[];
  categoriaIds: string[];
  cobertura: FilaCobertura[];
}

/** Recorta los textos y quita repetidos de las listas simples, como lo haría el servidor antes de validar. */
export function limpiarPerfil(p: PerfilEntrada): PerfilEntrada {
  return {
    ...p,
    nombre: p.nombre.trim(),
    logo: p.logo.trim(),
    descripcion: p.descripcion.trim(),
    direccion: p.direccion.trim(),
    telefono: p.telefono.trim(),
    horario: p.horario.trim(),
    metodosPago: [...new Set(p.metodosPago)],
    categoriaIds: [...new Set(p.categoriaIds)],
  };
}

/** Validación del perfil. Devuelve `campo → mensaje`; vacío = válido. Espera el perfil ya normalizado con `limpiarPerfil`. */
export function validarPerfil(p: PerfilEntrada): Record<string, string> {
  const e: Record<string, string> = {};
  if (p.nombre.length < 3) e['nombre'] = 'Escribe el nombre de tu tienda (mínimo 3 letras).';
  const logo = validarLogo(p.logo);
  if (logo) e['logo'] = logo;
  if (p.descripcion.length < 10) e['descripcion'] = 'Cuéntales a los compradores quién eres, en al menos 10 letras.';
  if (!p.direccion) e['direccion'] = 'Escribe la dirección de tu punto de despacho.';
  if (!TELEFONO_VALIDO.test(p.telefono)) e['telefono'] = 'Escribe un teléfono válido. Ejemplo: +57 604 555 0101.';
  if (!p.horario) e['horario'] = 'Indica tu horario de atención.';
  if (!p.metodosPago.length) e['metodosPago'] = 'Elige al menos una forma de pago.';
  if (!p.categoriaIds.length) e['categoriaIds'] = 'Elige al menos una categoría.';
  if (!p.cobertura.length) e['cobertura'] = 'Agrega al menos un municipio donde entregas.';
  return { ...e, ...validarCobertura(p.cobertura) };
}
