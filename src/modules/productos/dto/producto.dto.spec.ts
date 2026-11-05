import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { FiltroProductosDto, RelacionadosDto } from './producto.dto.js';

const UUID_A = '0cd04663-b143-57ca-b431-17569627bc78';
const UUID_B = 'da63be83-95b1-5106-881f-c0bf63f538c9';

const errores = async <T extends object>(clase: new () => T, plano: object): Promise<string[]> =>
  (await validate(plainToInstance(clase, plano))).map((f) => f.property);

describe('FiltroProductosDto · ids', () => {
  it('convierte «id1,id2» en una lista de UUID', async () => {
    const filtro = plainToInstance(FiltroProductosDto, { ids: ` ${UUID_A}, ${UUID_B},` });
    expect(filtro.ids).toEqual([UUID_A, UUID_B]);
    expect(await errores(FiltroProductosDto, { ids: `${UUID_A},${UUID_B}` })).toEqual([]);
  });

  it('una lista vacía (`ids=`) es válida y queda como arreglo vacío (no filtra «todo»)', async () => {
    expect(plainToInstance(FiltroProductosDto, { ids: '' }).ids).toEqual([]);
    expect(await errores(FiltroProductosDto, { ids: '' })).toEqual([]);
  });

  it('rechaza elementos que no son UUID y más de 100', async () => {
    expect(await errores(FiltroProductosDto, { ids: `${UUID_A},no-es-uuid` })).toEqual(['ids']);
    const muchos = Array.from({ length: 101 }, () => UUID_A).join(',');
    expect(await errores(FiltroProductosDto, { ids: muchos })).toEqual(['ids']);
  });

  it('sin ids, el filtro queda sin definir', () => {
    expect(plainToInstance(FiltroProductosDto, {}).ids).toBeUndefined();
  });
});

describe('RelacionadosDto', () => {
  it('limite entre 1 y 20', async () => {
    expect(await errores(RelacionadosDto, { limite: '4' })).toEqual([]);
    expect(await errores(RelacionadosDto, {})).toEqual([]);
    expect(await errores(RelacionadosDto, { limite: '0' })).toEqual(['limite']);
    expect(await errores(RelacionadosDto, { limite: '21' })).toEqual(['limite']);
    expect(await errores(RelacionadosDto, { limite: 'x' })).toEqual(['limite']);
  });
});
