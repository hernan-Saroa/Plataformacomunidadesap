import {
  ESAP_EMAIL_TEMPLATE_MARKER,
  buildEmailButtonESAP,
  buildEmailTemplateAvisoESAP,
  envolverEmailEnPlantillaESAP,
} from './umi-email-template.util.js';
import {
  buildSolicitudInfraestructuraUrl,
  requestContextStorage,
  resolveFrontendBaseUrl,
} from './url-resolver.util.js';

describe('umi-email-template.util & url-resolver.util (Fase 4)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('construye deep-link con module=gestion-infraestructura, solicitudId y radicado', () => {
    process.env.PUBLIC_APP_URL = 'https://esap-qa.fabricasoftware.co/';
    const url = buildSolicitudInfraestructuraUrl('uuid-1234', 'MNT-2026-0049');
    expect(url).toBe(
      'https://esap-qa.fabricasoftware.co/?module=gestion-infraestructura&solicitudId=uuid-1234&radicado=MNT-2026-0049',
    );
  });

  it('prioriza origin/referer real del cliente sobre variables de entorno cuando no es localhost', () => {
    process.env.PUBLIC_APP_URL = 'http://135.237.81.133';
    const resolved = requestContextStorage.run(
      { frontendBaseUrl: 'https://esap-qa.fabricasoftware.co' },
      () => resolveFrontendBaseUrl(),
    );
    expect(resolved).toBe('https://esap-qa.fabricasoftware.co');
  });

  it('ignora NOT_DEFINED en PUBLIC_APP_URL y usa FRONTEND_URL como respaldo', () => {
    process.env.PUBLIC_APP_URL = 'NOT_DEFINED';
    process.env.FRONTEND_URL = 'https://esap-dev.fabricasoftware.co';
    expect(resolveFrontendBaseUrl()).toBe('https://esap-dev.fabricasoftware.co');
  });

  it('genera plantilla corporativa ESAP con encabezado azul, boton y enlace plano de respaldo', () => {
    const url = 'https://esap-qa.fabricasoftware.co/?module=gestion-infraestructura&solicitudId=abc&radicado=MNT-2026-0005';
    const html = buildEmailTemplateAvisoESAP({
      titulo: 'Solicitud remitida a TI (OTIC) - #MNT-2026-0005',
      etiqueta: 'Remisión TI',
      mensajeHtml: '<p>Se remite solicitud tecnológica.</p>',
      detalles: [
        { label: 'Solicitud', value: '#MNT-2026-0005' },
        { label: 'Sede', value: 'Sede Central Bogotá' },
      ],
      urlAcceso: url,
      textoBoton: 'Ingresar a la Solicitud',
    });

    expect(html).toContain(ESAP_EMAIL_TEMPLATE_MARKER);
    expect(html).toContain('#003DA5');
    expect(html).toContain('Notificaciones');
    expect(html).toContain('Remisión TI');
    expect(html).toContain('Solicitud remitida a TI (OTIC) - #MNT-2026-0005');
    expect(html).toContain('Sede Central Bogotá');
    expect(html).toContain('Ingresar a la Solicitud &rarr;');
    expect(html).toContain('copie y pegue este enlace en su navegador');
    expect(html).toContain(url.replace(/&/g, '&amp;'));
    expect(html).toContain('Escuela Superior de Administraci&oacute;n P&uacute;blica');
  });

  it('envolverEmailEnPlantillaESAP envuelve fragmentos legacy sin duplicar encabezado ni boton y es idempotente', () => {
    const url = 'https://esap-qa.fabricasoftware.co/?module=gestion-infraestructura&solicitudId=sol-9&radicado=MNT-2026-0009';
    const legacy = `<div style="font-family:Segoe UI,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px">Solicitud asignada</h3>
<p><strong>Técnico:</strong> Yimmy Orlando Riaño</p>
<p><a href="${url}" style="background:#0369a1">Ver solicitud</a></p>
</div>`;

    const wrapped = envolverEmailEnPlantillaESAP({
      titulo: 'Solicitud asignada',
      contenidoHtml: legacy,
      urlAcceso: url,
      textoBoton: 'Ingresar a la Solicitud',
    });

    expect(wrapped).toContain(ESAP_EMAIL_TEMPLATE_MARKER);
    expect(wrapped).toContain('Yimmy Orlando Riaño');
    // No debe conservar el <h3> ni el enlace legacy repetido
    expect(wrapped).not.toContain('<h3');
    expect(wrapped).not.toContain('#0369a1');
    // Idempotente si se pasa nuevamente
    expect(
      envolverEmailEnPlantillaESAP({
        titulo: 'Otro',
        contenidoHtml: wrapped,
        urlAcceso: url,
      }),
    ).toBe(wrapped);

    // Boton standalone escapa caracteres peligrosos
    const btn = buildEmailButtonESAP(url, 'Ver <Solicitud> & Detalle');
    expect(btn).toContain('Ver &lt;Solicitud&gt; &amp; Detalle');
  });
});
