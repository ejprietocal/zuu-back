import { DIAS_SEMANA, ESPECIALIDADES } from '../../../common/types/dominio.js';
import {
  aCodigoEspecialidad,
  modalidadDeServicioNuevo,
  NOMBRE_ESPECIALIDAD,
  ordenarDias,
  ordenarModalidades,
} from './vocabularios.js';

describe('aCodigoEspecialidad (texto libre histórico → código del catálogo)', () => {
  // Los 8 textos de la migración 0100 (src/database/migrations/0100_datos_demo.up.sql, tabla profesionales)
  const de0100: [string, string | null][] = [
    ['Zootecnista · Nutrición animal', 'zootecnia'],
    ['Médica veterinaria · Bovinos', 'veterinaria'],
    ['Ingeniero agrónomo · Café y plátano', 'agronomia'],
    ['Zootecnista · Porcicultura', 'zootecnia'],
    ['Ingeniero agrónomo · Pastos y forrajes', 'agronomia'],
    ['Bióloga acuicultora · Piscicultura', 'piscicultura'],
    ['Ingeniero agrónomo · Papa', 'agronomia'],
    ['Médica veterinaria · Avicultura', 'veterinaria'],
  ];
  // Orden de prioridad de §4.1 del contrato (docs/contrato-profesionales.md) y casos límite
  const prioridad: [string, string | null][] = [
    ['Médica veterinaria zootecnista', 'veterinaria'],
    ['Zootecnista e ingeniero agrónomo', 'zootecnia'],
    ['Ingeniera agrónoma · Acuicultura', 'agronomia'],
    ['Piscicultor', 'piscicultura'],
    ['Acuicultora', 'piscicultura'],
    ['Ingeniero agrícola', 'ingenieria_agricola'],
    ['INGENIERA AGRÍCOLA · RIEGO', 'ingenieria_agricola'],
    ['Administradora agropecuaria', 'administracion_agropecuaria'],
    ['Administración de empresas agropecuarias', 'administracion_agropecuaria'],
    ['Biólogo', null],
    ['', null],
  ];

  it.each([...de0100, ...prioridad])('%s → %s', (texto, esperado) => {
    expect(aCodigoEspecialidad(texto)).toBe(esperado);
  });

  it('todos los códigos que devuelve pertenecen al catálogo cerrado', () => {
    for (const [texto] of [...de0100, ...prioridad]) {
      const codigo = aCodigoEspecialidad(texto);
      if (codigo) expect(ESPECIALIDADES).toContain(codigo);
    }
  });
});

describe('vocabularios', () => {
  it('cada especialidad tiene nombre en español', () => {
    expect(Object.keys(NOMBRE_ESPECIALIDAD).sort()).toEqual([...ESPECIALIDADES].sort());
    expect(NOMBRE_ESPECIALIDAD.ingenieria_agricola).toBe('Ingeniería agrícola');
  });

  it('ordenarDias deja el orden canónico, sin repetidos ni códigos desconocidos', () => {
    expect(ordenarDias(['vie', 'lun', 'lun', 'xyz', 'mie'])).toEqual(['lun', 'mie', 'vie']);
    expect(ordenarDias([...DIAS_SEMANA].reverse())).toEqual([...DIAS_SEMANA]);
    expect(ordenarDias([])).toEqual([]);
  });

  it('ordenarModalidades deja visita antes que virtual, sin repetidos', () => {
    expect(ordenarModalidades(['virtual', 'visita', 'virtual'])).toEqual(['visita', 'virtual']);
    expect(ordenarModalidades(['virtual'])).toEqual(['virtual']);
  });

  it('modalidadDeServicioNuevo: «virtual» solo si el perfil atiende únicamente virtual', () => {
    expect(modalidadDeServicioNuevo(['virtual'])).toBe('virtual');
    expect(modalidadDeServicioNuevo(['visita'])).toBe('presencial');
    expect(modalidadDeServicioNuevo(['visita', 'virtual'])).toBe('presencial');
  });
});
