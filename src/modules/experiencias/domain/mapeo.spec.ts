import {
  armarAdmin,
  armarExperiencia,
  armarGestion,
  armarPublico,
  armarResumen,
  armarSolicitud,
  type FilaAdmin,
  type FilaDetalle,
  type FilaExperiencia,
  type FilaGestion,
  type FilaSolicitud,
} from './mapeo.js';
import { ordenarCategorias } from './vocabularios.js';

const resumen = {
  id: 'e1',
  slug: 'finca-la-aurora',
  nombre: 'Finca La Aurora',
  tipo: 'finca_productiva' as const,
  resumen: 'Café de altura.',
  imagen: null,
  municipioId: 'm1',
  municipio: 'Cúcuta',
  departamentoId: 'd1',
  departamento: 'Norte de Santander',
  categorias: ['pesca', 'hospedaje', 'cabalgata'],
  precioDesde: 90000,
  unidadPrecioDesde: 'persona' as const,
  numExperiencias: 3,
  conPromocion: true,
  destacado: true,
  verificado: true,
};

const detalle: FilaDetalle = {
  ...resumen,
  descripcion: 'Descripción.',
  direccion: 'Vereda El Carmen',
  lat: 7.89,
  lng: -72.5,
  telefono: '607 555 0100',
  whatsapp: null,
  sitioWeb: null,
  instagram: null,
  horarioAtencion: '',
  servicios: [],
  galeria: [],
  condiciones: 'Condiciones.',
  bioseguridad: '',
  verificadoEn: '2026-11-01T10:00:00.000-05:00',
  creadoEn: '2026-10-01T10:00:00.000-05:00',
  aliadoId: null,
  aliadoSlug: null,
  aliadoNombre: null,
  aliadoLogo: null,
};

const exp: FilaExperiencia = {
  id: 'x1',
  establecimientoId: 'e1',
  titulo: 'Cabalgata',
  categoria: 'cabalgata',
  resumen: '',
  descripcion: '',
  precio: 90000,
  unidadPrecio: 'persona',
  duracionMinutos: 120,
  capacidadMaxima: 10,
  edadMinima: null,
  dias: ['sab'],
  horaInicio: '08:00',
  horaFin: '10:00',
  incluye: [],
  noIncluye: [],
  recomendaciones: '',
  imagen: null,
  galeria: [],
  videoUrl: null,
  promocion: '2 x 1',
  promocionHasta: '2026-11-10',
  activa: true,
  orden: 0,
  creadaEn: '2026-10-01T10:00:00.000-05:00',
  actualizadaEn: '2026-10-01T10:00:00.000-05:00',
};

describe('mapeo a los DTO del contrato', () => {
  it('armarResumen ordena las categorías como el vocabulario y no deja unidad sin precio', () => {
    expect(armarResumen(resumen).categorias).toEqual(['hospedaje', 'cabalgata', 'pesca']);
    const sinPrecio = armarResumen({ ...resumen, precioDesde: null, unidadPrecioDesde: 'persona' });
    expect(sinPrecio.precioDesde).toBeNull();
    expect(sinPrecio.unidadPrecioDesde).toBeNull();
    expect(ordenarCategorias(['xyz', 'taller'])).toEqual(['taller']);
  });

  it('una promoción vencida sale null en lo público y llega tal cual en gestión', () => {
    const publico = armarExperiencia(exp, '2026-11-12');
    expect(publico.promocion).toBeNull();
    expect(publico.promocionHasta).toBeNull();
    const vigente = armarExperiencia(exp, '2026-11-10');
    expect(vigente.promocion).toBe('2 x 1');
    expect(vigente.promocionHasta).toBe('2026-11-10');
    const gestion = armarExperiencia(exp);
    expect(gestion.promocion).toBe('2 x 1');
    expect(gestion.promocionHasta).toBe('2026-11-10');
  });

  it('las claves nulas viajan siempre (no se usa sinNulos)', () => {
    const e = armarPublico(detalle, []);
    expect(e).toHaveProperty('whatsapp', null);
    expect(e).toHaveProperty('sitioWeb', null);
    expect(e).toHaveProperty('aliado', null);
    expect(e).toHaveProperty('imagen', null);
    expect(e).not.toHaveProperty('emailContacto');
    expect(e).not.toHaveProperty('estado');
  });

  it('la tienda vinculada solo se arma con todos sus datos', () => {
    const con = armarPublico(
      { ...detalle, aliadoId: 'a1', aliadoSlug: 'agro', aliadoNombre: 'Agro', aliadoLogo: '/l.svg' },
      [],
    );
    expect(con.aliado).toEqual({ id: 'a1', slug: 'agro', nombre: 'Agro', logo: '/l.svg' });
    expect(armarPublico({ ...detalle, aliadoId: 'a1', aliadoSlug: null }, []).aliado).toBeNull();
  });

  it('armarGestion suma estado, dueño, correo y completitud', () => {
    const fila: FilaGestion = {
      ...detalle,
      estado: 'suspendido',
      motivoSuspension: 'Fotos que no corresponden',
      emailContacto: 'a@b.co',
      usuarioId: 'u1',
      propietarioId: 'u1',
      propietarioNombre: 'Carolina',
      propietarioEmail: 'carolina@x.co',
    };
    const g = armarGestion(fila, [armarExperiencia(exp)], { completo: false, faltantes: ['experiencias'] });
    expect(g.estado).toBe('suspendido');
    expect(g.motivoSuspension).toBe('Fotos que no corresponden');
    expect(g.emailContacto).toBe('a@b.co');
    expect(g.propietario).toEqual({ id: 'u1', nombre: 'Carolina', email: 'carolina@x.co' });
    expect(g.completitud.faltantes).toEqual(['experiencias']);
    expect(g.experiencias).toHaveLength(1);
    expect(
      armarGestion({ ...fila, propietarioId: null, propietarioNombre: null, propietarioEmail: null }, [], {
        completo: true,
        faltantes: [],
      }).propietario,
    ).toBeNull();
  });

  it('armarAdmin y armarSolicitud copian los campos del contrato', () => {
    const fila: FilaAdmin = {
      ...resumen,
      estado: 'pendiente',
      motivoSuspension: null,
      propietarioId: null,
      propietarioNombre: null,
      propietarioEmail: null,
      planVigente: 'Visible',
      solicitudesNuevas: 3,
      creadoEn: '2026-10-01T10:00:00.000-05:00',
    };
    const a = armarAdmin(fila);
    expect(a.solicitudesNuevas).toBe(3);
    expect(a.planVigente).toBe('Visible');
    expect(a.propietario).toBeNull();
    expect(a.motivoSuspension).toBeNull();

    const s: FilaSolicitud = {
      id: 's1',
      establecimientoId: 'e1',
      establecimiento: 'Finca La Aurora',
      experienciaId: null,
      experiencia: null,
      nombre: 'Marcela',
      telefono: '300 123 4567',
      email: null,
      fechaTentativa: null,
      numPersonas: 2,
      mensaje: '',
      estado: 'nueva',
      notaInterna: '',
      creadaEn: '2026-11-01T10:00:00.000-05:00',
      atendidaEn: null,
    };
    expect(armarSolicitud(s)).toEqual(s);
  });
});
