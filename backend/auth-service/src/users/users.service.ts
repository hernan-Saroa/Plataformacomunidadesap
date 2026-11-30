import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './user.entity';
import { Person } from './person.entity';
import { Role } from './role.entity';
import { NewPersonDto } from '../auth/dto/new-person.dto';
import { CreatePersonDto } from './dto/create-person.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly disciplinaryProcessesManagePermission =
    'control-disciplinario.procesos.manage';

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Person) private readonly personRepo: Repository<Person>,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
  ) { }

  async findByUsername(username: string): Promise<User | null> {
    return this.userRepo.findOne({
      where: { username },
      relations: [
        'person',
        'person.dependencia',
        'person.cargo',
        'roles',
        'roles.permissions',
      ],
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepo.findOne({
      where: {
        person: { email },
      },
      relations: [
        'person',
        'person.dependencia',
        'person.cargo',
        'roles',
        'roles.permissions',
      ],
    });
  }

  async findAuthUserById(userId: string): Promise<User | null> {
    return this.userRepo.findOne({
      where: { id_user: userId },
      relations: [
        'person',
        'person.dependencia',
        'person.cargo',
        'roles',
        'roles.permissions',
      ],
    });
  }

  private get schemaName(): string {
    return process.env.DB_SCHEMA || 'auth';
  }

  private get personasTableRef(): string {
    return `"${this.schemaName}"."personas"`;
  }

  private get disciplinaryProfessionalTableRef(): string {
    return '"internal_disciplinary_control"."disciplinary_professional"';
  }

  private normalizeRequiredText(value: unknown, fieldName = 'campo'): string {
    if (typeof value !== 'string') {
      throw new BadRequestException(`El ${fieldName} es obligatorio.`);
    }

    const normalized = value.trim();
    if (!normalized) {
      throw new BadRequestException(`El ${fieldName} es obligatorio.`);
    }

    return normalized;
  }

  private normalizeOptionalText(value?: string | null): string {
    return value?.trim() || '';
  }

  private resolveDisciplinaryCargo(roles: Role[]): string {
    const roleCodes = roles.map((role) => role.code?.trim().toUpperCase() || '');
    const roleNames = roles.map((role) => role.name?.trim().toUpperCase() || '');

    if (roleCodes.includes('JEFE_DE_LA_OCID')) {
      return 'jefe oficina';
    }

    if (roleCodes.includes('SECRETARIA_RADICADOR')) {
      return 'radicador';
    }

    if (roleCodes.includes('PROFESIONAL')) {
      return 'profesional';
    }

    if (
      roleCodes.some((code) => code.includes('JEFE')) ||
      roleNames.some((name) => name.includes('JEFE'))
    ) {
      return 'jefe oficina';
    }

    if (
      roleCodes.some((code) => code.includes('RADICADOR')) ||
      roleNames.some((name) => name.includes('RADICADOR'))
    ) {
      return 'radicador';
    }

    return 'profesional';
  }

  private async syncDisciplinaryProfessional(
    manager: EntityManager,
    userId: string,
    previousUsername?: string,
  ): Promise<void> {
    const user = await manager.getRepository(User).findOne({
      where: { id_user: userId },
      relations: ['person', 'roles', 'roles.permissions'],
    });

    if (!user?.person) {
      return;
    }

    const qualifyingRoles = (user.roles || []).filter((role) =>
      (role.permissions || []).some(
        (permission) =>
          permission.is_active &&
          permission.code === this.disciplinaryProcessesManagePermission,
      ),
    );

    const currentEmail = this.normalizeOptionalText(user.username).toLowerCase();

    if (qualifyingRoles.length === 0) {
      // Si no hay roles qualifying, eliminar el registro si existe
      if (currentEmail) {
        await manager.query(
          `DELETE FROM ${this.disciplinaryProfessionalTableRef} WHERE email = $1`,
          [currentEmail],
        );
      }
      return;
    }

    
    const previousEmail = this.normalizeOptionalText(previousUsername).toLowerCase();

    if (!currentEmail) {
      return;
    }

    const cargo = this.resolveDisciplinaryCargo(qualifyingRoles);

     if (previousEmail && previousEmail !== currentEmail) {
       await manager.query(
         `
           UPDATE ${this.disciplinaryProfessionalTableRef}
           SET
             email = $1,
             nombre_completo = $2,
             telefono = $3,
             cargo = $4,
             especialidad = NULL,
             tipo_contrato = NULL,
             territorial = NULL,
             capacidad_maxima = 10,
             estado = 'ACTIVO',
             updated_at = NOW(),
             id_user = $5
           WHERE email = $6
         `,
         [
           currentEmail,
           user.person.full_name,
           user.person.phone || null,
           cargo,
           user.id_user,
           previousEmail,
         ],
       );
     }

     await manager.query(
       `
         INSERT INTO ${this.disciplinaryProfessionalTableRef} (
           nombre_completo,
           email,
           telefono,
           cargo,
           especialidad,
           tipo_contrato,
           territorial,
           capacidad_maxima,
           estado,
           created_at,
           updated_at,
           id_user
         )
         VALUES ($1, $2, $3, $4, NULL, NULL, NULL, 10, 'ACTIVO', NOW(), NOW(), $5)
         ON CONFLICT (email) DO UPDATE
         SET
           nombre_completo = EXCLUDED.nombre_completo,
           telefono = EXCLUDED.telefono,
           cargo = EXCLUDED.cargo,
           especialidad = NULL,
           tipo_contrato = NULL,
           territorial = NULL,
           capacidad_maxima = 10,
           estado = 'ACTIVO',
           updated_at = NOW(),
           id_user = EXCLUDED.id_user
       `,
        [user.person.full_name, currentEmail, user.person.phone || null, cargo, user.id_user],
      );
  }

  private async syncAnalistaViaticos(manager: EntityManager, user: User): Promise<void> {
    const hasAnalistaRole = (user.roles || []).some(
      (role) => role.code?.toUpperCase() === 'ANALISTA',
    );

    let person: Person | null = user.person;
    if (!person && user.id_person) {
      const found = await manager.getRepository(Person).findOne({
        where: { id: user.id_person },
      });
      if (found) {
        person = found;
      }
    }

    if (!person) {
      this.logger.warn(`syncAnalistaViaticos: usuario ${user.id_user} sin persona asociada`);
      return;
    }

    const nombreCompleto = [person.first_name, person.last_name].filter(Boolean).join(' ').trim() || person.full_name;
    const cargo = (user.roles || []).find((role) => role.code?.toUpperCase() === 'ANALISTA')?.name || null;

    try {
      if (hasAnalistaRole) {
        const result = await manager.query(
          `
          INSERT INTO travel_expenses.analistas_viaticos (
            usuario_id,
            id_persona,
            identificacion,
            nombre_completo,
            username,
            email,
            telefono,
            cargo,
            dependencia_id,
            activo,
            created_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
          ON CONFLICT (usuario_id) DO UPDATE SET
            id_persona = EXCLUDED.id_persona,
            identificacion = EXCLUDED.identificacion,
            nombre_completo = EXCLUDED.nombre_completo,
            username = EXCLUDED.username,
            email = EXCLUDED.email,
            telefono = EXCLUDED.telefono,
            cargo = EXCLUDED.cargo,
            dependencia_id = EXCLUDED.dependencia_id,
            activo = EXCLUDED.activo,
            updated_at = NOW()
          `,
          [
            user.id_user,
            person.id,
            person.identification_number,
            nombreCompleto,
            user.username,
            person.email,
            person.phone,
            cargo,
            person.idDependencia ?? null,
            user.is_active,
          ],
        );
        this.logger.log(`syncAnalistaViaticos: analista sincronizado para usuario ${user.id_user} (${user.username})`);
      } else {
        await manager.query(
          `DELETE FROM travel_expenses.analistas_viaticos WHERE usuario_id = $1`,
          [user.id_user],
        );
        this.logger.log(`syncAnalistaViaticos: analista eliminado para usuario ${user.id_user}`);
      }
    } catch (error: any) {
      this.logger.error(`syncAnalistaViaticos: error sincronizando usuario ${user.id_user}: ${error.message}`);
      throw error;
    }
  }

  private normalizeEmail(value: unknown): string {
    const normalized = this.normalizeRequiredText(
      value,
      'correo electronico',
    ).toLowerCase();
    return normalized;
  }

  private normalizeIdentificationType(value: unknown): string {
    return this.normalizeRequiredText(value, 'tipo de documento').toUpperCase();
  }

  private normalizeIdentificationNumber(
    value: unknown,
    identificationType: unknown,
  ): string {
    const normalizedNumber = this.normalizeRequiredText(
      value,
      'numero de documento',
    );
    const normalizedType =
      typeof identificationType === 'string' && identificationType.trim()
        ? identificationType.trim().toUpperCase()
        : this.normalizeIdentificationType(identificationType);

    switch (normalizedType) {
      case 'CC':
        if (!/^\d{6,10}$/.test(normalizedNumber)) {
          throw new BadRequestException(
            'La cedula debe tener entre 6 y 10 digitos.',
          );
        }
        break;
      case 'CE':
        if (!/^\d{6,10}$/.test(normalizedNumber)) {
          throw new BadRequestException(
            'La cedula de extranjeria debe tener entre 6 y 10 digitos.',
          );
        }
        break;
      case 'TI':
        if (!/^\d{10,11}$/.test(normalizedNumber)) {
          throw new BadRequestException(
            'La tarjeta de identidad debe tener 10 u 11 digitos.',
          );
        }
        break;
      default:
        break;
    }

    return normalizedNumber;
  }

  private normalizeGender(value?: string | null): string {
    const normalized = value?.trim().toUpperCase();
    return normalized || 'N';
  }

  private async getNextLegacyPersonId(
    manager: EntityManager,
  ): Promise<string | null> {
    const [columnInfo] = await manager.query(
      `
        SELECT column_default
        FROM information_schema.columns
        WHERE table_schema = $1
          AND table_name = 'personas'
          AND column_name = 'id_tercero'
        LIMIT 1
      `,
      [this.schemaName],
    );

    if (!columnInfo) {
      return null;
    }

    const columnDefault =
      typeof columnInfo.column_default === 'string'
        ? columnInfo.column_default
        : null;

    if (columnDefault?.includes('nextval')) {
      const [nextValue] = await manager.query(
        `SELECT nextval(pg_get_serial_sequence($1, 'id_tercero')) AS next_id`,
        [`${this.schemaName}.personas`],
      );
      return String(nextValue.next_id);
    }

    await manager.query(`LOCK TABLE ${this.personasTableRef} IN EXCLUSIVE MODE`);
    const [nextValue] = await manager.query(
      `SELECT COALESCE(MAX(id_tercero), 0) + 1 AS next_id FROM ${this.personasTableRef}`,
    );

    return String(nextValue.next_id);
  }

  private async findPersonByIdentificationNumber(
    repository: Repository<Person>,
    identificationNumber: string,
    excludePersonId?: string,
  ): Promise<Person | null> {
    const query = repository
      .createQueryBuilder('person')
      .where('person.identification_number = :identificationNumber', {
        identificationNumber,
      });

    if (excludePersonId) {
      query.andWhere('person.id != :excludePersonId', { excludePersonId });
    }

    return query.getOne();
  }

  private async assertCreateUserUniqueness(
    manager: EntityManager,
    email: string,
    identificationNumber: string,
  ): Promise<void> {
    const personRepository = manager.getRepository(Person);
    const [existingUser, existingPersonByDocument, existingPersonByEmail] =
      await Promise.all([
        manager.getRepository(User).findOne({
          where: { username: email },
        }),
        this.findPersonByIdentificationNumber(
          personRepository,
          identificationNumber,
        ),
        manager.getRepository(Person).findOne({
          where: { email },
        }),
      ]);

    if (existingUser || existingPersonByEmail) {
      throw new ConflictException(
        'Ya existe un usuario registrado con ese correo electronico.',
      );
    }

    if (existingPersonByDocument) {
      throw new ConflictException(
        'Ya existe una persona registrada con ese numero de documento.',
      );
    }
  }

  private async savePerson(
    manager: EntityManager,
     data: {
       firstName: string;
       lastName: string;
       identificationNumber: string;
       identificationType: string;
       email: string;
       phone?: string | null;
       gender?: string | null;
       idSeccional?: number | null;
       idSede?: number | null;
       idDependencia?: number | null;
       idCargo?: number | null;
       dir_residencia?: string | null;
       fec_nacimiento?: string | null;
       city?: string | null;
     },
  ): Promise<Person> {
    const personRepo = manager.getRepository(Person);
    const legacyPersonId = await this.getNextLegacyPersonId(manager);
    const firstName = this.normalizeRequiredText(data.firstName, 'nombre');
    const lastName = this.normalizeRequiredText(data.lastName, 'apellido');
    const identificationType = this.normalizeIdentificationType(
      data.identificationType,
    );
    const identificationNumber = this.normalizeIdentificationNumber(
      data.identificationNumber,
      identificationType,
    );

    const personData: Partial<Person> = {
      id: randomUUID(),
      first_name: firstName,
      last_name: lastName,
      full_name: `${firstName} ${lastName}`.trim(),
      identification_number: identificationNumber,
      identification_type: identificationType,
      email: this.normalizeEmail(data.email),
      phone: this.normalizeOptionalText(data.phone),
      gender: this.normalizeGender(data.gender),
       idSeccional: data.idSeccional ?? null,
       idSede: data.idSede ?? null,
       idDependencia: data.idDependencia ?? null,
       idCargo: data.idCargo ?? null,
       dir_residencia: data.dir_residencia ?? null,
       fec_nacimiento: data.fec_nacimiento ?? null,
       city: data.city ?? null,
     };

    if (legacyPersonId !== null) {
      personData.idTercero = legacyPersonId;
      return personRepo.save(personRepo.create(personData));
    }

    await manager.query(
      `
        INSERT INTO ${this.personasTableRef} (
          id_person,
          num_identificacion,
          tip_identificacion,
          nom_largo,
          nom_tercero,
          pri_apellido,
          gen_tercero,
          dir_email,
          tel_celular,
           id_seccional,
           id_sede,
           id_dependencia,
           id_cargo,
           dir_residencia,
           fec_nacimiento,
           city,
           fec_creacion,
           fec_modificacion
        )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, CURRENT_DATE, CURRENT_DATE)
       `,
       [
         personData.id,
         personData.identification_number,
         personData.identification_type,
         personData.full_name,
         personData.first_name,
         personData.last_name,
         personData.gender,
         personData.email,
         personData.phone,
         personData.idSeccional,
         personData.idSede,
         personData.idDependencia,
         personData.idCargo,
         personData.dir_residencia,
         personData.fec_nacimiento,
         personData.city,
       ],
    );

    return personRepo.create(personData);
  }

  private async loadUserWithRelations(
    manager: EntityManager,
    userId: string,
  ): Promise<User> {
    const createdUser = await manager.getRepository(User).findOne({
      where: { id_user: userId },
      relations: [
        'person',
        'person.seccional',
        'person.seccional.ubicacion',
        'person.sede',
        'person.sede.geopolitica',
        'person.dependencia',
        'person.cargo',
        'roles',
      ],
    });

    if (!createdUser) {
      throw new InternalServerErrorException(
        'No fue posible completar la operación.',
      );
    }

    return createdUser;
  }

  private async findUserByApiIdentifier(
    identifier: string,
    relations: string[] = [],
    allowInternalId = false,
  ): Promise<User | null> {
    const normalizedIdentifier = this.normalizeRequiredText(
      identifier,
      'identificador de usuario',
    );

    const userByPublicId = await this.userRepo.findOne({
      where: { public_id: normalizedIdentifier },
      relations,
    });

    if (userByPublicId || !allowInternalId) {
      return userByPublicId;
    }

    return this.userRepo.findOne({
      where: { id_user: normalizedIdentifier },
      relations,
    });
  }

  private rethrowCreateUserError(error: unknown): never {
    console.error('🔥 [rethrowCreateUserError] Raw Exception details:', error);
    if (
      error instanceof ConflictException ||
      error instanceof BadRequestException
    ) {
      throw error;
    }

    if (error instanceof QueryFailedError) {
      const driverError = error.driverError as {
        code?: string;
        constraint?: string;
        column?: string;
        detail?: string;
        message?: string;
        table?: string;
      };

      this.logger.error(
        `Error al crear usuario. PostgreSQL code=${driverError.code || 'unknown'} constraint=${driverError.constraint || 'none'} table=${driverError.table || 'unknown'} column=${driverError.column || 'unknown'} detail=${driverError.detail || driverError.message || error.message}`,
      );

      if (driverError.code === '23503') {
        if (driverError.constraint === 'fk_personas_seccional') {
          throw new BadRequestException(
            'La seccional seleccionada no existe o ya no esta disponible.',
          );
        }

        if (driverError.constraint === 'fk_personas_sede') {
          throw new BadRequestException(
            'La sede seleccionada no existe o ya no esta disponible.',
          );
        }

        throw new BadRequestException(
          'No fue posible relacionar algunos datos del usuario.',
        );
      }

      if (driverError.code === '23505') {
        throw new ConflictException(
          'Ya existe un registro con los mismos datos del usuario.',
        );
      }

      if (driverError.code === '23502') {
        throw new BadRequestException(
          `Falta un dato obligatorio para crear el usuario${driverError.column ? `: ${driverError.column}` : ''}.`,
        );
      }

      if (driverError.code === '22001') {
        throw new BadRequestException(
          `Uno de los datos del usuario supera la longitud permitida${driverError.column ? `: ${driverError.column}` : ''}.`,
        );
      }

      if (driverError.code === '22P02') {
        throw new BadRequestException(
          'Uno de los identificadores enviados no tiene un formato valido.',
        );
      }

      if (driverError.code === '23514') {
        throw new BadRequestException(
          'Uno de los datos del usuario no cumple las reglas configuradas en base de datos.',
        );
      }
    } else {
      this.logger.error(
        `Error inesperado al crear usuario: ${
          error instanceof Error
            ? error.stack || error.message
            : JSON.stringify(error)
        }`,
      );
    }

    throw new InternalServerErrorException(
      'No fue posible crear el usuario en este momento.',
    );
  }

  async createPersonAndUser(dto: NewPersonDto): Promise<User> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const normalizedEmail = this.normalizeEmail(dto.email);
        const normalizedDocument = this.normalizeIdentificationNumber(
          dto.documentNumber,
          'CC',
        );
        const normalizedUsername = this.normalizeRequiredText(
          dto.username,
          'nombre de usuario',
        );

        const existingUsername = await manager.getRepository(User).findOne({
          where: { username: normalizedUsername },
        });
        if (existingUsername) {
          throw new ConflictException(
            'Ya existe un usuario registrado con ese nombre de usuario.',
          );
        }

        await this.assertCreateUserUniqueness(
          manager,
          normalizedEmail,
          normalizedDocument,
        );

        const passwordHash = await bcrypt.hash(dto.password || '123456', 10);
        const person = await this.savePerson(manager, {
          firstName: dto.firstName,
          lastName: dto.lastName,
          identificationNumber: normalizedDocument,
          identificationType: 'CC',
          email: normalizedEmail,
          phone: dto.phone,
          gender: 'N',
          idDependencia: dto.idDependencia != null ? Number(dto.idDependencia) : null,
        });

        const userRepo = manager.getRepository(User);
        const savedUser = await userRepo.save(
          userRepo.create({
            id_user: randomUUID(),
            public_id: randomUUID(),
            username: normalizedUsername,
            password_hash: passwordHash,
            id_person: person.id,
          }),
        );

        if (dto.roles && dto.roles.length > 0) {
          const roleCriteria = dto.roles.flatMap((name) => [
            { name },
            { code: name },
            { code: name.toUpperCase() },
          ]);
          const roles = await manager.getRepository(Role).find({
            where: roleCriteria,
          });
          if (roles.length === 0) {
            throw new BadRequestException(
              'Uno o mas roles seleccionados no existen.',
            );
          }
          savedUser.roles = roles;
          await userRepo.save(savedUser);
        }

         await this.syncAnalistaViaticos(manager, savedUser);

         return this.loadUserWithRelations(manager, savedUser.id_user);
      });
    } catch (error) {
      this.rethrowCreateUserError(error);
    }
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id_user: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isMatch) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }

    user.password_hash = await bcrypt.hash(newPassword, 10);
    user.password_temp = false;
    user.password_changed_at = new Date();
    await this.userRepo.save(user);
  }

  async setPassword(userId: string, newPassword: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id_user: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    user.password_hash = await bcrypt.hash(newPassword, 10);
    user.password_temp = false;
    user.password_changed_at = new Date();
    await this.userRepo.save(user);
  }

  async setResetToken(userId: string, token: string | null, signatureContext?: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id_user: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    user.token = token;
    user.signatureOtpContext = token ? signatureContext ?? null : null;
    await this.userRepo.save(user);
  }

  /** Consumo atómico: dos verificaciones concurrentes no pueden usar el mismo OTP. */
  async consumeSignatureOtp(userId: string, token: string, context: string): Promise<boolean> {
    const result = await this.userRepo.update(
      { id_user: userId, token, signatureOtpContext: context },
      { token: null, signatureOtpContext: null },
    );
    return result.affected === 1;
  }

  async setMicrosoftToken(userId: string, microsoftOid: string): Promise<void> {
    await this.userRepo.update(
      { id_user: userId },
      { tokenMicrosoft: microsoftOid },
    );
  }

  async findAll(): Promise<User[]> {
    return this.userRepo.find({
      relations: ['person', 'person.seccional', 'person.seccional.ubicacion', 'person.sede', 'person.sede.geopolitica', 'person.dependencia', 'roles']
    });
  }

  async findAllPaginated(
    page: number = 1,
    limit: number = 10,
    filters: { search?: string; status?: 'active' | 'inactive' | 'all'; role?: string; sortBy?: string; sortOrder?: 'asc' | 'desc'; } = {},
  ): Promise<{
    users: User[];
    total: number;
    totalActive: number;
    totalBlocked: number;
  }> {
    const baseQuery = this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.person', 'person')
      .leftJoinAndSelect('person.seccional', 'seccional')
      .leftJoinAndSelect('seccional.ubicacion', 'seccionalUbicacion')
      .leftJoinAndSelect('person.sede', 'sede')
      .leftJoinAndSelect('sede.geopolitica', 'sedeGeopolitica')
      .leftJoinAndSelect('person.dependencia', 'dependencia')
      .leftJoinAndSelect('person.cargo', 'cargo')
      .leftJoinAndSelect('user.roles', 'roles')
      .distinct(true);

    if (filters.search?.trim()) {
      const search = `%${filters.search.trim()}%`;
      baseQuery.andWhere(
        `(
          person.first_name ILIKE :search OR
          person.last_name ILIKE :search OR
          person.full_name ILIKE :search OR
          person.email ILIKE :search OR
          person.identification_number ILIKE :search
        )`,
        { search },
      );
    }

    if (filters.status && filters.status !== 'all') {
      baseQuery.andWhere('user.is_active = :isActive', {
        isActive: filters.status === 'active',
      });
    }

    if (filters.role && filters.role?.trim()) {
      baseQuery.andWhere('roles.id = :id', { id: filters.role });
    }

    const pagedQuery = baseQuery.clone();
    
    if (filters.sortBy) {
      let sortColumn = 'user.created_at';
      switch(filters.sortBy) {
        case 'usuario':
          sortColumn = 'person.first_name';
          break;
        case 'territorial':
          sortColumn = 'seccional.nomSeccional';
          break;
        case 'cetap':
          sortColumn = 'sede.nomSede';
          break;
        case 'estado':
          sortColumn = 'user.is_active';
          break;
        case 'actividad':
          sortColumn = 'user.updated_at';
          break;
      }
      // Add secondary sort by ID to ensure deterministic ordering
      pagedQuery.orderBy(sortColumn, filters.sortOrder === 'desc' ? 'DESC' : 'ASC')
                .addOrderBy('user.id_user', 'ASC');
    } else {
      pagedQuery.orderBy('user.created_at', 'DESC');
    }

    pagedQuery.skip((page - 1) * limit).take(limit);

    const [users, total] = await pagedQuery.getManyAndCount();

    const totalActive = await baseQuery
      .clone()
      .andWhere('user.is_active = :activeStatus', { activeStatus: true })
      .getCount();

    const totalBlocked = await baseQuery
      .clone()
      .andWhere('user.is_active = :blockedStatus', { blockedStatus: false })
      .getCount();

    return { users, total, totalActive, totalBlocked };
  }

  /**
   * Devuelve los usuarios activos que tienen al menos un rol que incluya el
   * permiso indicado (por su code). Se usa, por ejemplo, para listar quién
   * puede ser responsable de una actuación en Gestión Legal.
   */
  async findUsersByPermissionCode(code: string): Promise<User[]> {
    if (!code?.trim()) {
      return [];
    }

    return this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.person', 'person')
      .leftJoinAndSelect('user.roles', 'roles')
      .where('user.is_active = :active', { active: true })
      .andWhere(
        `EXISTS (
          SELECT 1
          FROM auth.user_roles ur
          INNER JOIN auth.role_permissions rp ON rp.id_rol = ur.id_rol
          INNER JOIN auth.permission p ON p.id_permission = rp.id_permission
          WHERE ur.id_user = "user".id_user
            AND COALESCE(ur.is_active, true) = true
            AND COALESCE(rp.is_active, true) = true
            AND p.is_active = true
            AND p.code = :permissionCode
        )`,
        { permissionCode: code.trim() },
      )
      .distinct(true)
      .orderBy('person.first_name', 'ASC')
      .addOrderBy('person.last_name', 'ASC')
      .getMany();
  }

  /**
   * Devuelve los usuarios activos que tengan al menos un rol activo cuya clave
   * coincida por `code` (insensible a mayúsculas) o por `id` (UUID).
   * Incluye dependencia y cargo para los selectores de responsables.
   */
  async findUsersByRoleKeys(roleKeys: string[]): Promise<User[]> {
    const cleaned = Array.from(
      new Set(
        (roleKeys || [])
          .map((key) => String(key ?? '').trim())
          .filter(Boolean),
      ),
    );
    if (cleaned.length === 0) {
      return [];
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const upperCodes = cleaned.map((k) => k.toUpperCase());
    const uuidIds = cleaned.filter((k) => uuidRegex.test(k));

    const matchCondition =
      uuidIds.length > 0
        ? `(UPPER(COALESCE(r.code, '')) IN (:...upperCodes) OR r.id IN (:...uuidIds))`
        : `UPPER(COALESCE(r.code, '')) IN (:...upperCodes)`;

    return this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.person', 'person')
      .leftJoinAndSelect('person.dependencia', 'dependencia')
      .leftJoinAndSelect('person.cargo', 'cargo')
      .leftJoinAndSelect('user.roles', 'roles')
      .where('user.is_active = :active', { active: true })
      .andWhere(
        `EXISTS (
          SELECT 1
          FROM auth.user_roles ur
          INNER JOIN auth.role r ON r.id = ur.id_rol
          WHERE ur.id_user = "user".id_user
            AND COALESCE(ur.is_active, true) = true
            AND r.is_active = true
            AND ${matchCondition}
        )`,
        uuidIds.length > 0 ? { upperCodes, uuidIds } : { upperCodes },
      )
      .distinct(true)
      .orderBy('person.first_name', 'ASC')
      .addOrderBy('person.last_name', 'ASC')
      .getMany();
  }

  async findById(
    id: string,
    options?: { allowInternalId?: boolean },
  ): Promise<User> {
    const updatedUser = await this.findUserByApiIdentifier(
      id,
      [
        'person',
        'person.seccional',
        'person.seccional.ubicacion',
        'person.sede',
        'person.sede.geopolitica',
        'person.dependencia',
        'person.cargo',
        'roles',
      ],
      options?.allowInternalId ?? false,
    );

    if (!updatedUser) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return updatedUser;
  }

  async createPerson(dto: CreatePersonDto): Promise<User> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const normalizedEmail = this.normalizeEmail(dto.email);
        const normalizedIdentificationType = this.normalizeIdentificationType(
          dto.identification_type,
        );
        const normalizedDocument = this.normalizeIdentificationNumber(
          dto.identification_number,
          normalizedIdentificationType,
        );

        await this.assertCreateUserUniqueness(
          manager,
          normalizedEmail,
          normalizedDocument,
        );

         const savedPerson = await this.savePerson(manager, {
           firstName: dto.first_name,
           lastName: dto.last_name,
           identificationNumber: normalizedDocument,
           identificationType: normalizedIdentificationType,
           email: normalizedEmail,
           phone: dto.phone,
           gender: dto.gender,
           idSeccional: dto.idSeccional,
           idSede: dto.idSede,
           idDependencia: dto.idDependencia,
           idCargo: dto.idCargo,
           dir_residencia: dto.address,
           fec_nacimiento: dto.birth_date,
           city: dto.city,
         });

        const passwordHash = await bcrypt.hash('123456', 10);
        const userRepo = manager.getRepository(User);
        const savedUser = await userRepo.save(
          userRepo.create({
            id_user: randomUUID(),
            public_id: randomUUID(),
            username: normalizedEmail,
            password_hash: passwordHash,
            is_active: false,
            id_person: savedPerson.id,
          }),
        );

        if (dto.roleIds && dto.roleIds.length > 0) {
          const roles = await manager.getRepository(Role).find({
            where: { id: In(dto.roleIds) },
            relations: ['permissions'],
          });
          if (roles.length !== dto.roleIds.length) {
            throw new BadRequestException(
              'Uno o mas roles seleccionados no existen.',
            );
          }
          savedUser.roles = roles;
          await userRepo.save(savedUser);
        }

         await this.syncDisciplinaryProfessional(manager, savedUser.id_user);

         await this.syncAnalistaViaticos(manager, savedUser);

         return this.loadUserWithRelations(manager, savedUser.id_user);
      });
    } catch (error) {
      this.rethrowCreateUserError(error);
    }
  }

  async updatePerson(
    id: string,
    dto: Partial<CreatePersonDto>,
    options?: { allowInternalId?: boolean },
  ): Promise<User> {
    console.log('📝 updatePerson called with:', { id, dto });
    console.log('📝 idSeccional value:', dto.idSeccional, 'type:', typeof dto.idSeccional);
    console.log('📝 idSede value:', dto.idSede, 'type:', typeof dto.idSede);

    return this.updatePersonWithDisciplinarySync(id, dto, options);
    /*

    const user = await this.findUserByApiIdentifier(
      id,
      ['person', 'roles'],
      options?.allowInternalId ?? false,
    );

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // Construir SQL dinámico para actualizar todos los campos
    const setClauses: string[] = [];
    const currentIdentificationNumber = this.normalizeRequiredText(
      user.person.identification_number,
      'numero de documento',
    );
    const currentIdentificationType = this.normalizeIdentificationType(
      user.person.identification_type,
    );
    const requestedIdentificationNumber =
      dto.identification_number !== undefined
        ? this.normalizeRequiredText(
            dto.identification_number,
            'numero de documento',
          )
        : undefined;
    const normalizedIdentificationType =
      dto.identification_type !== undefined
        ? this.normalizeIdentificationType(dto.identification_type)
        : undefined;
    const shouldValidateIdentification =
      (requestedIdentificationNumber !== undefined &&
        requestedIdentificationNumber !== currentIdentificationNumber) ||
      (normalizedIdentificationType !== undefined &&
        normalizedIdentificationType !== currentIdentificationType);
    const normalizedIdentificationNumber = shouldValidateIdentification
      ? this.normalizeIdentificationNumber(
          requestedIdentificationNumber ?? currentIdentificationNumber,
          normalizedIdentificationType ?? currentIdentificationType,
        )
      : requestedIdentificationNumber;

    if (
      shouldValidateIdentification &&
      normalizedIdentificationNumber &&
      normalizedIdentificationNumber !== currentIdentificationNumber
    ) {
      const existingPersonByDocument =
        await this.findPersonByIdentificationNumber(
          this.personRepo,
          normalizedIdentificationNumber,
          user.person.id,
        );

      if (existingPersonByDocument) {
        throw new ConflictException(
          'Ya existe una persona registrada con ese numero de documento.',
        );
      }
    }

    const values: any[] = [];
    let paramIndex = 1;

    if (dto.first_name !== undefined) {
      setClauses.push(`nom_tercero = $${paramIndex++}`);
      values.push(dto.first_name);
    }
    if (dto.last_name !== undefined) {
      setClauses.push(`pri_apellido = $${paramIndex++}`);
      values.push(dto.last_name);
    }
    // Actualizar full_name si cambian los nombres
    if (dto.first_name !== undefined || dto.last_name !== undefined) {
      const firstName = dto.first_name ?? user.person.first_name;
      const lastName = dto.last_name ?? user.person.last_name;
      setClauses.push(`nom_largo = $${paramIndex++}`);
      values.push(`${firstName} ${lastName}`);
    }
    if (dto.identification_number !== undefined) {
      setClauses.push(`num_identificacion = $${paramIndex++}`);
      values.push(normalizedIdentificationNumber);
    }
    if (normalizedIdentificationType !== undefined) {
      setClauses.push(`tip_identificacion = $${paramIndex++}`);
      values.push(normalizedIdentificationType);
    }
    if (dto.email !== undefined) {
      setClauses.push(`dir_email = $${paramIndex++}`);
      values.push(dto.email);
    }
    if (dto.phone !== undefined) {
      setClauses.push(`tel_celular = $${paramIndex++}`);
      values.push(dto.phone || null);
    }
    if (dto.gender !== undefined) {
      setClauses.push(`gen_tercero = $${paramIndex++}`);
      values.push(dto.gender || 'N'); // 'N' = No especificado, evita NULL
    }
    // Actualizar seccional y sede
    if (dto.idSeccional !== undefined) {
      setClauses.push(`id_seccional = $${paramIndex++}`);
      values.push(dto.idSeccional || null);
    }
      if (dto.idSede !== undefined) {
        setClauses.push(`id_sede = $${paramIndex++}`);
        values.push(dto.idSede || null);
      }
      if (dto.idDependencia !== undefined) {
        setClauses.push(`id_dependencia = $${paramIndex++}`);
        values.push(dto.idDependencia || null);
      }
      if (dto.idCargo !== undefined) {
        setClauses.push(`id_cargo = $${paramIndex++}`);
        values.push(dto.idCargo || null);
      }

    // Ejecutar la actualización si hay campos para actualizar
    if (setClauses.length > 0) {
      values.push(user.person.id); // Para el WHERE
      const sql = `UPDATE auth.personas SET ${setClauses.join(', ')} WHERE id_person = $${paramIndex}`;
      console.log('📝 Executing SQL:', sql);
      console.log('📝 With values:', values);

      await this.personRepo.query(sql, values);
      console.log('📝 SQL update executed successfully');
    }

    // Solo actualizar roles si se envían roleIds con elementos
    if (dto.roleIds && dto.roleIds.length > 0) {
      const roles = await this.roleRepo.findBy({ id: In(dto.roleIds) });
      // Actualizar solo la relación de roles, no todo el usuario
      await this.userRepo
        .createQueryBuilder()
        .relation(User, 'roles')
        .of(user.id_user)
        .addAndRemove(roles.map(r => r.id), user.roles.map(r => r.id));
    }

    const updatedUser = await this.userRepo.findOne({
      where: { id_user: user.id_user },
      relations: ['person', 'person.seccional', 'person.seccional.ubicacion', 'person.sede', 'person.sede.geopolitica', 'person.dependencia', 'roles']
    });

    if (!updatedUser) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return updatedUser;
    */
  }

  private async updatePersonWithDisciplinarySync(
    id: string,
    dto: Partial<CreatePersonDto>,
    options?: { allowInternalId?: boolean },
  ): Promise<User> {
    return this.dataSource.transaction(async (manager) => {
      const user = await this.findUserByApiIdentifier(
        id,
        ['person', 'roles'],
        options?.allowInternalId ?? false,
      );

      if (!user) {
        throw new NotFoundException('Usuario no encontrado');
      }

      const previousUsername = user.username;
      const setClauses: string[] = [];
      const currentIdentificationNumber = this.normalizeRequiredText(
        user.person.identification_number,
        'numero de documento',
      );
      const currentIdentificationType = this.normalizeIdentificationType(
        user.person.identification_type,
      );
      const requestedIdentificationNumber =
        dto.identification_number !== undefined
          ? this.normalizeRequiredText(
              dto.identification_number,
              'numero de documento',
            )
          : undefined;
      const normalizedIdentificationType =
        dto.identification_type !== undefined
          ? this.normalizeIdentificationType(dto.identification_type)
          : undefined;
      const shouldValidateIdentification =
        (requestedIdentificationNumber !== undefined &&
          requestedIdentificationNumber !== currentIdentificationNumber) ||
        (normalizedIdentificationType !== undefined &&
          normalizedIdentificationType !== currentIdentificationType);
      const normalizedIdentificationNumber = shouldValidateIdentification
        ? this.normalizeIdentificationNumber(
            requestedIdentificationNumber ?? currentIdentificationNumber,
            normalizedIdentificationType ?? currentIdentificationType,
          )
        : requestedIdentificationNumber;

      if (
        shouldValidateIdentification &&
        normalizedIdentificationNumber &&
        normalizedIdentificationNumber !== currentIdentificationNumber
      ) {
        const existingPersonByDocument =
          await this.findPersonByIdentificationNumber(
            manager.getRepository(Person),
            normalizedIdentificationNumber,
            user.person.id,
          );

        if (existingPersonByDocument) {
          throw new ConflictException(
            'Ya existe una persona registrada con ese numero de documento.',
          );
        }
      }

      const values: any[] = [];
      let paramIndex = 1;

      if (dto.first_name !== undefined) {
        setClauses.push(`nom_tercero = $${paramIndex++}`);
        values.push(dto.first_name);
      }
      if (dto.last_name !== undefined) {
        setClauses.push(`pri_apellido = $${paramIndex++}`);
        values.push(dto.last_name);
      }
      if (dto.first_name !== undefined || dto.last_name !== undefined) {
        const firstName = dto.first_name ?? user.person.first_name;
        const lastName = dto.last_name ?? user.person.last_name;
        setClauses.push(`nom_largo = $${paramIndex++}`);
        values.push(`${firstName} ${lastName}`);
      }
      if (dto.identification_number !== undefined) {
        setClauses.push(`num_identificacion = $${paramIndex++}`);
        values.push(normalizedIdentificationNumber);
      }
      if (normalizedIdentificationType !== undefined) {
        setClauses.push(`tip_identificacion = $${paramIndex++}`);
        values.push(normalizedIdentificationType);
      }
      if (dto.email !== undefined) {
        setClauses.push(`dir_email = $${paramIndex++}`);
        values.push(dto.email);
      }
      if (dto.phone !== undefined) {
        setClauses.push(`tel_celular = $${paramIndex++}`);
        values.push(dto.phone || null);
      }
      if (dto.gender !== undefined) {
        setClauses.push(`gen_tercero = $${paramIndex++}`);
        values.push(dto.gender || 'N');
      }
      if (dto.idSeccional !== undefined) {
        setClauses.push(`id_seccional = $${paramIndex++}`);
        values.push(dto.idSeccional || null);
      }
      if (dto.idSede !== undefined) {
        setClauses.push(`id_sede = $${paramIndex++}`);
        values.push(dto.idSede || null);
      }
      if (dto.idDependencia !== undefined) {
        setClauses.push(`id_dependencia = $${paramIndex++}`);
        values.push(dto.idDependencia || null);
      }
      if (dto.idCargo !== undefined) {
        setClauses.push(`id_cargo = $${paramIndex++}`);
        values.push(dto.idCargo || null);
      }
      if (dto.birth_date !== undefined) {
        setClauses.push(`fec_nacimiento = $${paramIndex++}`);
        values.push(dto.birth_date);
      }
      if (dto.address !== undefined) {
        setClauses.push(`dir_residencia = $${paramIndex++}`);
        values.push(dto.address || null);
      }
      if (dto.city !== undefined) {
        setClauses.push(`city = $${paramIndex++}`);
        values.push(dto.city || null);
      }

      if (setClauses.length > 0) {
        values.push(user.person.id);
        const sql = `UPDATE auth.personas SET ${setClauses.join(', ')} WHERE id_person = $${paramIndex}`;

        await manager.query(sql, values);
      }

      if (dto.roleIds && dto.roleIds.length > 0) {
        const roles = await manager.getRepository(Role).find({
          where: { id: In(dto.roleIds) },
        });

        if (roles.length !== dto.roleIds.length) {
          throw new BadRequestException(
            'Uno o mas roles seleccionados no existen.',
          );
        }

        await manager
          .createQueryBuilder()
          .relation(User, 'roles')
          .of(user.id_user)
          .addAndRemove(
            roles.map((role) => role.id),
            user.roles.map((role) => role.id),
          );
      }

      await this.syncDisciplinaryProfessional(
        manager,
        user.id_user,
        previousUsername,
      );

      const updatedUser = await manager.getRepository(User).findOne({
        where: { id_user: user.id_user },
        relations: [
          'person',
          'person.seccional',
          'person.seccional.ubicacion',
          'person.sede',
          'person.sede.geopolitica',
          'roles',
        ],
      });

      if (!updatedUser) {
        throw new NotFoundException('Usuario no encontrado');
      }

      await this.syncAnalistaViaticos(manager, updatedUser);

      return updatedUser;
    });
  }

  async deletePerson(
    id: string,
    options?: { allowInternalId?: boolean },
  ): Promise<void> {
    const existingUser = await this.findUserByApiIdentifier(
      id,
      ['person'],
      options?.allowInternalId ?? false,
    );

    if (!existingUser) {
      throw new NotFoundException('Usuario no encontrado');
    }

    await this.userRepo.remove(existingUser);
    await this.personRepo.remove(existingUser.person);
  }

  async updateUserStatus(
    id: string,
    isActive: boolean,
    options?: { allowInternalId?: boolean },
  ): Promise<User> {
    const userToUpdate = await this.findUserByApiIdentifier(
      id,
      ['person', 'roles'],
      options?.allowInternalId ?? false,
    );

    if (!userToUpdate) {
      throw new NotFoundException('Usuario no encontrado');
    }

    userToUpdate.is_active = isActive;
    await this.userRepo.save(userToUpdate);

    return userToUpdate;
  }

  async adminResetPassword(id: string, newPassword: string): Promise<void> {
    if (!newPassword || newPassword.length < 6) {
      throw new BadRequestException('La contraseña debe tener al menos 6 caracteres');
    }

    const user = await this.findUserByApiIdentifier(id, [], false);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    user.password_hash = await bcrypt.hash(newPassword, 10);
    user.password_temp = false;
    user.password_changed_at = new Date();
    await this.userRepo.save(user);
  }
}
