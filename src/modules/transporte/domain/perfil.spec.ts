import {
  depurarZonas,
  detallesDeFaltantes,
  estadoDePerfil,
  faltantesDePerfil,
  normalizarPerfil,
  validarPerfil,
  type DatosCompletitud,
  type PerfilCrudo,
} from './perfil.js';

const DEP_A = '4ab273b4-ae5f-56a2-add6-544657ae311a';
const DEP_S = '0db7ec8c-0f28-5079-9bec-a71bc36f8a15';
const MUN_1 = '869a65af-1b8c-529b-a6cd-d47b73efd805';
const MUN_2 = 'de8f8dcd-be59-59a6-962e-69c3004a791b';
const MUN_S = '264d07de-9ee0-51cc-bf5c-55c94157f58b';

const valido = (cambios: PerfilCrudo = {}): PerfilCrudo => ({
  nombre: 'Transportes Agudelo',
  vehiculo: 'camion_pequeno',
  vehiculoDetalle: 'Chevrolet NHR',
  capacidadKg: 3500,
  placa: 'tzk 482',
  municipioBaseId: MUN_1,
  zonas: [{ departamentoId: DEP_A, municipioId: MUN_1 }],
  telefono: '+57 314 555 0301',
  whatsapp: '314 555 0301',
  foto: 'https://fotos.example.com/camion.jpg',
  descripcion: 'Fletes de concentrado y cosecha en el Oriente antioqueño.',
  ...cambios,
});

describe('perfil del transportador', () => {
  describe('normalizarPerfil', () => {
    it('recorta, vuelve null lo vacío, normaliza el WhatsApp a 573… y la placa a mayúsculas', () => {
      const p = normalizarPerfil(
        valido({ nombre: '  Transportes   Agudelo ', telefono: '  ', foto: '', whatsapp: '+57 314-555-0301' }),
      );
      expect(p).toMatchObject({
        nombre: 'Transportes Agudelo',
        telefono: null,
        foto: null,
        whatsapp: '573145550301',
        placa: 'TZK 482',
      });
    });

    it('lo que no es número en la capacidad queda null y las zonas mal formadas se vuelven texto vacío', () => {
      const p = normalizarPerfil(valido({ capacidadKg: '3500', zonas: [null, { departamentoId: DEP_A.toUpperCase() }] }));
      expect(p.capacidadKg).toBeNull();
      expect(p.zonas).toEqual([
        { departamentoId: '', municipioId: null },
        { departamentoId: DEP_A, municipioId: null },
      ]);
    });
  });

  describe('validarPerfil', () => {
    it('acepta un perfil válido y también uno incompleto (sin vehículo, capacidad, zonas ni contacto)', () => {
      expect(validarPerfil(normalizarPerfil(valido()))).toEqual({});
      expect(
        validarPerfil(
          normalizarPerfil(valido({ vehiculo: null, capacidadKg: null, zonas: [], telefono: null, whatsapp: null, descripcion: '' })),
        ),
      ).toEqual({});
    });

    it('rechaza cada campo mal formado con su mensaje', () => {
      const e = validarPerfil(
        normalizarPerfil(
          valido({
            nombre: 'AB',
            vehiculo: 'avion',
            vehiculoDetalle: 'x'.repeat(121),
            capacidadKg: 20,
            placa: '12-ABC',
            municipioBaseId: 'no-es-uuid',
            telefono: '12',
            whatsapp: '6045550000',
            foto: 'ftp://x',
            descripcion: 'x'.repeat(1001),
          }),
        ),
      );
      expect(Object.keys(e).sort()).toEqual(
        ['capacidadKg', 'descripcion', 'foto', 'municipioBaseId', 'nombre', 'placa', 'telefono', 'vehiculo', 'vehiculoDetalle', 'whatsapp'].sort(),
      );
      expect(e['whatsapp']).toContain('celular colombiano');
    });

    it('la capacidad es un entero entre 50 y 60.000 kg', () => {
      expect(validarPerfil(normalizarPerfil(valido({ capacidadKg: 50 })))).toEqual({});
      expect(validarPerfil(normalizarPerfil(valido({ capacidadKg: 60_000 })))).toEqual({});
      expect(validarPerfil(normalizarPerfil(valido({ capacidadKg: 60_001 })))).toHaveProperty('capacidadKg');
      expect(validarPerfil(normalizarPerfil(valido({ capacidadKg: 1500.5 })))).toHaveProperty('capacidadKg');
    });

    it('acepta placas de carro y de moto con o sin separador', () => {
      for (const placa of ['TZK482', 'tzk-482', 'ABC 12D'])
        expect(validarPerfil(normalizarPerfil(valido({ placa }))), placa).toEqual({});
    });

    it('marca la zona mal formada por su índice y el exceso de zonas', () => {
      const e = validarPerfil(normalizarPerfil(valido({ zonas: [{ departamentoId: DEP_A }, { departamentoId: 'x' }] })));
      expect(e).toEqual({ 'zonas.1': 'Zona no válida' });
      const muchas = Array.from({ length: 61 }, () => ({ departamentoId: DEP_A, municipioId: null }));
      expect(validarPerfil(normalizarPerfil(valido({ zonas: muchas })))).toHaveProperty('zonas');
    });
  });

  describe('depurarZonas', () => {
    it('quita repetidas y los municipios de un departamento que ya está completo', () => {
      expect(
        depurarZonas([
          { departamentoId: DEP_A, municipioId: MUN_1 },
          { departamentoId: DEP_S, municipioId: MUN_S },
          { departamentoId: DEP_A, municipioId: null },
          { departamentoId: DEP_A, municipioId: MUN_2 },
          { departamentoId: DEP_S, municipioId: MUN_S },
          { departamentoId: DEP_A, municipioId: null },
        ]),
      ).toEqual([
        { departamentoId: DEP_S, municipioId: MUN_S },
        { departamentoId: DEP_A, municipioId: null },
      ]);
    });
  });

  describe('completitud y estado', () => {
    const completo: DatosCompletitud = {
      nombre: 'Transportes Agudelo',
      vehiculo: 'turbo',
      capacidadKg: 4500,
      numZonas: 1,
      telefono: null,
      whatsapp: '573145550301',
      descripcion: 'Fletes de ganado y concentrado en el Meta.',
    };

    it('un perfil completo no tiene faltantes; con teléfono o WhatsApp basta', () => {
      expect(faltantesDePerfil(completo)).toEqual([]);
      expect(faltantesDePerfil({ ...completo, telefono: '604 555 0000', whatsapp: null })).toEqual([]);
    });

    it('lista lo que falta en el orden del formulario y sus mensajes', () => {
      const faltan = faltantesDePerfil({
        nombre: 'AB',
        vehiculo: null,
        capacidadKg: null,
        numZonas: 0,
        telefono: null,
        whatsapp: null,
        descripcion: 'corta',
      });
      expect(faltan).toEqual(['nombre', 'vehiculo', 'capacidadKg', 'zonas', 'contacto', 'descripcion']);
      expect(detallesDeFaltantes(['zonas', 'contacto'])).toEqual({
        zonas: 'Falta al menos una zona de servicio',
        contacto: 'Falta un teléfono o WhatsApp',
      });
    });

    it('el estado se decide en orden: desactivado → incompleto → sin membresía → visible', () => {
      const base = { activo: true, cuentaVigente: true, completo: true, expuesto: true };
      expect(estadoDePerfil(base)).toBe('visible');
      expect(estadoDePerfil({ ...base, expuesto: false })).toBe('sin_membresia');
      expect(estadoDePerfil({ ...base, completo: false, expuesto: false })).toBe('incompleto');
      expect(estadoDePerfil({ ...base, activo: false, completo: false })).toBe('desactivado');
      expect(estadoDePerfil({ ...base, cuentaVigente: false })).toBe('desactivado');
    });
  });
});
