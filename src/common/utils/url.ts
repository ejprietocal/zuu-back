/**
 * Dirección web `http://` o `https://` con host, sin espacios y de hasta `max` caracteres. Con `soloHttps` exige `https://`.
 * La usan Experiencias (fotos, sitio web, video) y Profesionales (foto de perfil).
 */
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
