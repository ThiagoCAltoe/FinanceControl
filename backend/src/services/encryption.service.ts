import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

/**
 * EncryptionService
 *
 * Serviço responsável por criptografar e descriptografar valores financeiros
 * usando AES-256-GCM. Todos os valores sensíveis devem passar por este serviço.
 */
export class EncryptionService {
  private static getEncryptionKey(): Buffer {
    const key = process.env.ENCRYPTION_KEY;

    if (!key) {
      throw new Error('ENCRYPTION_KEY não está definida no .env');
    }

    if (key.length !== 64) {
      throw new Error('ENCRYPTION_KEY deve ter 64 caracteres hexadecimais (32 bytes)');
    }

    return Buffer.from(key, 'hex');
  }

  /**
   * Criptografa um valor numérico
   *
   * @param amount - Valor a ser criptografado
   * @returns Objeto com o valor criptografado e o IV
   */
  static encryptAmount(amount: number): { encrypted: string; iv: string } {
    try {
      const key = this.getEncryptionKey();
      const iv = crypto.randomBytes(IV_LENGTH);
      const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

      // Converter para string com 2 casas decimais
      const amountString = amount.toFixed(2);

      // Criptografar
      let encrypted = cipher.update(amountString, 'utf8', 'hex');
      encrypted += cipher.final('hex');

      // Obter auth tag
      const authTag = cipher.getAuthTag();

      // Concatenar encrypted + authTag para armazenar em um único campo
      const encryptedWithTag = encrypted + authTag.toString('hex');

      return {
        encrypted: encryptedWithTag,
        iv: iv.toString('hex')
      };
    } catch (error) {
      throw new Error(`Erro ao criptografar valor: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  /**
   * Descriptografa um valor numérico
   *
   * @param encrypted - Valor criptografado (com auth tag concatenado)
   * @param iv - Initialization Vector
   * @returns Valor descriptografado como número
   */
  static decryptAmount(encrypted: string, iv: string): number {
    try {
      const key = this.getEncryptionKey();

      // Separar encrypted data e auth tag
      const authTagHex = encrypted.slice(-AUTH_TAG_LENGTH * 2); // Últimos 32 caracteres hex (16 bytes)
      const encryptedData = encrypted.slice(0, -AUTH_TAG_LENGTH * 2);

      const decipher = crypto.createDecipheriv(
        ALGORITHM,
        key,
        Buffer.from(iv, 'hex')
      );

      decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

      // Descriptografar
      let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return parseFloat(decrypted);
    } catch (error) {
      throw new Error(`Erro ao descriptografar valor: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  /**
   * Criptografa um texto genérico
   *
   * @param text - Texto a ser criptografado
   * @returns Objeto com o texto criptografado e o IV
   */
  static encryptText(text: string): { encrypted: string; iv: string } {
    try {
      const key = this.getEncryptionKey();
      const iv = crypto.randomBytes(IV_LENGTH);
      const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

      let encrypted = cipher.update(text, 'utf8', 'hex');
      encrypted += cipher.final('hex');

      const authTag = cipher.getAuthTag();
      const encryptedWithTag = encrypted + authTag.toString('hex');

      return {
        encrypted: encryptedWithTag,
        iv: iv.toString('hex')
      };
    } catch (error) {
      throw new Error(`Erro ao criptografar texto: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  /**
   * Descriptografa um texto genérico
   *
   * @param encrypted - Texto criptografado (com auth tag concatenado)
   * @param iv - Initialization Vector
   * @returns Texto descriptografado
   */
  static decryptText(encrypted: string, iv: string): string {
    try {
      const key = this.getEncryptionKey();

      const authTagHex = encrypted.slice(-AUTH_TAG_LENGTH * 2);
      const encryptedData = encrypted.slice(0, -AUTH_TAG_LENGTH * 2);

      const decipher = crypto.createDecipheriv(
        ALGORITHM,
        key,
        Buffer.from(iv, 'hex')
      );

      decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

      let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      throw new Error(`Erro ao descriptografar texto: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  /**
   * Gera uma API Key aleatória
   *
   * @returns API Key no formato fc_<hex>
   */
  static generateApiKey(): string {
    const randomBytes = crypto.randomBytes(32);
    return `fc_${randomBytes.toString('hex')}`;
  }

  /**
   * Cria hash SHA-256 de uma API Key
   *
   * @param apiKey - API Key em plain text
   * @returns Hash SHA-256 da API Key
   */
  static hashApiKey(apiKey: string): string {
    return crypto.createHash('sha256').update(apiKey).digest('hex');
  }

  /**
   * Verifica se uma encryption key é válida
   *
   * @returns true se a chave é válida
   */
  static validateEncryptionKey(): boolean {
    try {
      const key = process.env.ENCRYPTION_KEY;
      if (!key) return false;
      if (key.length !== 64) return false;

      // Tentar criar um buffer para validar formato hex
      Buffer.from(key, 'hex');

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Gera uma nova encryption key (para uso em setup)
   *
   * @returns Nova chave de criptografia em formato hex
   */
  static generateEncryptionKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }
}
