import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from './public.decorator';
import type { Request } from 'express';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly defaultPublicPatterns = [
    /^\/auth\/api\/v\d+\/login/i,
    /^\/auth\/api\/v\d+\/new-person/i,
    /^\/auth\/api\/v\d+\/register/i,
    /^\/auth\/api\/v\d+\/forgot-password/i,
    /^\/auth\/api\/v\d+\/reset-password/i,
    /^\/auth\/api\/v\d+\/verify-reset-code/i,
    /^\/auth\/api\/v\d+\/login-settings/i,
    // Templates del dashboard ejecutivo para iframes
    /^\/auth\/api\/v\d+\/backoffice\/dashboard\/templates\/.+/i,
    // Geopolítica: catálogo público de departamentos/municipios de Colombia
    // (auth.geopolitica). No requiere JWT; cualquier frontend lo consulta y solo
    // se usa el catálogo estático del frontend si la API está caída.
    /^\/auth\/api\/v\d+\/estructura-organizacional\/geopolitica\/.+/i,
    /^\/certificados\/api\/v\d+\/validate/i,
    /^\/certificates\/api\/v\d+\/validate/i,
    // Autoservicio certificados laborales (públicos)
    /^\/certificados\/api\/v\d+\/certificates\/autoservicio\/verificar-documento/i,
    /^\/certificados\/api\/v\d+\/certificates\/autoservicio\/generar-codigo/i,
    /^\/certificados\/api\/v\d+\/certificates\/autoservicio\/validar-codigo/i,
    /^\/certificados\/api\/v\d+\/certificates\/public\/correction-requests\/?$/i,
    /^\/certificados\/api\/v\d+\/certificates\/certificados\/verify\/.+/i,
    /^\/certificados\/api\/v\d+\/certificados\/verify\/.+/i,
    // Reenvío de certificados laborales (ruta con prefijo /certificates/certificados)
    /^\/certificados\/api\/v\d+\/certificates\/certificados\/[^/]+\/reenviar/i,
    // Variante corta por si se expone sin /certificates
    /^\/certificados\/api\/v\d+\/certificados\/[^/]+\/reenviar/i,
    // Autoservicio y validacion publica de certificados de grado (verificación de títulos)
    /^\/registro-academico\/api\/v\d+\/certificates\/autoservicio\/verificar-graduado/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/autoservicio\/buscar-coincidencias/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/autoservicio\/solicitar-certificado/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/autoservicio\/generar-codigo/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/autoservicio\/validar-codigo/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/autoservicio\/empresa/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/autoservicio\/solicitar-revision-con-soporte/i,
    // Catálogo dinámico usado por el selector público de títulos faltantes.
    /^\/registro-academico\/api\/v\d+\/graduate-programs\/options\/?$/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/validacion\/qr/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/validacion\/numero/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/validacion\/estadisticas/i,
    /^\/registro-academico\/api\/v\d+\/certificates\/[^/]+\/pdf(?:\?.*)?$/i,
    /^\/[\w-]+\/uploads\//i,
    /^\/[\w-]+\/files\//i,
    // Documentos de control institucional (preview/download requieren acceso sin JWT para iframes)
    /^\/control-institucional\/api\/v\d+\/documentos\/[^/]+\/preview/i,
    /^\/control-institucional\/api\/v\d+\/documentos\/[^/]+\/download/i,
    // Evidencias de control institucional
    /^\/control-institucional\/api\/v\d+\/evidencias\/[^/]+\/preview/i,
    /^\/control-institucional\/api\/v\d+\/evidencias\/[^/]+\/download/i,
    // Expediente compartido - control disciplinario (público)
    /^\/control-disciplinario\/api\/v\d+\/compartir-expediente\/verificar/i,
    /^\/control-disciplinario\/api\/v\d+\/compartir-expediente\/publico\/.+/i,
    /^\/control-disciplinario\/api\/v\d+\/compartir-expediente\/documentos\/.+/i,
    /^\/control-disciplinario\/api\/v\d+\/compartir-expediente\/vista\/.+/i,
    /^\/control-disciplinario\/api\/v\d+\/compartir-expediente\/documento\/.+\/download/i,
    /^\/control-disciplinario\/api\/v\d+\/documentos\/.+\/download/i,
    /^\/control-disciplinario\/api\/v\d+\/documentos\/.+\/preview/i,
    /^\/control-disciplinario\/api\/v\d+\/expediente-compartido\/.+/i,
    /^\/expediente-compartido\/.+/i,
    // Tracking de correos juridicos (apertura/descarga desde el correo del
    // destinatario externo, sin sesion en la plataforma => sin JWT)
    /^\/legal\/api\/v\d+\/correos\/track\/open\/.+/i,
    /^\/legal\/api\/v\d+\/correos\/track\/download\/.+/i,
    // EFDS-1732 MINI CRUD público: administración llana categorías de servicio.
    // Rutas: GET list / POST crear / PATCH :id / PATCH :id/toggle / DELETE :id.
    // Sin JWT a nivel gateway (la propia autorización queda al servicio si quiere,
    // pero el mini crud es @Public en ambos lados por simplicidad "no tan denso").
    /^\/infraestructura\/api\/v\d+\/mantenimiento\/categorias-servicio(?:\/.*)?(?:\?.*)?$/i,
    // EFDS-1730 + 1732: upload de evidencias antes/durante radicación. También
    // @Public() en el controller para evitar 401 por validación JWT prematura
    // del gateway antes de que el request llegue al servicio (multipart). El
    // servicio mismo tiene el user de req si JWT válido y lo ignora si no; solo
    // valida mime/20MB y dueño de la solicitud al ligar evidencias por idSolicitud.
    /^\/infraestructura\/api\/v\d+\/mantenimiento\/evidencias\/upload(?:\?.*)?$/i,
  ];

  private readonly publicByMethodPatterns: Array<{ method: RegExp; path: RegExp }> = [
    {
      method: /^POST$/i,
      path: /^\/certificados\/api\/v\d+\/certificates\/public\/additional-requests(?:\/(?:code|verify))?\/?$/i,
    },
    // Solo disponibilidad y orientación sin historial. Las conversaciones conservan JWT.
    { method: /^GET$/i, path: /^\/chatbot\/api\/v1\/public\/config\/?(?:\?.*)?$/i },
    { method: /^POST$/i, path: /^\/chatbot\/api\/v1\/public\/consultas\/?(?:\?.*)?$/i },
    { method: /^POST$/i, path: /^\/chatbot\/api\/v1\/public\/valoraciones\/?(?:\?.*)?$/i },
    // Catálogos y ubicaciones públicas de Gestión de Infraestructura UMI.
    // Limitado estrictamente por método HTTP para permitir el formulario de radicación pública
    // sin exponer endpoints administrativos (POST/PATCH/DELETE de sedes, espacios o bandeja UMI).
    {
      method: /^GET$/i,
      path: /^\/infraestructura\/api\/v\d+\/mantenimiento\/catalogos\/[^/]+\/?(?:\?.*)?$/i,
    },
    {
      method: /^GET$/i,
      path: /^\/infraestructura\/api\/v\d+\/sedes(?:\/territoriales-cetaps|\/cetap\/\d+\/bloques|\/[^/]+\/bloques)?\/?(?:\?.*)?$/i,
    },
    {
      method: /^GET$/i,
      path: /^\/infraestructura\/api\/v\d+\/espacios\/?(?:\?.*)?$/i,
    },
    {
      method: /^POST$/i,
      path: /^\/infraestructura\/api\/v\d+\/mantenimiento\/publico\/?(?:\?.*)?$/i,
    },
    {
      method: /^POST$/i,
      path: /^\/infraestructura\/api\/v\d+\/mantenimiento\/publico\/evidencias\/upload\/?(?:\?.*)?$/i,
    },
  ];

  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();

    if (request.method === 'OPTIONS') {
      return true;
    }

    if (this.isPublic(context) || this.matchesPublicPath(request) || this.matchesPublicByMethod(request)) {
      return true;
    }

    return super.canActivate(context);
  }

  handleRequest(err, user, _info) {
    if (err || !user) {
      throw err || new UnauthorizedException();
    }
    return user;
  }

  private isPublic(context: ExecutionContext) {
    return this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
  }

  private matchesPublicPath(req: Request): boolean {
    const requestPath = this.normalizePath(req.originalUrl);
    const configured = (process.env.JWT_PUBLIC_PATHS || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => new RegExp(p, 'i'));

    const patterns = [...this.defaultPublicPatterns, ...configured];
    return patterns.some((regex) => regex.test(requestPath));
  }

  private matchesPublicByMethod(req: Request): boolean {
    const requestPath = this.normalizePath(req.originalUrl);
    const method = req.method || 'GET';
    return this.publicByMethodPatterns.some(
      ({ method: mPattern, path: pPattern }) =>
        mPattern.test(method) && pPattern.test(requestPath),
    );
  }

  private normalizePath(path: string): string {
    if (!path) {
      return '';
    }

    return path.replace(/^\/services(?=\/)/i, '');
  }
}
