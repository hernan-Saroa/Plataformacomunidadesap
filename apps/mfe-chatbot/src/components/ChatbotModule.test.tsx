import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChatbotModule } from './ChatbotModule';
import { defaultMessages, messageGroups } from './chatbotMessages';
import { chatbotProcesses } from './chatbotProcesses';
import { getTransientChat } from '../state/transientChat';

let fetchMock: ReturnType<typeof vi.fn>;
const component = (props = {}) => <ChatbotModule apiBaseUrl="/services" {...props} />;
const input = () => screen.getByRole('textbox', { name: 'Mensaje para el asistente' }) as HTMLInputElement;
function send(text = 'Mi pregunta') { fireEvent.change(input(), { target: { value: text } });fireEvent.click(screen.getByRole('button', { name: 'Enviar' })); }
beforeEach(() => {
  getTransientChat('/services').reset();getTransientChat('/other').reset();
  fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ respuesta: 'Respuesta del servicio' }) });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup();vi.unstubAllGlobals();vi.restoreAllMocks(); });

it.each(['authenticated', 'public'] as const)('abre en modo %s sin pedir historial, permisos ni autenticación', async mode => {
  render(component({mode,userId:'alice',initialConversationId:'old-conversation',onLogin:vi.fn()}));
  expect(screen.getByRole('heading', { name: /Hola.*asistente virtual de la ESAP/ })).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Historial'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Iniciar sesión'})).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  send();
  await screen.findByText(/Respuesta del servicio/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toMatch(/\/public\/consultas$/);
  expect(fetchMock.mock.calls[0][1]).toMatchObject({credentials:'omit',cache:'no-store',body:JSON.stringify({contenido:'Mi pregunta'})});
});

it('conserva la conversación y el borrador al iniciar sesión, cambiar de cuenta y cambiar de vista', async () => {
  const view=render(component({mode:'public',isWidget:true}));
  send();await screen.findByText(/Respuesta del servicio/);
  fireEvent.change(input(),{target:{value:'Borrador conservado'}});
  for(const props of [{mode:'authenticated',userId:'alice'},{mode:'authenticated',userId:'bob',isWidget:false},{mode:'public',isWidget:true}]){
    view.rerender(component(props));
    expect(input().value).toBe('Borrador conservado');
    expect(screen.getByText(/Respuesta del servicio/)).toBeTruthy();
  }
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('comparte mensajes y borrador entre el módulo completo y el widget', async () => {
  render(<><div data-testid="widget">{component({isWidget:true})}</div><div data-testid="full">{component()}</div></>);
  const widget=within(screen.getByTestId('widget')),full=within(screen.getByTestId('full'));
  const widgetInput=widget.getByRole('textbox') as HTMLInputElement;
  fireEvent.change(widgetInput,{target:{value:'Consulta compartida'}});
  expect((full.getByRole('textbox') as HTMLInputElement).value).toBe('Consulta compartida');
  fireEvent.click(widget.getByRole('button',{name:'Enviar'}));
  await full.findByText(/Respuesta del servicio/);
  expect(widget.getByText(/Respuesta del servicio/)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('conserva mensajes en memoria al desmontar una vista y abrir otra', async () => {
  const view=render(component());send();await screen.findByText(/Respuesta del servicio/);
  fireEvent.change(input(),{target:{value:'Pendiente'}});
  view.unmount();render(component({isWidget:true,userId:'alice'}));
  expect(screen.getByText(/Respuesta del servicio/)).toBeTruthy();expect(input().value).toBe('Pendiente');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('completa una consulta mientras la vista está cerrada y recupera el resultado al volver', async () => {
  let finish!:(value:unknown)=>void;
  fetchMock.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
  const view=render(component());send();view.unmount();
  await act(async()=>finish({ok:true,json:async()=>({respuesta:'Resultado al volver'})}));
  render(component());expect(screen.getByText(/Resultado al volver/)).toBeTruthy();
});

it('una nueva carga del módulo en otro documento comienza sin mensajes, borrador ni filtro', async () => {
  const session = getTransientChat('/services');
  session.setProcessFilter('viaticos');
  session.setDraft('Pregunta anterior');
  await session.send();
  vi.resetModules();
  const fresh = await import('../state/transientChat');
  expect(fresh.getTransientChat('/services').getSnapshot()).toMatchObject({
    messages: [], draft: '', busy: false, error: '', processFilter: '',
  });
});

it('no guarda la conversación en localStorage o sessionStorage', async () => {
  const storage=vi.spyOn(Storage.prototype,'setItem');
  render(component());send();await screen.findByText(/Respuesta del servicio/);
  expect(storage).not.toHaveBeenCalled();
});

it('nueva conversación limpia las vistas compartidas y enfoca la entrada', async () => {
  render(component());send();await screen.findByText(/Respuesta del servicio/);
  fireEvent.click(screen.getByRole('button',{name:'Nueva conversación'}));
  expect(screen.queryByText(/Respuesta del servicio/)).toBeNull();
  expect(input().value).toBe('');expect(document.activeElement).toBe(input());
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('las sugerencias llenan el campo y no envían consultas automáticamente', () => {
  render(component({isWidget:true}));
  fireEvent.click(screen.getByRole('button',{name:'Gestión Financiera'}));
  fireEvent.click(screen.getByRole('button',{name:/legalizo viáticos/}));
  expect(input().value).toContain('legalizo viáticos');expect(document.activeElement).toBe(input());
  expect(fetchMock).not.toHaveBeenCalled();
});

it('muestra el saludo, los menús y las guías publicados y conserva las preguntas de cada proceso', async () => {
  render(component({ isWidget: true, canEditMessages: true, messages: {
    saludo: 'Bienvenido a la ESAP', tituloMenu: 'Servicios ESAP', guiaInicio: 'Elige un servicio.',
    'proceso.financiera': 'Finanzas', guiaPreguntas: 'Selecciona una pregunta.', placeholderConsulta: 'Cuéntanos tu duda',
  } }));
  expect(screen.queryByRole('button', { name: 'Editar mensajes' })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Bienvenido a la ESAP' })).toBeTruthy();
  expect(screen.getByRole('navigation', { name: 'Servicios ESAP' })).toBeTruthy();
  expect(screen.getByText('Elige un servicio.')).toBeTruthy();
  const guide = screen.getByText('Cuéntanos tu duda');
  expect(input().getAttribute('aria-describedby')).toBe(guide.id);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'finanzas' } });
  fireEvent.click(screen.getByRole('button', { name: 'Finanzas' }));
  expect(screen.getByRole('heading', { name: 'Finanzas' })).toBeTruthy();
  expect(screen.getByText('Selecciona una pregunta.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /legalizo viáticos/ }));
  expect(input().value).toContain('legalizo viáticos');

  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ respuesta: 'Hasta pronto https://example.invalid', tipo: 'despedida' }) });
  send('Hasta luego');
  expect(await screen.findByText(/Hasta pronto https:/)).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
});

it.each(['Recetas de cocina', 'asdf xyz', 'Gestión del Talento Humano', '…?!'])('avisa al elegir el rótulo %s sin mostrar preguntas de otro tema', label => {
  const view = render(component({ isWidget: true, messages: { 'proceso.financiera': label } }));
  fireEvent.change(input(), { target: { value: 'Consulta pendiente' } });
  const option = { name: label, description: 'Gestión Financiera' };
  const button = screen.getByRole('button', option);
  const officialName = within(button).getByText('Gestión Financiera');
  expect(button.getAttribute('aria-describedby')).toBe(officialName.id);
  fireEvent.click(button);
  const heading = screen.getByRole('heading', { name: label });
  const warning = screen.getByText(/No hay información asociada a esta opción/);
  expect(heading.getAttribute('aria-describedby')).toBe(warning.id);
  expect(document.activeElement).toBe(heading);
  expect(screen.queryByRole('list', { name: 'Preguntas frecuentes' })).toBeNull();
  expect(input().value).toBe('Consulta pendiente');
  fireEvent.click(screen.getByRole('button', { name: 'Volver al menú' }));
  const reopenedButton = screen.getByRole('button', option);
  expect(document.activeElement).toBe(reopenedButton);
  fireEvent.click(reopenedButton);
  view.rerender(component({ isWidget: true, messages: { 'proceso.financiera': 'Seguimiento a la ejecución del gasto' } }));
  expect(screen.getByRole('heading', { name: 'Seguimiento a la ejecución del gasto' })).toBeTruthy();
  expect(screen.queryByText(/No hay información asociada a esta opción/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /legalizo viáticos/ }));
  expect(input().value).toContain('legalizo viáticos');
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([
  ['PAC', 'financiera'],
  ['Consulta de pagos y obligaciones', 'financiera'],
  ['Gestión financiera / 2027', 'financiera'],
  ['Recetas de cocina para un taller de formación', 'formacion'],
])('permite personalizar el nombre con %s', (label, processId) => {
  render(component({ messages: { [`proceso.${processId}`]: label } }));
  fireEvent.click(screen.getByRole('button', { name: label }));
  expect(screen.getByRole('heading', { name: label })).toBeTruthy();
  expect(screen.getByRole('list', { name: 'Preguntas frecuentes' })).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('refleja al actualizar los textos de longitud máxima, conserva el borrador y muestra completa la despedida', async () => {
  const published = Object.fromEntries(messageGroups.flatMap(group => group.fields).map(({ key, max }, index) => [
    key, `${index}`.padEnd(max - 1, 'W') + 'Z',
  ]));
  published.guiaInicio = 'I'.repeat(149) + '\n' + 'J'.repeat(150);
  published.despedida = 'D'.repeat(149) + '\n' + 'E'.repeat(150);
  const view = render(component({ isWidget: true }));
  const composer = input();
  fireEvent.change(composer, { target: { value: 'Consulta pendiente' } });
  view.rerender(component({ isWidget: true, messages: published }));
  expect(screen.getByRole('heading', { name: published.saludo })).toBeTruthy();
  expect(view.container.querySelector('.esap-chatbot-guide__description')?.textContent).toBe(published.guiaInicio);
  const menu = within(screen.getByRole('navigation', { name: published.tituloMenu }));
  for (const { id } of chatbotProcesses) expect(menu.getByRole('button', { name: published[`proceso.${id}`] })).toBeTruthy();
  const guide = screen.getByText(published.placeholderConsulta);
  expect(input().getAttribute('aria-describedby')).toBe(guide.id);
  expect(input()).toBe(composer);
  expect(composer.value).toBe('Consulta pendiente');

  fireEvent.click(menu.getByRole('button', { name: published['proceso.financiera'] }));
  expect(screen.getByRole('heading', { name: published['proceso.financiera'] })).toBeTruthy();
  expect(screen.getByText(published.guiaPreguntas)).toBeTruthy();
  view.rerender(component({ isWidget: true, messages: { ...published, placeholderConsulta: defaultMessages.placeholderConsulta } }));
  expect(screen.queryByText(published.placeholderConsulta)).toBeNull();
  expect(input().value).toBe('Consulta pendiente');

  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ respuesta: published.despedida, tipo: 'despedida' }) });
  send('Hasta luego');
  await waitFor(() => expect(screen.getByRole('log').textContent).toContain(published.despedida));
});

it('carga y publica los cambios desde el editor autorizado, conserva el borrador del chat y avisa de conflictos', async () => {
  const published = vi.fn();
  window.addEventListener('esap:chatbot-config-changed', published);
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  try {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ version: 0, mensajes: {} }) });
    render(component({ canEditMessages: true }));
    fireEvent.change(input(), { target: { value: 'Consulta pendiente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Editar mensajes' }));
    const editor = within(screen.getByRole('dialog', { name: 'Mensajes del chatbot' }));
    const greeting = await editor.findByRole('textbox', { name: /^Saludo/ }) as HTMLInputElement;
    const farewell = editor.getByRole('textbox', { name: 'Despedida' }) as HTMLTextAreaElement;
    expect(farewell.tagName).toBe('TEXTAREA');
    const save = editor.getByRole('button', { name: 'Guardar y publicar' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(greeting, { target: { value: ' ' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(greeting, { target: { value: 'Bienvenido a la ESAP' } });
    fireEvent.change(farewell, { target: { value: 'Gracias por tu consulta.\n¡Hasta pronto!' } });
    const section = editor.getByRole('button', { name: 'Saludo y despedida' });
    fireEvent.click(section);
    expect(section.getAttribute('aria-expanded')).toBe('false');
    expect(editor.queryByRole('textbox', { name: 'Saludo' })).toBeNull();
    fireEvent.click(section);
    expect(section.getAttribute('aria-expanded')).toBe('true');
    expect(greeting.value).toBe('Bienvenido a la ESAP');
    const mensajes = { saludo: greeting.value, despedida: farewell.value };
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ version: 1, mensajes }) });
    fireEvent.click(save);
    expect(await editor.findByText('Cambios publicados en el chatbot.')).toBeTruthy();
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'PUT', credentials: 'include',
      body: JSON.stringify({ version: 0, mensajes }) });
    expect(published).toHaveBeenCalledTimes(1);
    expect(input().value).toBe('Consulta pendiente');

    fireEvent.change(greeting, { target: { value: 'Cambio concurrente' } });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 409 });
    fireEvent.click(save);
    expect((await editor.findByRole('alert')).textContent).toContain('Otra persona publicó cambios');
    expect(greeting.value).toBe('Cambio concurrente');
    expect(published).toHaveBeenCalledTimes(1);
    expect(editor.queryByRole('button', { name: 'Guardar y publicar' })).toBeNull();

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ version: 2, mensajes: { saludo: 'Saludo publicado por otra persona' } }) });
    fireEvent.click(editor.getByRole('button', { name: 'Descartar borrador y recargar' }));
    expect((await editor.findByRole('textbox', { name: 'Saludo' }) as HTMLInputElement).value).toBe('Saludo publicado por otra persona');
    expect(input().value).toBe('Consulta pendiente');
  } finally {
    HTMLDialogElement.prototype.showModal = showModal;
    window.removeEventListener('esap:chatbot-config-changed', published);
  }
});

it('el editor anticipa el aviso y lo retira al corregir el nombre del proceso', async () => {
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  try {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ version: 0, mensajes: {} }) });
    render(component({ canEditMessages: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Editar mensajes' }));
    const editor = within(screen.getByRole('dialog', { name: 'Mensajes del chatbot' }));
    fireEvent.click(await editor.findByRole('button', { name: 'Nombres de los procesos' }));
    const field = editor.getByRole('textbox', { name: 'Gestión Financiera' });
    fireEvent.change(field, { target: { value: 'Recetas de cocina' } });
    const warning = editor.getByText(/Con este nombre el chatbot mostrará un aviso/).parentElement;
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(warning?.id);
    fireEvent.change(field, { target: { value: 'PAC' } });
    expect(editor.queryByText(/Con este nombre el chatbot mostrará un aviso/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  } finally {
    HTMLDialogElement.prototype.showModal = showModal;
  }
});

it.each(['Saludo personalizado', defaultMessages.saludo])('restaura solamente el texto seleccionado al publicar (%s)', async saludo => {
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  const onPublished = vi.fn();
  window.addEventListener('esap:chatbot-config-changed', onPublished);
  try {
    const preserved = { despedida: 'Despedida personalizada', 'proceso.financiera': 'Finanzas', tituloMenu: defaultMessages.tituloMenu };
    const mensajes = { saludo, ...preserved };
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ version: 8, mensajes }) });
    render(component({ canEditMessages: true, messages: mensajes }));
    fireEvent.change(input(), { target: { value: 'Consulta pendiente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Editar mensajes' }));
    const editor = within(screen.getByRole('dialog', { name: 'Mensajes del chatbot' }));
    const greeting = await editor.findByRole('textbox', { name: 'Saludo' }) as HTMLTextAreaElement;
    const farewell = editor.getByRole('textbox', { name: 'Despedida' }) as HTMLTextAreaElement;
    const restore = editor.getByRole('button', { name: 'Restaurar texto original de Saludo' });
    const restoreFarewell = editor.getByRole('button', { name: 'Restaurar texto original de Despedida' });
    expect(greeting.value).toBe(mensajes.saludo);
    fireEvent.click(restore);
    expect(greeting.value).toBe(defaultMessages.saludo);
    expect(farewell.value).toBe(preserved.despedida);
    expect(restore.getAttribute('aria-disabled')).toBe('true');
    expect(restoreFarewell.getAttribute('aria-disabled')).toBe('false');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onPublished).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ version: 9, mensajes: preserved }) });
    fireEvent.click(editor.getByRole('button', { name: 'Guardar y publicar' }));
    expect(await editor.findByText('Cambios publicados en el chatbot.')).toBeTruthy();
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ version: 8, mensajes: preserved }) });
    expect(onPublished.mock.calls[0][0].detail).toMatchObject({ version: 9, mensajes: preserved });
    expect(input().value).toBe('Consulta pendiente');
  } finally {
    HTMLDialogElement.prototype.showModal = showModal;
    window.removeEventListener('esap:chatbot-config-changed', onPublished);
  }
});

it('identifica una sesión rechazada incluso después de intentar renovarla', async () => {
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  try {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, status: 401 });
    render(component({ canEditMessages: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Editar mensajes' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Vuelve a iniciar sesión');
    expect(screen.queryByRole('button', { name: 'Guardar y publicar' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    HTMLDialogElement.prototype.showModal = showModal;
  }
});

it('saluda y permite consultar las preguntas frecuentes de los 17 procesos sin llamadas al servidor', () => {
  render(component());
  expect(screen.getByRole('heading', { name: /Hola.*asistente virtual de la ESAP/ })).toBeTruthy();
  const menu = () => within(screen.getByRole('navigation', { name: 'Procesos institucionales' }));
  expect(menu().getAllByRole('button')).toHaveLength(17);
  for (const { name, questions } of chatbotProcesses) {
    fireEvent.click(menu().getByRole('button', { name }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name }));
    const suggestions = within(screen.getByRole('list', { name: 'Preguntas frecuentes' }));
    expect(suggestions.getAllByRole('button').map((button) => button.textContent)).toEqual([...questions]);
    expect(input().disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Volver al menú' }));
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

it('filtra por temas sin tildes, conserva el borrador y devuelve el foco al proceso al volver', () => {
  render(component());
  const filter = () => screen.getByRole('searchbox', { name: 'Filtrar procesos por nombre o tema' }) as HTMLInputElement;
  const menu = () => within(screen.getByRole('navigation', { name: 'Procesos institucionales' }));
  fireEvent.change(input(), { target: { value: 'Mi consulta libre' } });
  fireEvent.change(filter(), { target: { value: 'viaticos' } });
  expect(menu().getByRole('status').textContent).toBe('1 de 17 procesos');
  fireEvent.click(menu().getByRole('button', { name: 'Gestión Financiera' }));
  fireEvent.click(screen.getByRole('button', { name: 'Volver al menú' }));
  expect(document.activeElement).toBe(menu().getByRole('button', { name: 'Gestión Financiera' }));
  expect(filter().value).toBe('viaticos');
  expect(input().value).toBe('Mi consulta libre');
  fireEvent.change(filter(), { target: { value: 'sin coincidencia' } });
  expect(menu().getByRole('status').textContent).toBe('No hay procesos que coincidan con el filtro.');
  fireEvent.click(menu().getByRole('button', { name: 'Limpiar filtro' }));
  expect(document.activeElement).toBe(filter());
  expect(menu().getAllByRole('button')).toHaveLength(17);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('permite editar una FAQ antes de enviarla y volver al menú con el borrador y la conversación en memoria', async () => {
  render(component());
  fireEvent.click(screen.getByRole('button', { name: 'Gestión del Talento Humano' }));
  fireEvent.click(screen.getByRole('button', { name: '¿Cómo solicito un certificado laboral?' }));
  const question = '¿Cómo solicito un certificado laboral como exfuncionario?';
  send(question);
  await screen.findByText(/Respuesta del servicio/);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ contenido: question });
  fireEvent.change(input(), { target: { value: 'Borrador conservado' } });
  fireEvent.click(screen.getByRole('button', { name: 'Volver al menú' }));
  expect(screen.getByRole('navigation', { name: 'Procesos institucionales' })).toBeTruthy();
  expect(input().value).toBe('Borrador conservado');
  fireEvent.click(screen.getByRole('button', { name: 'Ver conversación' }));
  expect(screen.getByText(/Respuesta del servicio/)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Conversación' }));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('ampliar deja el seguimiento editable y usa el mismo envío con el contexto anterior', async () => {
  render(component());
  const question = '¿Cómo solicito un certificado laboral?';
  send(question);
  await screen.findByText(/Respuesta del servicio/);
  fireEvent.click(screen.getByRole('button', { name: 'Ampliar información' }));
  expect(input().value).toBe('Requisitos');
  expect(document.activeElement).toBe(input());
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ respuesta: 'Detalle documental de requisitos' }) });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(fetchMock.mock.calls[1][1]).toMatchObject({
    credentials: 'omit',
    body: JSON.stringify({ contenido: 'Requisitos', historial: [{ pregunta: question, respuesta: 'Respuesta del servicio' }] }),
  });
  await screen.findByText('Detalle documental de requisitos');
  fireEvent.click(screen.getByRole('button', { name: 'Ampliar información' }));
  expect(input().value).toBe('Soportes');
});

it('mantiene el tema al ampliar varias veces y avisa cuando el servidor repite la guía o pide el tema', async () => {
  render(component());
  const question = '¿Cómo solicito un certificado laboral?';
  send(question);
  await screen.findByText(/Respuesta del servicio/);
  const clarification = 'Puedo orientarte sobre la plataforma y los documentos de ESAP. Indícame el módulo, el trámite o el código del documento que necesitas consultar.';
  for (const [index, aspect] of ['Requisitos', 'Soportes', 'Plazos'].entries()) {
    fetchMock.mockResolvedValueOnce({ ok:true, json:async () => ({ respuesta:index === 0 ? 'Respuesta del servicio' : clarification }) });
    fireEvent.click(screen.getByRole('button', { name: 'Ampliar información' }));
    expect(input().value).toBe(aspect);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(screen.getAllByText(/No tengo detalles adicionales/)).toHaveLength(index + 1));
    expect(JSON.parse(fetchMock.mock.calls[index + 1][1].body)).toEqual({
      contenido: aspect,
      historial: [{ pregunta: question, respuesta: 'Respuesta del servicio' }],
    });
  }
  expect(screen.getAllByText(/Respuesta del servicio/)).toHaveLength(1);
});

it('ampliar conserva un borrador escrito y respeta la edición antes del envío', async () => {
  render(component());
  send('¿Cómo solicito un certificado laboral?');
  await screen.findByText(/Respuesta del servicio/);
  const draft = '¿Qué ocurre si falla la verificación por correo?';
  fireEvent.change(input(), { target: { value: draft } });
  fireEvent.click(screen.getByRole('button', { name: 'Ampliar información' }));
  expect(input().value).toBe(draft);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).contenido).toBe(draft);
  await screen.findByText(draft);
});

it('conserva el trámite y la última fase al preguntar por varios aspectos', async () => {
  render(component());
  const topic = '¿Quién aprueba la fase de cierre de interventoría de convenios?';
  const phase = '¿Y en la fase de liquidación?';
  for (const [index, question] of [topic, 'Requisitos', phase, 'Soportes', 'Plazos'].entries()) {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ respuesta: `Detalle del turno ${index}` }) });
    send(question);
    await screen.findByText(`Detalle del turno ${index}`);
    const sent = JSON.parse(fetchMock.mock.calls[index][1].body);
    if (index === 2) expect(sent.historial.map((turn: { pregunta: string }) => turn.pregunta)).toEqual([topic]);
    if (index > 2) expect(sent.historial.map((turn: { pregunta: string }) => turn.pregunta)).toEqual([topic, phase]);
  }
});

it('conserva el filtro y el proceso en la otra vista y los limpia con una nueva conversación', () => {
  const view = render(component({isWidget:true}));
  const filter = () => screen.getByRole('searchbox', { name: 'Filtrar procesos por nombre o tema' }) as HTMLInputElement;
  fireEvent.change(filter(), { target: { value: 'transformacion' } });
  fireEvent.click(screen.getByRole('button', { name: 'Transformación Digital' }));
  fireEvent.click(screen.getByRole('button', { name: /soporte tecnológico/ }));
  view.unmount();
  render(component());
  expect(screen.getByRole('heading', { name: 'Transformación Digital' })).toBeTruthy();
  expect(input().value).toContain('soporte tecnológico');
  fireEvent.click(screen.getByRole('button', { name: 'Volver al menú' }));
  expect(filter().value).toBe('transformacion');
  expect(screen.queryByRole('button', { name: 'Gestión Financiera' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Nueva conversación' }));
  expect(screen.getByRole('navigation', { name: 'Procesos institucionales' })).toBeTruthy();
  expect(filter().value).toBe('');
  expect(screen.getByRole('button', { name: 'Gestión Financiera' })).toBeTruthy();
  expect(input().value).toBe('');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('un fallo conserva el borrador sin añadir una respuesta ni reintentar automáticamente', async () => {
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  render(component());send('Pregunta conservada');
  await screen.findByRole('alert');expect(input().value).toBe('Pregunta conservada');
  expect(screen.queryByText(/Respuesta del servicio/)).toBeNull();expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Enviar'}));
  await screen.findByText(/Respuesta del servicio/);expect(fetchMock).toHaveBeenCalledTimes(2);
});

it.each([401,403])('un error HTTP %s del endpoint general no pide iniciar sesión ni renueva cookies', async status => {
  fetchMock.mockResolvedValueOnce({ok:false,status});
  render(component({onLogin:vi.fn()}));send();
  expect((await screen.findByRole('alert')).textContent).toContain('no está disponible');
  expect(screen.queryByRole('button',{name:'Iniciar sesión'})).toBeNull();
  expect(screen.queryByText(/sesión ha expirado/)).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('bloquea el doble envío y conserva el estado hasta que responde el servicio', async () => {
  let finish!:(value:unknown)=>void;
  fetchMock.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
  render(component());send();fireEvent.submit(input().closest('form')!);
  expect(fetchMock).toHaveBeenCalledTimes(1);expect(input().disabled).toBe(true);
  await act(async()=>finish({ok:true,json:async()=>({respuesta:'Confirmada'})}));
  await waitFor(()=>expect(input().disabled).toBe(false));expect(screen.getByText(/Confirmada/)).toBeTruthy();
});

it('muestra la consulta mientras espera y recupera el foco al terminar el envío por teclado', async () => {
  let finish!: (value: unknown) => void;
  fetchMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  render(component());
  input().focus();
  fireEvent.change(input(), { target: { value: 'Consulta en curso' } });
  fireEvent.submit(input().closest('form')!);
  input().blur();
  expect(screen.getByRole('status').textContent).toBe('Preparando respuesta…');
  expect(screen.getByText('Consulta en curso')).toBeTruthy();
  await act(async () => finish({ ok: true, json: async () => ({ respuesta: 'Consulta atendida' }) }));
  expect(screen.getByText('Consulta atendida')).toBeTruthy();
  expect(document.activeElement).toBe(input());
});

it('descarta un resultado tardío cuando se reinicia la conversación', async () => {
  let finish!:(value:unknown)=>void;
  fetchMock.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
  render(component());send();
  act(()=>getTransientChat('/services').reset());
  await act(async()=>finish({ok:true,json:async()=>({respuesta:'Resultado anterior'})}));
  expect(screen.queryByText(/Resultado anterior/)).toBeNull();expect(input().value).toBe('');
});

it('un gateway diferente no muestra respuestas, borradores ni filtros del anterior', async () => {
  const view=render(component());send();await screen.findByText(/Respuesta del servicio/);
  fireEvent.click(screen.getByRole('button', { name: 'Volver al menú' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'viaticos' } });
  fireEvent.change(input(),{target:{value:'Borrador anterior'}});
  view.rerender(component({apiBaseUrl:'/other'}));
  expect(screen.queryByRole('button', { name: 'Ver conversación' })).toBeNull();
  expect(input().value).toBe('');
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
});

it('no envía texto vacío y limita la consulta a dos mil caracteres', () => {
  render(component());fireEvent.change(input(),{target:{value:'   '}});
  expect((screen.getByRole('button',{name:'Enviar'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(input(),{target:{value:'x'.repeat(2100)}});
  expect(input().value).toHaveLength(2000);expect(input().maxLength).toBe(2000);
});
