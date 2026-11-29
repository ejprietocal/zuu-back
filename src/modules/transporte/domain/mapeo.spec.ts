import { armarGestion, armarResumen, armarSolicitud, type FilaGestion, type FilaSolicitud } from './mapeo.js';

const fila = (cambios: Partial<FilaGestion> = {}): FilaGestion => ({
  id: 't1',
  slug: 'transportes-agudelo',
  nombre: 'Transportes Agudelo',
  foto: null,
  vehiculo: 'camion_pequeno',
  capacidadKg: 3500,
  municipioBaseId: 'm1',
  municipioBase: 'Medellín',
  departamentoBase: 'Antioquia',
  telefono: '+57 314 555 0301',
  whatsapp: '573145550301',
  verificado: true,
  destacado: false,
  zonas: [{ departamentoId: 'd1', departamento: 'Antioquia', municipioId: null, municipio: null }],
  descripcion: 'Fletes de concentrado y cosecha en el Oriente antioqueño.',
  vehiculoDetalle: 'Camión NHR 3,5 t',
  verificadoEn: '2026-06-01T09:00:00-05:00',
  miembroDesde: '2026-01-20T09:00:00-05:00',
  placa: 'DMO-001',
  activo: true,
  usuarioId: 'u1',
  propietarioNombre: 'Wilmer Agudelo',
  propietarioEmail: 'wilmer@demo.zuagroo.test',
  propietarioTelefono: '+57 314 555 0301',
  propietarioActivo: true,
  cuentaVigente: true,
  expuesto: true,
  planVigente: 'Premium',
  solicitudesNuevas: 3,
  solicitudesTotal: 6,
  ...cambios,
});

describe('mapeo de transporte', () => {
  it('el resumen solo trae lo público (sin placa, dueño ni estado) y zonas [] si la base trae null', () => {
    const r = armarResumen(fila({ zonas: null }));
    expect(Object.keys(r).sort()).toEqual(
      ['capacidadKg', 'departamentoBase', 'destacado', 'foto', 'id', 'municipioBase', 'municipioBaseId', 'nombre', 'slug', 'telefono', 'verificado', 'vehiculo', 'whatsapp', 'zonas'].sort(),
    );
    expect(r.zonas).toEqual([]);
  });

  it('la gestión deriva el estado y la completitud y arma el propietario', () => {
    const g = armarGestion(fila());
    expect(g.estado).toBe('visible');
    expect(g.completitud).toEqual({ completo: true, faltantes: [] });
    expect(g.propietario).toEqual({
      id: 'u1',
      nombre: 'Wilmer Agudelo',
      email: 'wilmer@demo.zuagroo.test',
      telefono: '+57 314 555 0301',
      activo: true,
    });
    expect(armarGestion(fila({ expuesto: false })).estado).toBe('sin_membresia');
    const incompleto = armarGestion(fila({ zonas: [], telefono: null, whatsapp: null }));
    expect(incompleto.estado).toBe('incompleto');
    expect(incompleto.completitud.faltantes).toEqual(['zonas', 'contacto']);
    expect(armarGestion(fila({ activo: false })).estado).toBe('desactivado');
  });

  it('la solicitud une municipio y departamento en el texto de origen y destino', () => {
    const f: FilaSolicitud = {
      id: 's1',
      transportadorId: 't1',
      transportador: 'Transportes Agudelo',
      transportadorSlug: 'transportes-agudelo',
      nombre: 'Luz Marina',
      telefono: '310 555 0142',
      origenMunicipioId: 'm2',
      origen: 'Rionegro',
      origenDepartamento: 'Antioquia',
      destinoMunicipioId: 'm1',
      destino: 'Medellín',
      destinoDepartamento: 'Antioquia',
      fecha: '2026-12-01',
      tipoCarga: 'cosecha',
      pesoKg: null,
      notas: '',
      estado: 'nueva',
      notaInterna: '',
      creadaEn: '2026-11-29T08:00:00-05:00',
      atendidaEn: null,
    };
    expect(armarSolicitud(f)).toMatchObject({ origen: 'Rionegro, Antioquia', destino: 'Medellín, Antioquia', pesoKg: null });
  });
});
