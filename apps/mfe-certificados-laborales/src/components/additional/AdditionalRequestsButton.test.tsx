import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdditionalRequestsButton } from './AdditionalRequestsButton';
import { additionalApi } from './api';

vi.mock('./api', () => ({ additionalApi: { openCounts: vi.fn() } }));

const counts = vi.mocked(additionalApi.openCounts);
const tick = async (ms = 5000) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
};

beforeEach(() => {
  vi.useFakeTimers();
  counts.mockReset().mockResolvedValue({ pending: 0, in_review: 1 });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('incluye las solicitudes en revisión y actualiza el total sin abrir la bandeja', async () => {
  const onClick = vi.fn();
  render(<AdditionalRequestsButton onClick={onClick} />);
  await tick(0);
  const button = screen.getByRole('button', { name: /Certificados adicionales/ });
  expect(screen.getByText('1')).toBeTruthy();
  expect(button.title).toContain('0 pendientes y 1 en revisión');
  expect(button.dataset.pending).toBe('true');
  counts.mockResolvedValueOnce({ pending: 12, in_review: 1 });
  await tick();
  expect(screen.getByText('13')).toBeTruthy();
  counts.mockResolvedValueOnce({ pending: 0, in_review: 0 });
  await tick();
  expect(screen.getByText('0')).toBeTruthy();
  expect(button.dataset.pending).toBe('false');
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledOnce();
});

it('distingue los errores de un cero y recupera el conteo al volver a la pestaña', async () => {
  counts.mockRejectedValueOnce(new Error('Error temporal'));
  const view = render(<AdditionalRequestsButton onClick={vi.fn()} />);
  await tick(0);
  expect(screen.getByText('—')).toBeTruthy();
  await tick();
  counts.mockRejectedValueOnce(new Error('Error temporal'));
  await tick();
  expect(screen.getByText('1')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Último conteo');
  counts.mockResolvedValueOnce({ pending: 1, in_review: 1 });
  fireEvent(window, new Event('focus'));
  await tick(0);
  expect(screen.getByText('2')).toBeTruthy();
  expect(screen.getByRole('button').dataset.syncFailed).toBe('false');
  view.unmount();
  await tick();
  expect(counts).toHaveBeenCalledTimes(4);
});
