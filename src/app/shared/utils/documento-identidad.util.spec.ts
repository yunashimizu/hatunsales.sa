import {
  ESPERA_CONSULTA_DNI_MS,
  ESPERA_CONSULTA_MS,
  esperaConsultaMs,
  evaluarDocumento,
  rucPermitidoAlGuardar,
  soloDigitos,
  tipoDocumento,
  validarDni,
  validarRuc,
} from './documento-identidad.util';

/**
 * Estos casos están copiados TAL CUAL en el spec del servidor
 * (hatunsales/src/sunat/nucleo/documentos-identidad.spec.ts): el navegador y el servidor
 * tienen que decir lo mismo de cada número. Si agrega uno aquí, agréguelo allá.
 */
const RUC_VALIDOS: Array<string> = [
  '20131312955', // SUNAT
  '20100047218',
  '20100070970',
  '10123456781', // persona natural
  '20123456786',
  '15000000016',
  '16000000012',
  '17000000019',
  '20000000010', // 11 − (suma % 11) = 10 → dígito 0
  '20000000061', // 11 − (suma % 11) = 11 → dígito 1
  ' 20131312955 ', // el servidor recorta los espacios de los extremos
];

const RUC_INVALIDOS: Array<string | null | undefined> = [
  '20131312954', // dígito verificador cambiado
  '20123456789',
  '10101010101',
  '30123456786', // prefijo 30: no es de contribuyente
  '11123456781', // prefijo 11
  '12345678901', // prefijo 12
  '2013131295', // 10 dígitos
  '201313129550', // 12 dígitos
  '2013131295a',
  '20 131312955', // espacio en medio
  '20-131312955',
  '',
  '   ',
  null,
  undefined,
];

const DNI_VALIDOS: Array<string> = ['12345678', '00000000', '71739060', ' 12345678 '];
const DNI_INVALIDOS: Array<string | null | undefined> = ['1234567', '123456789', '1234567a', '1234 5678', '', null, undefined];

describe('validarRuc (igual que esRucValido del servidor)', () => {
  it.each(RUC_VALIDOS)('«%s» es válido', (ruc) => {
    expect(validarRuc(ruc)).toBe(true);
  });

  it.each(RUC_INVALIDOS)('«%s» no es válido', (ruc) => {
    expect(validarRuc(ruc)).toBe(false);
  });
});

describe('validarDni (igual que esDniValido del servidor)', () => {
  it.each(DNI_VALIDOS)('«%s» es válido', (dni) => {
    expect(validarDni(dni)).toBe(true);
  });

  it.each(DNI_INVALIDOS)('«%s» no es válido', (dni) => {
    expect(validarDni(dni)).toBe(false);
  });
});

describe('soloDigitos y tipoDocumento', () => {
  it('quita todo lo que no sea dígito', () => {
    expect(soloDigitos(' 20-131 312.955 ')).toBe('20131312955');
    expect(soloDigitos(null)).toBe('');
    expect(soloDigitos(undefined)).toBe('');
  });

  it('detecta el tipo por el largo: 8 → dni, 11 → ruc, otro → null', () => {
    expect(tipoDocumento('12345678')).toBe('dni');
    expect(tipoDocumento('20131312955')).toBe('ruc');
    expect(tipoDocumento('1234567')).toBeNull();
    expect(tipoDocumento('123456789')).toBeNull();
    expect(tipoDocumento('1234567890')).toBeNull();
    expect(tipoDocumento('')).toBeNull();
    expect(tipoDocumento(null)).toBeNull();
  });

  it('el tipo no depende de que el dígito verificador esté bien', () => {
    expect(tipoDocumento('20131312954')).toBe('ruc');
  });
});

describe('evaluarDocumento', () => {
  it('sin dígitos está vacío y no dice nada', () => {
    expect(evaluarDocumento('')).toEqual({ digitos: '', tipo: null, estado: 'vacio', mensaje: '' });
    expect(evaluarDocumento(null).estado).toBe('vacio');
    expect(evaluarDocumento('abc').estado).toBe('vacio');
  });

  it('mientras se escribe es «incompleto» y no muestra error', () => {
    for (const texto of ['2', '2013', '1234567', '123456789', '1234567890']) {
      const r = evaluarDocumento(texto);
      expect(r.estado).toBe('incompleto');
      expect(r.mensaje).toBe('');
    }
  });

  it('8 dígitos son un DNI válido cuando el campo acepta personas', () => {
    const r = evaluarDocumento('71739060');
    expect(r).toMatchObject({ tipo: 'dni', estado: 'valido', mensaje: '' });
  });

  it('11 dígitos con el dígito verificador bien son un RUC válido', () => {
    expect(evaluarDocumento('20131312955')).toMatchObject({ tipo: 'ruc', estado: 'valido', mensaje: '' });
    expect(evaluarDocumento('20-131312955', 'ruc')).toMatchObject({ tipo: 'ruc', estado: 'valido' });
  });

  it('11 dígitos con el dígito verificador mal son inválidos y lo dicen', () => {
    const r = evaluarDocumento('20131312954');
    expect(r.estado).toBe('invalido');
    expect(r.tipo).toBe('ruc');
    expect(r.mensaje).toContain('RUC no válido');
  });

  it('11 dígitos con prefijo que no es de contribuyente son inválidos', () => {
    expect(evaluarDocumento('30123456786').estado).toBe('invalido');
  });

  it('en un campo solo-RUC, 8 dígitos no son un DNI: siguen incompletos', () => {
    const r = evaluarDocumento('71739060', 'ruc');
    expect(r.estado).toBe('incompleto');
    expect(r.mensaje).toBe('');
  });
});

describe('esperaConsultaMs', () => {
  it('con 8 dígitos en un campo de DNI y RUC espera más (puede ser un RUC a medio escribir)', () => {
    expect(ESPERA_CONSULTA_DNI_MS).toBe(700);
    expect(esperaConsultaMs('20123456')).toBe(700);
    expect(esperaConsultaMs('2012 3456')).toBe(700); // escrito por grupos
    expect(esperaConsultaMs('20123456', 'dni-ruc')).toBe(700);
  });

  it('con 11 dígitos espera lo normal', () => {
    expect(ESPERA_CONSULTA_MS).toBe(280);
    expect(esperaConsultaMs('20131312955')).toBe(280);
    expect(esperaConsultaMs('2013 1312 955', 'dni-ruc')).toBe(280);
  });

  it('en un campo solo-RUC siempre espera lo normal', () => {
    expect(esperaConsultaMs('20123456', 'ruc')).toBe(280);
    expect(esperaConsultaMs('20131312955', 'ruc')).toBe(280);
  });

  it('con cualquier otro largo (o nada) espera lo normal', () => {
    for (const texto of ['', '2', '2012345', '201234567', '2012345678', null, undefined]) {
      expect(esperaConsultaMs(texto)).toBe(280);
    }
  });
});

describe('rucPermitidoAlGuardar (igual que la regla del servidor)', () => {
  const MALO = '20131312954';
  const OTRO_MALO = '20131312953';
  const BUENO = '20131312955';

  it('vacío siempre se puede guardar, al crear y al editar', () => {
    for (const ruc of ['', '   ', null, undefined]) {
      expect(rucPermitidoAlGuardar(ruc)).toBe(true);
      expect(rucPermitidoAlGuardar(ruc, MALO)).toBe(true);
    }
  });

  it('un RUC válido siempre se puede guardar', () => {
    expect(rucPermitidoAlGuardar(BUENO)).toBe(true);
    expect(rucPermitidoAlGuardar(BUENO, MALO)).toBe(true);
  });

  it('al crear, un RUC inválido no se puede guardar', () => {
    expect(rucPermitidoAlGuardar(MALO)).toBe(false);
    expect(rucPermitidoAlGuardar(MALO, undefined)).toBe(false);
    expect(rucPermitidoAlGuardar(MALO, null)).toBe(false);
  });

  it('al editar, un RUC inválido sin cambios sí se puede guardar', () => {
    expect(rucPermitidoAlGuardar(MALO, MALO)).toBe(true);
    expect(rucPermitidoAlGuardar(` ${MALO} `, MALO)).toBe(true);
  });

  it('al editar, cambiarlo a otro RUC inválido (o a uno inválido desde ninguno) no se puede', () => {
    expect(rucPermitidoAlGuardar(MALO, OTRO_MALO)).toBe(false);
    expect(rucPermitidoAlGuardar(MALO, BUENO)).toBe(false);
    expect(rucPermitidoAlGuardar(MALO, '')).toBe(false);
  });
});
