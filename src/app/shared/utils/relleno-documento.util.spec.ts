import {
  datosDesdeReceptor,
  decidirRelleno,
  listarCampos,
  planTieneCambios,
  situacionRuc,
  todoElPlan,
} from './relleno-documento.util';

const DATOS = { nombre: 'FERRETERIA EL SUR S.A.C.', direccion: 'AV. LOS MAESTROS 123 - LIMA', telefono: '987654321' };

describe('datosDesdeReceptor', () => {
  it('toma nombre, dirección, estado, condición y limpia espacios', () => {
    const datos = datosDesdeReceptor({
      denominacion: '  FERRETERIA EL SUR S.A.C. ',
      direccion: ' AV. LOS MAESTROS 123 ',
      estado: 'ACTIVO',
      condicion: 'HABIDO',
      nombre_comercial: 'EL SUR',
    });
    expect(datos).toEqual({
      nombre: 'FERRETERIA EL SUR S.A.C.',
      direccion: 'AV. LOS MAESTROS 123',
      ubigeo: '',
      estado: 'ACTIVO',
      condicion: 'HABIDO',
      telefono: '',
      nombreComercial: 'EL SUR',
    });
  });

  it('de varios teléfonos se queda con el primero', () => {
    expect(datosDesdeReceptor({ telefono: '01 234 5678, 987654321' }).telefono).toBe('01 234 5678');
    expect(datosDesdeReceptor({ telefono: ' , 987654321' }).telefono).toBe('987654321');
    expect(datosDesdeReceptor({ telefono: '987654321' }).telefono).toBe('987654321');
  });

  it('con null, undefined o campos nulos devuelve todo vacío sin lanzar', () => {
    const vacio = datosDesdeReceptor(null);
    expect(vacio).toEqual({ nombre: '', direccion: '', ubigeo: '', estado: '', condicion: '', telefono: '', nombreComercial: '' });
    expect(datosDesdeReceptor(undefined)).toEqual(vacio);
    expect(datosDesdeReceptor({ denominacion: null, direccion: null, telefono: null })).toEqual(vacio);
  });
});

describe('decidirRelleno · nunca pisa lo que el usuario escribió', () => {
  const CAMPOS = ['nombre', 'direccion', 'telefono'] as const;

  it('formulario vacío: se rellena todo', () => {
    const plan = decidirRelleno({ nombre: '', direccion: '', telefono: '' }, DATOS, CAMPOS);
    expect(plan.rellenar).toEqual(DATOS);
    expect(plan.pendientes).toEqual({});
  });

  it('un campo que el usuario ya llenó con otra cosa NO se pisa: queda pendiente', () => {
    const plan = decidirRelleno({ nombre: 'Mi proveedor de siempre', direccion: '', telefono: '' }, DATOS, CAMPOS);
    expect(plan.rellenar).toEqual({ direccion: DATOS.direccion, telefono: DATOS.telefono });
    expect(plan.pendientes).toEqual({ nombre: DATOS.nombre });
    expect(plan.rellenar.nombre).toBeUndefined();
  });

  it('todos escritos a mano: no se rellena nada y todo queda pendiente', () => {
    const plan = decidirRelleno({ nombre: 'A', direccion: 'B', telefono: 'C' }, DATOS, CAMPOS);
    expect(plan.rellenar).toEqual({});
    expect(plan.pendientes).toEqual(DATOS);
  });

  it('lo que ya es igual (sin importar mayúsculas, tildes ni espacios) no se toca ni queda pendiente', () => {
    const plan = decidirRelleno(
      { nombre: 'ferreteria   el sur s.a.c.', direccion: 'av. los maéstros 123 - lima', telefono: '987654321' },
      DATOS,
      CAMPOS,
    );
    expect(plan.rellenar).toEqual({});
    expect(plan.pendientes).toEqual({});
  });

  it('un campo con solo espacios cuenta como vacío', () => {
    const plan = decidirRelleno({ nombre: '   ' }, DATOS, ['nombre']);
    expect(plan.rellenar).toEqual({ nombre: DATOS.nombre });
  });

  it('un dato vacío en la consulta jamás borra ni propone nada', () => {
    const plan = decidirRelleno({ nombre: 'Algo', direccion: 'Mi dirección', telefono: '' }, { nombre: '', direccion: '  ', telefono: '' }, CAMPOS);
    expect(plan.rellenar).toEqual({});
    expect(plan.pendientes).toEqual({});
  });

  it('solo mira los campos que la pantalla tiene', () => {
    const plan = decidirRelleno({}, DATOS, ['nombre', 'direccion']);
    expect(Object.keys(plan.rellenar).sort()).toEqual(['direccion', 'nombre']);
    expect(plan.rellenar.telefono).toBeUndefined();
    expect(decidirRelleno({}, DATOS, [])).toEqual({ rellenar: {}, pendientes: {} });
  });

  it('actual nulo o indefinido se trata como todo vacío', () => {
    expect(decidirRelleno(null, DATOS, ['nombre']).rellenar).toEqual({ nombre: DATOS.nombre });
    expect(decidirRelleno(undefined, DATOS, ['nombre']).rellenar).toEqual({ nombre: DATOS.nombre });
  });

  it('no modifica los objetos que recibe', () => {
    const actual = { nombre: 'A' };
    const datos = { ...DATOS };
    decidirRelleno(actual, datos, ['nombre', 'direccion']);
    expect(actual).toEqual({ nombre: 'A' });
    expect(datos).toEqual(DATOS);
  });
});

describe('planTieneCambios, todoElPlan y listarCampos', () => {
  it('el botón «Usar datos de SUNAT» solo hace falta si hay algo que rellenar o proponer', () => {
    expect(planTieneCambios({ rellenar: {}, pendientes: {} })).toBe(false);
    expect(planTieneCambios({ rellenar: { nombre: 'X' }, pendientes: {} })).toBe(true);
    expect(planTieneCambios({ rellenar: {}, pendientes: { nombre: 'X' } })).toBe(true);
  });

  it('«Usar datos de SUNAT» aplica lo vacío y también lo ya escrito (decisión explícita del usuario)', () => {
    const plan = decidirRelleno({ nombre: 'A' }, DATOS, ['nombre', 'direccion']);
    expect(todoElPlan(plan)).toEqual({ nombre: DATOS.nombre, direccion: DATOS.direccion });
  });

  it('nombra los campos en español', () => {
    expect(listarCampos({})).toBe('');
    expect(listarCampos({ nombre: 'x' })).toBe('nombre');
    expect(listarCampos({ nombre: 'x', direccion: 'y' })).toBe('nombre y dirección');
    expect(listarCampos({ nombre: 'x', direccion: 'y', telefono: 'z' })).toBe('nombre, dirección y teléfono');
  });
});

describe('situacionRuc', () => {
  it('ACTIVO y HABIDO: insignias de éxito y ningún aviso', () => {
    const s = situacionRuc('ACTIVO', 'HABIDO');
    expect(s).toMatchObject({ estado: 'ACTIVO', condicion: 'HABIDO', claseEstado: 'adm-insignia--exito', claseCondicion: 'adm-insignia--exito', noHabido: false, aviso: '' });
  });

  it('NO HABIDO: insignia de peligro y aviso por el crédito fiscal', () => {
    const s = situacionRuc('ACTIVO', 'NO HABIDO');
    expect(s.noHabido).toBe(true);
    expect(s.claseCondicion).toBe('adm-insignia--peligro');
    expect(s.aviso).toContain('NO HABIDO');
    expect(s.aviso).toContain('crédito fiscal');
  });

  it('detecta NO HABIDO aunque venga en minúsculas o con espacios', () => {
    expect(situacionRuc(' activo ', ' no habido ').noHabido).toBe(true);
    expect(situacionRuc(' activo ', ' no habido ').estado).toBe('ACTIVO');
  });

  it('BAJA y suspensión se avisan; el estado de baja va en peligro y la suspensión en aviso', () => {
    const baja = situacionRuc('BAJA DE OFICIO', 'HABIDO');
    expect(baja.claseEstado).toBe('adm-insignia--peligro');
    expect(baja.aviso).toContain('BAJA DE OFICIO');
    const suspension = situacionRuc('SUSPENSION TEMPORAL', 'HABIDO');
    expect(suspension.claseEstado).toBe('adm-insignia--aviso');
    expect(suspension.aviso).toContain('SUSPENSION TEMPORAL');
  });

  it('sin estado ni condición no muestra insignias ni avisos', () => {
    expect(situacionRuc('', '')).toMatchObject({ claseEstado: '', claseCondicion: '', noHabido: false, aviso: '' });
    expect(situacionRuc(null, undefined)).toMatchObject({ claseEstado: '', claseCondicion: '', aviso: '' });
  });

  it('una condición distinta (PENDIENTE) va neutra y sin aviso', () => {
    const s = situacionRuc('ACTIVO', 'PENDIENTE');
    expect(s.claseCondicion).toBe('adm-insignia--neutra');
    expect(s.aviso).toBe('');
  });
});
