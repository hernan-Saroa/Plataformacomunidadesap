/**
 * Plantilla corporativa unificada de correos electrónicos ESAP para el módulo
 * de Gestión de Infraestructura (UMI), alineada con el estándar institucional
 * de Control Interno Disciplinario / Certificados.
 */

export const ESAP_EMAIL_TEMPLATE_MARKER = 'data-esap-template="aviso-v1"';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildEmailButtonESAP(
  url: string,
  text: string = 'Ingresar a la Solicitud',
): string {
  const safeUrl = escapeHtml(url);
  const safeText = escapeHtml(text || 'Ingresar a la Solicitud');

  return `
    <div style="text-align: center; margin: 28px 0 16px 0;">
      <!--[if mso]>
      <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeUrl}" style="height:44px;v-text-anchor:middle;width:260px;" arcsize="14%" stroke="f" fillcolor="#003DA5">
        <w:anchorlock/>
        <center style="color:#ffffff;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;">
          ${safeText} &rarr;
        </center>
      </v:roundrect>
      <![endif]-->
      <!--[if !mso]><!-->
      <table border="0" cellpadding="0" cellspacing="0" role="presentation" style="margin: 0 auto; border-collapse: separate; mso-table-lspace: 0pt; mso-table-rspace: 0pt;">
        <tr>
          <td align="center" valign="middle" bgcolor="#003DA5" style="border-radius: 6px; background-color: #003DA5; text-align: center; mso-padding-alt: 0;">
            <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #003DA5; border: 12px solid #003DA5; border-radius: 6px; color: #ffffff; display: inline-block; font-family: Arial, Helvetica, sans-serif; font-size: 14px; font-weight: 700; line-height: 18px; text-align: center; text-decoration: none; -webkit-text-size-adjust: none; min-width: 180px;">
              <font color="#ffffff" style="color: #ffffff;">
                <span style="color: #ffffff; text-decoration: none; font-family: Arial, Helvetica, sans-serif; font-size: 14px; font-weight: 700;">
                  ${safeText} &rarr;
                </span>
              </font>
            </a>
          </td>
        </tr>
      </table>
      <!--<![endif]-->
      <p style="margin: 14px 0 0 0; font-size: 11px; color: #64748B; text-align: center; line-height: 1.5;">
        Si el bot&oacute;n no abre directamente, copie y pegue este enlace en su navegador:<br>
        <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color: #003DA5; font-size: 11px; text-decoration: underline; word-break: break-all;">${safeUrl}</a>
      </p>
    </div>
  `;
}

export interface EmailDetalleItem {
  label: string;
  value?: string | null;
}

export interface EmailTemplateAvisoESAPOptions {
  titulo: string;
  mensajeHtml: string;
  detalles?: EmailDetalleItem[];
  urlAcceso?: string;
  textoBoton?: string;
  etiqueta?: string;
}

export function buildEmailTemplateAvisoESAP(opts: EmailTemplateAvisoESAPOptions): string {
  const safeTitulo = escapeHtml(opts.titulo || 'Notificación de Gestión de Infraestructura');
  const safeEtiqueta = escapeHtml(opts.etiqueta || 'Aviso');

  const detallesValidos = (opts.detalles || []).filter(
    (d) => d && d.label && d.value !== undefined && d.value !== null && String(d.value).trim() !== '',
  );

  const bloqueDetalles =
    detallesValidos.length > 0
      ? `
        <table width="100%" cellspacing="0" cellpadding="0" border="0" style="margin: 18px 0 4px 0; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; border-collapse: separate;">
          <tr>
            <td style="padding: 14px 16px;">
              <table width="100%" cellspacing="0" cellpadding="0" border="0">
                ${detallesValidos
                  .map(
                    (d) => `
                  <tr>
                    <td style="padding: 4px 0; font-size: 13px; color: #334155; line-height: 1.5;">
                      <strong style="color: #0f172a;">${escapeHtml(d.label)}:</strong> ${escapeHtml(String(d.value))}
                    </td>
                  </tr>`,
                  )
                  .join('')}
              </table>
            </td>
          </tr>
        </table>
      `
      : '';

  const seccionBoton = opts.urlAcceso
    ? buildEmailButtonESAP(opts.urlAcceso, opts.textoBoton || 'Ingresar a la Solicitud')
    : '';

  return `
    <div ${ESAP_EMAIL_TEMPLATE_MARKER} style="font-family: Arial,'Helvetica Neue',sans-serif; background-color: #f0f4f8; padding: 32px 16px; margin: 0;">
      <table width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center">
        <table cellspacing="0" cellpadding="0" border="0" style="max-width:560px;width:100%;background-color:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #dde3ed;box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.08);">
          <tr>
            <td style="background-image:linear-gradient(135deg,#003DA5 0%,#1565C0 100%);background-color:#003DA5;padding:0;">
              <table width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr><td style="height:4px;background-color:#60A5FA;font-size:0;line-height:0;">&nbsp;</td></tr>
                <tr><td style="padding:22px 28px 18px 28px;">
                  <table width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
                    <td>
                      <div style="font-size:20px;font-weight:800;color:#ffffff;letter-spacing:0.5px;">ESAP</div>
                      <div style="font-size:10px;color:rgba(255,255,255,0.85);margin-top:2px;letter-spacing:0.8px;text-transform:uppercase;font-weight:600;">Notificaciones</div>
                    </td>
                    <td align="right">
                      <span style="background-color:rgba(255,255,255,0.2);color:#ffffff;font-size:11px;font-weight:600;padding:4px 14px;border-radius:20px;letter-spacing:0.3px;">${safeEtiqueta}</span>
                    </td>
                  </tr></table>
                </td></tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px 28px 28px;">
              <h1 style="margin:0 0 16px 0;font-size:20px;font-weight:700;color:#111827;line-height:1.4;">${safeTitulo}</h1>
              <div style="margin:0;font-size:14px;color:#4b5563;line-height:1.7;">${opts.mensajeHtml}</div>
              ${bloqueDetalles}
              ${seccionBoton}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px 18px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:12px;color:#9ca3af;">ESAP &mdash; Escuela Superior de Administraci&oacute;n P&uacute;blica</p>
            </td>
          </tr>
        </table>
      </td></tr></table>
    </div>
  `.trim();
}

/**
 * Envuelve de forma idempotente cualquier fragmento HTML heredado dentro de la
 * plantilla corporativa ESAP, eliminando botones/encabezados duplicados del
 * fragmento original para mantener un único botón institucional y enlace plano.
 */
export function envolverEmailEnPlantillaESAP(opts: {
  titulo: string;
  contenidoHtml: string;
  urlAcceso?: string;
  textoBoton?: string;
  etiqueta?: string;
}): string {
  const raw = String(opts.contenidoHtml ?? '').trim();
  if (raw.includes(ESAP_EMAIL_TEMPLATE_MARKER)) {
    return raw;
  }

  let limpio = raw
    // Quitar div envolvente simple de fragmentos legacy
    .replace(/^<div[^>]*style="[^"]*font-family[^"]*"[^>]*>/i, '')
    .replace(/<\/div>\s*$/i, '')
    // Quitar encabezado <h3> inicial que se duplica con el <h1> de la plantilla
    .replace(/^\s*<h3[^>]*>[\s\S]*?<\/h3>\s*/i, '')
    // Quitar botón/enlace inline legacy al final para evitar botón duplicado
    .replace(/<p[^>]*>\s*<a\s+href="[^"]*"[^>]*>[\s\S]*?<\/a>\s*<\/p>\s*$/i, '')
    .trim();

  if (!limpio) {
    limpio = `<p style="margin:0;">${escapeHtml(opts.titulo)}</p>`;
  }

  return buildEmailTemplateAvisoESAP({
    titulo: opts.titulo,
    mensajeHtml: limpio,
    urlAcceso: opts.urlAcceso,
    textoBoton: opts.textoBoton || 'Ingresar a la Solicitud',
    etiqueta: opts.etiqueta || 'Aviso',
  });
}
