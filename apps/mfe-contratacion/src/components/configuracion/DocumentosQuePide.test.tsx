import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DocumentosQuePide } from './DocumentosQuePide';
import { contratacionService } from '../../services/contratacionService';
import { DocumentoRequeridoConfig } from '../../types';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const fila = (cambios: Partial<DocumentoRequeridoConfig> = {}): DocumentoRequeridoConfig => ({
  id: 'r-1',
  numeral: '3.1',
  codigo: 'MEMORANDO_SOLICITUD',
  nombre: 'Memorando de solicitud',
  descripcion: 'Firmado por el jefe del área.',
  obligatorio: true,
  informativo: false,
  modalidades: [],
  tipologias: [],
  orden: 10,
  activo: true,
  confirmado: true,
  notaFuente: null,
  plantillaCodigo: null,
  plantilla: null,
  ...cambios,
});

const modalidades = [
  { codigo: 'MINIMA_CUANTIA', nombre: 'Mínima Cuantía' },
  { codigo: 'CONTRATACION_DIRECTA', nombre: 'Contratación Directa' },
] as never;

/**
 * La lista de chequeo de una actividad, del lado de quien la configura
 * (EFDS-2066). Lo que se decide aquí es lo que el gestor verá en la actividad.
 */
describe('DocumentosQuePide', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(contratacionService, 'plantillas').mockResolvedValue([
      {
        id: 'p-1',
        codigo: 'BS-FO-047',
        nombre: 'Estudio previo',
        numeral: '3.1',
        version: '2',
        modalidades: [],
        archivoUrl: '/files/f.docx',
        activo: true,
      },
    ]);
    vi.spyOn(contratacionService, 'categoriasDocumento').mockResolvedValue([
      { id: 'cat-1', nombre: 'ANTECEDENTES', orden: 1, activa: true },
      { id: 'cat-2', nombre: 'VIEJA', orden: 9, activa: false },
    ]);
    vi.spyOn(contratacionService, 'catalogoActividades').mockResolvedValue([
      { etapa: 5, actividades: [{ numeral: '5.4', nombre: 'Aviso', etapa: 5 }] },
    ] as never);
    vi.spyOn(contratacionService, 'campos').mockResolvedValue([
      {
        id: 'c-1',
        numeral: '3.1',
        codigo: 'tipologia_contractual',
        etiqueta: 'Tipología',
        tipo: 'seleccion',
        obligatorio: true,
        orden: 1,
        activo: true,
        soloLectura: false,
        opciones: ['Suministro', 'Obra pública'],
      },
    ]);
  });

  it('muestra cada documento con su obligatoriedad, su plantilla y su alcance', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([
      fila({
        plantillaCodigo: 'BS-FO-047',
        plantilla: { id: 'p-1', codigo: 'BS-FO-047', nombre: 'Estudio previo', version: '2', tieneArchivo: true },
        modalidades: ['CONTRATACION_DIRECTA'],
      }),
      fila({ id: 'r-2', nombre: 'Anexo técnico', obligatorio: false, descripcion: null }),
    ]);
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    expect(await screen.findByText(/Memorando de solicitud/)).toBeInTheDocument();
    expect(screen.getByText('Obligatorio')).toBeInTheDocument();
    expect(screen.getByText('Opcional')).toBeInTheDocument();
    expect(screen.getByText(/Plantilla BS-FO-047 v2 · Contratación Directa/)).toBeInTheDocument();
  });

  it('pagina la lista y la filtra sin perder la página al quitar filtros (MEJ-001)', async () => {
    const muchas = Array.from({ length: 12 }, (_, i) =>
      fila({ id: `r-${i + 1}`, codigo: `DOC_${i + 1}`, nombre: `Documento ${i + 1}`, obligatorio: i !== 11 }),
    );
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue(muchas);
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    expect(await screen.findByText('Página 1 de 2')).toBeInTheDocument();
    expect(screen.queryByText('Documento 11')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByText('Documento 11')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Filtrar por condición'), 'OPCIONAL');
    expect(screen.getByText('Documento 12')).toBeInTheDocument();
    expect(screen.queryByText('Documento 1')).toBeNull();
    expect(screen.getByText(/1 de 12/)).toBeInTheDocument();
    // Con filtros no se reordena: el orden es el de la lista completa.
    expect(screen.getByTitle('Mover arriba')).toBeDisabled();
  });

  it('agrega un documento con plantilla, obligatoriedad y alcance', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([]);
    const crear = vi
      .spyOn(contratacionService, 'crearDocumentoRequerido')
      .mockResolvedValue(fila());
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    await userEvent.click(await screen.findByRole('button', { name: /Agregar documento/ }));
    await userEvent.type(screen.getByPlaceholderText(/Memorando de solicitud firmado/), 'Memorando');
    await userEvent.selectOptions(screen.getByLabelText('Plantilla'), 'BS-FO-047');
    await userEvent.click(screen.getByLabelText(/Puede cargarlo/));
    // Selectores con buscador en vez de casillas en fila (MEJ-002).
    await userEvent.click(screen.getByRole('button', { name: /Elegir modalidades/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mínima Cuantía' }));
    await userEvent.click(screen.getByRole('button', { name: /Elegir tipologías/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Suministro' }));
    // La categoría es la carpeta del .ZIP (168); las retiradas no se ofrecen.
    expect(screen.queryByRole('option', { name: /VIEJA/ })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'cat-1');
    // Vigencia (169): activarla pide los días antes de dejar guardar.
    await userEvent.click(screen.getByLabelText(/Controla vigencia/));
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Días de vigencia'), '30');
    await userEvent.selectOptions(screen.getByLabelText('Tipo de días'), 'HABILES');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        numeral: '3.1',
        nombre: 'Memorando',
        descripcion: null,
        plantillaCodigo: 'BS-FO-047',
        obligatorio: false,
        informativo: false,
        modalidades: ['MINIMA_CUANTIA'],
        tipologias: ['Suministro'],
        categoriaId: 'cat-1',
        controlaVigencia: true,
        vigenciaDias: 30,
        vigenciaTipoDias: 'HABILES',
      }),
    );
  });

  it('agrega un documento solo de consulta, que nunca es obligatorio', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([]);
    const crear = vi
      .spyOn(contratacionService, 'crearDocumentoRequerido')
      .mockResolvedValue(fila());
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    await userEvent.click(await screen.findByRole('button', { name: /Agregar documento/ }));
    await userEvent.type(screen.getByPlaceholderText(/Memorando de solicitud firmado/), 'Guía');
    await userEvent.click(screen.getByLabelText(/Solo de consulta/));
    // Sin el archivo que se va a ofrecer no hay nada que consultar.
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();

    await userEvent.selectOptions(screen.getByLabelText('Plantilla'), 'BS-FO-047');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith(
        expect.objectContaining({ plantillaCodigo: 'BS-FO-047', obligatorio: false, informativo: true }),
      ),
    );
  });

  it('marca en la lista los que son solo de consulta', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([
      fila({ informativo: true, obligatorio: false }),
    ]);
    render(<DocumentosQuePide numeral="5.1" modalidades={modalidades} />);

    expect(await screen.findByText('Solo consulta')).toBeInTheDocument();
  });

  it('dejar de pedir un documento lo desactiva, no lo borra', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([fila()]);
    const actualizar = vi
      .spyOn(contratacionService, 'actualizarDocumentoRequerido')
      .mockResolvedValue(fila({ activo: false }));
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    await userEvent.click(await screen.findByTitle('Quitar de la lista'));

    await waitFor(() => expect(actualizar).toHaveBeenCalledWith('r-1', { activo: false }));
  });

  it('copia el documento a otra actividad', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([fila()]);
    const copiar = vi
      .spyOn(contratacionService, 'copiarDocumentoRequerido')
      .mockResolvedValue(fila({ numeral: '5.4' }));
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    await userEvent.click(await screen.findByTitle('Pedirlo también en otra actividad'));
    await userEvent.selectOptions(screen.getByLabelText('Actividad a la que se copia'), '5.4');
    await userEvent.click(screen.getByRole('button', { name: 'Copiar' }));

    await waitFor(() => expect(copiar).toHaveBeenCalledWith('r-1', '5.4'));
  });
  /*
   * El envío de la 3.1 pide solo lo que dice esta lista: sin obligatorios, el
   * estudio previo se radicaría sin soporte, y aquí es donde se corrige.
   */
  it('avisa cuando la 3.1 se quedó sin ningún documento obligatorio', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([
      fila({ obligatorio: false }),
      fila({ id: 'r-2', activo: false }),
    ]);
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    expect(
      await screen.findByText('El estudio previo se radicaría sin ningún documento obligatorio'),
    ).toBeInTheDocument();
  });

  it('nombra las modalidades que se quedaron sin obligatorio', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([
      fila({ modalidades: ['CONTRATACION_DIRECTA'] }),
    ]);
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    expect(await screen.findByText(/Sin obligatorios: Mínima Cuantía\./)).toBeInTheDocument();
  });

  it('no avisa si cada modalidad tiene al menos un obligatorio', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([fila()]);
    render(<DocumentosQuePide numeral="3.1" modalidades={modalidades} />);

    await screen.findByText(/Memorando de solicitud/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('en otras actividades no avisa: no pedir documentos es lo normal', async () => {
    vi.spyOn(contratacionService, 'documentosRequeridos').mockResolvedValue([]);
    render(<DocumentosQuePide numeral="5.4" modalidades={modalidades} />);

    await screen.findByText('Esta actividad todavía no pide documentos');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
