/**
 * Preguntas en la terminal para `npm run admin:crear`, sin dependencias: la entrada se lee en modo crudo (tecla por tecla)
 * para poder ocultar la contraseña. Se ignoran las flechas y demás secuencias de escape; Retroceso borra; Ctrl+C cancela.
 * Si llegan varias líneas juntas (texto pegado), lo que sobra después del Enter se guarda para la pregunta siguiente.
 */
import { ErrorAdministrador, type Preguntador } from './administrador-inicial.js';

/** Lo que se usa de `process.stdin` (un `tty.ReadStream`); en las pruebas, un doble. */
export interface EntradaTerminal {
  isRaw?: boolean;
  setRawMode(modo: boolean): unknown;
  setEncoding(codificacion: BufferEncoding): unknown;
  resume(): unknown;
  pause(): unknown;
  on(evento: 'data', oyente: (trozo: string) => void): unknown;
  off(evento: 'data', oyente: (trozo: string) => void): unknown;
}

/** Lo que se usa de `process.stdout`. */
export interface SalidaTerminal {
  write(texto: string): unknown;
}

const ENTER = new Set(['\r', '\n']);
const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const BORRAR = new Set(['\u007f', '\b']);
const ESCAPE = '\u001b';

/** Lo que llegó después de un Enter y todavía no se ha leído, por entrada. */
const pendientes = new WeakMap<EntradaTerminal, string>();

/**
 * Lee una línea. Con `ocultar`, no se muestra nada de lo escrito (ni asteriscos: no se revela el largo).
 * Rechaza con `ErrorAdministrador('CANCELADO')` ante Ctrl+C (o Ctrl+D en una línea vacía).
 */
export function leerLinea(
  entrada: EntradaTerminal,
  salida: SalidaTerminal,
  pregunta: string,
  ocultar: boolean,
): Promise<string> {
  return new Promise((resolver, rechazar) => {
    let valor = '';
    let terminado = false;
    const estabaCruda = entrada.isRaw ?? false;
    salida.write(pregunta);

    const terminar = (): void => {
      terminado = true;
      entrada.off('data', procesar);
      entrada.setRawMode(estabaCruda);
      entrada.pause();
      salida.write('\n');
    };

    function procesar(trozo: string): void {
      const caracteres = Array.from(trozo);
      for (let i = 0; i < caracteres.length && !terminado; i++) {
        const c = caracteres[i];
        if (ENTER.has(c)) {
          // «\r\n» es un solo Enter; lo demás es la respuesta de la pregunta siguiente.
          const desde = c === '\r' && caracteres[i + 1] === '\n' ? i + 2 : i + 1;
          const resto = caracteres.slice(desde).join('');
          if (resto) pendientes.set(entrada, resto);
          terminar();
          resolver(valor);
          return;
        }
        if (c === CTRL_C || (c === CTRL_D && valor === '')) {
          pendientes.delete(entrada);
          terminar();
          rechazar(new ErrorAdministrador('CANCELADO', 'Cancelado: no se creó ni se cambió nada.'));
          return;
        }
        if (c === ESCAPE) {
          // Flechas, Inicio, Fin…: ESC [ … letra (o ESC O letra). No son texto.
          if (caracteres[i + 1] === '[' || caracteres[i + 1] === 'O') {
            i += 2;
            while (i < caracteres.length && !/[@-~]/.test(caracteres[i])) i++;
          }
          continue;
        }
        if (BORRAR.has(c)) {
          if (valor) {
            valor = Array.from(valor).slice(0, -1).join('');
            if (!ocultar) salida.write('\b \b');
          }
          continue;
        }
        // Otros caracteres de control (Tab, Ctrl+…): se ignoran.
        if (c < ' ') continue;
        valor += c;
        if (!ocultar) salida.write(c);
      }
    }

    entrada.setRawMode(true);
    entrada.setEncoding('utf8');
    const previo = pendientes.get(entrada);
    if (previo !== undefined) {
      pendientes.delete(entrada);
      procesar(previo);
    }
    if (!terminado) {
      entrada.on('data', procesar);
      entrada.resume();
    }
  });
}

/** El `Preguntador` del comando, sobre la terminal real (o la que se le pase). */
export function preguntadorDeTerminal(
  entrada: EntradaTerminal = process.stdin,
  salida: SalidaTerminal = process.stdout,
): Preguntador {
  return {
    preguntar: (texto) => leerLinea(entrada, salida, texto, false),
    preguntarOculto: (texto) => leerLinea(entrada, salida, texto, true),
    avisar: (texto) => {
      salida.write(`  ${texto}\n`);
    },
  };
}
