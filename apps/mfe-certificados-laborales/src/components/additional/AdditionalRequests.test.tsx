import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdditionalRequests } from './AdditionalRequests';
import { additionalApi, type RequestDetail, type RequestSummary } from './api';

vi.mock('../../../services/api/apiClient', () => ({ apiClient: {} }));
vi.mock('./AdditionalEditor', () => ({
  AdditionalEditor: ({ onBack }: { onBack: () => void }) => <button onClick={onBack}>Volver</button>,
}));

function results(total: number, page: number) {
  const offset = (page - 1) * 10;
  const items = Array.from(
    { length: Math.min(10, total - offset) },
    (_, i): RequestSummary => ({
      id: String(offset + i + 1),
      request_number: 'AD-' + (offset + i + 1),
      subject: 'Certificado ' + (offset + i + 1),
      kind: 'CERTIFICATE',
      applicant: { document: '123', documentType: 'CC', email: 'test@example.test', name: 'Persona' },
      status: 'IN_REVIEW',
      delivery: null,
      version: 1,
      created_at: '2026-01-01',
      updated_at: '2026-01-01',
    }),
  );
  return { items, total, pageSize: 10 };
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
let total: number;
beforeEach(() => {
  total = 21;
  vi.spyOn(additionalApi, 'list').mockImplementation(async (_, page) => results(total, page));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('recorre páginas de 10, muestra el rango y limita los controles en ambos extremos', async () => {
  render(<AdditionalRequests onDashboard={vi.fn()} />);
  await screen.findByText('Certificado 10');
  expect(screen.getAllByRole('listitem')).toHaveLength(10);
  expect(button('Anterior').disabled).toBe(true);
  expect(button('Primera página').disabled).toBe(true);
  fireEvent.click(button('Siguiente'));
  await screen.findByText('Certificado 11');
  expect(screen.getByRole('status').textContent).toBe('11–20 de 21 solicitudes');
  fireEvent.click(button('Última página'));
  await screen.findByText('Certificado 21');
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.getByRole('status').textContent).toBe('21 de 21 solicitudes');
  expect(button('Siguiente').disabled).toBe(true);
  expect(button('Última página').disabled).toBe(true);
  fireEvent.click(button('Anterior'));
  await screen.findByText('Certificado 20');
  fireEvent.click(button('Primera página'));
  await screen.findByText('Certificado 1');
});

it('reinicia al filtrar y evita páginas sobrantes con 10 o cero coincidencias', async () => {
  render(<AdditionalRequests onDashboard={vi.fn()} />);
  await screen.findByText('Certificado 1');
  fireEvent.click(button('Siguiente'));
  await screen.findByText('Certificado 11');
  total = 10;
  fireEvent.change(screen.getByLabelText('Estado de la solicitud'), { target: { value: 'IN_REVIEW' } });
  await screen.findByText('10 solicitudes');
  expect(additionalApi.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: '', status: 'IN_REVIEW' }),
    1,
  );
  expect(screen.queryByRole('navigation')).toBeNull();
  total = 0;
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  demo ' } });
  await screen.findByText('0 solicitudes');
  expect(additionalApi.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: 'demo', status: 'IN_REVIEW' }),
    1,
  );
  expect(screen.queryByRole('listitem')).toBeNull();
});

it('conserva la página al volver y retrocede si la última solicitud sale del filtro', async () => {
  vi.spyOn(additionalApi, 'get').mockResolvedValue({} as RequestDetail);
  render(<AdditionalRequests onDashboard={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Estado de la solicitud'), { target: { value: 'IN_REVIEW' } });
  await screen.findByText('Certificado 1');
  fireEvent.click(button('Última página'));
  await screen.findByText('Certificado 21');
  fireEvent.click(button('Gestionar'));
  await screen.findByText('Volver');
  total = 20;
  fireEvent.click(button('Volver'));
  await screen.findByText('Certificado 20');
  expect(additionalApi.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: '', status: 'IN_REVIEW' }),
    2,
  );
  expect(screen.getByText('2 / 2')).toBeTruthy();
});

it('ignora la respuesta de una página anterior si cambian los filtros durante la carga', async () => {
  let finish!: (value: ReturnType<typeof results>) => void;
  vi.mocked(additionalApi.list).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  render(<AdditionalRequests onDashboard={vi.fn()} />);
  await waitFor(() => expect(additionalApi.list).toHaveBeenCalledOnce());
  total = 1;
  fireEvent.change(screen.getByLabelText('Estado de la solicitud'), { target: { value: 'IN_REVIEW' } });
  await screen.findByText('1 solicitud');
  await act(async () => finish(results(21, 1)));
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

it('combina fechas y orden, reinicia la página y permite limpiar todos los filtros', async () => {
  render(<AdditionalRequests onDashboard={vi.fn()} />);
  await screen.findByText('Certificado 1');
  fireEvent.click(button('Última página'));
  await screen.findByText('Certificado 21');
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-24' } });
  await screen.findByText('Certificado 1');
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-23' } });
  expect(screen.getByRole('alert').textContent).toContain('posterior');
  expect(screen.queryByRole('list')).toBeNull();
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-24' } });
  fireEvent.change(screen.getByLabelText('Fecha de solicitud'), { target: { value: 'asc' } });
  await screen.findByText('Certificado 1');
  fireEvent.click(button('Siguiente'));
  await screen.findByText('Certificado 11');
  expect(additionalApi.list).toHaveBeenLastCalledWith(
    {
      search: '',
      status: '',
      from: '2026-12-24',
      to: '2026-12-24',
      order: 'asc',
    },
    2,
  );
  fireEvent.click(button('Limpiar filtros'));
  await screen.findByText('Certificado 1');
  expect(additionalApi.list).toHaveBeenLastCalledWith(
    {
      search: '',
      status: '',
      from: '',
      to: '',
      order: 'desc',
    },
    1,
  );
});
