//Dependencies
import { Global, Module } from '@nestjs/common';

//Modules
import { SharedModule } from 'src/shared/shared.module';
import { ZonasModule } from 'src/zonas/zonas.module';

//Services
import { AuthService } from './domain/services/auth.service';
import { JwtService } from './domain/services/jwt.service';

//Repository
import { UserRepository } from './infrastructure/repositories/user.repository';

//Controllers
import { AuthController } from './application/controller/auth.controller';

//Guards
import { JwtAuthGuard } from './application/guards/jwt-auth.guard';
import { RolesGuard } from './application/guards/roles.guard';

@Global()
@Module({
  imports: [SharedModule, ZonasModule],
  controllers: [AuthController],
  providers: [AuthService, UserRepository, JwtService, JwtAuthGuard, RolesGuard],
  exports: [AuthService, UserRepository, JwtService, JwtAuthGuard, RolesGuard, ZonasModule],
})
export class AuthModule {}
