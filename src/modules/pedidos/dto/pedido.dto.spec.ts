import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { FiltroPedidosDto, NuevoPedidoDto } from './pedido.dto.js';

const errores = async <T extends object>(clase: new () => T, plano: object): Promise<Record<string, string[]>> => {
  const fallos = await validate(plainToInstance(clase, plano));
  return Object.fromEntries(fallos.map((f) => [f.property, Object.values(f.constraints ?? {})]));
};

describe('FiltroPedidosDto', () => {
  it('acepta perPage hasta 500 y rechaza más (el tope general de 100 no se hereda)', async () => {
    expect(await errores(FiltroPedidosDto, { perPage: '500' })).toEqual({});
    expect(await errores(FiltroPedidosDto, { perPage: '100' })).toEqual({});
    expect(await errores(FiltroPedidosDto, { perPage: '501' })).toEqual({ perPage: ['Máximo 500 por página'] });
    expect(await errores(FiltroPedidosDto, { perPage: '0' })).toHaveProperty('perPage');
    expect(await errores(FiltroPedidosDto, { perPage: '2.5' })).toHaveProperty('perPage');
  });

  it('convierte la lista de estados separada por comas', async () => {
    const filtro = plainToInstance(FiltroPedidosDto, { estado: 'creado, aceptado,' });
    expect(filtro.estado).toEqual(['creado', 'aceptado']);
    expect(await errores(FiltroPedidosDto, { estado: 'creado,aceptado' })).toEqual({});
    expect(await errores(FiltroPedidosDto, { estado: 'creado,inventado' })).toHaveProperty('estado');
  });

  it('también admite el estado repetido (?estado=a&estado=b) y un solo estado', async () => {
    expect(plainToInstance(FiltroPedidosDto, { estado: ['creado', 'aceptado'] }).estado).toEqual([
      'creado',
      'aceptado',
    ]);
    expect(plainToInstance(FiltroPedidosDto, { estado: 'entregado' }).estado).toEqual(['entregado']);
  });

  it('valida aliadoId como UUID', async () => {
    expect(await errores(FiltroPedidosDto, { aliadoId: '081109b1-5368-51ed-b33a-c6b1d8ebad4a' })).toEqual({});
    expect(await errores(FiltroPedidosDto, { aliadoId: 'no-es-uuid' })).toHaveProperty('aliadoId');
  });
});

describe('NuevoPedidoDto', () => {
  const valido = {
    aliadoId: '081109b1-5368-51ed-b33a-c6b1d8ebad4a',
    municipioEntregaId: 'de8f8dcd-be59-59a6-962e-69c3004a791b',
    direccionEntrega: 'Finca El Roble',
    metodoPago: 'transferencia',
    items: [
      {
        productoId: '0cd04663-b143-57ca-b431-17569627bc78',
        unidadId: 'c32bdf99-bb85-5a4b-956f-b907c740bcba',
        cantidad: 3,
      },
    ],
  };

  it('acepta un pedido completo', async () => {
    expect(await errores(NuevoPedidoDto, valido)).toEqual({});
  });

  it('deja pasar una dirección vacía: la rechaza el servicio con DIRECCION_REQUERIDA (código del mock)', async () => {
    expect(await errores(NuevoPedidoDto, { ...valido, direccionEntrega: '' })).toEqual({});
  });

  it('exige renglones y método de pago válido', async () => {
    expect(await errores(NuevoPedidoDto, { ...valido, items: [] })).toHaveProperty('items');
    expect(await errores(NuevoPedidoDto, { ...valido, metodoPago: 'bitcoin' })).toHaveProperty('metodoPago');
  });
});
