import { ApiProperty } from '@nestjs/swagger';
import { IAccessToken, IAuthUserView } from 'src/auth/domain/ientities/i-access-token.interface';

export class AccessTokenApi implements IAccessToken {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken!: string;

  @ApiProperty()
  user!: IAuthUserView;
}
