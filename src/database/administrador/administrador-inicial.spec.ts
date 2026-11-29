import { MAX_CLAVE, MIN_CLAVE } from '../../modules/usuarios/reglas-cuenta.js';
import {
  describirResultado,
  ErrorAdministrador,
  INTENTOS,
  origenDeLosDatos,
  pedirDatos,
  problemaClave,
  problemaEmail,
  problemaNombre,
  validarDatos,
  type Preguntador,
  type ResultadoAdministrador,
} from './administrador-inicial.js';

/** Valor de prueba evidente: ninguna salida del comando debe contenerlo. */
const CLAVE = 'clave-de-prueba-123';

/** Doble de la terminal: responde en orden y anota qué preguntó y cómo. */
function terminalFalsa(respuestas: string[]) {
  const preguntas: { texto: string; oculta: boolean }[] = [];
  const avisos: string[] = [];
  const responder = (texto: string, oculta: boolean): Promise<string> => {
    preguntas.push({ texto, oculta });
    const r = respuestas.shift();
    if (r === undefined) throw new Error(`Sin respuesta para «${texto}»`);
    return Promise.resolve(r);
  };
  const p: Preguntador = {
    preguntar: (texto) => responder(texto, false),
    preguntarOculto: (texto) => responder(texto, true),
    avisar: (texto) => void avisos.push(texto),
  };
  return { p, preguntas, avisos };
}

/** Ejecuta `fn` y devuelve el `ErrorAdministrador` que lanza (falla si no lanza ese tipo). */
async function errorDe(fn: () => unknown): Promise<ErrorAdministrador> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorAdministrador);
    return e as ErrorAdministrador;
  }
  throw new Error('Se esperaba un ErrorAdministrador');
}

describe('administrador inicial · reglas de los datos (las mismas del registro)', () => {
  it('el nombre necesita al menos 3 letras sin contar espacios y máximo 120', () => {
    expect(problemaNombre('  Al ')).toMatch(/mínimo 3/);
    expect(problemaNombre('Ana')).toBeNull();
    expect(problemaNombre('a'.repeat(121))).toMatch(/máximo 120/);
  });

  it('el correo se valida como en el registro (IsEmail) después de quitar espacios', () => {
    expect(problemaEmail('  admin@zuagro.co ')).toBeNull();
    expect(problemaEmail('admin@zuagro')).toMatch(/no es válido/);
    expect(problemaEmail('admin.zuagro.co')).toMatch(/no es válido/);
    expect(problemaEmail(`${'a'.repeat(250)}@x.co`)).toMatch(/máximo 254/);
  });

  it(`la contraseña tiene entre ${MIN_CLAVE} y ${MAX_CLAVE} caracteres y el mensaje nunca la repite`, () => {
    expect(problemaClave('1234567')).toMatch(/al menos 8/);
    expect(problemaClave('12345678')).toBeNull();
    expect(problemaClave('x'.repeat(MAX_CLAVE))).toBeNull();
    expect(problemaClave('x'.repeat(MAX_CLAVE + 1))).toMatch(/máximo 128/);
    expect(problemaClave('corta')).not.toContain('corta');
  });

  it('validarDatos limpia el nombre, pasa el correo a minúsculas y no toca la contraseña', () => {
    expect(validarDatos({ nombre: '  Marcela Quintero ', email: ' Admin@ZuAgro.CO ', clave: ` ${CLAVE} ` })).toEqual({
      nombre: 'Marcela Quintero',
      email: 'admin@zuagro.co',
      clave: ` ${CLAVE} `,
    });
    expect(validarDatos({ nombre: 'Ana', email: 'a@b.co', clave: CLAVE, municipio: ' 05001 ' }).municipio).toBe(
      '05001',
    );
    expect(validarDatos({ nombre: 'Ana', email: 'a@b.co', clave: CLAVE, municipio: '  ' })).not.toHaveProperty(
      'municipio',
    );
  });

  it('validarDatos reúne todos los problemas en un solo error sin incluir la contraseña', async () => {
    const e = await errorDe(() => validarDatos({ nombre: 'A', email: 'no-es-correo', clave: 'corta1' }));
    expect(e.codigo).toBe('DATOS_INVALIDOS');
    expect(e.message.split('\n - ')).toHaveLength(4);
    expect(e.message).not.toContain('corta1');
  });
});

describe('administrador inicial · origen de los datos', () => {
  it('sin ADMIN_NOMBRE, ADMIN_EMAIL ni ADMIN_PASSWORD se pregunta en la terminal (ADMIN_MUNICIPIO se conserva)', () => {
    expect(origenDeLosDatos({})).toEqual({ modo: 'interactivo' });
    expect(origenDeLosDatos({ ADMIN_NOMBRE: '', ADMIN_MUNICIPIO: ' Medellín ' })).toEqual({
      modo: 'interactivo',
      municipio: 'Medellín',
    });
  });

  it('con las tres variables no pregunta nada y valida los datos', () => {
    expect(
      origenDeLosDatos({ ADMIN_NOMBRE: 'Equipo Zu Agro', ADMIN_EMAIL: 'Admin@ZuAgro.co', ADMIN_PASSWORD: CLAVE }),
    ).toEqual({ modo: 'entorno', datos: { nombre: 'Equipo Zu Agro', email: 'admin@zuagro.co', clave: CLAVE } });
  });

  it('si falta alguna, dice cuáles (y nunca muestra la contraseña)', async () => {
    const e = await errorDe(() => origenDeLosDatos({ ADMIN_EMAIL: 'admin@zuagro.co', ADMIN_PASSWORD: CLAVE }));
    expect(e.codigo).toBe('DATOS_INCOMPLETOS');
    expect(e.message).toMatch(/^Faltan ADMIN_NOMBRE\./);
    expect(e.message).not.toContain(CLAVE);
    const corta = await errorDe(() =>
      origenDeLosDatos({ ADMIN_NOMBRE: 'Equipo', ADMIN_EMAIL: 'admin@zuagro.co', ADMIN_PASSWORD: 'corta1' }),
    );
    expect(corta.codigo).toBe('DATOS_INVALIDOS');
    expect(corta.message).not.toContain('corta1');
  });
});

describe('administrador inicial · modo interactivo', () => {
  it('pide nombre y correo a la vista, y la contraseña dos veces oculta', async () => {
    const t = terminalFalsa(['  Marcela Quintero ', 'ADMIN@zuagro.co', CLAVE, CLAVE]);
    expect(await pedirDatos(t.p, '05001')).toEqual({
      nombre: 'Marcela Quintero',
      email: 'admin@zuagro.co',
      clave: CLAVE,
      municipio: '05001',
    });
    expect(t.preguntas.map((q) => q.oculta)).toEqual([false, false, true, true]);
    expect(t.preguntas[2].texto).toMatch(/Contraseña/);
    expect(t.preguntas[3].texto).toMatch(/Repite/);
    expect(t.avisos).toEqual([]);
  });

  it('repite la pregunta con un aviso si el dato no sirve o si las contraseñas no coinciden', async () => {
    const t = terminalFalsa([
      'Ma',
      'Marcela',
      'sin-arroba',
      'admin@zuagro.co',
      'corta',
      CLAVE,
      'otra-clave-distinta',
      CLAVE,
      CLAVE,
    ]);
    expect(await pedirDatos(t.p)).toEqual({ nombre: 'Marcela', email: 'admin@zuagro.co', clave: CLAVE });
    expect(t.avisos).toEqual([
      expect.stringMatching(/mínimo 3/),
      expect.stringMatching(/no es válido/),
      expect.stringMatching(/al menos 8/),
      'Las contraseñas no coinciden.',
    ]);
    for (const aviso of t.avisos) expect(aviso).not.toContain(CLAVE);
  });

  it(`se rinde después de ${INTENTOS} intentos`, async () => {
    const t = terminalFalsa(['A', 'B', 'C']);
    expect((await errorDe(() => pedirDatos(t.p))).codigo).toBe('DEMASIADOS_INTENTOS');
    const c = terminalFalsa(['Marcela', 'admin@zuagro.co', CLAVE, 'x1234567', CLAVE, 'y1234567', CLAVE, 'z1234567']);
    expect((await errorDe(() => pedirDatos(c.p))).codigo).toBe('DEMASIADOS_INTENTOS');
  });
});

describe('administrador inicial · mensajes del resultado', () => {
  const base: ResultadoAdministrador = {
    accion: 'creado',
    usuarioId: '00000000-0000-4000-8000-000000000001',
    nombre: 'Marcela Quintero',
    email: 'admin@zuagro.co',
    municipio: 'Bogotá D.C. (Bogotá D.C.)',
    cambios: [],
    rolesAnteriores: [],
  };

  it('describe cada caso sin mostrar nunca la contraseña', () => {
    const creado = describirResultado(base).join('\n');
    expect(creado).toMatch(/Administrador creado: Marcela Quintero <admin@zuagro.co>/);
    expect(creado).toMatch(/Bogotá D\.C\./);
    expect(describirResultado({ ...base, accion: 'sin_cambios' }).join('\n')).toMatch(/no hubo cambios/);
    const ascendido = describirResultado({
      ...base,
      accion: 'actualizado',
      cambios: ['rol', 'clave'],
      rolesAnteriores: ['comprador'],
    }).join('\n');
    expect(ascendido).toMatch(/Cambios: rol de administrador, contraseña\./);
    expect(ascendido).toMatch(/Antes tenía el rol comprador/);
    for (const texto of [creado, ascendido]) expect(texto).not.toContain(CLAVE);
  });
});
