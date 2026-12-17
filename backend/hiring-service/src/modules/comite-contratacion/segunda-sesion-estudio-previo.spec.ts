import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { SegundaSesionService } from './segunda-sesion.service';
import { DocumentoPliegoDefinitivo } from '../../entities/documento-pliego-definitivo.entity';
import { Expediente } from '../../entities/expediente.entity';

/**
 * AJU-007 de QA (01/12): el pliego definitivo (5.6.1) reutiliza los documentos
 * del estudio previo o les carga una versión nueva enlazada al original, sin
 * tocar la 3.1 aprobada y conservando el historial.
 */
describe('Pliego definitivo · documentos del estudio previo (AJU-007)', () => {
  const acceso = { userId: 'u-1', userName: 'abogado.caso' } as never;
  const archivo = { filename: 'f.pdf', originalname: 'anexo-v2.pdf', mimetype: 'application/pdf', size: 10 };

  let filas: any[];
  let documentos: any[];
  let estadoActividad: string;
  let service: SegundaSesionService;

  beforeEach(() => {
    filas = [];
    documentos = [];
    estadoActividad = 'BORRADOR';

    const em = {
      getRepository: (entidad: unknown) => {
        if (entidad === DocumentoPliegoDefinitivo) {
          return {
            findOne: async ({ where }: any) =>
              filas.find((f) => f.procesoId === where.procesoId && f.codigo === where.codigo && !f.retiradoAt) ??
              null,
            find: async () => filas,
          };
        }
        if (entidad === Expediente) return { findOne: async () => ({ id: 'exp-1', estado: 'ABIERTO' }) };
        throw new Error('repositorio inesperado');
      },
      create: (_entidad: unknown, datos: any) => ({ ...datos }),
      save: async (objeto: any) => {
        if (objeto.documentoOrigenId && !filas.includes(objeto)) {
          objeto.id = `fila-${filas.length + 1}`;
          objeto.createdAt = new Date();
          objeto.retiradoAt = objeto.retiradoAt ?? null;
          filas.push(objeto);
        } else if (objeto.expedienteId) {
          objeto.id = `doc-${documentos.length + 1}`;
          documentos.push(objeto);
        }
        return objeto;
      },
    };

    const dataSource = { transaction: async (trabajo: any) => trabajo(em), manager: em };
    const participacion = { quienHace: async () => ({ responsable: null, puesto: null, motivo: null }) };
    const catalogo = {
      estado: async () => ({
        documentos: [
          {
            codigo: 'ANEXO_TECNICO',
            nombre: 'Anexo técnico',
            informativo: false,
            cargado: { documentoId: 'doc-31', nombre: 'anexo.pdf', descargaUrl: '/a', mimeType: null },
          },
          { codigo: 'SIN_CARGAR', nombre: 'Matriz de riesgos', informativo: false, cargado: null },
        ],
      }),
    };

    service = new SegundaSesionService(
      dataSource as never,
      participacion as never,
      {} as never,
      { registrarCondicion: () => undefined } as never,
      {} as never,
      catalogo as never,
      {} as never,
    );
    (service as any).actividad = async () => ({ id: 'act-561', estado: estadoActividad });
    jest.spyOn(service, 'estado').mockResolvedValue({} as never);
  });

  it('incorporar apunta al mismo documento de la 3.1, sin copiarlo', async () => {
    await service.incorporarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso);

    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      codigo: 'ANEXO_TECNICO',
      documentoOrigenId: 'doc-31',
      documentoId: 'doc-31',
      nuevaVersion: false,
      registradoPor: 'abogado.caso',
    });
    expect(documentos).toHaveLength(0);
  });

  it('no incorpora dos veces el mismo documento', async () => {
    await service.incorporarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso);
    await expect(service.incorporarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso)).rejects.toThrow(
      ConflictException,
    );
  });

  it('no incorpora lo que el estudio previo no tiene cargado', async () => {
    await expect(service.incorporarDelEstudioPrevio('p-1', 'SIN_CARGAR', acceso)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('la versión nueva exige decir qué cambió', async () => {
    await expect(
      service.versionDelEstudioPrevio('p-1', 'ANEXO_TECNICO', archivo, 'h', 'corto', acceso),
    ).rejects.toThrow(BadRequestException);
    expect(filas).toHaveLength(0);
  });

  it('la versión nueva queda enlazada al original y retira la anterior al historial', async () => {
    await service.incorporarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso);
    await service.versionDelEstudioPrevio(
      'p-1',
      'ANEXO_TECNICO',
      archivo,
      'h',
      'Ajuste de especificaciones por observaciones',
      acceso,
    );

    expect(documentos).toHaveLength(1);
    expect(documentos[0]).toMatchObject({ numeral: '5.6.1', archivoNombreOriginal: 'anexo-v2.pdf' });

    const [anterior, nueva] = filas;
    expect(anterior.retiradoAt).toBeInstanceOf(Date);
    expect(anterior.retiradoPor).toBe('abogado.caso');
    expect(nueva).toMatchObject({
      documentoOrigenId: 'doc-31',
      documentoId: documentos[0].id,
      nuevaVersion: true,
      observacion: 'Ajuste de especificaciones por observaciones',
      retiradoAt: null,
    });
  });

  it('quitar retira la fila sin borrarla', async () => {
    await service.incorporarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso);
    await service.quitarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso);

    expect(filas).toHaveLength(1);
    expect(filas[0].retiradoAt).toBeInstanceOf(Date);
    await expect(service.quitarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('con el pliego en revisión no se cambia nada', async () => {
    estadoActividad = 'EN_REVISION';
    await expect(service.incorporarDelEstudioPrevio('p-1', 'ANEXO_TECNICO', acceso)).rejects.toThrow(
      /retíralo de revisión/,
    );
    expect(filas).toHaveLength(0);
  });
});
