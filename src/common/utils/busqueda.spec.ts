import { condicionTerminos, singular, terminosDeBusqueda } from './busqueda.js';

describe('terminosDeBusqueda', () => {
  it('separa las palabras, sin tildes ni mayúsculas', () => {
    expect(terminosDeBusqueda('  Fumigadora  ESPALDA ')).toEqual(['fumigadora', 'espalda']);
    expect(terminosDeBusqueda('piscícola')).toEqual(['piscicola']);
  });

  it('quita las palabras vacías salvo que sean lo único escrito', () => {
    expect(terminosDeBusqueda('concentrado para cerdos')).toEqual(['concentrado', 'cerdo']);
    expect(terminosDeBusqueda('de')).toEqual(['de']);
  });

  it('lleva los plurales a una forma que encuentra el singular', () => {
    expect(terminosDeBusqueda('huevos rojos')).toEqual(['huevo', 'rojo']);
    expect(singular('redes')).toBe('red');
    expect(singular('motores')).toBe('motor');
    expect(singular('maices')).toBe('maiz');
    expect(singular('gas')).toBe('gas');
    expect(singular('pass')).toBe('pass');
  });

  it('conserva números y símbolos útiles y no repite términos', () => {
    expect(terminosDeBusqueda('urea 46 % urea')).toEqual(['urea', '46', '%']);
    expect(terminosDeBusqueda('15-15-15 «triple»')).toEqual(['15-15-15', 'triple']);
  });

  it('vacío si no hay nada que buscar', () => {
    expect(terminosDeBusqueda('')).toEqual([]);
    expect(terminosDeBusqueda('   ')).toEqual([]);
    expect(terminosDeBusqueda(undefined)).toEqual([]);
  });

  it('limita a 8 términos', () => {
    expect(terminosDeBusqueda('uno dos tres cuatro cinco seis siete ocho nueve diez')).toHaveLength(8);
  });
});

describe('condicionTerminos', () => {
  it('arma un LIKE por término con parámetros escapados', () => {
    const parametros: unknown[] = [];
    const p = (v: unknown) => {
      parametros.push(v);
      return `$${parametros.length}`;
    };
    const { sql, marcadores } = condicionTerminos('x', ['8', '%'], p);
    expect(marcadores).toEqual(['$1', '$2']);
    expect(parametros).toEqual(['8', '\\%']);
    expect(sql).toBe(`x LIKE '%' || $1 || '%' ESCAPE '\\' AND x LIKE '%' || $2 || '%' ESCAPE '\\'`);
  });
});
