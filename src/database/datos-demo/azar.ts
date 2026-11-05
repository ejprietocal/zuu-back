/**
 * Generador pseudoaleatorio determinístico (mulberry32) y utilidades de muestreo.
 * Con la misma semilla produce siempre la misma secuencia, en cualquier máquina.
 */
import { createHash } from 'node:crypto';

export class Azar {
  private estado: number;

  constructor(semilla: number) {
    this.estado = semilla >>> 0;
  }

  /** Flujo independiente derivado de este por nombre: cambiar un módulo no altera la secuencia de los demás. */
  derivar(nombre: string): Azar {
    const h = createHash('sha1').update(`${this.estado}:${nombre}`).digest();
    return new Azar(h.readUInt32BE(0));
  }

  /** Número en [0, 1). */
  siguiente(): number {
    this.estado = (this.estado + 0x6d2b79f5) >>> 0;
    let t = this.estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Entero en [min, max] (ambos incluidos). */
  entero(min: number, max: number): number {
    return min + Math.floor(this.siguiente() * (max - min + 1));
  }

  /** Real en [min, max). */
  real(min: number, max: number): number {
    return min + this.siguiente() * (max - min);
  }

  /** Verdadero con probabilidad `p`. */
  prob(p: number): boolean {
    return this.siguiente() < p;
  }

  elegir<T>(xs: readonly T[]): T {
    if (!xs.length) throw new Error('No se puede elegir de una lista vacía.');
    return xs[Math.floor(this.siguiente() * xs.length)] as T;
  }

  /** Elige un elemento con probabilidad proporcional a su peso (los pesos <= 0 nunca salen). */
  ponderado<T>(xs: readonly T[], peso: (x: T) => number): T {
    let total = 0;
    for (const x of xs) total += Math.max(0, peso(x));
    if (total <= 0) throw new Error('Todos los pesos son cero.');
    let r = this.siguiente() * total;
    for (const x of xs) {
      r -= Math.max(0, peso(x));
      if (r < 0) return x;
    }
    return xs[xs.length - 1] as T;
  }

  barajar<T>(xs: readonly T[]): T[] {
    const copia = [...xs];
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(this.siguiente() * (i + 1));
      [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
    }
    return copia;
  }

  /** `n` elementos distintos, sin reemplazo, con probabilidad proporcional al peso. */
  muestraPonderada<T>(xs: readonly T[], n: number, peso: (x: T) => number): T[] {
    const resto = [...xs];
    const salida: T[] = [];
    while (salida.length < n && resto.length) {
      const x = this.ponderado(resto, peso);
      salida.push(x);
      resto.splice(resto.indexOf(x), 1);
    }
    return salida;
  }

  muestra<T>(xs: readonly T[], n: number): T[] {
    return this.barajar(xs).slice(0, n);
  }

  /** Entero con distribución log-uniforme en [min, max]: muchos pedidos chicos y pocos muy grandes. */
  logUniforme(min: number, max: number): number {
    const v = Math.exp(this.real(Math.log(Math.max(1, min)), Math.log(max + 1)));
    return Math.min(max, Math.max(min, Math.floor(v)));
  }
}
