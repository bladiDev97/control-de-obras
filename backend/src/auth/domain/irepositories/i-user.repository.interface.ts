//Entities
import { UserEntity } from 'src/auth/infrastructure/entities/user.entity';

//Interfaces
import { IUser } from '../ientities/i-user.interface';

export interface IUserRepository {
  getUserByEmail(email: string): Promise<UserEntity | null>;
  listAllUsers(): Promise<UserEntity[]>;
  createUser(dto: IUser): Promise<UserEntity>;
  updateUser(dto: Partial<IUser> & { email: string }): Promise<UserEntity>;
  delateUser(email: string): Promise<UserEntity>;
}
