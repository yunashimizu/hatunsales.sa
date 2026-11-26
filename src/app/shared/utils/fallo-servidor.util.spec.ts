import { describirFallo } from './fallo-servidor.util';

describe('describirFallo', () => {
  it('404: la función no está en el servidor y no culpa al usuario', () => {
    const f = describirFallo(404, 'Cannot GET /bitacora', 'la actividad');
    expect(f.tipo).toBe('no-disponible');
    expect(f.detalle).toContain('la actividad');
    expect(f.detalle).not.toContain('Cannot GET');
    expect(f.reintentable).toBe(true);
  });

  it('403: sin permiso y sin «Reintentar»', () => {
    expect(describirFallo(403, 'x', 'el estado').reintentable).toBe(false);
  });

  it('otros: muestra el motivo, o uno propio si viene vacío', () => {
    expect(describirFallo(500, 'Error del servidor', 'el control').detalle).toBe('Error del servidor');
    expect(describirFallo(0, '  ', 'el control')).toEqual({
      tipo: 'fallo',
      titulo: 'No se pudo cargar el control',
      detalle: 'Revise la conexión e intente de nuevo.',
      reintentable: true,
    });
  });
});
