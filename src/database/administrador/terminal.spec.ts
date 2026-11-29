import { EventEmitter } from 'node:events';
import { ErrorAdministrador } from './administrador-inicial.js';
import { leerLinea, preguntadorDeTerminal, type EntradaTerminal } from './terminal.js';

/** Doble de `process.stdin`: registra el modo crudo y deja «teclear» trozos de texto. */
class EntradaFalsa extends EventEmitter implements EntradaTerminal {
  isRaw = false;
  pausada = true;
  setRawMode(modo: boolean): this {
    this.isRaw = modo;
    return this;
  }
  setEncoding(): this {
    return this;
  }
  resume(): this {
    this.pausada = false;
    return this;
  }
  pause(): this {
    this.pausada = true;
    return this;
  }
  teclear(...trozos: string[]): void {
    for (const t of trozos) this.emit('data', t);
  }
}

const salidaFalsa = () => {
  const escrito: string[] = [];
  return { escrito, write: (texto: string) => void escrito.push(texto), texto: () => escrito.join('') };
};

describe('terminal del comando admin:crear', () => {
  it('la pregunta oculta no muestra nada de lo escrito y deja la terminal como estaba', async () => {
    const entrada = new EntradaFalsa();
    const salida = salidaFalsa();
    const linea = leerLinea(entrada, salida, 'Contraseña: ', true);
    expect(entrada.isRaw).toBe(true);
    entrada.teclear('clave-de-', 'prueba-123', '\r');
    expect(await linea).toBe('clave-de-prueba-123');
    expect(salida.texto()).toBe('Contraseña: \n');
    expect(entrada.isRaw).toBe(false);
    expect(entrada.pausada).toBe(true);
    expect(entrada.listenerCount('data')).toBe(0);
  });

  it('Retroceso borra el último carácter (también uno con tilde) y se ignoran flechas y otros controles', async () => {
    const entrada = new EntradaFalsa();
    const salida = salidaFalsa();
    const linea = leerLinea(entrada, salida, 'Nombre: ', false);
    entrada.teclear('Marcé', '\u007f', 'e', '\u001b[D', '\t', 'la', '\n');
    expect(await linea).toBe('Marcela');
    // a la vista: eco de lo escrito y del borrado
    expect(salida.texto()).toBe('Nombre: Marcé\b \bela\n');
  });

  it('Ctrl+C cancela sin devolver nada', async () => {
    const entrada = new EntradaFalsa();
    const linea = leerLinea(entrada, salidaFalsa(), 'Correo: ', false);
    entrada.teclear('adm', '\u0003');
    await expect(linea).rejects.toBeInstanceOf(ErrorAdministrador);
    await expect(linea).rejects.toMatchObject({ codigo: 'CANCELADO' });
    expect(entrada.isRaw).toBe(false);
  });

  it('el preguntador avisa con sangría y oculta solo la contraseña', async () => {
    const entrada = new EntradaFalsa();
    const salida = salidaFalsa();
    const p = preguntadorDeTerminal(entrada, salida);
    const visible = p.preguntar('Correo: ');
    entrada.teclear('admin@zuagro.co\r');
    expect(await visible).toBe('admin@zuagro.co');
    const oculta = p.preguntarOculto('Contraseña: ');
    entrada.teclear('secreta-de-prueba\r');
    expect(await oculta).toBe('secreta-de-prueba');
    p.avisar('Las contraseñas no coinciden.');
    expect(salida.texto()).toBe('Correo: admin@zuagro.co\nContraseña: \n  Las contraseñas no coinciden.\n');
  });

  it('si se pegan varias líneas juntas, cada pregunta recibe la suya (y «\\r\\n» cuenta como un solo Enter)', async () => {
    const entrada = new EntradaFalsa();
    const salida = salidaFalsa();
    const p = preguntadorDeTerminal(entrada, salida);
    const nombre = p.preguntar('Nombre: ');
    entrada.teclear('Ma\u001b[1;5Drcela\r\nadmin@zuagro.co\rsecreta-de-prueba\n');
    expect(await nombre).toBe('Marcela');
    expect(await p.preguntar('Correo: ')).toBe('admin@zuagro.co');
    expect(await p.preguntarOculto('Contraseña: ')).toBe('secreta-de-prueba');
    // sin nada pendiente, la siguiente pregunta espera a que se escriba
    const otra = p.preguntar('Otra: ');
    expect(entrada.listenerCount('data')).toBe(1);
    entrada.teclear('ok\r');
    expect(await otra).toBe('ok');
    expect(salida.texto()).not.toContain('secreta-de-prueba');
  });
});
