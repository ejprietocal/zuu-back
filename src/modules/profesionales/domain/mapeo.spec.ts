import {
  armarAdmin,
  armarPerfil,
  armarProfesional,
  contactosVacios,
  SIN_HIJOS,
  type FilaFicha,
  type FilaPublicada,
} from './mapeo.js';

const fila: FilaFicha = {
  id: 'p1',
  usuarioId: 'u1',
  nombre: 'Camila Arboleda',
  foto: 'https://fotos.ejemplo.co/camila.jpg',
  titulo: 'Zootecnista',
  especialidad: 'zootecnia',
  enfoques: ['Nutrición animal'],
  descripcion: 'Texto',
  experienciaAnios: 9,
  municipioId: 'm1',
  municipioNombre: 'Rionegro',
  departamentoNombre: 'Antioquia',
  calificacion: 0,
  numCalificaciones: 0,
  tarifaConsulta: 90000,
  telefono: '+57 315 555 0401',
  email: 'camila@demo.zuagroo.test',
  verificado: true,
  activo: true,
  fichaCompleta: true,
  verificadoEn: '2026-11-03T10:12:44.087-05:00',
  usuarioActivo: true,
  diasAtencion: ['vie', 'lun', 'mar'],
  horaInicio: '08:00',
  horaFin: '17:00',
  recibeConsultas: true,
  modalidades: ['virtual', 'visita'],
  creadoEn: '2026-01-20T09:00:00-05:00',
  actualizadoEn: '2026-11-03T10:12:44.087-05:00',
  estadoFicha: 'publicada',
  visibleEnDirectorio: true,
};
const hijos = {
  servicios: [{ id: 's1', nombre: 'Formulación', descripcion: '', precio: 110000, unidad: 'proyecto' as const }],
  municipiosAtencion: ['La Ceja', 'Rionegro'],
  municipiosAtencionIds: ['m0', 'm1'],
};

describe('forma de las respuestas (claves exactas del contrato)', () => {
  it('Profesional (directorio): 22 claves (con `foto` y `destacado` derivado), sin usuarioId ni estado interno', () => {
    expect(Object.keys(armarProfesional({ ...fila, destacado: true } as FilaPublicada, hijos)).sort()).toEqual(
      [
        'id',
        'nombre',
        'foto',
        'titulo',
        'especialidad',
        'enfoques',
        'descripcion',
        'experienciaAnios',
        'municipioId',
        'municipioNombre',
        'departamentoNombre',
        'municipiosAtencion',
        'municipiosAtencionIds',
        'calificacion',
        'numCalificaciones',
        'tarifaConsulta',
        'telefono',
        'email',
        'verificado',
        'destacado',
        'servicios',
        'disponibilidad',
      ].sort(),
    );
    expect(armarProfesional({ ...fila, destacado: true } as FilaPublicada, hijos).destacado).toBe(true);
  });

  it('PerfilProfesional: las del directorio más usuarioId, estadoFicha, contactosMes, contactosPorCanal y actualizadoEn', () => {
    const perfil = armarPerfil(fila, hijos, { telefono: 3, correo: 1, whatsapp: 1 });
    expect(Object.keys(perfil).sort()).toEqual(
      [
        'id',
        'usuarioId',
        'nombre',
        'foto',
        'titulo',
        'especialidad',
        'enfoques',
        'descripcion',
        'experienciaAnios',
        'municipioId',
        'municipioNombre',
        'departamentoNombre',
        'municipiosAtencion',
        'municipiosAtencionIds',
        'calificacion',
        'numCalificaciones',
        'tarifaConsulta',
        'telefono',
        'email',
        'verificado',
        'servicios',
        'disponibilidad',
        'estadoFicha',
        'contactosMes',
        'contactosPorCanal',
        'actualizadoEn',
      ].sort(),
    );
    expect(perfil).not.toHaveProperty('vistasMes');
    expect(perfil.contactosMes).toBe(5);
  });

  it('ProfesionalAdmin: la ficha completa más el estado de moderación', () => {
    expect(Object.keys(armarAdmin({ ...fila, contactosMes: 5 }, hijos)).sort()).toEqual(
      [
        'id',
        'usuarioId',
        'nombre',
        'foto',
        'titulo',
        'especialidad',
        'enfoques',
        'descripcion',
        'experienciaAnios',
        'municipioId',
        'municipioNombre',
        'departamentoNombre',
        'municipiosAtencion',
        'municipiosAtencionIds',
        'calificacion',
        'numCalificaciones',
        'tarifaConsulta',
        'telefono',
        'email',
        'verificado',
        'servicios',
        'disponibilidad',
        'estadoFicha',
        'fichaCompleta',
        'activo',
        'usuarioActivo',
        'visibleEnDirectorio',
        'verificadoEn',
        'contactosMes',
        'creadoEn',
        'actualizadoEn',
      ].sort(),
    );
  });

  it('Disponibilidad: 5 claves; días y modalidades en orden canónico aunque la base los tenga desordenados', () => {
    const d = armarProfesional(fila as FilaPublicada, hijos).disponibilidad;
    expect(Object.keys(d).sort()).toEqual(['dias', 'horaFin', 'horaInicio', 'modalidades', 'recibeConsultas']);
    expect(d.dias).toEqual(['lun', 'mar', 'vie']);
    expect(d.modalidades).toEqual(['visita', 'virtual']);
  });

  it('telefono y email viajan SIEMPRE, con null cuando no hay sesión (no se omiten las claves)', () => {
    const anonimo = armarProfesional({ ...(fila as FilaPublicada), telefono: null, email: null }, SIN_HIJOS);
    expect(anonimo).toHaveProperty('telefono', null);
    expect(anonimo).toHaveProperty('email', null);
    expect(JSON.parse(JSON.stringify(anonimo))).toHaveProperty('telefono', null);
  });

  it('foto viaja SIEMPRE (null si no tiene) en el directorio, el perfil propio y la vista de admin', () => {
    const sinFoto = { ...fila, foto: null };
    expect(armarProfesional({ ...sinFoto, destacado: false } as FilaPublicada, hijos)).toHaveProperty('foto', null);
    expect(armarPerfil(sinFoto, hijos, contactosVacios())).toHaveProperty('foto', null);
    expect(armarAdmin({ ...sinFoto, contactosMes: 0 }, hijos)).toHaveProperty('foto', null);
    expect(JSON.parse(JSON.stringify(armarProfesional(sinFoto as FilaPublicada, hijos)))).toHaveProperty('foto', null);
    expect(armarProfesional({ ...fila, destacado: false } as FilaPublicada, hijos).foto).toBe(
      'https://fotos.ejemplo.co/camila.jpg',
    );
  });

  it('una ficha vacía: especialidad null, arreglos vacíos y teléfono vacío en el perfil propio', () => {
    const perfil = armarPerfil(
      { ...fila, especialidad: null, telefono: null, enfoques: [], diasAtencion: [] },
      SIN_HIJOS,
      contactosVacios(),
    );
    expect(perfil).toMatchObject({
      especialidad: null,
      telefono: '',
      enfoques: [],
      servicios: [],
      municipiosAtencion: [],
      contactosMes: 0,
    });
    expect(perfil.disponibilidad.dias).toEqual([]);
  });
});
