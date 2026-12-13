// Dependencies
import * as jwt from 'jsonwebtoken';
import { Injectable } from '@nestjs/common';
import { APIGatewayProxyEventHeaders } from 'aws-lambda';

// Interfaces
import { IToken } from '../ientities/i-token-payload';
import { ITokenPayload } from '../ientities/i-token-interface';

// Utilities
import { Logger } from 'src/shared/utils/logger';

@Injectable()
export class JwtService {
  private readonly secret: jwt.Secret;
  private readonly expiresIn: jwt.SignOptions['expiresIn'];

  constructor() {
    this.secret = (process.env.JWT_SECRET || 'dev-local-jwt-secret-change-me') as jwt.Secret;
    this.expiresIn = (process.env.JWT_EXPIRES_IN || '12h') as jwt.SignOptions['expiresIn'];
  }

  public sign(payload: ITokenPayload): string {
    return jwt.sign(payload, this.secret, {
      expiresIn: this.expiresIn,
    });
  }

  public decodeToken(token: string): IToken {
    return jwt.decode(token) as IToken;
  }

  public verifyAndDecode(token: string): IToken | null {
    try {
      const verified = jwt.verify(token, this.secret);
      return verified as IToken;
    } catch (error) {
      Logger.error(error as any, 'JwtService');
      return null;
    }
  }

  public verifyToken(token: string): boolean {
    return this.verifyAndDecode(token) !== null;
  }

  public extractToken(
    headers: APIGatewayProxyEventHeaders | Record<string, string | string[] | undefined>,
  ): string | undefined {
    const authHeader = headers['Authorization'] || headers['authorization'];
    if (!authHeader || typeof authHeader !== 'string') return undefined;
    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
      return parts[1];
    }
    return undefined;
  }
}
